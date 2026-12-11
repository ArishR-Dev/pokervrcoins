import http from 'node:http';
import express, { Express, NextFunction, Request, Response } from 'express';
import {
  ChipFlightBroadcast,
  OnlineCreateRoomPayload,
  SessionClosureReason,
  WsClientMessage,
} from '../src/types/poker';
import { OnlineHttpError, OnlineRoomManager, ServerOnlineRoom } from './onlineManager';
import { getStoreModeLabel } from './onlineStore';

export interface OnlineApiOptions {
  beforeRequest?: () => Promise<void>;
  afterMutation?: () => Promise<void>;
  broadcastRoomState?: (
    room: ServerOnlineRoom,
    extra?: {
      flights?: ChipFlightBroadcast[];
      toast?: {
        level: 'success' | 'info' | 'warning' | 'error';
        title: string;
        description?: string;
        dedupeKey?: string;
      };
    }
  ) => void;
  broadcastRoomClosed?: (
    roomId: string,
    payload: {
      summary: NonNullable<ReturnType<OnlineRoomManager['getCompletedSummaryForRoom']>>;
      closureReason: SessionClosureReason;
      unfinishedHandRefunded: boolean;
      refundedTotal: number;
    }
  ) => void;
}

function extractBearerToken(req: Request): string {
  const auth = req.headers.authorization ?? '';
  if (auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

function createIpRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const recent = (hits.get(ip) ?? []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please slow down briefly.' });
      return;
    }
    recent.push(now);
    hits.set(ip, recent);
    if (hits.size > 1000) {
      for (const [k, list] of hits.entries()) {
        if (list.every((ts) => now - ts >= windowMs)) hits.delete(k);
      }
    }
    next();
  };
}

function normalizeOriginCandidate(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function isAllowedCorsOrigin(
  origin: string,
  req: Pick<http.IncomingMessage, 'headers'> & { protocol?: string }
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }

  // Same-origin against current deployment host
  const rawHost = req.headers.host;
  const host = Array.isArray(rawHost) ? rawHost[0] : rawHost;
  if (host) {
    const rawProto = req.headers['x-forwarded-proto'];
    const protoHeader = String((Array.isArray(rawProto) ? rawProto[0] : rawProto) ?? req.protocol ?? 'http')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const expectedSameOrigin = `${protoHeader}://${host}`;
    if (origin === expectedSameOrigin || origin === `https://${host}` || origin === `http://${host}`) {
      return true;
    }
  }

  // Explicit environment allowlist (APP_URL and comma-separated ALLOWED_ORIGINS)
  const configuredOrigins = [
    normalizeOriginCandidate(process.env.APP_URL),
    ...(process.env.ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((entry) => normalizeOriginCandidate(entry)),
  ].filter((v): v is string => Boolean(v));

  if (configuredOrigins.includes(parsed.origin)) {
    return true;
  }

  const hostname = parsed.hostname.toLowerCase();

  // Local development origins
  if (
    parsed.protocol === 'http:' &&
    (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]')
  ) {
    return true;
  }

  return false;
}

export function attachOnlineApi(
  app: Express,
  manager: OnlineRoomManager,
  options: OnlineApiOptions = {}
): void {
  const { beforeRequest, afterMutation, broadcastRoomState, broadcastRoomClosed } = options;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));

  // Origin-checked CORS for /api routes (no wildcard '*' on authenticated endpoints)
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (typeof origin === 'string' && origin.length > 0) {
      res.setHeader('Vary', 'Origin');
      if (isAllowedCorsOrigin(origin, req)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        res.setHeader('Access-Control-Max-Age', '86400');
      } else if (req.method === 'OPTIONS') {
        res.status(403).json({ error: 'CORS origin not allowed.' });
        return;
      }
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'chipora',
      storeMode: getStoreModeLabel(),
      now: Date.now(),
    });
  });

  const apiLimiter = createIpRateLimiter(120, 60_000);
  app.use('/api/online', apiLimiter);

  // Hydrate remote state (e.g. serverless KV/Upstash) before handling /api/online requests
  app.use('/api/online', async (_req, res, next) => {
    if (!beforeRequest) {
      next();
      return;
    }
    try {
      await beforeRequest();
      next();
    } catch (err) {
      console.error('[CHIPORA API] Failed pre-request hydration:', err);
      res.status(503).json({ error: 'Online table storage temporarily unavailable.' });
    }
  });

  const createRoomLimiter = createIpRateLimiter(15, 5 * 60_000);
  const codeLookupLimiter = createIpRateLimiter(12, 60_000);
  const failedCodeAttempts = new Map<string, { count: number; lockedUntil: number; firstAt: number }>();

  const checkCodeLockout = (req: Request, res: Response): string | null => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const entry = failedCodeAttempts.get(ip);
    const now = Date.now();
    if (entry && entry.lockedUntil > now) {
      const waitSec = Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000));
      res.status(429).json({
        error: `Too many invalid room code or invite attempts. Please wait ${waitSec}s before trying again.`,
      });
      return null;
    }
    if (entry && now - entry.firstAt > 5 * 60_000) {
      failedCodeAttempts.delete(ip);
    }
    if (failedCodeAttempts.size > 1000) {
      for (const [k, v] of failedCodeAttempts.entries()) {
        if (now - v.firstAt > 5 * 60_000 && v.lockedUntil <= now) {
          failedCodeAttempts.delete(k);
        }
      }
    }
    return ip;
  };

  const recordCodeFailure = (ip: string) => {
    const now = Date.now();
    const cur = failedCodeAttempts.get(ip);
    if (!cur || now - cur.firstAt > 5 * 60_000) {
      failedCodeAttempts.set(ip, { count: 1, lockedUntil: 0, firstAt: now });
      return;
    }
    const nextCount = cur.count + 1;
    failedCodeAttempts.set(ip, {
      count: nextCount,
      lockedUntil: nextCount >= 8 ? now + 60_000 : 0,
      firstAt: cur.firstAt,
    });
  };

  app.post('/api/online/rooms', createRoomLimiter, async (req, res) => {
    try {
      const { room, credentials } = manager.createRoom(req.body as OnlineCreateRoomPayload);
      if (afterMutation) await afterMutation();
      res.status(201).json({
        room: manager.toPublicView(room, credentials.playerId),
        credentials,
      });
    } catch (err) {
      if (err instanceof OnlineHttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create room.' });
    }
  });

  app.get('/api/online/rooms/:roomId/invite', codeLookupLimiter, async (req, res) => {
    const ip = checkCodeLockout(req, res);
    if (!ip) return;
    try {
      const roomId = String(req.params.roomId ?? '').trim();
      const token = String(req.query.token ?? '').trim();
      if (!roomId || !token || roomId.toLowerCase() === 'https' || roomId.toLowerCase() === 'http') {
        recordCodeFailure(ip);
        res.status(400).json({ error: 'Invalid invite link or room identifier.' });
        return;
      }
      const preview = manager.getInvitePreview(roomId, token);
      failedCodeAttempts.delete(ip);
      res.json({ preview });
    } catch (err) {
      if (err instanceof OnlineHttpError) {
        if (err.statusCode === 400 || err.statusCode === 403 || err.statusCode === 404) {
          recordCodeFailure(ip);
        }
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(400).json({ error: 'Unable to validate invite link.' });
    }
  });

  app.post('/api/online/code/verify', codeLookupLimiter, (req, res) => {
    const ip = checkCodeLockout(req, res);
    if (!ip) return;
    try {
      const roomCode = String(req.body?.roomCode ?? '');
      const preview = manager.verifyRoomCode(roomCode);
      failedCodeAttempts.delete(ip);
      res.json({ preview });
    } catch (err) {
      if (err instanceof OnlineHttpError) {
        if (err.statusCode === 400 || err.statusCode === 403 || err.statusCode === 404) {
          recordCodeFailure(ip);
        }
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(400).json({ error: 'Unable to verify room code.' });
    }
  });

  app.post('/api/online/code/join', codeLookupLimiter, async (req, res) => {
    const ip = checkCodeLockout(req, res);
    if (!ip) return;
    try {
      const {
        roomCode,
        playerName,
        avatarColor,
        preferredSeatIndex,
        existingPlayerTokens,
        clientAttemptId,
      } = req.body ?? {};
      const { room, credentials } = manager.joinRoomByCode({
        roomCode: String(roomCode ?? ''),
        playerName: String(playerName ?? ''),
        avatarColor: typeof avatarColor === 'string' ? avatarColor : undefined,
        preferredSeatIndex:
          preferredSeatIndex !== undefined ? Number(preferredSeatIndex) : undefined,
        existingPlayerTokens: Array.isArray(existingPlayerTokens)
          ? existingPlayerTokens.map((t: unknown) => String(t ?? ''))
          : undefined,
        clientAttemptId: typeof clientAttemptId === 'string' ? clientAttemptId : undefined,
      });

      failedCodeAttempts.delete(ip);
      if (afterMutation) await afterMutation();

      broadcastRoomState?.(room, {
        toast: {
          level: 'info',
          title: 'Player joined table',
          description: `${credentials.playerName} took Seat ${
            (room.presences.find((p) => p.playerId === credentials.playerId)?.seatIndex ?? 0) + 1
          }.`,
          dedupeKey: `joined:${room.roomId}:${credentials.playerId}`,
        },
      });

      res.status(201).json({
        room: manager.toPublicView(room, credentials.playerId),
        credentials,
      });
    } catch (err) {
      if (err instanceof OnlineHttpError) {
        if (err.statusCode === 400 || err.statusCode === 403 || err.statusCode === 404) {
          recordCodeFailure(ip);
        }
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to join room.' });
    }
  });

  app.post('/api/online/rooms/:roomId/join', codeLookupLimiter, async (req, res) => {
    const ip = checkCodeLockout(req, res);
    if (!ip) return;
    try {
      const roomId = String(req.params.roomId ?? '').trim();
      const {
        inviteToken,
        playerName,
        avatarColor,
        preferredSeatIndex,
        existingPlayerTokens,
        clientAttemptId,
      } = req.body ?? {};
      const { room, credentials } = manager.joinRoom({
        roomId,
        inviteToken: String(inviteToken ?? ''),
        playerName: String(playerName ?? ''),
        avatarColor: typeof avatarColor === 'string' ? avatarColor : undefined,
        preferredSeatIndex:
          preferredSeatIndex !== undefined ? Number(preferredSeatIndex) : undefined,
        existingPlayerTokens: Array.isArray(existingPlayerTokens)
          ? existingPlayerTokens.map((t: unknown) => String(t ?? ''))
          : undefined,
        clientAttemptId: typeof clientAttemptId === 'string' ? clientAttemptId : undefined,
      });

      failedCodeAttempts.delete(ip);
      if (afterMutation) await afterMutation();

      broadcastRoomState?.(room, {
        toast: {
          level: 'info',
          title: 'Player joined table',
          description: `${credentials.playerName} took Seat ${
            (room.presences.find((p) => p.playerId === credentials.playerId)?.seatIndex ?? 0) + 1
          }.`,
          dedupeKey: `joined:${room.roomId}:${credentials.playerId}`,
        },
      });

      res.status(201).json({
        room: manager.toPublicView(room, credentials.playerId),
        credentials,
      });
    } catch (err) {
      if (err instanceof OnlineHttpError) {
        if (err.statusCode === 400 || err.statusCode === 403 || err.statusCode === 404) {
          recordCodeFailure(ip);
        }
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to join room.' });
    }
  });

  app.post('/api/online/rooms/:roomId/reconnect', async (req, res) => {
    try {
      const roomId = String(req.params.roomId ?? '').trim();
      const token = extractBearerToken(req) || String(req.body?.playerToken ?? '');
      const { room, playerId, reconnectedFromDisconnect } = manager.reconnectWithToken(
        roomId,
        token
      );
      if (reconnectedFromDisconnect) {
        if (afterMutation) await afterMutation();
        broadcastRoomState?.(room);
      }
      res.json({
        room: manager.toPublicView(room, playerId),
        playerId,
      });
    } catch (err) {
      if (err instanceof OnlineHttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(401).json({ error: 'Unable to reconnect to online room.' });
    }
  });

  const handleSyncRequest = async (req: Request, res: Response) => {
    try {
      const roomId = String(req.params.roomId ?? '').trim();
      const token = extractBearerToken(req);
      if (!token) {
        res.status(401).json({ error: 'Missing player session token.' });
        return;
      }
      const { playerId: authPlayerId } = manager.authenticatePlayer(roomId, token);
      const prevRoom = manager.getRoom(roomId);
      const prevPresenceConnected = prevRoom?.presences.find(
        (p) => p.playerId === authPlayerId
      )?.connected;
      const sync = manager.syncRoomView(roomId, token);
      const curConnected = sync.room.presences.find((p) => p.playerId === sync.playerId)?.connected;
      if (afterMutation && (sync.room.status === 'closed' || prevPresenceConnected !== curConnected)) {
        await afterMutation();
      }
      res.json({
        room: manager.toPublicView(sync.room, sync.playerId),
        playerId: sync.playerId,
        closedSummary: sync.closedSummary,
        inactivityRemainingMs: sync.inactivityRemainingMs,
        hasActiveHand: sync.hasActiveHand,
        activePotTotal: sync.activePotTotal,
        serverNow: sync.serverNow,
      });
    } catch (err) {
      if (err instanceof OnlineHttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(401).json({ error: 'Unable to synchronize online room.' });
    }
  };

  app.get('/api/online/rooms/:roomId', handleSyncRequest);
  app.get('/api/online/rooms/:roomId/sync', handleSyncRequest);

  app.post('/api/online/rooms/:roomId/action', async (req, res) => {
    try {
      const roomId = String(req.params.roomId ?? '').trim();
      const token = extractBearerToken(req);
      if (!token) {
        res.status(401).json({ error: 'Missing player session token.' });
        return;
      }
      const { playerId } = manager.authenticatePlayer(roomId, token);
      const actionId = String(req.body?.actionId ?? '').trim();
      const payload = req.body?.payload as Extract<WsClientMessage, { type: 'action' }>['payload'];
      if (!actionId || !payload || typeof payload !== 'object' || typeof payload.kind !== 'string') {
        res.status(400).json({ error: 'Invalid online action payload.' });
        return;
      }

      manager.touchHeartbeat(roomId, playerId);
      const outcome = manager.handleAction(roomId, playerId, actionId, payload);

      if (!outcome.duplicateIgnored && afterMutation) {
        await afterMutation();
      }

      if (!outcome.duplicateIgnored) {
        if (outcome.closedSummary && outcome.closedRefundInfo) {
          broadcastRoomClosed?.(roomId, {
            summary: outcome.closedSummary,
            closureReason: outcome.closedRefundInfo.closureReason,
            unfinishedHandRefunded: outcome.closedRefundInfo.unfinishedHandRefunded,
            refundedTotal: outcome.closedRefundInfo.refundedTotal,
          });
        } else {
          broadcastRoomState?.(outcome.room, {
            flights: outcome.flights,
            toast: outcome.toast,
          });
        }
      }

      res.json({
        ok: true,
        duplicateIgnored: Boolean(outcome.duplicateIgnored),
        room: manager.toPublicView(outcome.room, playerId),
        flights: outcome.flights,
        toast: outcome.toast,
        closedSummary: outcome.closedSummary ?? null,
        closedRefundInfo: outcome.closedRefundInfo ?? null,
        serverNow: Date.now(),
      });
    } catch (err) {
      if (err instanceof OnlineHttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(400).json({ error: err instanceof Error ? err.message : 'Action rejected.' });
    }
  });

  app.post('/api/online/history/lookup', (req, res) => {
    try {
      const queries = Array.isArray(req.body?.queries) ? req.body.queries : [];
      const authorizedRoomIds: string[] = [];
      for (const q of queries.slice(0, 50)) {
        if (!q || typeof q.roomId !== 'string' || typeof q.playerToken !== 'string') continue;
        try {
          manager.authenticatePlayer(q.roomId, q.playerToken);
          authorizedRoomIds.push(q.roomId);
        } catch {
          // Skip invalid or unauthorized room queries
        }
      }
      const summaries = manager.getHistoryForRooms(authorizedRoomIds);
      res.json({ summaries });
    } catch {
      res.status(400).json({ error: 'Unable to load online history.' });
    }
  });

  // Ensure unmatched /api routes always return JSON 404 (never fall through to SPA HTML)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });
}
