import fs from 'node:fs';
import path from 'node:path';
import type { CompletedGameSummary } from '../src/types/poker';

export interface PersistedOnlineState {
  version: number;
  rooms: Record<string, unknown>;
  history: CompletedGameSummary[];
}

const DATA_DIR = path.resolve(process.cwd(), '.chipora-data');
const STATE_FILE = path.join(DATA_DIR, 'online-state.json');

export function loadPersistedOnlineState(): PersistedOnlineState {
  try {
    if (!fs.existsSync(STATE_FILE)) {
      return { version: 1, rooms: {}, history: [] };
    }
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedOnlineState>;
    return {
      version: 1,
      rooms: parsed.rooms && typeof parsed.rooms === 'object' ? parsed.rooms : {},
      history: Array.isArray(parsed.history) ? parsed.history : [],
    };
  } catch (err) {
    console.error('[CHIPORA Store] Failed to read online state, starting fresh:', err);
    return { version: 1, rooms: {}, history: [] };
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
    console.error('[CHIPORA Store] Failed to persist online state:', err);
  }
}
