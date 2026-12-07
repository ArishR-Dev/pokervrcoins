import type { IncomingMessage, ServerResponse } from 'node:http';
import express from 'express';
import { attachOnlineApi } from '../server/onlineApp';
import { OnlineRoomManager } from '../server/onlineManager';
import {
  hasRemoteStateStore,
  loadRemoteOnlineState,
  saveRemoteOnlineState,
} from '../server/onlineStore';

const manager = new OnlineRoomManager();
const app = express();

let requestQueue: Promise<void> = Promise.resolve();

function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const result = requestQueue.then(fn, fn);
  requestQueue = result.then(
    () => undefined,
    () => undefined
  );
  return result;
}

attachOnlineApi(app, manager, {
  beforeRequest: async () => {
    if (!hasRemoteStateStore()) return;
    const remote = await loadRemoteOnlineState();
    if (remote) {
      manager.hydrateFromState(remote, false);
    }
  },
  afterMutation: async () => {
    if (!hasRemoteStateStore()) return;
    await saveRemoteOnlineState(manager.exportState());
  },
});

function normalizeVercelRequestUrl(req: IncomingMessage & { query?: Record<string, unknown> }): void {
  const rawUrl = req.url || '/api/health';
  const parsed = new URL(rawUrl, 'http://localhost');

  const queryRoute = req.query?.route;
  const routeFromParam = Array.isArray(queryRoute)
    ? queryRoute.join('/')
    : typeof queryRoute === 'string'
    ? queryRoute
    : parsed.searchParams.get('route');

  if (routeFromParam !== null && routeFromParam !== undefined) {
    parsed.searchParams.delete('route');
    const cleanRoute = String(routeFromParam).replace(/^\/+/, '');
    const qs = parsed.searchParams.toString();
    req.url = `/api/${cleanRoute}${qs ? `?${qs}` : ''}`;
    return;
  }

  if (!parsed.pathname.startsWith('/api')) {
    const qs = parsed.searchParams.toString();
    req.url = `/api${parsed.pathname.startsWith('/') ? '' : '/'}${parsed.pathname}${qs ? `?${qs}` : ''}`;
  }
}

export default async function handler(
  req: IncomingMessage & { query?: Record<string, unknown> },
  res: ServerResponse
): Promise<void> {
  normalizeVercelRequestUrl(req);
  await runSerialized(
    () =>
      new Promise<void>((resolve) => {
        res.once('finish', resolve);
        res.once('close', resolve);
        app(req as unknown as express.Request, res as unknown as express.Response);
      })
  );
}
