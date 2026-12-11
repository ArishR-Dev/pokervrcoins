import crypto from 'node:crypto';
import {
  collectChipsToBank,
  distributeChipsFromBank,
  makeChangeWithBank,
  reconcileChipSupply,
} from '../src/engine/bankEngine';
import {
  applyBettingAction,
  hostAdvanceRoundOrShowdown,
  postBlindsAndAntes,
  postManualForcedBet,
  startBettingDirectly,
} from '../src/engine/bettingEngine';
import {
  buildBalancedStartingInventory,
  buildBankReserveInventory,
  ChipCountItem,
  computeInventoryTotal,
  createEmptyInventory,
} from '../src/engine/chipInventory';
import {
  confirmShowdownPayouts,
  PotWinnerSelection,
  prepareNextHand,
} from '../src/engine/payoutEngine';
import {
  addPlayerToTable,
  rebuyPlayerFromBank,
  removePlayerFromTable,
  setPlayerSittingOut,
} from '../src/engine/playerManagementEngine';
import { calculatePots } from '../src/engine/potCalculator';
import {
  closeGameSession,
  hasUnfinishedActiveHand,
  INACTIVITY_TIMEOUT_MS,
  INACTIVITY_WARNING_MS,
} from '../src/engine/sessionEngine';
import {
  createStandardDeck,
  evaluateBestHoldemHand,
  resolveRecommendedPotWinners,
  shuffleDeck,
} from '../src/engine/cardEngine';
import {
  ActiveGame,
  ChipDenomination,
  CompletedGameSummary,
  CURRENT_GAME_SCHEMA_VERSION,
  PlayerProfile,
  PlayingCard,
  SessionClosureReason,
  ChipFlightBroadcast,
  OnlineAuditEvent,
  OnlineCardMode,
  OnlineCardTableView,
  OnlineChipCountInput,
  OnlineCreateRoomPayload,
  OnlineEvaluatedHand,
  OnlineInvitePreview,
  OnlinePlayerCredentials,
  OnlinePlayerPresence,
  OnlineRoomConfig,
  OnlineRoomPublicView,
  OnlineRoomStatus,
  WsClientMessage,
} from '../src/types/poker';
import { formatChips, generateId, PLAYER_AVATAR_COLORS } from '../src/utils/format';
import {
  loadPersistedOnlineState,
  PersistedOnlineState,
  savePersistedOnlineState,
} from './onlineStore';

const HEARTBEAT_STALE_MS = 45_000;
const MAX_ACTION_CACHE = 400;

interface ServerSeatAuth {
  playerId: string;
  tokenHash: string;
}

interface ServerCardHandState {
  handNumber: number;
  deck: PlayingCard[];
  deckCursor: number;
  holeCardsByPlayerId: Record<string, PlayingCard[]>;
  boardCards: PlayingCard[];
  revealedPlayerIds: string[];
}

export interface ServerOnlineRoom {
  roomId: string;
  roomName: string;
  status: OnlineRoomStatus;
  hostPlayerId: string;
  hostName: string;
  maxPlayers: number;
  config: OnlineRoomConfig;
  inviteToken: string;
  inviteTokenHash: string;
  inviteRevoked: boolean;
  roomCode: string;
  roomCodeHash: string;
  roomCodeRevoked: boolean;
  revokedRoomCodeHashes: string[];
  hostRecoveryCodeHash: string;
  createdAt: number;
  startedAt?: number;
  endedAt?: number;
  lastActivityAt: number;
  lastWarningEpoch?: number;
  boardNote: string;
  pausedReason?: string;
  presences: OnlinePlayerPresence[];
  seatAuths: ServerSeatAuth[];
  game: ActiveGame | null;
  serverCardState?: ServerCardHandState;
  events: OnlineAuditEvent[];
  seenActionIds: string[];
  joinAttempts?: Record<string, { playerId: string; credentials: OnlinePlayerCredentials }>;
  closureReason?: SessionClosureReason;
}

export class OnlineHttpError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function constantTimeMatchHash(rawToken: string, expectedHexHash: string): boolean {
  if (!rawToken || !expectedHexHash) return false;
  const candidateHex = sha256Hex(rawToken);
  const a = Buffer.from(candidateHex, 'hex');
  const b = Buffer.from(expectedHexHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function sanitizeDisplayName(raw: string, maxLen = 28, fieldLabel = 'Name'): string {
  const cleaned = String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
  if (cleaned.length < 1) {
    throw new OnlineHttpError(400, `${fieldLabel} is required.`);
  }
  return cleaned;
}

function sanitizeOptionalText(raw: string | undefined, maxLen = 120): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

const ROOM_ID_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const INVITE_TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

function randomFromAlphabet(alphabet: string, length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return out;
}

function generateSecureToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

function generateRoomId(existingRooms?: Map<string, ServerOnlineRoom>): string {
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const candidate = randomFromAlphabet(ROOM_ID_ALPHABET, 6);
    if (!existingRooms || !existingRooms.has(candidate)) {
      return candidate;
    }
  }
  return randomFromAlphabet(ROOM_ID_ALPHABET, 7);
}

function generateInviteToken(length = 6): string {
  return randomFromAlphabet(INVITE_TOKEN_ALPHABET, length);
}

function generateRoomCode(existingRooms?: Map<string, ServerOnlineRoom>): string {
  for (let attempt = 0; attempt < 32; attempt += 1) {
    const candidate = randomFromAlphabet(ROOM_ID_ALPHABET, 6);
    if (!existingRooms) return candidate;
    const candidateHash = sha256Hex(candidate);
    let collision = false;
    for (const r of existingRooms.values()) {
      if (r.status === 'closed') continue;
      if (
        r.roomCode === candidate ||
        r.roomCodeHash === candidateHash ||
        r.revokedRoomCodeHashes?.includes(candidateHash)
      ) {
        collision = true;
        break;
      }
    }
    if (!collision) return candidate;
  }
  return randomFromAlphabet(ROOM_ID_ALPHABET, 6);
}

function generateRecoveryCode(): string {
  return crypto.randomBytes(5).toString('hex').toUpperCase();
}

function addAuditEvent(
  room: ServerOnlineRoom,
  kind: OnlineAuditEvent['kind'],
  message: string,
  actor?: { playerId?: string; name?: string }
): void {
  room.events.push({
    id: generateId('evt'),
    timestamp: Date.now(),
    kind,
    actorId: actor?.playerId,
    actorName: actor?.name,
    message,
  });
  if (room.events.length > 300) {
    room.events = room.events.slice(-300);
  }
}

function buildChipCountItems(
  inputs: OnlineChipCountInput[] | undefined,
  denominations: ChipDenomination[]
): ChipCountItem[] | undefined {
  if (!inputs || inputs.length === 0) return undefined;
  const items: ChipCountItem[] = [];
  for (const inp of inputs) {
    if (!inp || typeof inp.denominationId !== 'string') {
      throw new OnlineHttpError(400, 'Invalid chip denomination selection.');
    }
    const count = Math.floor(Number(inp.count));
    if (!Number.isFinite(count) || count <= 0 || count > 100_000) {
      throw new OnlineHttpError(400, 'Invalid chip count.');
    }
    const denom = denominations.find((d) => d.id === inp.denominationId);
    if (!denom) {
      throw new OnlineHttpError(400, 'Unknown chip denomination.');
    }
    items.push({ denomination: denom, count });
  }
  return items.length > 0 ? items : undefined;
}

function assertChipConservation(game: ActiveGame): void {
  const rec = reconcileChipSupply(game);
  if (!rec.isBalanced || !rec.inventoryBalanced) {
    throw new OnlineHttpError(
      500,
      `Chip conservation check failed (discrepancy ${rec.discrepancy}).`
    );
  }
}

export interface RoomActionOutcome {
  room: ServerOnlineRoom;
  flights?: ChipFlightBroadcast[];
  toast?: {
    level: 'success' | 'info' | 'warning' | 'error';
    title: string;
    description?: string;
    dedupeKey?: string;
  };
  closedSummary?: CompletedGameSummary;
  closedRefundInfo?: {
    closureReason: SessionClosureReason;
    unfinishedHandRefunded: boolean;
    refundedTotal: number;
  };
  duplicateIgnored?: boolean;
}

export class OnlineRoomManager {
  private rooms = new Map<string, ServerOnlineRoom>();
  private history: CompletedGameSummary[] = [];
  private recoveryFailures = new Map<string, { count: number; lockedUntil: number; firstAt: number }>();

  constructor() {
    this.hydrateFromState(loadPersistedOnlineState(), true);
  }

  public hydrateFromState(persisted: PersistedOnlineState, resetConnections = false): void {
    this.rooms.clear();
    for (const [id, rawRoom] of Object.entries(persisted.rooms ?? {})) {
      const r = rawRoom as ServerOnlineRoom;
      if (r && r.roomId) {
        if (!r.roomCode || !r.roomCodeHash) {
          const code = generateRoomCode(this.rooms);
          r.roomCode = code;
          r.roomCodeHash = sha256Hex(code);
        }
        r.roomCodeRevoked = Boolean(r.roomCodeRevoked);
        r.revokedRoomCodeHashes = Array.isArray(r.revokedRoomCodeHashes)
          ? r.revokedRoomCodeHashes
          : [];
        if (r.config) {
          r.config.cardMode = r.config.cardMode === 'cards' ? 'cards' : 'coins-only';
        }
        if (resetConnections) {
          r.presences = (r.presences ?? []).map((p) => ({
            ...p,
            connected: false,
            disconnectedAt: p.disconnectedAt ?? Date.now(),
          }));
        }
        this.rooms.set(id, r);
      }
    }
    this.history = Array.isArray(persisted.history) ? persisted.history : [];
  }

  public exportState(): PersistedOnlineState {
    const roomsObj: Record<string, ServerOnlineRoom> = {};
    for (const [id, room] of this.rooms.entries()) {
      roomsObj[id] = room;
    }
    return {
      version: 2,
      rooms: roomsObj,
      history: this.history.slice(0, 200),
    };
  }

  private persist(): void {
    savePersistedOnlineState(this.exportState());
  }

  private syncServerCardsForGameState(room: ServerOnlineRoom): void {
    if ((room.config.cardMode ?? 'coins-only') !== 'cards' || !room.game) {
      return;
    }
    const game = room.game;
    if (game.phase === 'setup-hand') {
      return;
    }

    // Deal fresh hole cards at the start of betting/play for this handNumber
    if (!room.serverCardState || room.serverCardState.handNumber !== game.handNumber) {
      const deck = shuffleDeck(createStandardDeck(), (max) => crypto.randomInt(0, max));
      const sorted = [...game.players].sort((a, b) => a.seatIndex - b.seatIndex);
      const afterDealer = sorted.filter((p) => p.seatIndex > game.dealerSeatIndex);
      const upToDealer = sorted.filter((p) => p.seatIndex <= game.dealerSeatIndex);
      const dealOrder = [...afterDealer, ...upToDealer].filter(
        (p) => (p.status === 'active' || p.status === 'all-in') && !p.voluntarySitOut
      );

      const holeCardsByPlayerId: Record<string, PlayingCard[]> = {};
      for (const p of dealOrder) {
        holeCardsByPlayerId[p.profileId] = [];
      }

      let cursor = 0;
      for (let round = 0; round < 2; round += 1) {
        for (const p of dealOrder) {
          if (cursor < deck.length) {
            holeCardsByPlayerId[p.profileId].push(deck[cursor]);
            cursor += 1;
          }
        }
      }

      room.serverCardState = {
        handNumber: game.handNumber,
        deck,
        deckCursor: cursor,
        holeCardsByPlayerId,
        boardCards: [],
        revealedPlayerIds: [],
      };
    }

    const cardState = room.serverCardState;
    const contenders = game.players.filter(
      (p) =>
        p.status !== 'folded' &&
        p.status !== 'sitting-out' &&
        (cardState.holeCardsByPlayerId[p.profileId]?.length ?? 0) === 2
    );

    let targetBoardCount = cardState.boardCards.length;
    if (game.phase === 'showdown') {
      if (contenders.length >= 2) {
        // Complete board runout & reveal all non-folded contenders at Showdown / All-In runout
        targetBoardCount = 5;
        const revealedSet = new Set(cardState.revealedPlayerIds);
        for (const c of contenders) {
          revealedSet.add(c.profileId);
        }
        cardState.revealedPlayerIds = [...revealedSet];
      }
    } else if (game.phase === 'betting') {
      const r = game.currentRoundIndex;
      const desired = r >= 3 ? 5 : r === 2 ? 4 : r === 1 ? 3 : 0;
      targetBoardCount = Math.max(targetBoardCount, desired);
    }

    while (cardState.boardCards.length < targetBoardCount) {
      if (cardState.boardCards.length === 0 && targetBoardCount >= 3) {
        cardState.deckCursor += 1; // Burn 1 before Flop
        for (let i = 0; i < 3; i += 1) {
          if (cardState.deckCursor < cardState.deck.length) {
            cardState.boardCards.push(cardState.deck[cardState.deckCursor]);
            cardState.deckCursor += 1;
          }
        }
      } else if (cardState.boardCards.length === 3 && targetBoardCount >= 4) {
        cardState.deckCursor += 1; // Burn 1 before Turn
        if (cardState.deckCursor < cardState.deck.length) {
          cardState.boardCards.push(cardState.deck[cardState.deckCursor]);
          cardState.deckCursor += 1;
        }
      } else if (cardState.boardCards.length === 4 && targetBoardCount >= 5) {
        cardState.deckCursor += 1; // Burn 1 before River
        if (cardState.deckCursor < cardState.deck.length) {
          cardState.boardCards.push(cardState.deck[cardState.deckCursor]);
          cardState.deckCursor += 1;
        }
      } else {
        break;
      }
    }
  }

  private buildPublicCardTableView(
    room: ServerOnlineRoom,
    viewerPlayerId?: string
  ): OnlineCardTableView | undefined {
    const mode: OnlineCardMode = room.config.cardMode === 'cards' ? 'cards' : 'coins-only';
    if (mode !== 'cards') {
      return undefined;
    }

    const game = room.game;
    const cardState = room.serverCardState;
    if (!game || !cardState || cardState.handNumber !== game.handNumber) {
      return {
        mode: 'cards',
        handNumber: game?.handNumber ?? 0,
        boardCards: [],
        myHoleCards: [],
        playerCardCounts: {},
        revealedHoleCards: {},
      };
    }

    const boardCards = cardState.boardCards.map((c) => ({ ...c }));
    const myHoleCards =
      viewerPlayerId && cardState.holeCardsByPlayerId[viewerPlayerId]
        ? cardState.holeCardsByPlayerId[viewerPlayerId].map((c) => ({ ...c }))
        : [];

    const playerCardCounts: Record<string, number> = {};
    for (const p of game.players) {
      if (p.status === 'folded' || p.status === 'sitting-out') {
        playerCardCounts[p.profileId] = 0;
      } else {
        playerCardCounts[p.profileId] = cardState.holeCardsByPlayerId[p.profileId]?.length ?? 0;
      }
    }

    // Strict privacy: ONLY expose other players' hole cards when they are explicitly revealed (showdown/reveal-hand)
    const revealedHoleCards: Record<string, PlayingCard[]> = {};
    for (const pid of cardState.revealedPlayerIds) {
      const hole = cardState.holeCardsByPlayerId[pid];
      if (hole && hole.length > 0) {
        revealedHoleCards[pid] = hole.map((c) => ({ ...c }));
      }
    }

    const evaluatedHands: Record<string, OnlineEvaluatedHand> = {};
    if (viewerPlayerId && myHoleCards.length === 2) {
      const vp = game.players.find((p) => p.profileId === viewerPlayerId);
      if (vp && vp.status !== 'folded' && vp.status !== 'sitting-out') {
        const res = evaluateBestHoldemHand([...myHoleCards, ...boardCards]);
        if (res) {
          evaluatedHands[viewerPlayerId] = {
            categoryRank: res.categoryRank,
            categoryName: res.categoryName,
            detail: res.detail,
            bestFive: res.bestFive,
          };
        }
      }
    }

    for (const [pid, hole] of Object.entries(revealedHoleCards)) {
      const res = evaluateBestHoldemHand([...hole, ...boardCards]);
      if (res) {
        evaluatedHands[pid] = {
          categoryRank: res.categoryRank,
          categoryName: res.categoryName,
          detail: res.detail,
          bestFive: res.bestFive,
        };
      }
    }

    let recommendedPotWinners: Record<string, string[]> | undefined;
    if (game.phase === 'showdown' && Object.keys(revealedHoleCards).length > 0) {
      const pots = calculatePots(game.players, { isShowdown: true }).pots;
      recommendedPotWinners = resolveRecommendedPotWinners(pots, revealedHoleCards, boardCards);
    }

    return {
      mode: 'cards',
      handNumber: cardState.handNumber,
      boardCards,
      myHoleCards,
      playerCardCounts,
      revealedHoleCards,
      ...(Object.keys(evaluatedHands).length > 0 ? { evaluatedHands } : {}),
      ...(recommendedPotWinners ? { recommendedPotWinners } : {}),
    };
  }

  public toPublicView(room: ServerOnlineRoom, viewerPlayerId?: string): OnlineRoomPublicView {
    const isHost = Boolean(viewerPlayerId && viewerPlayerId === room.hostPlayerId);
    const cardTable = this.buildPublicCardTableView(room, viewerPlayerId);
    return {
      roomId: room.roomId,
      roomName: room.roomName,
      status: room.status,
      hostPlayerId: room.hostPlayerId,
      hostName: room.hostName,
      maxPlayers: room.maxPlayers,
      config: {
        ...room.config,
        cardMode: room.config.cardMode === 'cards' ? 'cards' : 'coins-only',
      },
      ...(isHost ? { inviteToken: room.inviteToken, roomCode: room.roomCode } : {}),
      inviteRevoked: room.inviteRevoked,
      roomCodeRevoked: room.roomCodeRevoked,
      createdAt: room.createdAt,
      startedAt: room.startedAt,
      endedAt: room.endedAt,
      lastActivityAt: room.lastActivityAt,
      boardNote: room.boardNote,
      pausedReason: room.pausedReason,
      presences: room.presences.map((p) => ({ ...p })),
      game: room.game,
      ...(cardTable ? { cardTable } : {}),
      events: room.events.slice(-80),
      closureReason: room.closureReason,
    };
  }

  public getRoom(roomId: string): ServerOnlineRoom | undefined {
    return this.rooms.get(roomId);
  }

  public authenticatePlayer(roomId: string, playerToken: string): {
    room: ServerOnlineRoom;
    playerId: string;
  } {
    const room = this.rooms.get(roomId);
    if (!room) {
      throw new OnlineHttpError(404, 'Online room not found.');
    }
    const matched = room.seatAuths.find((a) => constantTimeMatchHash(playerToken, a.tokenHash));
    if (!matched) {
      throw new OnlineHttpError(401, 'Invalid or expired player session token.');
    }
    return { room, playerId: matched.playerId };
  }

  public createRoom(payload: OnlineCreateRoomPayload): {
    room: ServerOnlineRoom;
    credentials: OnlinePlayerCredentials;
  } {
    const hostName = sanitizeDisplayName(payload.hostName, 28, 'Host name');
    const roomName = sanitizeDisplayName(payload.roomName || `${hostName}'s Table`, 40, 'Room name');

    const maxPlayers = Math.floor(Number(payload.maxPlayers));
    if (!Number.isFinite(maxPlayers) || maxPlayers < 2 || maxPlayers > 8) {
      throw new OnlineHttpError(400, 'Table capacity must be between 2 and 8 players.');
    }

    const startingStack = Math.floor(Number(payload.startingStack));
    if (!Number.isFinite(startingStack) || startingStack <= 0 || startingStack > 100_000_000) {
      throw new OnlineHttpError(400, 'Starting stack must be positive.');
    }

    const rawMultiplier = Number(payload.bankReserveMultiplier ?? 1);
    if (!Number.isFinite(rawMultiplier) || rawMultiplier < 0 || rawMultiplier > 10) {
      throw new OnlineHttpError(400, 'Bank reserve multiplier must be between 0 and 10.');
    }
    const bankReserveMultiplier = rawMultiplier;

    const denominations = Array.isArray(payload.denominations) ? payload.denominations : [];
    if (denominations.length === 0 || denominations.length > 16) {
      throw new OnlineHttpError(400, 'Configure 1 to 16 chip denominations.');
    }
    const cleanDenoms: ChipDenomination[] = denominations
      .map((d) => {
        const rawVal = Number(d.value);
        if (!Number.isFinite(rawVal) || rawVal <= 0 || rawVal > 1_000_000_000) {
          throw new OnlineHttpError(400, 'All chip denomination values must be finite positive numbers.');
        }
        return {
          id: sanitizeDisplayName(d.id, 32, 'Denomination ID'),
          value: Math.floor(rawVal),
          color: sanitizeOptionalText(d.color, 24) || '#18181B',
          accentColor: sanitizeOptionalText(d.accentColor, 24) || '#D4AF37',
          label: sanitizeDisplayName(d.label || String(d.value), 24, 'Chip label'),
        };
      })
      .sort((a, b) => a.value - b.value);

    const seenIds = new Set<string>();
    const seenValues = new Set<number>();
    for (const d of cleanDenoms) {
      if (d.value <= 0) {
        throw new OnlineHttpError(400, 'All chip denomination values must be positive.');
      }
      if (seenIds.has(d.id) || seenValues.has(d.value)) {
        throw new OnlineHttpError(400, 'Chip denominations must have unique IDs and values.');
      }
      seenIds.add(d.id);
      seenValues.add(d.value);
    }

    const cfg = payload.bettingConfig;
    const parseFiniteNonNegative = (raw: unknown, fallback: number, label: string): number => {
      const val = raw === undefined || raw === null ? fallback : Number(raw);
      if (!Number.isFinite(val) || val < 0 || val > 1_000_000_000) {
        throw new OnlineHttpError(400, `${label} must be a valid non-negative number.`);
      }
      return Math.floor(val);
    };

    const smallBlind = parseFiniteNonNegative(cfg?.smallBlind, 10, 'Small blind');
    const bigBlind = Math.max(smallBlind, parseFiniteNonNegative(cfg?.bigBlind, 20, 'Big blind'));
    const ante = parseFiniteNonNegative(cfg?.ante, 0, 'Ante');
    const fixedBetSmall = Math.max(
      1,
      parseFiniteNonNegative(cfg?.fixedBetSmall, bigBlind || 20, 'Small fixed bet')
    );
    const fixedBetBig = Math.max(
      fixedBetSmall,
      parseFiniteNonNegative(cfg?.fixedBetBig, fixedBetSmall * 2, 'Big fixed bet')
    );
    const minRaiseIncrement = Math.max(
      1,
      parseFiniteNonNegative(cfg?.minRaiseIncrement, bigBlind || 1, 'Minimum raise increment')
    );
    let maxRaisesPerRound: number | null = null;
    if (cfg?.maxRaisesPerRound !== null && cfg?.maxRaisesPerRound !== undefined) {
      const parsedRaises = Number(cfg.maxRaisesPerRound);
      if (!Number.isFinite(parsedRaises) || parsedRaises < 1 || parsedRaises > 100) {
        throw new OnlineHttpError(400, 'Max raises per round must be between 1 and 100.');
      }
      maxRaisesPerRound = Math.floor(parsedRaises);
    }

    const cardMode: OnlineCardMode = payload.cardMode === 'cards' ? 'cards' : 'coins-only';
    const rounds =
      cardMode === 'cards'
        ? ['Pre-Flop', 'Flop', 'Turn', 'River']
        : Array.isArray(cfg?.rounds) && cfg.rounds.length > 0
        ? cfg.rounds.slice(0, 12).map((r) => sanitizeDisplayName(r, 32, 'Round name'))
        : ['Pre-Flop', 'Flop', 'Turn', 'River'];

    const format =
      cfg?.format === 'pot-limit' ||
      cfg?.format === 'fixed-limit' ||
      cfg?.format === 'custom' ||
      cfg?.format === 'no-limit'
        ? cfg.format
        : 'no-limit';

    const roomId = generateRoomId(this.rooms);
    const inviteToken = generateInviteToken(6);
    const roomCode = generateRoomCode(this.rooms);
    const hostPlayerId = generateId('plyr');
    const hostToken = generateSecureToken(24);
    const recoveryCode = generateRecoveryCode();
    const now = Date.now();

    const hostPresence: OnlinePlayerPresence = {
      playerId: hostPlayerId,
      name: hostName,
      avatarColor:
        sanitizeOptionalText(payload.hostAvatarColor, 20) || PLAYER_AVATAR_COLORS[0],
      seatIndex: 0,
      connected: false,
      ready: true,
      joinedAt: now,
      lastSeenAt: now,
      isHost: true,
    };

    const room: ServerOnlineRoom = {
      roomId,
      roomName,
      status: 'lobby',
      hostPlayerId,
      hostName,
      maxPlayers,
      config: {
        roomName,
        maxPlayers,
        startingStack,
        bankReserveMultiplier,
        denominations: cleanDenoms,
        cardMode,
        bettingConfig: {
          format,
          smallBlind,
          bigBlind,
          ante,
          fixedBetSmall,
          fixedBetBig,
          minRaiseIncrement,
          maxRaisesPerRound,
          rounds,
        },
      },
      inviteToken,
      inviteTokenHash: sha256Hex(inviteToken),
      inviteRevoked: false,
      roomCode,
      roomCodeHash: sha256Hex(roomCode),
      roomCodeRevoked: false,
      revokedRoomCodeHashes: [],
      hostRecoveryCodeHash: sha256Hex(recoveryCode),
      createdAt: now,
      lastActivityAt: now,
      boardNote: '',
      presences: [hostPresence],
      seatAuths: [{ playerId: hostPlayerId, tokenHash: sha256Hex(hostToken) }],
      game: null,
      events: [],
      seenActionIds: [],
      joinAttempts: {},
    };

    addAuditEvent(room, 'room-created', `${hostName} created private room "${roomName}".`, {
      playerId: hostPlayerId,
      name: hostName,
    });

    this.rooms.set(roomId, room);
    this.persist();

    return {
      room,
      credentials: {
        roomId,
        roomName,
        playerId: hostPlayerId,
        playerToken: hostToken,
        playerName: hostName,
        isHost: true,
        hostRecoveryCode: recoveryCode,
        lastJoinedAt: now,
      },
    };
  }

  private resolveRoom(rawRoomId: string): ServerOnlineRoom | undefined {
    const trimmed = String(rawRoomId ?? '').trim();
    if (!trimmed) return undefined;
    return this.rooms.get(trimmed) ?? this.rooms.get(trimmed.toUpperCase());
  }

  public getInvitePreview(roomId: string, inviteToken: string): OnlineInvitePreview {
    const room = this.resolveRoom(roomId);
    if (!room) {
      throw new OnlineHttpError(404, 'Room not found or has expired.');
    }
    if (room.inviteRevoked || !constantTimeMatchHash(inviteToken, room.inviteTokenHash)) {
      throw new OnlineHttpError(403, 'This invite link is invalid or has been revoked by the host.');
    }
    if (room.status !== 'closed' && Date.now() - room.lastActivityAt >= INACTIVITY_TIMEOUT_MS) {
      this.closeRoom(room.roomId, 'inactivity-2h');
    }

    let canJoin = true;
    let joinBlockedReason: string | undefined;

    if (room.status === 'closed') {
      canJoin = false;
      joinBlockedReason =
        room.closureReason === 'inactivity-2h'
          ? 'This poker room expired after 2 hours of inactivity.'
          : 'This poker session has already ended.';
    } else if (room.presences.length >= room.maxPlayers) {
      canJoin = false;
      joinBlockedReason = `Table is full (${room.presences.length}/${room.maxPlayers} seats occupied).`;
    }

    return {
      roomId: room.roomId,
      roomName: room.roomName,
      hostName: room.hostName,
      status: room.status,
      maxPlayers: room.maxPlayers,
      seatedCount: room.presences.length,
      availableSeats: Math.max(0, room.maxPlayers - room.presences.length),
      startingStack: room.config.startingStack,
      bettingFormat: room.config.bettingConfig.format,
      smallBlind: room.config.bettingConfig.smallBlind,
      bigBlind: room.config.bettingConfig.bigBlind,
      ante: room.config.bettingConfig.ante,
      cardMode: room.config.cardMode === 'cards' ? 'cards' : 'coins-only',
      seatedNames: room.presences.map((p) => p.name),
      canJoin,
      joinBlockedReason,
    };
  }

  private normalizeRoomCode(rawCode: string): string {
    const cleaned = String(rawCode ?? '')
      .replace(/[\s-]+/g, '')
      .toUpperCase();
    if (!/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(cleaned)) {
      throw new OnlineHttpError(
        400,
        'Enter a valid 6-character room code (uppercase letters & numbers, excluding O/0 and I/1).'
      );
    }
    return cleaned;
  }

  private findRoomByCode(code: string): {
    room: ServerOnlineRoom;
    matchKind: 'active' | 'revoked';
  } | null {
    let matchedActive: ServerOnlineRoom | null = null;
    let matchedRevoked: ServerOnlineRoom | null = null;
    for (const room of this.rooms.values()) {
      if (room.roomCodeHash && constantTimeMatchHash(code, room.roomCodeHash)) {
        if (room.roomCodeRevoked) {
          matchedRevoked = room;
        } else if (room.status !== 'closed') {
          matchedActive = room;
        } else if (!matchedRevoked) {
          matchedRevoked = room;
        }
      }
      if (
        Array.isArray(room.revokedRoomCodeHashes) &&
        room.revokedRoomCodeHashes.some((h) => constantTimeMatchHash(code, h))
      ) {
        if (!matchedRevoked) {
          matchedRevoked = room;
        }
      }
    }
    if (matchedActive) return { room: matchedActive, matchKind: 'active' };
    if (matchedRevoked) return { room: matchedRevoked, matchKind: 'revoked' };
    return null;
  }

  private assertRoomCodeAccessible(rawCode: string): ServerOnlineRoom {
    const normalized = this.normalizeRoomCode(rawCode);
    const match = this.findRoomByCode(normalized);
    if (!match) {
      throw new OnlineHttpError(404, 'Invalid room code. Check the 6-character code and try again.');
    }
    const { room, matchKind } = match;
    if (room.status !== 'closed' && Date.now() - room.lastActivityAt >= INACTIVITY_TIMEOUT_MS) {
      this.closeRoom(room.roomId, 'inactivity-2h');
      throw new OnlineHttpError(410, 'This room has expired after 2 hours of inactivity.');
    }
    if (room.status === 'closed') {
      throw new OnlineHttpError(
        room.closureReason === 'inactivity-2h' ? 410 : 409,
        room.closureReason === 'inactivity-2h'
          ? 'This room has expired after 2 hours of inactivity.'
          : 'This room has closed and is no longer accepting players.'
      );
    }
    if (matchKind === 'revoked' || room.roomCodeRevoked) {
      throw new OnlineHttpError(403, 'This room code is invalid or has been revoked by the host.');
    }
    if (room.presences.length >= room.maxPlayers) {
      throw new OnlineHttpError(409, 'This table is full and has no available seats.');
    }
    return room;
  }

  public verifyRoomCode(rawCode: string): OnlineInvitePreview {
    const room = this.assertRoomCodeAccessible(rawCode);
    return {
      roomId: room.roomId,
      roomName: room.roomName,
      hostName: room.hostName,
      status: room.status,
      maxPlayers: room.maxPlayers,
      seatedCount: room.presences.length,
      availableSeats: Math.max(0, room.maxPlayers - room.presences.length),
      startingStack: room.config.startingStack,
      bettingFormat: room.config.bettingConfig.format,
      smallBlind: room.config.bettingConfig.smallBlind,
      bigBlind: room.config.bettingConfig.bigBlind,
      ante: room.config.bettingConfig.ante,
      cardMode: room.config.cardMode === 'cards' ? 'cards' : 'coins-only',
      seatedNames: [],
      canJoin: true,
    };
  }

  private seatNewPlayer(
    room: ServerOnlineRoom,
    params: {
      playerName: string;
      avatarColor?: string;
      preferredSeatIndex?: number;
      existingPlayerTokens?: string[];
      clientAttemptId?: string;
      joinMethodLabel: 'invite link' | 'room code';
    }
  ): {
    room: ServerOnlineRoom;
    credentials: OnlinePlayerCredentials;
  } {
    const rawAttempt = typeof params.clientAttemptId === 'string' ? params.clientAttemptId.trim() : '';
    const safeAttemptId =
      /^[A-Za-z0-9_-]{4,64}$/.test(rawAttempt) &&
      rawAttempt !== '__proto__' &&
      rawAttempt !== 'constructor' &&
      rawAttempt !== 'prototype'
        ? rawAttempt
        : undefined;

    if (
      safeAttemptId &&
      room.joinAttempts &&
      Object.hasOwn(room.joinAttempts, safeAttemptId)
    ) {
      return {
        room,
        credentials: room.joinAttempts[safeAttemptId].credentials,
      };
    }

    if (Array.isArray(params.existingPlayerTokens) && params.existingPlayerTokens.length > 0) {
      const alreadyAuth = room.seatAuths.find((a) =>
        params.existingPlayerTokens!.some((tok) => tok && constantTimeMatchHash(tok, a.tokenHash))
      );
      if (alreadyAuth) {
        throw new OnlineHttpError(
          409,
          'You are already seated at this table. Reconnect to your existing seat instead.'
        );
      }
    }

    if (room.status === 'closed') {
      throw new OnlineHttpError(409, 'This session has already ended.');
    }
    if (room.presences.length >= room.maxPlayers) {
      throw new OnlineHttpError(409, `Room is full (${room.maxPlayers}/${room.maxPlayers} seats).`);
    }

    const cleanName = sanitizeDisplayName(params.playerName, 28, 'Display name');
    if (room.presences.some((p) => p.name.toLowerCase() === cleanName.toLowerCase())) {
      throw new OnlineHttpError(
        409,
        `A player named "${cleanName}" is already seated at this table. Choose a unique name or reconnect using your original browser.`
      );
    }

    const usedSeats = new Set(room.presences.map((p) => p.seatIndex));
    let seatIndex = -1;
    if (
      params.preferredSeatIndex !== undefined &&
      Number.isInteger(params.preferredSeatIndex) &&
      params.preferredSeatIndex >= 0 &&
      params.preferredSeatIndex < room.maxPlayers
    ) {
      if (usedSeats.has(params.preferredSeatIndex)) {
        throw new OnlineHttpError(409, `Seat ${params.preferredSeatIndex + 1} is already occupied.`);
      }
      seatIndex = params.preferredSeatIndex;
    } else {
      for (let i = 0; i < room.maxPlayers; i++) {
        if (!usedSeats.has(i)) {
          seatIndex = i;
          break;
        }
      }
    }

    if (seatIndex === -1) {
      throw new OnlineHttpError(409, 'No open seats available at the table.');
    }

    const now = Date.now();
    const playerId = generateId('plyr');
    const playerToken = generateSecureToken(24);
    const avatarColor =
      sanitizeOptionalText(params.avatarColor, 20) ||
      PLAYER_AVATAR_COLORS[room.presences.length % PLAYER_AVATAR_COLORS.length];

    if (room.game) {
      const profile: PlayerProfile = {
        id: playerId,
        name: cleanName,
        createdAt: now,
        gamesPlayed: 0,
        handsWon: 0,
        totalNetWinnings: 0,
        avatarColor,
      };
      room.game = addPlayerToTable(room.game, profile, room.config.startingStack, true);
      const seated = room.game.players.find((p) => p.profileId === playerId);
      if (seated) {
        seatIndex = seated.seatIndex;
      }
      assertChipConservation(room.game);
    }

    const presence: OnlinePlayerPresence = {
      playerId,
      name: cleanName,
      avatarColor,
      seatIndex,
      connected: false,
      ready: false,
      joinedAt: now,
      lastSeenAt: now,
      isHost: false,
    };

    room.presences.push(presence);
    room.presences.sort((a, b) => a.seatIndex - b.seatIndex);
    room.seatAuths.push({ playerId, tokenHash: sha256Hex(playerToken) });
    room.lastActivityAt = now;
    addAuditEvent(
      room,
      'player-joined',
      `${cleanName} joined Seat ${seatIndex + 1} via ${params.joinMethodLabel}.`,
      {
        playerId,
        name: cleanName,
      }
    );

    const credentials: OnlinePlayerCredentials = {
      roomId: room.roomId,
      roomName: room.roomName,
      playerId,
      playerToken,
      playerName: cleanName,
      isHost: false,
      lastJoinedAt: now,
    };

    if (safeAttemptId) {
      room.joinAttempts = room.joinAttempts ?? {};
      room.joinAttempts[safeAttemptId] = { playerId, credentials };
      const keys = Object.keys(room.joinAttempts);
      if (keys.length > 40) {
        delete room.joinAttempts[keys[0]];
      }
    }

    this.persist();
    return { room, credentials };
  }

  public joinRoom(params: {
    roomId: string;
    inviteToken: string;
    playerName: string;
    avatarColor?: string;
    preferredSeatIndex?: number;
    existingPlayerTokens?: string[];
    clientAttemptId?: string;
  }): {
    room: ServerOnlineRoom;
    credentials: OnlinePlayerCredentials;
  } {
    const room = this.resolveRoom(params.roomId);
    if (!room) {
      throw new OnlineHttpError(404, 'Online room not found.');
    }
    if (room.inviteRevoked || !constantTimeMatchHash(params.inviteToken, room.inviteTokenHash)) {
      throw new OnlineHttpError(403, 'Invalid or revoked invite link.');
    }
    if (room.status !== 'closed' && Date.now() - room.lastActivityAt >= INACTIVITY_TIMEOUT_MS) {
      this.closeRoom(room.roomId, 'inactivity-2h');
      throw new OnlineHttpError(410, 'This room has expired after 2 hours of inactivity.');
    }
    return this.seatNewPlayer(room, {
      playerName: params.playerName,
      avatarColor: params.avatarColor,
      preferredSeatIndex: params.preferredSeatIndex,
      existingPlayerTokens: params.existingPlayerTokens,
      clientAttemptId: params.clientAttemptId,
      joinMethodLabel: 'invite link',
    });
  }

  public joinRoomByCode(params: {
    roomCode: string;
    playerName: string;
    avatarColor?: string;
    preferredSeatIndex?: number;
    existingPlayerTokens?: string[];
    clientAttemptId?: string;
  }): {
    room: ServerOnlineRoom;
    credentials: OnlinePlayerCredentials;
  } {
    const room = this.assertRoomCodeAccessible(params.roomCode);
    return this.seatNewPlayer(room, {
      playerName: params.playerName,
      avatarColor: params.avatarColor,
      preferredSeatIndex: params.preferredSeatIndex,
      existingPlayerTokens: params.existingPlayerTokens,
      clientAttemptId: params.clientAttemptId,
      joinMethodLabel: 'room code',
    });
  }

  public reconnectWithToken(roomId: string, playerToken: string): {
    room: ServerOnlineRoom;
    playerId: string;
    reconnectedFromDisconnect: boolean;
  } {
    const { room, playerId } = this.authenticatePlayer(roomId, playerToken);
    if (room.status === 'closed') {
      throw new OnlineHttpError(409, 'This session has already closed.');
    }
    const presence = room.presences.find((p) => p.playerId === playerId);
    if (!presence) {
      throw new OnlineHttpError(404, 'Your seat is no longer in this room.');
    }

    const wasDisconnected = !presence.connected;
    const now = Date.now();
    presence.connected = true;
    presence.lastSeenAt = now;
    if (wasDisconnected) {
      presence.disconnectedAt = undefined;
      addAuditEvent(room, 'player-reconnected', `${presence.name} reconnected to the table.`, {
        playerId: presence.playerId,
        name: presence.name,
      });
      this.persist();
    }

    return { room, playerId, reconnectedFromDisconnect: wasDisconnected };
  }

  public touchHeartbeat(roomId: string, playerId: string): void {
    const room = this.rooms.get(roomId);
    if (!room || room.status === 'closed') return;
    const presence = room.presences.find((p) => p.playerId === playerId);
    if (presence) {
      presence.lastSeenAt = Date.now();
      presence.connected = true;
      presence.disconnectedAt = undefined;
    }
  }

  public syncRoomView(
    roomId: string,
    playerToken: string
  ): {
    room: ServerOnlineRoom;
    playerId: string;
    closedSummary: CompletedGameSummary | null;
    inactivityRemainingMs: number | null;
    hasActiveHand: boolean;
    activePotTotal: number;
    serverNow: number;
  } {
    const { room, playerId } = this.authenticatePlayer(roomId, playerToken);
    const now = Date.now();

    if (room.status !== 'closed') {
      const presence = room.presences.find((p) => p.playerId === playerId);
      if (presence) {
        presence.lastSeenAt = now;
        presence.connected = true;
        presence.disconnectedAt = undefined;
      }
      const elapsed = Math.max(0, now - room.lastActivityAt);
      if (elapsed >= INACTIVITY_TIMEOUT_MS) {
        const closed = this.closeRoom(room.roomId, 'inactivity-2h');
        return {
          room: closed.room,
          playerId,
          closedSummary: closed.closedSummary ?? null,
          inactivityRemainingMs: 0,
          hasActiveHand: false,
          activePotTotal: 0,
          serverNow: now,
        };
      }
      const remainingMs = Math.max(0, INACTIVITY_TIMEOUT_MS - elapsed);
      const handCheck = room.game
        ? hasUnfinishedActiveHand(room.game)
        : { isActive: false, activePotTotal: 0 };
      return {
        room,
        playerId,
        closedSummary: null,
        inactivityRemainingMs:
          elapsed >= INACTIVITY_WARNING_MS ? remainingMs : null,
        hasActiveHand: handCheck.isActive,
        activePotTotal: handCheck.activePotTotal,
        serverNow: now,
      };
    }

    return {
      room,
      playerId,
      closedSummary: this.getCompletedSummaryForRoom(room.roomId),
      inactivityRemainingMs: 0,
      hasActiveHand: false,
      activePotTotal: 0,
      serverNow: now,
    };
  }

  public markDisconnected(roomId: string, playerId: string): {
    room: ServerOnlineRoom;
    presence: OnlinePlayerPresence;
  } | null {
    const room = this.rooms.get(roomId);
    if (!room || room.status === 'closed') return null;
    const presence = room.presences.find((p) => p.playerId === playerId);
    if (!presence || !presence.connected) return null;

    const now = Date.now();
    presence.connected = false;
    presence.disconnectedAt = now;
    addAuditEvent(room, 'player-disconnected', `${presence.name} disconnected.`, {
      playerId: presence.playerId,
      name: presence.name,
    });
    this.persist();
    return { room, presence };
  }

  public handleAction(
    roomId: string,
    playerId: string,
    actionId: string,
    payload: Extract<WsClientMessage, { type: 'action' }>['payload']
  ): RoomActionOutcome {
    const room = this.rooms.get(roomId);
    if (!room) {
      throw new OnlineHttpError(404, 'Room not found.');
    }
    if (room.status === 'closed') {
      throw new OnlineHttpError(409, 'This session is already closed.');
    }

    const cleanActionId = sanitizeDisplayName(actionId, 64, 'actionId');
    if (room.seenActionIds.includes(cleanActionId)) {
      return { room, duplicateIgnored: true };
    }

    const actorPresence = room.presences.find((p) => p.playerId === playerId);
    if (!actorPresence) {
      throw new OnlineHttpError(403, 'You are not seated in this room.');
    }

    const isHost = room.hostPlayerId === playerId;
    const now = Date.now();

    const requireHost = () => {
      if (!isHost) {
        throw new OnlineHttpError(403, 'Only the table host can perform this action.');
      }
    };

    const requireNotPaused = () => {
      if (room.status === 'paused') {
        throw new OnlineHttpError(409, 'Table is currently paused by the host.');
      }
    };

    const recordIdempotentAndSave = (updateActivity = true) => {
      room.seenActionIds.push(cleanActionId);
      if (room.seenActionIds.length > MAX_ACTION_CACHE) {
        room.seenActionIds = room.seenActionIds.slice(-MAX_ACTION_CACHE);
      }
      if (updateActivity) {
        room.lastActivityAt = now;
      }
      this.persist();
    };

    switch (payload.kind) {
      case 'keep-alive': {
        recordIdempotentAndSave(true);
        return {
          room,
          toast: {
            level: 'success',
            title: 'Session resumed',
            description: 'Online room inactivity timer refreshed.',
            dedupeKey: `online-keepalive:${roomId}:${Math.floor(now / 10000)}`,
          },
        };
      }

      case 'set-ready': {
        if (room.status !== 'lobby') {
          throw new OnlineHttpError(409, 'Ready status only applies in the lobby.');
        }
        actorPresence.ready = Boolean(payload.ready);
        recordIdempotentAndSave(true);
        return { room };
      }

      case 'host-set-card-mode': {
        requireHost();
        if (room.status !== 'lobby') {
          throw new OnlineHttpError(409, 'Table mode can only be changed before the game starts.');
        }
        const nextMode: OnlineCardMode = payload.cardMode === 'cards' ? 'cards' : 'coins-only';
        room.config.cardMode = nextMode;
        if (nextMode === 'cards') {
          room.config.bettingConfig.rounds = ['Pre-Flop', 'Flop', 'Turn', 'River'];
        }
        addAuditEvent(
          room,
          'card-mode-updated',
          nextMode === 'cards'
            ? `${actorPresence.name} switched table mode to With Cards (Texas Hold'em).`
            : `${actorPresence.name} switched table mode to Only Virtual Coins.`,
          { playerId, name: actorPresence.name }
        );
        recordIdempotentAndSave(true);
        return { room };
      }

      case 'host-regenerate-invite': {
        requireHost();
        const nextToken = generateInviteToken(6);
        room.inviteToken = nextToken;
        room.inviteTokenHash = sha256Hex(nextToken);
        room.inviteRevoked = false;
        addAuditEvent(room, 'invite-regenerated', `${actorPresence.name} generated a new invite link.`, {
          playerId,
          name: actorPresence.name,
        });
        recordIdempotentAndSave(true);
        return {
          room,
          toast: {
            level: 'info',
            title: 'Invite link regenerated',
            description: 'Previous invite links are now invalid.',
          },
        };
      }

      case 'host-revoke-invite': {
        requireHost();
        room.inviteRevoked = Boolean(payload.revoked);
        addAuditEvent(
          room,
          'invite-revoked',
          room.inviteRevoked
            ? `${actorPresence.name} paused/revoked room invites.`
            : `${actorPresence.name} re-enabled room invites.`,
          { playerId, name: actorPresence.name }
        );
        recordIdempotentAndSave(true);
        return { room };
      }

      case 'host-regenerate-code': {
        requireHost();
        if (room.roomCodeHash) {
          room.revokedRoomCodeHashes = [
            room.roomCodeHash,
            ...(room.revokedRoomCodeHashes ?? []),
          ].slice(0, 25);
        }
        const nextCode = generateRoomCode(this.rooms);
        room.roomCode = nextCode;
        room.roomCodeHash = sha256Hex(nextCode);
        room.roomCodeRevoked = false;
        addAuditEvent(
          room,
          'code-regenerated',
          `${actorPresence.name} generated a new 6-character room code.`,
          { playerId, name: actorPresence.name }
        );
        recordIdempotentAndSave(true);
        return {
          room,
          toast: {
            level: 'info',
            title: 'Room code regenerated',
            description: `New code: ${nextCode}. Previous room codes are revoked.`,
          },
        };
      }

      case 'host-revoke-code': {
        requireHost();
        room.roomCodeRevoked = Boolean(payload.revoked);
        addAuditEvent(
          room,
          'code-revoked',
          room.roomCodeRevoked
            ? `${actorPresence.name} revoked/locked the room code.`
            : `${actorPresence.name} re-enabled the room code.`,
          { playerId, name: actorPresence.name }
        );
        recordIdempotentAndSave(true);
        return {
          room,
          toast: {
            level: room.roomCodeRevoked ? 'warning' : 'success',
            title: room.roomCodeRevoked ? 'Room code revoked' : 'Room code active',
            description: room.roomCodeRevoked
              ? 'Players cannot join with the room code until re-enabled or regenerated.'
              : `Room code ${room.roomCode} is active again.`,
          },
        };
      }

      case 'host-start-game': {
        requireHost();
        if (room.status !== 'lobby') {
          throw new OnlineHttpError(409, 'Game has already started.');
        }
        if (room.presences.length < 2) {
          throw new OnlineHttpError(400, 'At least 2 seated players are required to start.');
        }

        const denoms = room.config.denominations;
        const ordered = [...room.presences].sort((a, b) => a.seatIndex - b.seatIndex);
        const tablePlayers = ordered.map((pr, idx) => {
          pr.seatIndex = idx;
          const chipInventory = buildBalancedStartingInventory(room.config.startingStack, denoms);
          const actualStack = computeInventoryTotal(chipInventory, denoms);
          return {
            profileId: pr.playerId,
            name: pr.name,
            avatarColor: pr.avatarColor,
            seatIndex: idx,
            startingStack: actualStack,
            balance: actualStack,
            chipInventory,
            currentRoundBet: 0,
            totalHandContribution: 0,
            status: 'active' as const,
            hasActedThisRound: false,
            postedBlind: false,
            postedAnte: false,
          };
        });

        const playerTotal = tablePlayers.reduce((s, p) => s + p.balance, 0);
        const bankReserveTarget = Math.round(playerTotal * room.config.bankReserveMultiplier);
        const bankInventory = buildBankReserveInventory(bankReserveTarget, denoms);
        const actualBankBalance = computeInventoryTotal(bankInventory, denoms);
        const totalSupply = playerTotal + actualBankBalance;

        const initialLedger = tablePlayers.map((tp) => ({
          id: generateId('tx'),
          timestamp: now,
          handNumber: 1,
          type: 'initial-buyin' as const,
          fromEntity: 'BANK',
          toEntity: tp.profileId,
          amount: tp.startingStack,
          note: `${tp.name} bought in for ${formatChips(tp.startingStack)} chips`,
          chipItems: denoms
            .filter((d) => (tp.chipInventory[d.id] ?? 0) > 0)
            .map((d) => ({
              denominationId: d.id,
              value: d.value,
              count: tp.chipInventory[d.id] ?? 0,
            })),
        }));

        const game: ActiveGame = {
          id: room.roomId,
          schemaVersion: CURRENT_GAME_SCHEMA_VERSION,
          startedAt: now,
          lastActivityAt: now,
          startingStack: tablePlayers[0]?.startingStack ?? room.config.startingStack,
          totalChipSupply: totalSupply,
          bankBalance: actualBankBalance,
          bankInventory,
          potInventory: createEmptyInventory(denoms),
          denominations: denoms,
          bettingConfig: room.config.bettingConfig,
          players: tablePlayers,
          handNumber: 1,
          handStartedAt: now,
          dealerSeatIndex: 0,
          currentRoundIndex: 0,
          activeSeatIndex: null,
          currentHighestBet: 0,
          lastRaiseIncrement: Math.max(
            1,
            room.config.bettingConfig.bigBlind || room.config.bettingConfig.minRaiseIncrement
          ),
          lastFullRaiseBet: 0,
          raisesThisRound: 0,
          phase: 'setup-hand',
          handActions: [],
          completedHands: [],
          ledger: initialLedger,
          pendingExcessRefunds: [],
        };

        assertChipConservation(game);
        room.game = game;
        room.status = 'playing';
        room.startedAt = now;
        addAuditEvent(
          room,
          'game-started',
          `${actorPresence.name} started the online table (${tablePlayers.length} players).`,
          { playerId, name: actorPresence.name }
        );
        recordIdempotentAndSave(true);

        return { room };
      }

      case 'host-pause': {
        requireHost();
        if (room.status !== 'playing') {
          throw new OnlineHttpError(409, 'Only an active playing table can be paused.');
        }
        room.status = 'paused';
        room.pausedReason = sanitizeOptionalText(payload.reason, 80) || 'Paused by host';
        addAuditEvent(room, 'paused', `${actorPresence.name} paused the table.`, {
          playerId,
          name: actorPresence.name,
        });
        recordIdempotentAndSave(true);
        return {
          room,
          toast: {
            level: 'warning',
            title: 'Game paused',
            description: `${actorPresence.name} paused table actions.`,
          },
        };
      }

      case 'host-resume': {
        requireHost();
        if (room.status !== 'paused') {
          throw new OnlineHttpError(409, 'Table is not paused.');
        }
        room.status = 'playing';
        room.pausedReason = undefined;
        addAuditEvent(room, 'resumed', `${actorPresence.name} resumed the table.`, {
          playerId,
          name: actorPresence.name,
        });
        recordIdempotentAndSave(true);
        return {
          room,
          toast: {
            level: 'success',
            title: 'Game resumed',
            description: 'Table actions are unlocked.',
          },
        };
      }

      case 'host-board-note': {
        requireHost();
        room.boardNote = sanitizeOptionalText(payload.note, 120);
        addAuditEvent(
          room,
          'board-note-updated',
          room.boardNote
            ? `${actorPresence.name} updated table note: ${room.boardNote}`
            : `${actorPresence.name} cleared table note.`,
          { playerId, name: actorPresence.name }
        );
        recordIdempotentAndSave(true);
        return { room };
      }

      case 'host-post-blinds': {
        requireHost();
        requireNotPaused();
        if (!room.game) throw new OnlineHttpError(409, 'Game has not started.');
        const prev = room.game;
        const updated = postBlindsAndAntes(prev);
        assertChipConservation(updated);

        const flights: ChipFlightBroadcast[] = [];
        for (const p of updated.players) {
          const prevContrib =
            prev.players.find((op) => op.profileId === p.profileId)?.totalHandContribution ?? 0;
          const delta = Math.max(0, p.totalHandContribution - prevContrib);
          if (delta > 0) {
            flights.push({
              id: generateId('fly'),
              fromAnchor: `player-${p.profileId}`,
              toAnchor: 'main-pot',
              amount: delta,
              label: p.postedBlind ? 'Blind' : 'Ante',
            });
          }
        }

        room.game = updated;
        this.syncServerCardsForGameState(room);
        recordIdempotentAndSave(true);
        return { room, flights };
      }

      case 'host-start-betting': {
        requireHost();
        requireNotPaused();
        if (!room.game) throw new OnlineHttpError(409, 'Game has not started.');
        room.game = startBettingDirectly(room.game);
        this.syncServerCardsForGameState(room);
        recordIdempotentAndSave(true);
        return { room };
      }

      case 'manual-forced-post': {
        requireNotPaused();
        if (!room.game) throw new OnlineHttpError(409, 'Game has not started.');
        if (!isHost && payload.targetPlayerId !== playerId) {
          throw new OnlineHttpError(403, 'You can only post your own blinds/antes.');
        }
        const prevPlayer = room.game.players.find((p) => p.profileId === payload.targetPlayerId);
        const updated = postManualForcedBet(
          room.game,
          payload.targetPlayerId,
          payload.forcedKind
        );
        assertChipConservation(updated);
        const afterPlayer = updated.players.find((p) => p.profileId === payload.targetPlayerId);
        const delta = Math.max(0, (prevPlayer?.balance ?? 0) - (afterPlayer?.balance ?? 0));
        const flights: ChipFlightBroadcast[] =
          delta > 0
            ? [
                {
                  id: generateId('fly'),
                  fromAnchor: `player-${payload.targetPlayerId}`,
                  toAnchor: 'main-pot',
                  amount: delta,
                  label:
                    payload.forcedKind === 'small-blind'
                      ? 'SB'
                      : payload.forcedKind === 'big-blind'
                      ? 'BB'
                      : 'Ante',
                },
              ]
            : [];

        room.game = updated;
        recordIdempotentAndSave(true);
        return { room, flights };
      }

      case 'bet-action': {
        requireNotPaused();
        if (!room.game) throw new OnlineHttpError(409, 'Game has not started.');
        if (room.game.phase !== 'betting') {
          throw new OnlineHttpError(409, 'Betting is not active in the current phase.');
        }
        const seatPlayer = room.game.players.find((p) => p.profileId === playerId);
        if (!seatPlayer) {
          throw new OnlineHttpError(403, 'You are not seated in this game.');
        }
        if (room.game.activeSeatIndex !== seatPlayer.seatIndex) {
          throw new OnlineHttpError(403, 'Wait for your turn to act.');
        }

        const explicitItems = buildChipCountItems(payload.explicitItems, room.game.denominations);
        const prevBalance = seatPlayer.balance;
        const cleanAmt =
          payload.amount !== undefined && Number.isFinite(Number(payload.amount))
            ? Math.round(Number(payload.amount))
            : undefined;

        let updated: ActiveGame;
        try {
          updated = applyBettingAction(
            room.game,
            playerId,
            payload.betAction,
            cleanAmt,
            explicitItems
          );
        } catch (err) {
          throw new OnlineHttpError(
            400,
            err instanceof Error ? err.message : 'Betting action rejected.'
          );
        }
        assertChipConservation(updated);

        const afterPlayer = updated.players.find((p) => p.profileId === playerId);
        const committed = Math.max(0, prevBalance - (afterPlayer?.balance ?? prevBalance));
        const flights: ChipFlightBroadcast[] = [];
        if (committed > 0) {
          const nextPots = calculatePots(updated.players, {
            isShowdown: updated.phase === 'showdown',
          }).pots;
          const targetAnchor =
            nextPots.length > 1 ? `side-pot-${nextPots.length - 1}` : 'main-pot';
          flights.push({
            id: generateId('fly'),
            fromAnchor: `player-${playerId}`,
            toAnchor: targetAnchor,
            amount: committed,
            denominationIds: explicitItems?.map((i) => i.denomination.id),
            label: nextPots.length > 1 ? `Side Pot ${nextPots.length - 1}` : undefined,
          });
        }

        room.game = updated;
        this.syncServerCardsForGameState(room);
        recordIdempotentAndSave(true);
        return { room, flights };
      }

      case 'make-change': {
        requireNotPaused();
        if (!room.game) throw new OnlineHttpError(409, 'Game has not started.');
        const giveItems = buildChipCountItems(payload.giveItems, room.game.denominations);
        const receiveItems = buildChipCountItems(payload.receiveItems, room.game.denominations);
        if (!giveItems || !receiveItems) {
          throw new OnlineHttpError(400, 'Select chips to give and receive for change.');
        }
        let updated: ActiveGame;
        try {
          updated = makeChangeWithBank(room.game, playerId, giveItems, receiveItems);
        } catch (err) {
          throw new OnlineHttpError(400, err instanceof Error ? err.message : 'Make change failed.');
        }
        assertChipConservation(updated);
        const total = giveItems.reduce((s, i) => s + i.denomination.value * i.count, 0);
        room.game = updated;
        recordIdempotentAndSave(true);
        return {
          room,
          flights: [
            {
              id: generateId('fly'),
              fromAnchor: 'bank',
              toAnchor: `player-${playerId}`,
              amount: total,
              label: 'Change',
            },
          ],
        };
      }

      case 'host-advance-round': {
        requireHost();
        requireNotPaused();
        if (!room.game) throw new OnlineHttpError(409, 'Game has not started.');
        room.game = hostAdvanceRoundOrShowdown(room.game, Boolean(payload.forceShowdown));
        assertChipConservation(room.game);
        this.syncServerCardsForGameState(room);
        recordIdempotentAndSave(true);
        return { room };
      }

      case 'host-showdown-payout': {
        requireHost();
        requireNotPaused();
        if (!room.game) throw new OnlineHttpError(409, 'Game has not started.');
        let result;
        try {
          result = confirmShowdownPayouts(
            room.game,
            payload.selections as PotWinnerSelection[]
          );
        } catch (err) {
          throw new OnlineHttpError(400, err instanceof Error ? err.message : 'Showdown payout failed.');
        }
        assertChipConservation(result.updatedGame);

        const flights: ChipFlightBroadcast[] = result.handRecord.payouts
          .filter((pay) => pay.amount > 0)
          .map((pay) => ({
            id: generateId('fly'),
            fromAnchor:
              pay.potId === 'pot-main' ? 'main-pot' : pay.potId.replace('pot-side-', 'side-pot-'),
            toAnchor: `player-${pay.playerId}`,
            amount: pay.amount,
            denominationIds: pay.chipItems?.map((c) => c.denominationId),
            label: pay.potName,
          }));

        room.game = result.updatedGame;
        recordIdempotentAndSave(true);
        return {
          room,
          flights,
        };
      }

      case 'host-next-hand': {
        requireHost();
        requireNotPaused();
        if (!room.game) throw new OnlineHttpError(409, 'Game has not started.');
        const eligible = room.game.players.filter((p) => p.balance > 0 && !p.voluntarySitOut);
        if (eligible.length < 2) {
          throw new OnlineHttpError(
            400,
            'At least 2 active players with chips are required for the next hand.'
          );
        }
        room.game = prepareNextHand(room.game);
        room.serverCardState = undefined;
        room.boardNote = '';
        assertChipConservation(room.game);
        recordIdempotentAndSave(true);
        return { room };
      }

      case 'reveal-hand': {
        if ((room.config.cardMode ?? 'coins-only') !== 'cards') {
          throw new OnlineHttpError(400, 'Card dealing is disabled in Only Virtual Coins mode.');
        }
        if (
          !room.game ||
          !room.serverCardState ||
          room.serverCardState.handNumber !== room.game.handNumber
        ) {
          throw new OnlineHttpError(409, 'No dealt cards available for this hand.');
        }
        if (room.game.phase !== 'showdown' && room.game.phase !== 'hand-complete') {
          throw new OnlineHttpError(409, 'Hands can only be shown once betting ends.');
        }
        const hole = room.serverCardState.holeCardsByPlayerId[playerId];
        if (!hole || hole.length === 0) {
          throw new OnlineHttpError(409, 'You were not dealt cards in this hand.');
        }
        if (!room.serverCardState.revealedPlayerIds.includes(playerId)) {
          room.serverCardState.revealedPlayerIds.push(playerId);
        }
        recordIdempotentAndSave(true);
        return {
          room,
          toast: {
            level: 'info',
            title: `${actorPresence.name} showed their hand`,
            dedupeKey: `reveal:${roomId}:${room.game.handNumber}:${playerId}`,
          },
        };
      }

      case 'host-sit-out': {
        requireHost();
        if (!room.game) throw new OnlineHttpError(409, 'Game has not started.');
        try {
          room.game = setPlayerSittingOut(
            room.game,
            payload.targetPlayerId,
            Boolean(payload.sittingOut)
          );
        } catch (err) {
          throw new OnlineHttpError(400, err instanceof Error ? err.message : 'Unable to update seat.');
        }
        assertChipConservation(room.game);
        recordIdempotentAndSave(true);
        return { room };
      }

      case 'host-rebuy': {
        requireHost();
        if (!room.game) throw new OnlineHttpError(409, 'Game has not started.');
        const amt = Math.round(Number(payload.amount));
        if (!Number.isFinite(amt) || amt <= 0 || amt > 1_000_000_000) {
          throw new OnlineHttpError(400, 'Rebuy amount must be positive.');
        }
        try {
          room.game = rebuyPlayerFromBank(
            room.game,
            payload.targetPlayerId,
            amt,
            payload.mintIfBankShort ?? true
          );
        } catch (err) {
          throw new OnlineHttpError(400, err instanceof Error ? err.message : 'Rebuy failed.');
        }
        assertChipConservation(room.game);
        recordIdempotentAndSave(true);
        return {
          room,
          flights: [
            {
              id: generateId('fly'),
              fromAnchor: 'bank',
              toAnchor: `player-${payload.targetPlayerId}`,
              amount: amt,
              label: 'Rebuy',
            },
          ],
          toast: {
            level: 'success',
            title: 'Chips distributed successfully',
            description: `Issued ${formatChips(amt)} rebuy chips from Bank.`,
          },
        };
      }

      case 'host-remove-seat': {
        requireHost();
        if (payload.targetPlayerId === room.hostPlayerId) {
          throw new OnlineHttpError(400, 'Transfer host before removing yourself, or End Session.');
        }
        const target = room.presences.find((p) => p.playerId === payload.targetPlayerId);
        if (!target) {
          throw new OnlineHttpError(404, 'Seat not found.');
        }
        if (room.game) {
          try {
            room.game = removePlayerFromTable(room.game, payload.targetPlayerId);
          } catch (err) {
            throw new OnlineHttpError(400, err instanceof Error ? err.message : 'Unable to remove player.');
          }
          assertChipConservation(room.game);
        } else if (room.presences.length <= 1) {
          throw new OnlineHttpError(400, 'Cannot remove the last seat.');
        }
        room.presences = room.presences.filter((p) => p.playerId !== payload.targetPlayerId);
        room.seatAuths = room.seatAuths.filter((a) => a.playerId !== payload.targetPlayerId);
        addAuditEvent(room, 'session-closed', `${target.name} was removed from the table by host.`, {
          playerId,
          name: actorPresence.name,
        });
        recordIdempotentAndSave(true);
        return {
          room,
          toast: {
            level: 'info',
            title: 'Player left table',
            description: `${target.name} left the table.`,
          },
        };
      }

      case 'host-bank-distribute': {
        requireHost();
        if (!room.game) throw new OnlineHttpError(409, 'Game has not started.');
        const amt = Math.round(Number(payload.amount));
        if (!Number.isFinite(amt) || amt <= 0 || amt > 1_000_000_000) {
          throw new OnlineHttpError(400, 'Distribution amount must be a valid positive number.');
        }
        try {
          room.game = distributeChipsFromBank(
            room.game,
            payload.targetPlayerId,
            amt,
            payload.mintIfBankShort ?? true,
            sanitizeOptionalText(payload.note, 80)
          );
        } catch (err) {
          throw new OnlineHttpError(400, err instanceof Error ? err.message : 'Bank distribution failed.');
        }
        assertChipConservation(room.game);
        recordIdempotentAndSave(true);
        return {
          room,
          flights: [
            {
              id: generateId('fly'),
              fromAnchor: 'bank',
              toAnchor: `player-${payload.targetPlayerId}`,
              amount: amt,
            },
          ],
          toast: {
            level: 'success',
            title: 'Chips distributed successfully',
            description: `Bank issued ${formatChips(amt)} chips.`,
          },
        };
      }

      case 'host-bank-collect': {
        requireHost();
        if (!room.game) throw new OnlineHttpError(409, 'Game has not started.');
        const amt = Math.round(Number(payload.amount));
        if (!Number.isFinite(amt) || amt <= 0 || amt > 1_000_000_000) {
          throw new OnlineHttpError(400, 'Collection amount must be a valid positive number.');
        }
        try {
          room.game = collectChipsToBank(
            room.game,
            payload.targetPlayerId,
            amt,
            Boolean(payload.isFullReturn),
            sanitizeOptionalText(payload.note, 80)
          );
        } catch (err) {
          throw new OnlineHttpError(400, err instanceof Error ? err.message : 'Bank collection failed.');
        }
        assertChipConservation(room.game);
        recordIdempotentAndSave(true);
        return {
          room,
          flights: [
            {
              id: generateId('fly'),
              fromAnchor: `player-${payload.targetPlayerId}`,
              toAnchor: 'bank',
              amount: amt,
            },
          ],
        };
      }

      case 'host-transfer': {
        requireHost();
        const nextHost = room.presences.find((p) => p.playerId === payload.newHostPlayerId);
        if (!nextHost) {
          throw new OnlineHttpError(404, 'Selected player is not in this room.');
        }
        if (nextHost.playerId === room.hostPlayerId) {
          throw new OnlineHttpError(400, 'That player is already the host.');
        }
        for (const p of room.presences) {
          p.isHost = p.playerId === nextHost.playerId;
        }
        const prevHostName = room.hostName;
        room.hostPlayerId = nextHost.playerId;
        room.hostName = nextHost.name;
        room.hostRecoveryCodeHash = sha256Hex(generateRecoveryCode());
        addAuditEvent(
          room,
          'host-transferred',
          `Host role transferred from ${prevHostName} to ${nextHost.name}.`,
          { playerId, name: prevHostName }
        );
        recordIdempotentAndSave(true);
        return {
          room,
          toast: {
            level: 'info',
            title: 'Host transferred',
            description: `${nextHost.name} is now the table host.`,
          },
        };
      }

      case 'claim-host-recovery': {
        const now = Date.now();
        const failState = this.recoveryFailures.get(roomId);
        if (failState && failState.lockedUntil > now) {
          const waitSec = Math.max(1, Math.ceil((failState.lockedUntil - now) / 1000));
          throw new OnlineHttpError(
            429,
            `Too many invalid host recovery attempts. Wait ${waitSec}s before trying again.`
          );
        }
        const currentHost = room.presences.find((p) => p.playerId === room.hostPlayerId);
        if (currentHost && currentHost.connected && room.hostPlayerId !== playerId) {
          throw new OnlineHttpError(
            403,
            'Current host is actively connected. Ask the host to transfer permissions.'
          );
        }
        const code = String(payload.recoveryCode ?? '').trim().toUpperCase();
        if (!constantTimeMatchHash(code, room.hostRecoveryCodeHash)) {
          const cur = failState && now - failState.firstAt <= 10 * 60_000
            ? failState
            : { count: 0, lockedUntil: 0, firstAt: now };
          const nextCount = cur.count + 1;
          this.recoveryFailures.set(roomId, {
            count: nextCount,
            lockedUntil: nextCount >= 5 ? now + 5 * 60_000 : 0,
            firstAt: cur.firstAt,
          });
          throw new OnlineHttpError(403, 'Invalid host recovery code.');
        }
        this.recoveryFailures.delete(roomId);
        const prevHostName = room.hostName;
        for (const p of room.presences) {
          p.isHost = p.playerId === playerId;
        }
        room.hostPlayerId = playerId;
        room.hostName = actorPresence.name;
        room.hostRecoveryCodeHash = sha256Hex(generateRecoveryCode());
        addAuditEvent(
          room,
          'host-transferred',
          `${actorPresence.name} recovered host role via host recovery code (previous host: ${prevHostName}).`,
          { playerId, name: actorPresence.name }
        );
        recordIdempotentAndSave(true);
        return {
          room,
          toast: {
            level: 'info',
            title: 'Host transferred',
            description: `${actorPresence.name} is now the table host.`,
          },
        };
      }

      case 'host-end-session': {
        requireHost();
        return this.closeRoom(roomId, 'manual', actorPresence.name);
      }

      default:
        throw new OnlineHttpError(400, 'Unsupported action.');
    }
  }

  public closeRoom(
    roomId: string,
    reason: SessionClosureReason,
    actorName?: string
  ): RoomActionOutcome {
    const room = this.rooms.get(roomId);
    if (!room) {
      throw new OnlineHttpError(404, 'Room not found.');
    }
    if (room.status === 'closed') {
      const existing = this.history.find((h) => h.roomId === roomId || h.id === roomId);
      return {
        room,
        closedSummary: existing,
        closedRefundInfo: {
          closureReason: reason,
          unfinishedHandRefunded: Boolean(existing?.unfinishedHandRefunded),
          refundedTotal: 0,
        },
      };
    }

    const now = Date.now();
    const reconnectionEvents = room.events.filter((e) => e.kind === 'player-reconnected');
    const hostTransferEvents = room.events.filter((e) => e.kind === 'host-transferred');

    addAuditEvent(
      room,
      'session-closed',
      reason === 'inactivity-2h'
        ? 'Online room closed automatically after 2 hours of inactivity.'
        : `Online session ended by ${actorName || room.hostName}.`
    );

    let summary: CompletedGameSummary;
    let unfinishedHandRefunded = false;
    let refundedTotal = 0;

    if (room.game) {
      const closure = closeGameSession(room.game, [], reason, now);
      unfinishedHandRefunded = closure.unfinishedHandRefunded;
      refundedTotal = closure.refundedTotal;
      summary = {
        ...closure.summary,
        isOnline: true,
        roomId: room.roomId,
        roomName: room.roomName,
        hostPlayerId: room.hostPlayerId,
        hostName: room.hostName,
        reconnectionEvents,
        hostTransferEvents,
      };
    } else {
      summary = {
        id: room.roomId,
        startedAt: room.createdAt,
        endedAt: now,
        closureReason: reason,
        unfinishedHandRefunded: false,
        bankFinalBalance: 0,
        totalChipSupply: 0,
        denominations: room.config.denominations,
        bettingFormat: room.config.bettingConfig.format,
        smallBlind: room.config.bettingConfig.smallBlind,
        bigBlind: room.config.bettingConfig.bigBlind,
        ante: room.config.bettingConfig.ante,
        handsPlayed: 0,
        totalPotsAwarded: 0,
        largestPot: 0,
        topWinnerIds: [],
        topWinnerNames: ['—'],
        players: room.presences.map((p) => ({
          profileId: p.playerId,
          name: p.name,
          avatarColor: p.avatarColor,
          startingStack: room.config.startingStack,
          totalAddedFromBank: 0,
          totalReturnedToBank: 0,
          finalBalance: room.config.startingStack,
          netProfit: 0,
          handsWon: 0,
          biggestPotWon: 0,
        })),
        hands: [],
        ledger: [],
        isOnline: true,
        roomId: room.roomId,
        roomName: room.roomName,
        hostPlayerId: room.hostPlayerId,
        hostName: room.hostName,
        reconnectionEvents,
        hostTransferEvents,
      };
    }

    room.status = 'closed';
    room.endedAt = now;
    room.closureReason = reason;
    room.inviteRevoked = true;
    room.roomCodeRevoked = true;

    this.history = [
      summary,
      ...this.history.filter((h) => h.id !== summary.id && h.roomId !== summary.roomId),
    ];
    this.persist();

    return {
      room,
      closedSummary: summary,
      closedRefundInfo: {
        closureReason: reason,
        unfinishedHandRefunded,
        refundedTotal,
      },
    };
  }

  public getCompletedSummaryForRoom(roomId: string): CompletedGameSummary | null {
    return this.history.find((h) => h.roomId === roomId || h.id === roomId) ?? null;
  }

  public getHistoryForRooms(roomIds: string[]): CompletedGameSummary[] {
    if (roomIds.length === 0) return [];
    const set = new Set(roomIds);
    return this.history.filter((h) => set.has(h.roomId ?? h.id));
  }

  /**
   * Periodic sweep distinguishing individual player stale heartbeats vs room-wide 2h inactivity.
   */
  public sweepRooms(now = Date.now()): {
    stalePresenceRooms: Array<{ room: ServerOnlineRoom; disconnectedNames: string[] }>;
    warningRooms: Array<{
      room: ServerOnlineRoom;
      remainingMs: number;
      hasActiveHand: boolean;
      activePotTotal: number;
    }>;
    closedRooms: Array<{
      room: ServerOnlineRoom;
      summary: CompletedGameSummary;
      unfinishedHandRefunded: boolean;
      refundedTotal: number;
    }>;
  } {
    const stalePresenceRooms: Array<{ room: ServerOnlineRoom; disconnectedNames: string[] }> = [];
    const warningRooms: Array<{
      room: ServerOnlineRoom;
      remainingMs: number;
      hasActiveHand: boolean;
      activePotTotal: number;
    }> = [];
    const closedRooms: Array<{
      room: ServerOnlineRoom;
      summary: CompletedGameSummary;
      unfinishedHandRefunded: boolean;
      refundedTotal: number;
    }> = [];

    let changed = false;

    for (const [roomId, room] of this.rooms.entries()) {
      if (room.status === 'closed') {
        const closedAt = room.endedAt ?? room.lastActivityAt;
        if (now - closedAt > 24 * 60 * 60_000) {
          this.rooms.delete(roomId);
          this.recoveryFailures.delete(roomId);
          changed = true;
        }
        continue;
      }

      const disconnectedNames: string[] = [];
      for (const p of room.presences) {
        if (p.connected && now - p.lastSeenAt > HEARTBEAT_STALE_MS) {
          p.connected = false;
          p.disconnectedAt = now;
          disconnectedNames.push(p.name);
          addAuditEvent(room, 'player-disconnected', `${p.name} timed out (connection lost).`, {
            playerId: p.playerId,
            name: p.name,
          });
          changed = true;
        }
      }
      if (disconnectedNames.length > 0) {
        stalePresenceRooms.push({ room, disconnectedNames });
      }

      const elapsed = Math.max(0, now - room.lastActivityAt);
      if (elapsed >= INACTIVITY_TIMEOUT_MS) {
        const outcome = this.closeRoom(room.roomId, 'inactivity-2h');
        if (outcome.closedSummary && outcome.closedRefundInfo) {
          closedRooms.push({
            room: outcome.room,
            summary: outcome.closedSummary,
            unfinishedHandRefunded: outcome.closedRefundInfo.unfinishedHandRefunded,
            refundedTotal: outcome.closedRefundInfo.refundedTotal,
          });
        }
        changed = true;
      } else if (
        elapsed >= INACTIVITY_WARNING_MS &&
        room.lastWarningEpoch !== room.lastActivityAt
      ) {
        room.lastWarningEpoch = room.lastActivityAt;
        const inspection = room.game
          ? hasUnfinishedActiveHand(room.game)
          : { isActive: false, activePotTotal: 0 };
        warningRooms.push({
          room,
          remainingMs: Math.max(0, INACTIVITY_TIMEOUT_MS - elapsed),
          hasActiveHand: inspection.isActive,
          activePotTotal: inspection.activePotTotal,
        });
        changed = true;
      }
    }

    if (changed) {
      this.persist();
    }

    return { stalePresenceRooms, warningRooms, closedRooms };
  }
}
