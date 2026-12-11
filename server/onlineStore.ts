import { Redis } from '@upstash/redis';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { CompletedGameSummary } from '../src/types/poker';

export interface PersistedOnlineState {
  version: number;
  rooms: Record<string, unknown>;
  history: CompletedGameSummary[];
}

function resolveWritableDataDir(): string {
  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  if (isServerless) {
    return path.join(os.tmpdir(), 'chipora-data');
  }
  const localDir = path.resolve(process.cwd(), '.chipora-data');
  try {
    if (!fs.existsSync(localDir)) {
      fs.mkdirSync(localDir, { recursive: true });
    }
    fs.accessSync(localDir, fs.constants.W_OK);
    return localDir;
  } catch {
    return path.join(os.tmpdir(), 'chipora-data');
  }
}

const DATA_DIR = resolveWritableDataDir();
const STATE_FILE = path.join(DATA_DIR, 'online-state.json');
const REMOTE_STATE_KEY = 'chipora:online:state:v2';

function getRemoteStoreConfig(): { url: string; token: string } | null {
  const url = (
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.KV_REST_API_URL ||
    ''
  ).trim();
  const token = (
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    ''
  ).trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

let redisClient: Redis | null = null;

function getRedisClient(): Redis | null {
  if (redisClient) return redisClient;
  const cfg = getRemoteStoreConfig();
  if (!cfg) return null;
  try {
    redisClient = new Redis({
      url: cfg.url,
      token: cfg.token,
    });
    return redisClient;
  } catch (err) {
    console.error('[CHIPORA Store] Failed to initialize @upstash/redis client:', err);
    return null;
  }
}

export function hasRemoteStateStore(): boolean {
  return getRemoteStoreConfig() !== null;
}

export function getStoreModeLabel(): string {
  if (hasRemoteStateStore()) return 'redis-upstash';
  return process.env.VERCEL ? 'ephemeral-tmp' : 'local-file';
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function checkRedisHealth(): Promise<{ ok: boolean; message: string }> {
  const client = getRedisClient();
  if (!client) {
    return { ok: false, message: 'Upstash Redis environment variables (UPSTASH_REDIS_REST_URL / TOKEN) are not configured.' };
  }
  try {
    const pong = await withTimeout(client.ping(), 5000, 'Upstash Redis ping');
    const ok = String(pong).toUpperCase() === 'PONG';
    return {
      ok,
      message: ok ? 'Upstash Redis connection healthy (PONG).' : `Unexpected ping response: ${pong}`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Upstash Redis health check failed.',
    };
  }
}

export function loadPersistedOnlineState(): PersistedOnlineState {
  try {
    if (!fs.existsSync(STATE_FILE)) {
      return { version: 2, rooms: {}, history: [] };
    }
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedOnlineState>;
    return {
      version: 2,
      rooms: parsed.rooms && typeof parsed.rooms === 'object' ? parsed.rooms : {},
      history: Array.isArray(parsed.history) ? parsed.history : [],
    };
  } catch (err) {
    console.error('[CHIPORA Store] Failed to read local online state:', err);
    return { version: 2, rooms: {}, history: [] };
  }
}

export function savePersistedOnlineState(state: PersistedOnlineState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tempFile = `${STATE_FILE}.tmp.${process.pid}`;
    fs.writeFileSync(tempFile, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tempFile, STATE_FILE);
  } catch (err) {
    console.error('[CHIPORA Store] Failed to persist local online state:', err);
  }
}

export async function loadRemoteOnlineState(): Promise<PersistedOnlineState | null> {
  const client = getRedisClient();
  if (!client) return null;
  try {
    const raw = await withTimeout(client.get<string>(REMOTE_STATE_KEY), 6000, 'Upstash Redis load');
    if (!raw) {
      return { version: 2, rooms: {}, history: [] };
    }
    const parsed = typeof raw === 'string' ? (JSON.parse(raw) as Partial<PersistedOnlineState>) : (raw as Partial<PersistedOnlineState>);
    return {
      version: 2,
      rooms: parsed.rooms && typeof parsed.rooms === 'object' ? parsed.rooms : {},
      history: Array.isArray(parsed.history) ? parsed.history : [],
    };
  } catch (err) {
    console.error('[CHIPORA Store] Failed to load remote state from Upstash Redis:', err);
    throw new Error(err instanceof Error ? `Redis load failed: ${err.message}` : 'Redis load failed.');
  }
}

export async function saveRemoteOnlineState(state: PersistedOnlineState): Promise<void> {
  const client = getRedisClient();
  if (!client) return;
  try {
    // 7 days TTL (604800 seconds) so inactive closed rooms eventually expire and free up memory
    await client.set(REMOTE_STATE_KEY, JSON.stringify(state), { ex: 604800 });
  } catch (err) {
    console.error('[CHIPORA Store] Failed to save remote state to Upstash Redis:', err);
    throw new Error(err instanceof Error ? `Redis save failed: ${err.message}` : 'Redis save failed.');
  }
}
