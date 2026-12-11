import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  ChipFlightBroadcast,
  SessionClosureReason,
  WsClientMessage,
  WsServerMessage,
} from '../src/types/poker';
import { attachOnlineApi, isAllowedCorsOrigin } from './onlineApp';
import { OnlineHttpError, OnlineRoomManager, ServerOnlineRoom } from './onlineManager';
import {
  checkRedisHealth,
  hasRemoteStateStore,
  loadRemoteOnlineState,
  saveRemoteOnlineState,
} from './onlineStore';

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

export async function startServer(): Promise<void> {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const distDir = path.resolve(process.cwd(), 'dist');
  const hasDistBuild = fs.existsSync(path.join(distDir, 'index.html'));
  const isDevCommand = process.env.npm_lifecycle_event === 'dev';
  const isProd =
    process.env.NODE_ENV === 'production' ||
    process.env.npm_lifecycle_event === 'start' ||
    Boolean(process.env.RENDER) ||
    Boolean(process.env.RAILWAY_ENVIRONMENT) ||
    Boolean(process.env.FLY_APP_NAME) ||
    (!isDevCommand && hasDistBuild && process.env.DISABLE_HMR !== 'true');

  const manager = new OnlineRoomManager();

  // Start optional Upstash Redis hydration asynchronously so the HTTP server binds $PORT immediately
  let remoteHydrated = !hasRemoteStateStore();
  const remoteHydrationPromise: Promise<void> = hasRemoteStateStore()
    ? (async () => {
        const health = await checkRedisHealth();
        if (!health.ok) {
          console.error(`[CHIPORA Server] WARNING: Upstash Redis health check failed (${health.message}). Continuing with local persistence.`);
          return;
        }
        console.log(`[CHIPORA Server] ✓ ${health.message}`);
        const remoteState = await loadRemoteOnlineState().catch((err) => {
          console.error('[CHIPORA Server] WARNING: Failed to load online rooms from Upstash Redis on startup:', err);
          return null;
        });
        if (remoteState) {
          manager.hydrateFromState(remoteState, true);
          console.log(`[CHIPORA Server] Loaded ${Object.keys(remoteState.rooms).length} active online room(s) from Upstash Redis.`);
        }
      })().finally(() => {
        remoteHydrated = true;
      })
    : Promise.resolve();

  if (!hasRemoteStateStore()) {
    console.warn('[CHIPORA Server] WARNING: UPSTASH_REDIS_REST_URL/TOKEN not set. Running with local storage.');
  }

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

  attachOnlineApi(app, manager, {
    beforeRequest: async () => {
      if (!remoteHydrated) {
        await remoteHydrationPromise;
      }
    },
    afterMutation: hasRemoteStateStore()
      ? async () => {
          await saveRemoteOnlineState(manager.exportState()).catch((err) => {
            console.error('[CHIPORA Server] Failed to sync room mutation to Upstash Redis:', err);
          });
        }
      : undefined,
    broadcastRoomState,
    broadcastRoomClosed,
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
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
  wss.on('error', (err) => {
    console.error('[CHIPORA WS] WebSocketServer error:', err.message);
  });

  server.on('upgrade', (request, socket, head) => {
    socket.on('error', () => {
      // Ignore abrupt client socket resets during upgrade
    });
    let pathname = '/';
    try {
      pathname = new URL(request.url || '/', 'http://localhost').pathname;
    } catch {
      socket.destroy();
      return;
    }

    if (pathname === '/ws') {
      const origin = request.headers.origin;
      if (typeof origin === 'string' && origin.length > 0 && !isAllowedCorsOrigin(origin, request)) {
        socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
      return;
    }

    if (isProd) {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
    }
  });

  wss.on('connection', (ws: WebSocket) => {
    let bound: BoundSocketMeta | null = null;

    ws.on('error', (err) => {
      console.warn('[CHIPORA WS] Client socket error:', err.message);
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        try {
          ws.terminate();
        } catch {
          // ignore
        }
      }
    });

    const authTimeout = setTimeout(() => {
      if (!bound && ws.readyState === WebSocket.OPEN) {
        sendWs(ws, { type: 'error', code: 'AUTH_TIMEOUT', message: 'Authentication timed out.' });
        ws.close(4001, 'Auth timeout');
      }
    }, 10_000);

    ws.on('message', async (raw) => {
      let msg: WsClientMessage;
      try {
        msg = JSON.parse(String(raw)) as WsClientMessage;
      } catch {
        sendWs(ws, { type: 'error', code: 'BAD_JSON', message: 'Malformed JSON payload.' });
        return;
      }

      if (!remoteHydrated) {
        await remoteHydrationPromise;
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
          broadcastRoomState(room);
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
  const sweepTimer = setInterval(() => {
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

  await new Promise<void>((resolve, reject) => {
    server.once('error', (err) => {
      clearInterval(sweepTimer);
      reject(err);
    });
    server.listen(port, '0.0.0.0', () => {
      console.log(
        `CHIPORA server running on http://0.0.0.0:${port} (mode: ${isProd ? 'production' : 'development'}, ws: /ws)`
      );
      resolve();
    });
  });

  const shutdown = () => {
    clearInterval(sweepTimer);
    wss.close();
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}
