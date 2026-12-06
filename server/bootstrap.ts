import http from 'node:http';
import path from 'node:path';
import express, { NextFunction, Request, Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  ChipFlightBroadcast,
  OnlineCreateRoomPayload,
  SessionClosureReason,
  WsClientMessage,
  WsServerMessage,
} from '../src/types/poker';
import { OnlineHttpError, OnlineRoomManager, ServerOnlineRoom } from './onlineManager';

interface BoundSocketMeta {
  ws: WebSocket;
  roomId: string;
  playerId: string;
  msgTimestamps: number[];
}

function sendWs(ws: WebSocket, msg: WsServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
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

export async function startServer(): Promise<void> {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));

  const manager = new OnlineRoomManager();
  const socketsByRoom = new Map<string, Set<BoundSocketMeta>>();

  const addSocketToRoom = (meta: BoundSocketMeta) => {
    let set = socketsByRoom.get(meta.roomId);
    if (!set) {
      set = new Set();
      socketsByRoom.set(meta.roomId, set);
    }
    set.add(meta);
  };

  const removeSocketFromRoom = (meta: BoundSocketMeta): number => {
    const set = socketsByRoom.get(meta.roomId);
    if (!set) return 0;
    set.delete(meta);
    let remainingForPlayer = 0;
    for (const item of set) {
      if (item.playerId === meta.playerId && item.ws.readyState === WebSocket.OPEN) {
        remainingForPlayer += 1;
      }
    }
    if (set.size === 0) {
      socketsByRoom.delete(meta.roomId);
    }
    return remainingForPlayer;
  };

  const broadcastRoomState = (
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
  ) => {
    const set = socketsByRoom.get(room.roomId);
    if (!set) return;
    const serverNow = Date.now();
    for (const conn of set) {
      sendWs(conn.ws, {
        type: 'room:state',
        room: manager.toPublicView(room, conn.playerId),
        flights: extra?.flights,
        toast: extra?.toast,
        serverNow,
      });
    }
  };

  const broadcastRoomClosed = (
    roomId: string,
    payload: {
      summary: NonNullable<ReturnType<OnlineRoomManager['getCompletedSummaryForRoom']>>;
      closureReason: SessionClosureReason;
      unfinishedHandRefunded: boolean;
      refundedTotal: number;
    }
  ) => {
    const set = socketsByRoom.get(roomId);
    if (!set) return;
    for (const conn of set) {
      sendWs(conn.ws, {
        type: 'room:closed',
        roomId,
        summary: payload.summary,
        closureReason: payload.closureReason,
        unfinishedHandRefunded: payload.unfinishedHandRefunded,
        refundedTotal: payload.refundedTotal,
      });
    }
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'chipora', now: Date.now() });
  });

  const apiLimiter = createIpRateLimiter(120, 60_000);
  app.use('/api/online', apiLimiter);

  app.post('/api/online/rooms', (req, res) => {
    try {
      const { room, credentials } = manager.createRoom(req.body as OnlineCreateRoomPayload);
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

  app.get('/api/online/rooms/:roomId/invite', (req, res) => {
    try {
      const roomId = String(req.params.roomId ?? '');
      const token = String(req.query.token ?? '');
      const preview = manager.getInvitePreview(roomId, token);
      res.json({ preview });
    } catch (err) {
      if (err instanceof OnlineHttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(400).json({ error: 'Unable to validate invite link.' });
    }
  });

  const codeLookupLimiter = createIpRateLimiter(12, 60_000);
  const failedCodeAttempts = new Map<string, { count: number; lockedUntil: number; firstAt: number }>();

  const checkCodeLockout = (req: Request, res: Response): string | null => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const entry = failedCodeAttempts.get(ip);
    const now = Date.now();
    if (entry && entry.lockedUntil > now) {
      const waitSec = Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000));
      res.status(429).json({
        error: `Too many invalid room code attempts. Please wait ${waitSec}s before trying again.`,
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

  app.post('/api/online/code/join', codeLookupLimiter, (req, res) => {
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
      broadcastRoomState(room, {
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

  app.post('/api/online/rooms/:roomId/join', (req, res) => {
    try {
      const roomId = String(req.params.roomId ?? '');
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

      broadcastRoomState(room, {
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
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to join room.' });
    }
  });

  app.post('/api/online/rooms/:roomId/reconnect', (req, res) => {
    try {
      const roomId = String(req.params.roomId ?? '');
      const token = extractBearerToken(req) || String(req.body?.playerToken ?? '');
      const { room, playerId, reconnectedFromDisconnect } = manager.reconnectWithToken(
        roomId,
        token
      );
      if (reconnectedFromDisconnect) {
        const player = room.presences.find((p) => p.playerId === playerId);
        broadcastRoomState(room, {
          toast: player
            ? {
                level: 'info',
                title: 'Player reconnected',
                description: `${player.name} is back online.`,
                dedupeKey: `reconnected:${roomId}:${playerId}`,
              }
            : undefined,
        });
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

  const server = http.createServer(app);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', (ws: WebSocket) => {
    let bound: BoundSocketMeta | null = null;

    const authTimeout = setTimeout(() => {
      if (!bound && ws.readyState === WebSocket.OPEN) {
        sendWs(ws, { type: 'error', code: 'AUTH_TIMEOUT', message: 'Authentication timed out.' });
        ws.close(4001, 'Auth timeout');
      }
    }, 10_000);

    ws.on('message', (raw) => {
      let msg: WsClientMessage;
      try {
        msg = JSON.parse(String(raw)) as WsClientMessage;
      } catch {
        sendWs(ws, { type: 'error', code: 'BAD_JSON', message: 'Malformed JSON payload.' });
        return;
      }

      if (msg.type === 'auth') {
        try {
          const { room, playerId, reconnectedFromDisconnect } = manager.reconnectWithToken(
            String(msg.roomId ?? ''),
            String(msg.playerToken ?? '')
          );
          clearTimeout(authTimeout);
          if (bound) {
            removeSocketFromRoom(bound);
          }
          bound = {
            ws,
            roomId: room.roomId,
            playerId,
            msgTimestamps: [],
          };
          addSocketToRoom(bound);

          sendWs(ws, {
            type: 'auth:ok',
            room: manager.toPublicView(room, playerId),
            playerId,
            serverNow: Date.now(),
          });

          const pr = room.presences.find((p) => p.playerId === playerId);
          broadcastRoomState(room, {
            toast:
              reconnectedFromDisconnect && pr
                ? {
                    level: 'info',
                    title: 'Player reconnected',
                    description: `${pr.name} reconnected to the table.`,
                    dedupeKey: `ws-reconnect:${room.roomId}:${playerId}`,
                  }
                : undefined,
          });
        } catch (err) {
          const code = err instanceof OnlineHttpError && err.statusCode === 409 ? 'ROOM_CLOSED' : 'AUTH_FAILED';
          sendWs(ws, {
            type: 'error',
            code,
            message: err instanceof Error ? err.message : 'Authentication failed.',
          });
        }
        return;
      }

      if (!bound) {
        sendWs(ws, {
          type: 'error',
          code: 'UNAUTHORIZED',
          message: 'Authenticate before sending actions.',
        });
        return;
      }

      // Per-connection sliding rate limiter (50 messages per 5 seconds)
      const now = Date.now();
      bound.msgTimestamps = bound.msgTimestamps.filter((ts) => now - ts < 5000);
      if (bound.msgTimestamps.length >= 50) {
        sendWs(ws, {
          type: 'error',
          code: 'RATE_LIMIT',
          message: 'Rate limit exceeded. Slow down actions.',
        });
        return;
      }
      bound.msgTimestamps.push(now);

      if (msg.type === 'ping') {
        manager.touchHeartbeat(bound.roomId, bound.playerId);
        sendWs(ws, { type: 'pong', ts: msg.ts, serverNow: now });
        return;
      }

      if (msg.type === 'action') {
        try {
          manager.touchHeartbeat(bound.roomId, bound.playerId);
          const outcome = manager.handleAction(
            bound.roomId,
            bound.playerId,
            msg.actionId,
            msg.payload
          );

          sendWs(ws, { type: 'action:ack', actionId: msg.actionId, ok: true });
          if (outcome.duplicateIgnored) {
            return;
          }

          if (outcome.closedSummary && outcome.closedRefundInfo) {
            broadcastRoomClosed(bound.roomId, {
              summary: outcome.closedSummary,
              closureReason: outcome.closedRefundInfo.closureReason,
              unfinishedHandRefunded: outcome.closedRefundInfo.unfinishedHandRefunded,
              refundedTotal: outcome.closedRefundInfo.refundedTotal,
            });
          } else {
            broadcastRoomState(outcome.room, {
              flights: outcome.flights,
              toast: outcome.toast,
            });
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Action rejected.';
          sendWs(ws, {
            type: 'action:ack',
            actionId: msg.actionId,
            ok: false,
            error: message,
          });
        }
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (!bound) return;
      const remaining = removeSocketFromRoom(bound);
      if (remaining === 0) {
        const result = manager.markDisconnected(bound.roomId, bound.playerId);
        if (result) {
          broadcastRoomState(result.room, {
            toast: {
              level: 'warning',
              title: 'Opponent disconnected',
              description: `${result.presence.name} lost connection. Their seat and chips are preserved.`,
              dedupeKey: `disconnect:${result.room.roomId}:${result.presence.playerId}`,
            },
          });
        }
      }
    });
  });

  // Periodic sweep for stale heartbeats and 2-hour room-wide inactivity
  setInterval(() => {
    const sweep = manager.sweepRooms(Date.now());
    for (const item of sweep.stalePresenceRooms) {
      broadcastRoomState(item.room, {
        toast: {
          level: 'warning',
          title: 'Opponent disconnected',
          description: `${item.disconnectedNames.join(', ')} timed out. Seat and stack preserved.`,
        },
      });
    }
    for (const warn of sweep.warningRooms) {
      const set = socketsByRoom.get(warn.room.roomId);
      if (!set) continue;
      for (const conn of set) {
        sendWs(conn.ws, {
          type: 'room:inactivity-warning',
          roomId: warn.room.roomId,
          remainingMs: warn.remainingMs,
          hasActiveHand: warn.hasActiveHand,
          activePotTotal: warn.activePotTotal,
        });
      }
    }
    for (const closed of sweep.closedRooms) {
      broadcastRoomClosed(closed.room.roomId, {
        summary: closed.summary,
        closureReason: 'inactivity-2h',
        unfinishedHandRefunded: closed.unfinishedHandRefunded,
        refundedTotal: closed.refundedTotal,
      });
    }
  }, 15_000);

  await new Promise<void>((resolve) => {
    server.listen(port, '0.0.0.0', () => {
      console.log(`CHIPORA server running on http://0.0.0.0:${port} (ws: /ws)`);
      resolve();
    });
  });
}
