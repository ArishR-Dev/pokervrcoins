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

function normalizeBaseHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function normalizeBaseWsUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') return '';
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

const CONFIGURED_API_BASE = normalizeBaseHttpUrl(import.meta.env?.VITE_ONLINE_API_URL);
const CONFIGURED_WS_BASE = normalizeBaseWsUrl(import.meta.env?.VITE_ONLINE_WS_URL);

export function buildApiUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const base = CONFIGURED_API_BASE || (typeof window !== 'undefined' ? window.location.origin : '');
  return base ? `${base.replace(/\/+$/, '')}${cleanPath}` : cleanPath;
}

export function buildWebSocketUrl(): string {
  if (CONFIGURED_WS_BASE) {
    return CONFIGURED_WS_BASE.endsWith('/ws') ? CONFIGURED_WS_BASE : `${CONFIGURED_WS_BASE}/ws`;
  }
  if (CONFIGURED_API_BASE) {
    const parsed = new URL(CONFIGURED_API_BASE);
    const proto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${parsed.host}/ws`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const rawText = await res.text().catch(() => '');
  let data: Record<string, unknown> = {};
  if (rawText) {
    try {
      data = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      data = {};
    }
  }
  if (!res.ok) {
    if (typeof data.error === 'string' && data.error.trim().length > 0) {
      throw new Error(data.error);
    }
    if (res.status === 404) {
      throw new Error(
        'Online Table API endpoint not found (404). Verify backend /api deployment or set VITE_ONLINE_API_URL.'
      );
    }
    throw new Error(`Request failed (${res.status}).`);
  }
  return data as T;
}

export function isValidRoomIdTokenPair(roomId: string, inviteToken: string): boolean {
  const cleanRoom = roomId.trim();
  const cleanToken = inviteToken.trim();
  if (!cleanRoom || !cleanToken) return false;
  const lowerRoom = cleanRoom.toLowerCase();
  if (lowerRoom === 'http' || lowerRoom === 'https' || lowerRoom === 'api') return false;
  if (!/^[A-Za-z0-9_-]{4,24}$/.test(cleanRoom)) return false;
  if (!/^[A-Za-z0-9_-]{4,128}$/.test(cleanToken)) return false;
  return true;
}

export async function apiCreateOnlineRoom(payload: OnlineCreateRoomPayload): Promise<{
  room: OnlineRoomPublicView;
  credentials: OnlinePlayerCredentials;
}> {
  let res: Response;
  try {
    res = await fetch(buildApiUrl('/api/online/rooms'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    throw new Error(
      err instanceof Error
        ? `Network connection error (${err.message}). Check your server connection or VITE_ONLINE_API_URL.`
        : 'Network connection failed. Server may be offline.'
    );
  }
  return parseJsonOrThrow(res);
}

export async function apiGetInvitePreview(
  roomId: string,
  token: string
): Promise<{ preview: OnlineInvitePreview }> {
  if (!isValidRoomIdTokenPair(roomId, token)) {
    throw new Error('Invalid invite link or room identifier.');
  }
  const qs = new URLSearchParams({ token: token.trim() });
  const res = await fetch(
    buildApiUrl(`/api/online/rooms/${encodeURIComponent(roomId.trim())}/invite?${qs.toString()}`)
  );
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
  if (!isValidRoomIdTokenPair(roomId, params.inviteToken)) {
    throw new Error('Invalid invite link or room identifier.');
  }
  const res = await fetch(
    buildApiUrl(`/api/online/rooms/${encodeURIComponent(roomId.trim())}/join`),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    }
  );
  return parseJsonOrThrow(res);
}

export async function apiVerifyRoomCode(roomCode: string): Promise<{ preview: OnlineInvitePreview }> {
  const res = await fetch(buildApiUrl('/api/online/code/verify'), {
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
  const res = await fetch(buildApiUrl('/api/online/code/join'), {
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
  const res = await fetch(
    buildApiUrl(`/api/online/rooms/${encodeURIComponent(roomId.trim())}/reconnect`),
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${playerToken}`,
      },
      body: JSON.stringify({}),
    }
  );
  return parseJsonOrThrow(res);
}

interface HttpSyncResponse {
  room: OnlineRoomPublicView;
  playerId: string;
  closedSummary: CompletedGameSummary | null;
  inactivityRemainingMs: number | null;
  hasActiveHand: boolean;
  activePotTotal: number;
  serverNow: number;
}

interface HttpActionResponse {
  ok: boolean;
  duplicateIgnored?: boolean;
  room: OnlineRoomPublicView;
  flights?: ChipFlightBroadcast[];
  toast?: {
    level: 'success' | 'info' | 'warning' | 'error';
    title: string;
    description?: string;
    dedupeKey?: string;
  };
  closedSummary?: CompletedGameSummary | null;
  closedRefundInfo?: {
    closureReason: SessionClosureReason;
    unfinishedHandRefunded: boolean;
    refundedTotal: number;
  } | null;
  serverNow: number;
}

async function apiSyncOnlineRoom(roomId: string, playerToken: string): Promise<HttpSyncResponse> {
  const res = await fetch(
    buildApiUrl(`/api/online/rooms/${encodeURIComponent(roomId.trim())}/sync`),
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${playerToken}`,
      },
    }
  );
  return parseJsonOrThrow<HttpSyncResponse>(res);
}

async function apiSendOnlineAction(
  roomId: string,
  playerToken: string,
  actionId: string,
  payload: OnlineActionPayload
): Promise<HttpActionResponse> {
  const res = await fetch(
    buildApiUrl(`/api/online/rooms/${encodeURIComponent(roomId.trim())}/action`),
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${playerToken}`,
      },
      body: JSON.stringify({ actionId, payload }),
    }
  );
  return parseJsonOrThrow<HttpActionResponse>(res);
}

export async function apiLookupOnlineHistory(
  creds: OnlinePlayerCredentials[]
): Promise<{ summaries: CompletedGameSummary[] }> {
  if (creds.length === 0) return { summaries: [] };
  const res = await fetch(buildApiUrl('/api/online/history/lookup'), {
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
    const candidate = {
      roomId: clean.slice(0, dashIdx).trim(),
      inviteToken: clean.slice(dashIdx + 1).trim(),
    };
    return isValidRoomIdTokenPair(candidate.roomId, candidate.inviteToken) ? candidate : null;
  }
  const colonIdx = clean.indexOf(':');
  if (colonIdx > 0 && colonIdx < clean.length - 1) {
    const candidate = {
      roomId: clean.slice(0, colonIdx).trim(),
      inviteToken: clean.slice(colonIdx + 1).trim(),
    };
    return isValidRoomIdTokenPair(candidate.roomId, candidate.inviteToken) ? candidate : null;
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

function extractInviteFromUrl(url: URL): { roomId: string; inviteToken: string } | null {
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

  const roomId = (url.searchParams.get('room') ?? '').trim();
  const token = (url.searchParams.get('token') ?? '').trim();
  if (isValidRoomIdTokenPair(roomId, token)) {
    return { roomId, inviteToken: token };
  }

  return null;
}

export function parseInviteInput(raw: string): { roomId: string; inviteToken: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Treat any URL or path input strictly as a URL; never fall through to string splitting on "https://domain"
  const looksLikeUrlOrPath =
    trimmed.startsWith('/') ||
    trimmed.includes('://') ||
    /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ||
    /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[:/?#]|$)/i.test(trimmed);

  if (looksLikeUrlOrPath) {
    try {
      const normalized = trimmed.startsWith('/')
        ? new URL(trimmed, 'https://chipora.local')
        : trimmed.includes('://')
        ? new URL(trimmed)
        : new URL(`https://${trimmed}`);
      if (normalized.protocol !== 'http:' && normalized.protocol !== 'https:') {
        return null;
      }
      return extractInviteFromUrl(normalized);
    } catch {
      return null;
    }
  }

  // Raw query / hash invite fragments such as "?j=AB7K92-x8Qp2L" or "room=AB7K92&token=x8Qp2L"
  if (trimmed.startsWith('?') || trimmed.startsWith('#') || (trimmed.includes('=') && trimmed.includes('&'))) {
    const params = new URLSearchParams(trimmed.replace(/^[?#]/, ''));
    const jParam = params.get('j');
    if (jParam) {
      const parsed = splitCombinedInviteCode(jParam);
      if (parsed) return parsed;
    }
    const r = (params.get('room') ?? '').trim();
    const t = (params.get('token') ?? '').trim();
    if (isValidRoomIdTokenPair(r, t)) return { roomId: r, inviteToken: t };
    return null;
  }

  // Plain invite code such as "K7M9P2-x8Qp2L" or "K7M9P2:x8Qp2L"
  if (!/\s/.test(trimmed)) {
    const combined = splitCombinedInviteCode(trimmed);
    if (combined) return combined;
  }

  // Space/pipe/comma separated manual "ROOM TOKEN"
  const parts = trimmed.split(/[\s|,]+/).filter(Boolean);
  if (parts.length === 2 && isValidRoomIdTokenPair(parts[0], parts[1])) {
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

const HTTP_POLL_INTERVAL_MS = 1200;

export class OnlineRoomSocket {
  private ws: WebSocket | null = null;
  private roomId = '';
  private playerToken = '';
  private handlers: OnlineSocketHandlers;
  private manuallyClosed = false;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private wsConnectTimeoutTimer: number | null = null;
  private httpPollTimer: number | null = null;
  private httpPollInFlight = false;
  private transportMode: 'ws' | 'http' = 'ws';
  private hasAuthedWs = false;
  private lastHttpSnapshot = '';
  private lastWarningEpochWarned: number | null = null;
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
    this.hasAuthedWs = false;
    this.transportMode = 'ws';
    this.lastHttpSnapshot = '';
    this.lastWarningEpochWarned = null;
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
    if (this.wsConnectTimeoutTimer !== null) {
      window.clearTimeout(this.wsConnectTimeoutTimer);
      this.wsConnectTimeoutTimer = null;
    }
    if (this.httpPollTimer !== null) {
      window.clearInterval(this.httpPollTimer);
      this.httpPollTimer = null;
    }
  }

  private buildHttpSnapshotKey(room: OnlineRoomPublicView): string {
    return JSON.stringify({
      status: room.status,
      hostPlayerId: room.hostPlayerId,
      inviteToken: room.inviteToken,
      inviteRevoked: room.inviteRevoked,
      roomCode: room.roomCode,
      roomCodeRevoked: room.roomCodeRevoked,
      boardNote: room.boardNote,
      cardMode: room.config.cardMode ?? 'coins-only',
      cardTable: room.cardTable
        ? {
            hand: room.cardTable.handNumber,
            boardLen: room.cardTable.boardCards.length,
            myLen: room.cardTable.myHoleCards.length,
            revKeys: Object.keys(room.cardTable.revealedHoleCards).sort().join(','),
            cnts: room.cardTable.playerCardCounts,
          }
        : null,
      pausedReason: room.pausedReason,
      lastActivityAt: room.lastActivityAt,
      presences: room.presences.map((p) => ({
        playerId: p.playerId,
        connected: p.connected,
        ready: p.ready,
        seatIndex: p.seatIndex,
        isHost: p.isHost,
      })),
      eventsLen: room.events.length,
      lastEventId: room.events[room.events.length - 1]?.id ?? null,
      game: room.game
        ? {
            handNumber: room.game.handNumber,
            phase: room.game.phase,
            activeSeatIndex: room.game.activeSeatIndex,
            currentRoundIndex: room.game.currentRoundIndex,
            currentHighestBet: room.game.currentHighestBet,
            bankBalance: room.game.bankBalance,
            potInventory: room.game.potInventory,
            actionsLen: room.game.handActions.length,
            ledgerLen: room.game.ledger.length,
            players: room.game.players.map((p) => ({
              id: p.profileId,
              bal: p.balance,
              bet: p.currentRoundBet,
              tot: p.totalHandContribution,
              status: p.status,
              acted: p.hasActedThisRound,
              inv: p.chipInventory,
            })),
          }
        : null,
    });
  }

  private switchToHttpSyncFallback(): void {
    if (this.manuallyClosed || this.transportMode === 'http') return;
    this.transportMode = 'http';
    this.clearTimers();
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.onmessage = null;
        this.ws.onopen = null;
        this.ws.close(1000, 'Switching to HTTP sync');
      } catch {
        // ignore
      }
      this.ws = null;
    }

    let firstAuthDone = false;
    const pollOnce = async () => {
      if (this.manuallyClosed || this.transportMode !== 'http' || this.httpPollInFlight) return;
      this.httpPollInFlight = true;
      try {
        const data = await apiSyncOnlineRoom(this.roomId, this.playerToken);
        if (this.manuallyClosed || this.transportMode !== 'http') return;

        if (data.room.status === 'closed' && data.closedSummary) {
          this.manuallyClosed = true;
          this.clearTimers();
          this.handlers.onStatusChange('closed');
          this.handlers.onRoomClosed({
            roomId: data.room.roomId,
            summary: data.closedSummary,
            closureReason: data.room.closureReason ?? 'manual',
            unfinishedHandRefunded: Boolean(data.closedSummary.unfinishedHandRefunded),
            refundedTotal: 0,
          });
          return;
        }

        if (!firstAuthDone) {
          firstAuthDone = true;
          this.reconnectAttempts = 0;
          this.lastHttpSnapshot = this.buildHttpSnapshotKey(data.room);
          this.handlers.onStatusChange('connected');
          this.handlers.onAuthOk(data.room, data.playerId);
        } else {
          const nextSnap = this.buildHttpSnapshotKey(data.room);
          if (nextSnap !== this.lastHttpSnapshot) {
            this.lastHttpSnapshot = nextSnap;
            this.handlers.onRoomState(data.room);
          }
        }

        if (
          data.inactivityRemainingMs !== null &&
          this.lastWarningEpochWarned !== data.room.lastActivityAt
        ) {
          this.lastWarningEpochWarned = data.room.lastActivityAt;
          this.handlers.onInactivityWarning({
            roomId: data.room.roomId,
            remainingMs: data.inactivityRemainingMs,
            hasActiveHand: data.hasActiveHand,
            activePotTotal: data.activePotTotal,
          });
        }
      } catch (err) {
        if (this.manuallyClosed) return;
        const message = err instanceof Error ? err.message : 'Unable to sync room state.';
        if (/expired|invalid|closed|ended|not found/i.test(message)) {
          this.manuallyClosed = true;
          this.clearTimers();
          this.handlers.onStatusChange('closed');
          this.handlers.onError('ROOM_CLOSED', message);
          return;
        }
        this.handlers.onStatusChange('reconnecting');
      } finally {
        this.httpPollInFlight = false;
      }
    };

    void pollOnce();
    this.httpPollTimer = window.setInterval(() => {
      void pollOnce();
    }, HTTP_POLL_INTERVAL_MS);
  }

  private openSocket(): void {
    if (this.manuallyClosed || !this.roomId || !this.playerToken) return;
    if (this.transportMode === 'http') return;
    this.handlers.onStatusChange(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting');

    let ws: WebSocket;
    try {
      ws = new WebSocket(buildWebSocketUrl());
    } catch {
      this.switchToHttpSyncFallback();
      return;
    }
    this.ws = ws;

    this.wsConnectTimeoutTimer = window.setTimeout(() => {
      if (!this.manuallyClosed && ws.readyState !== WebSocket.OPEN && !this.hasAuthedWs) {
        this.switchToHttpSyncFallback();
      }
    }, 3500);

    ws.onopen = () => {
      if (this.wsConnectTimeoutTimer !== null) {
        window.clearTimeout(this.wsConnectTimeoutTimer);
        this.wsConnectTimeoutTimer = null;
      }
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
        this.hasAuthedWs = true;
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
      if (this.wsConnectTimeoutTimer !== null) {
        window.clearTimeout(this.wsConnectTimeoutTimer);
        this.wsConnectTimeoutTimer = null;
      }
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
      if (this.manuallyClosed || this.transportMode === 'http') return;

      // Serverless platforms (e.g., Vercel) do not support WebSocket upgrades: switch seamlessly to HTTP sync
      if (!this.hasAuthedWs || this.reconnectAttempts >= 2) {
        this.switchToHttpSyncFallback();
        return;
      }

      this.handlers.onStatusChange('reconnecting');
      const delays = [800, 1500, 3000];
      const delay = delays[Math.min(delays.length - 1, this.reconnectAttempts)];
      this.reconnectAttempts += 1;
      this.reconnectTimer = window.setTimeout(() => {
        this.openSocket();
      }, delay);
    };
  }

  public async sendAction(payload: OnlineActionPayload): Promise<void> {
    if (this.transportMode === 'http') {
      if (!this.roomId || !this.playerToken || this.manuallyClosed) {
        throw new Error('Offline — waiting for reconnection before sending action.');
      }
      const actionId = generateId('actid');
      const res = await apiSendOnlineAction(this.roomId, this.playerToken, actionId, payload);
      if (res.closedSummary && res.closedRefundInfo) {
        this.manuallyClosed = true;
        this.clearTimers();
        this.handlers.onStatusChange('closed');
        this.handlers.onRoomClosed({
          roomId: res.room.roomId,
          summary: res.closedSummary,
          closureReason: res.closedRefundInfo.closureReason,
          unfinishedHandRefunded: res.closedRefundInfo.unfinishedHandRefunded,
          refundedTotal: res.closedRefundInfo.refundedTotal,
        });
        return;
      }
      this.lastHttpSnapshot = this.buildHttpSnapshotKey(res.room);
      this.handlers.onRoomState(res.room, res.flights, res.toast);
      return;
    }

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
