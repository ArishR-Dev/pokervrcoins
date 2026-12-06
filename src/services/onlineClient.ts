import {
  ChipFlightBroadcast,
  CompletedGameSummary,
  OnlineCreateRoomPayload,
  OnlineInvitePreview,
  OnlinePlayerCredentials,
  OnlineRoomPublicView,
  SessionClosureReason,
  WsClientMessage,
  WsServerMessage,
} from '../types/poker';
import { generateId } from '../utils/format';

export type OnlineActionPayload = Extract<WsClientMessage, { type: 'action' }>['payload'];

export type SocketConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'closed';

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status}).`);
  }
  return data as T;
}

export async function apiCreateOnlineRoom(payload: OnlineCreateRoomPayload): Promise<{
  room: OnlineRoomPublicView;
  credentials: OnlinePlayerCredentials;
}> {
  const res = await fetch('/api/online/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function apiGetInvitePreview(
  roomId: string,
  token: string
): Promise<{ preview: OnlineInvitePreview }> {
  const qs = new URLSearchParams({ token });
  const res = await fetch(`/api/online/rooms/${encodeURIComponent(roomId)}/invite?${qs.toString()}`);
  return parseJsonOrThrow(res);
}

export async function apiJoinOnlineRoom(
  roomId: string,
  params: {
    inviteToken: string;
    playerName: string;
    avatarColor?: string;
    preferredSeatIndex?: number;
    existingPlayerTokens?: string[];
    clientAttemptId?: string;
  }
): Promise<{
  room: OnlineRoomPublicView;
  credentials: OnlinePlayerCredentials;
}> {
  const res = await fetch(`/api/online/rooms/${encodeURIComponent(roomId)}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return parseJsonOrThrow(res);
}

export async function apiVerifyRoomCode(roomCode: string): Promise<{ preview: OnlineInvitePreview }> {
  const res = await fetch('/api/online/code/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ roomCode }),
  });
  return parseJsonOrThrow(res);
}

export async function apiJoinOnlineRoomByCode(params: {
  roomCode: string;
  playerName: string;
  avatarColor?: string;
  preferredSeatIndex?: number;
  existingPlayerTokens?: string[];
  clientAttemptId?: string;
}): Promise<{
  room: OnlineRoomPublicView;
  credentials: OnlinePlayerCredentials;
}> {
  const res = await fetch('/api/online/code/join', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return parseJsonOrThrow(res);
}

export async function apiReconnectOnlineRoom(
  roomId: string,
  playerToken: string
): Promise<{
  room: OnlineRoomPublicView;
  playerId: string;
}> {
  const res = await fetch(`/api/online/rooms/${encodeURIComponent(roomId)}/reconnect`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${playerToken}`,
    },
    body: JSON.stringify({}),
  });
  return parseJsonOrThrow(res);
}

export async function apiLookupOnlineHistory(
  creds: OnlinePlayerCredentials[]
): Promise<{ summaries: CompletedGameSummary[] }> {
  if (creds.length === 0) return { summaries: [] };
  const res = await fetch('/api/online/history/lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      queries: creds.map((c) => ({ roomId: c.roomId, playerToken: c.playerToken })),
    }),
  });
  return parseJsonOrThrow(res);
}

function splitCombinedInviteCode(code: string): { roomId: string; inviteToken: string } | null {
  const clean = code.trim().replace(/^\/+|\/+$/g, '');
  if (!clean) return null;
  const dashIdx = clean.indexOf('-');
  if (dashIdx > 0 && dashIdx < clean.length - 1) {
    return {
      roomId: clean.slice(0, dashIdx).trim(),
      inviteToken: clean.slice(dashIdx + 1).trim(),
    };
  }
  const colonIdx = clean.indexOf(':');
  if (colonIdx > 0 && colonIdx < clean.length - 1) {
    return {
      roomId: clean.slice(0, colonIdx).trim(),
      inviteToken: clean.slice(colonIdx + 1).trim(),
    };
  }
  return null;
}

export function buildInviteUrl(roomId: string, inviteToken: string): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/j/${encodeURIComponent(roomId)}-${encodeURIComponent(inviteToken)}`;
}

export function extractInviteFromLocation(): { roomId: string; inviteToken: string } | null {
  if (typeof window === 'undefined') return null;
  return parseInviteInput(window.location.href);
}

export function clearInviteUrlFromAddressBar(): void {
  if (typeof window === 'undefined') return;
  if (window.location.search || window.location.pathname.startsWith('/j/')) {
    window.history.replaceState({}, '', '/');
  }
}

export function parseInviteInput(raw: string): { roomId: string; inviteToken: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    const url = trimmed.startsWith('/')
      ? new URL(trimmed, 'https://chipora.local')
      : new URL(trimmed);

    const pathMatch = url.pathname.match(/^\/j\/([^/?#]+)\/?$/i);
    if (pathMatch) {
      const decoded = decodeURIComponent(pathMatch[1]);
      const parsed = splitCombinedInviteCode(decoded);
      if (parsed) return parsed;
    }

    const shortParam = url.searchParams.get('j') ?? '';
    if (shortParam) {
      const parsed = splitCombinedInviteCode(shortParam);
      if (parsed) return parsed;
    }

    const roomId = url.searchParams.get('room') ?? '';
    const token = url.searchParams.get('token') ?? '';
    if (roomId && token) {
      return { roomId: roomId.trim(), inviteToken: token.trim() };
    }
  } catch {
    // Allow raw codes, query fragments, or roomId:token
  }

  const params = new URLSearchParams(trimmed.replace(/^[?#]/, ''));
  const jParam = params.get('j');
  if (jParam) {
    const parsed = splitCombinedInviteCode(jParam);
    if (parsed) return parsed;
  }
  const r = params.get('room');
  const t = params.get('token');
  if (r && t) return { roomId: r.trim(), inviteToken: t.trim() };

  const combined = splitCombinedInviteCode(trimmed);
  if (combined && !/\s/.test(trimmed) && !trimmed.includes('://')) {
    return combined;
  }

  const parts = trimmed.split(/[\s:|,/]+/).filter(Boolean);
  if (parts.length === 2) {
    return { roomId: parts[0], inviteToken: parts[1] };
  }
  return null;
}

export interface OnlineSocketHandlers {
  onStatusChange: (status: SocketConnectionStatus) => void;
  onAuthOk: (room: OnlineRoomPublicView, playerId: string) => void;
  onRoomState: (
    room: OnlineRoomPublicView,
    flights?: ChipFlightBroadcast[],
    toast?: {
      level: 'success' | 'info' | 'warning' | 'error';
      title: string;
      description?: string;
      dedupeKey?: string;
    }
  ) => void;
  onInactivityWarning: (data: {
    roomId: string;
    remainingMs: number;
    hasActiveHand: boolean;
    activePotTotal: number;
  }) => void;
  onRoomClosed: (data: {
    roomId: string;
    summary: CompletedGameSummary;
    closureReason: SessionClosureReason;
    unfinishedHandRefunded: boolean;
    refundedTotal: number;
  }) => void;
  onError: (code: string, message: string) => void;
}

export class OnlineRoomSocket {
  private ws: WebSocket | null = null;
  private roomId = '';
  private playerToken = '';
  private handlers: OnlineSocketHandlers;
  private manuallyClosed = false;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private pendingAcks = new Map<
    string,
    {
      resolve: () => void;
      reject: (err: Error) => void;
      timer: number;
    }
  >();

  constructor(handlers: OnlineSocketHandlers) {
    this.handlers = handlers;
  }

  public connect(roomId: string, playerToken: string): void {
    this.disconnect();
    this.manuallyClosed = false;
    this.roomId = roomId;
    this.playerToken = playerToken;
    this.reconnectAttempts = 0;
    this.openSocket();
  }

  public disconnect(): void {
    this.manuallyClosed = true;
    this.clearTimers();
    for (const [, pending] of this.pendingAcks.entries()) {
      window.clearTimeout(pending.timer);
      pending.reject(new Error('Disconnected from table.'));
    }
    this.pendingAcks.clear();
    if (this.ws) {
      try {
        this.ws.close(1000, 'Client disconnect');
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.handlers.onStatusChange('disconnected');
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private openSocket(): void {
    if (this.manuallyClosed || !this.roomId || !this.playerToken) return;
    this.handlers.onStatusChange(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting');

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    this.ws = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'auth',
          roomId: this.roomId,
          playerToken: this.playerToken,
        } satisfies WsClientMessage)
      );
      this.heartbeatTimer = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping', ts: Date.now() } satisfies WsClientMessage));
        }
      }, 15_000);
    };

    ws.onmessage = (event) => {
      let msg: WsServerMessage;
      try {
        msg = JSON.parse(String(event.data)) as WsServerMessage;
      } catch {
        return;
      }

      if (msg.type === 'auth:ok') {
        this.reconnectAttempts = 0;
        this.handlers.onStatusChange('connected');
        this.handlers.onAuthOk(msg.room, msg.playerId);
        return;
      }

      if (msg.type === 'room:state') {
        this.handlers.onRoomState(msg.room, msg.flights, msg.toast);
        return;
      }

      if (msg.type === 'action:ack') {
        const pending = this.pendingAcks.get(msg.actionId);
        if (pending) {
          window.clearTimeout(pending.timer);
          this.pendingAcks.delete(msg.actionId);
          if (msg.ok) {
            pending.resolve();
          } else {
            pending.reject(new Error(msg.error || 'Action rejected by server.'));
          }
        }
        return;
      }

      if (msg.type === 'room:inactivity-warning') {
        this.handlers.onInactivityWarning(msg);
        return;
      }

      if (msg.type === 'room:closed') {
        this.manuallyClosed = true;
        this.clearTimers();
        this.handlers.onStatusChange('closed');
        this.handlers.onRoomClosed(msg);
        return;
      }

      if (msg.type === 'error') {
        if (msg.code === 'ROOM_CLOSED' || msg.code === 'AUTH_FAILED') {
          this.manuallyClosed = true;
        }
        this.handlers.onError(msg.code, msg.message);
      }
    };

    ws.onclose = () => {
      if (this.heartbeatTimer !== null) {
        window.clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
      if (this.ws === ws) {
        this.ws = null;
      }
      for (const [id, pending] of this.pendingAcks.entries()) {
        window.clearTimeout(pending.timer);
        pending.reject(new Error('Connection interrupted. Please retry once reconnected.'));
        this.pendingAcks.delete(id);
      }
      if (this.manuallyClosed) return;

      this.handlers.onStatusChange('reconnecting');
      const delays = [800, 1500, 3000, 5000];
      const delay = delays[Math.min(delays.length - 1, this.reconnectAttempts)];
      this.reconnectAttempts += 1;
      this.reconnectTimer = window.setTimeout(() => {
        this.openSocket();
      }, delay);
    };
  }

  public sendAction(payload: OnlineActionPayload): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('Offline — waiting for reconnection before sending action.'));
        return;
      }
      const actionId = generateId('actid');
      const timer = window.setTimeout(() => {
        if (this.pendingAcks.has(actionId)) {
          this.pendingAcks.delete(actionId);
          reject(new Error('Server did not acknowledge action in time.'));
        }
      }, 10_000);

      this.pendingAcks.set(actionId, { resolve, reject, timer });
      this.ws.send(
        JSON.stringify({
          type: 'action',
          actionId,
          payload,
        } satisfies WsClientMessage)
      );
    });
  }
}
