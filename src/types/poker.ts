export type AppSection =
  | 'dashboard'
  | 'start-game'
  | 'players'
  | 'table'
  | 'bank'
  | 'pots'
  | 'history'
  | 'settings'
  | 'online-lobby'
  | 'online-table';

export type BettingFormat = 'no-limit' | 'pot-limit' | 'fixed-limit' | 'custom';

export type ChipAppearance = 'classic-clay' | 'monte-carlo' | 'royal-crown';

export type PlayerSeatStatus = 'active' | 'folded' | 'all-in' | 'sitting-out';

export type HandPhase =
  | 'setup-hand'
  | 'betting'
  | 'showdown'
  | 'hand-complete';

export interface PlayerProfile {
  id: string;
  name: string;
  createdAt: number;
  gamesPlayed: number;
  handsWon: number;
  totalNetWinnings: number;
  avatarColor: string;
}

export interface ChipDenomination {
  id: string;
  value: number;
  color: string;
  accentColor: string;
  label: string;
}

export interface BettingConfig {
  format: BettingFormat;
  smallBlind: number;
  bigBlind: number;
  ante: number;
  fixedBetSmall: number;
  fixedBetBig: number;
  minRaiseIncrement: number;
  maxRaisesPerRound: number | null;
  rounds: string[];
}

export interface TablePlayer {
  profileId: string;
  name: string;
  avatarColor: string;
  seatIndex: number;
  startingStack: number;
  balance: number;
  chipInventory: Record<string, number>;
  currentRoundBet: number;
  totalHandContribution: number;
  status: PlayerSeatStatus;
  hasActedThisRound: boolean;
  postedBlind: boolean;
  postedAnte: boolean;
  voluntarySitOut?: boolean;
}

export interface Pot {
  id: string;
  name: string;
  amount: number;
  eligiblePlayerIds: string[];
  capPerPlayer: number;
  chipInventory?: Record<string, number>;
}

export type SessionClosureReason = 'manual' | 'inactivity-2h';

export type LedgerTransactionType =
  | 'initial-buyin'
  | 'bank-distribute'
  | 'bank-collect'
  | 'player-transfer'
  | 'bank-return'
  | 'bank-change'
  | 'supply-mint'
  | 'post-ante'
  | 'post-blind'
  | 'bet'
  | 'call'
  | 'raise'
  | 'check'
  | 'fold'
  | 'all-in'
  | 'excess-refund'
  | 'session-end-refund'
  | 'payout'
  | 'audit-adjustment';

export interface LedgerTransaction {
  id: string;
  timestamp: number;
  handNumber: number;
  type: LedgerTransactionType;
  fromEntity: string;
  toEntity: string;
  amount: number;
  note: string;
  reversedTransactionId?: string;
  chipItems?: Array<{ denominationId: string; value: number; count: number }>;
}

export interface HandActionRecord {
  id: string;
  playerId: string;
  playerName: string;
  action: string;
  amount: number;
  round: string;
  timestamp: number;
}

export interface PotPayoutRecord {
  potId: string;
  potName: string;
  playerId: string;
  playerName: string;
  amount: number;
  chipItems?: Array<{ denominationId: string; value: number; count: number }>;
}

export interface HandRecord {
  handNumber: number;
  startedAt: number;
  endedAt: number;
  dealerSeatIndex: number;
  pots: Pot[];
  totalPot: number;
  payouts: PotPayoutRecord[];
  actions: HandActionRecord[];
}

export const CURRENT_GAME_SCHEMA_VERSION = 2;

export interface ActiveGame {
  id: string;
  schemaVersion?: number;
  startedAt: number;
  lastActivityAt?: number;
  startingStack: number;
  totalChipSupply: number;
  bankBalance: number;
  bankInventory: Record<string, number>;
  potInventory: Record<string, number>;
  potInventories?: Record<string, Record<string, number>>;
  denominations: ChipDenomination[];
  bettingConfig: BettingConfig;
  players: TablePlayer[];
  handNumber: number;
  handStartedAt: number;
  dealerSeatIndex: number;
  currentRoundIndex: number;
  activeSeatIndex: number | null;
  currentHighestBet: number;
  lastRaiseIncrement: number;
  lastFullRaiseBet: number;
  raisesThisRound: number;
  phase: HandPhase;
  handActions: HandActionRecord[];
  completedHands: HandRecord[];
  ledger: LedgerTransaction[];
  pendingExcessRefunds: Array<{ playerId: string; playerName: string; amount: number }>;
}

export interface CompletedGamePlayerSummary {
  profileId: string;
  name: string;
  avatarColor: string;
  startingStack: number;
  totalAddedFromBank: number;
  totalReturnedToBank: number;
  finalBalance: number;
  finalChipInventory?: Record<string, number>;
  netProfit: number;
  handsWon: number;
  biggestPotWon: number;
}

export interface CompletedGameSummary {
  id: string;
  startedAt: number;
  endedAt: number;
  closureReason?: SessionClosureReason;
  unfinishedHandRefunded?: boolean;
  unfinishedHandNumber?: number;
  bankFinalBalance?: number;
  bankFinalInventory?: Record<string, number>;
  totalChipSupply?: number;
  denominations?: ChipDenomination[];
  bettingFormat: BettingFormat;
  smallBlind: number;
  bigBlind: number;
  ante: number;
  handsPlayed: number;
  totalPotsAwarded: number;
  largestPot: number;
  topWinnerIds: string[];
  topWinnerNames: string[];
  players: CompletedGamePlayerSummary[];
  hands: HandRecord[];
  ledger?: LedgerTransaction[];
  isOnline?: boolean;
  roomId?: string;
  roomName?: string;
  hostPlayerId?: string;
  hostName?: string;
  reconnectionEvents?: OnlineAuditEvent[];
  hostTransferEvents?: OnlineAuditEvent[];
}

export type OnlineRoomStatus = 'lobby' | 'playing' | 'paused' | 'closed';

export interface OnlinePlayerPresence {
  playerId: string;
  name: string;
  avatarColor: string;
  seatIndex: number;
  connected: boolean;
  ready: boolean;
  joinedAt: number;
  lastSeenAt: number;
  disconnectedAt?: number;
  isHost: boolean;
}

export type OnlineAuditEventKind =
  | 'room-created'
  | 'player-joined'
  | 'player-reconnected'
  | 'player-disconnected'
  | 'game-started'
  | 'paused'
  | 'resumed'
  | 'host-transferred'
  | 'invite-regenerated'
  | 'invite-revoked'
  | 'code-regenerated'
  | 'code-revoked'
  | 'board-note-updated'
  | 'card-mode-updated'
  | 'session-closed';

export interface OnlineAuditEvent {
  id: string;
  timestamp: number;
  kind: OnlineAuditEventKind;
  actorId?: string;
  actorName?: string;
  message: string;
}

export interface ChipFlightBroadcast {
  id: string;
  fromAnchor: string;
  toAnchor: string;
  amount: number;
  denominationIds?: string[];
  label?: string;
}

export type OnlineCardMode = 'coins-only' | 'cards';

export type CardSuit = 'spades' | 'hearts' | 'diamonds' | 'clubs';
export type CardRank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export interface PlayingCard {
  suit: CardSuit;
  rank: CardRank;
}

export interface OnlineEvaluatedHand {
  categoryRank: number;
  categoryName: string;
  detail: string;
  bestFive: PlayingCard[];
}

export interface OnlineCardTableView {
  mode: OnlineCardMode;
  handNumber: number;
  boardCards: PlayingCard[];
  myHoleCards: PlayingCard[];
  playerCardCounts: Record<string, number>;
  revealedHoleCards: Record<string, PlayingCard[]>;
  evaluatedHands?: Record<string, OnlineEvaluatedHand>;
  recommendedPotWinners?: Record<string, string[]>;
}

export interface OnlineRoomConfig {
  roomName: string;
  maxPlayers: number;
  startingStack: number;
  bankReserveMultiplier: number;
  denominations: ChipDenomination[];
  bettingConfig: BettingConfig;
  cardMode?: OnlineCardMode;
}

export interface OnlineRoomPublicView {
  roomId: string;
  roomName: string;
  status: OnlineRoomStatus;
  hostPlayerId: string;
  hostName: string;
  maxPlayers: number;
  config: OnlineRoomConfig;
  inviteToken?: string;
  inviteRevoked: boolean;
  roomCode?: string;
  roomCodeRevoked?: boolean;
  createdAt: number;
  startedAt?: number;
  endedAt?: number;
  lastActivityAt: number;
  boardNote: string;
  pausedReason?: string;
  presences: OnlinePlayerPresence[];
  game: ActiveGame | null;
  cardTable?: OnlineCardTableView;
  events: OnlineAuditEvent[];
  closureReason?: SessionClosureReason;
}

export interface OnlineInvitePreview {
  roomId: string;
  roomName: string;
  hostName: string;
  status: OnlineRoomStatus;
  maxPlayers: number;
  seatedCount: number;
  availableSeats: number;
  startingStack: number;
  bettingFormat: BettingFormat;
  smallBlind: number;
  bigBlind: number;
  ante: number;
  cardMode?: OnlineCardMode;
  seatedNames: string[];
  canJoin: boolean;
  joinBlockedReason?: string;
}

export interface OnlinePlayerCredentials {
  roomId: string;
  roomName: string;
  playerId: string;
  playerToken: string;
  playerName: string;
  isHost: boolean;
  hostRecoveryCode?: string;
  lastJoinedAt: number;
}

export interface OnlineCreateRoomPayload {
  hostName: string;
  hostAvatarColor?: string;
  roomName: string;
  maxPlayers: number;
  startingStack: number;
  bankReserveMultiplier: number;
  denominations: ChipDenomination[];
  bettingConfig: BettingConfig;
  cardMode?: OnlineCardMode;
}

export interface OnlineChipCountInput {
  denominationId: string;
  count: number;
}

export type WsClientMessage =
  | {
      type: 'auth';
      roomId: string;
      playerToken: string;
    }
  | {
      type: 'ping';
      ts: number;
    }
  | {
      type: 'action';
      actionId: string;
      payload:
        | { kind: 'set-ready'; ready: boolean }
        | { kind: 'keep-alive' }
        | { kind: 'host-set-card-mode'; cardMode: OnlineCardMode }
        | { kind: 'host-start-game' }
        | { kind: 'host-post-blinds' }
        | { kind: 'host-start-betting' }
        | { kind: 'host-advance-round'; forceShowdown?: boolean }
        | {
            kind: 'host-showdown-payout';
            selections: Array<{
              potId: string;
              mode: 'equal' | 'custom';
              winnerIds: string[];
              customAmounts: Record<string, number>;
              oddChipOrderIds?: string[];
            }>;
          }
        | { kind: 'host-next-hand' }
        | { kind: 'reveal-hand' }
        | { kind: 'host-pause'; reason?: string }
        | { kind: 'host-resume' }
        | { kind: 'host-board-note'; note: string }
        | { kind: 'host-sit-out'; targetPlayerId: string; sittingOut: boolean }
        | { kind: 'host-rebuy'; targetPlayerId: string; amount: number; mintIfBankShort?: boolean }
        | { kind: 'host-remove-seat'; targetPlayerId: string }
        | {
            kind: 'host-bank-distribute';
            targetPlayerId: string;
            amount: number;
            mintIfBankShort?: boolean;
            note?: string;
          }
        | {
            kind: 'host-bank-collect';
            targetPlayerId: string;
            amount: number;
            isFullReturn?: boolean;
            note?: string;
          }
        | { kind: 'host-transfer'; newHostPlayerId: string }
        | { kind: 'claim-host-recovery'; recoveryCode: string }
        | { kind: 'host-regenerate-invite' }
        | { kind: 'host-revoke-invite'; revoked: boolean }
        | { kind: 'host-regenerate-code' }
        | { kind: 'host-revoke-code'; revoked: boolean }
        | { kind: 'host-end-session' }
        | {
            kind: 'manual-forced-post';
            targetPlayerId: string;
            forcedKind: 'ante' | 'small-blind' | 'big-blind';
          }
        | {
            kind: 'bet-action';
            betAction: 'check' | 'bet' | 'call' | 'raise' | 'fold' | 'all-in';
            amount?: number;
            explicitItems?: OnlineChipCountInput[];
            fromBettingArea?: boolean;
          }
        | {
            kind: 'make-change';
            giveItems: OnlineChipCountInput[];
            receiveItems: OnlineChipCountInput[];
          };
    };

export type WsServerMessage =
  | {
      type: 'pong';
      ts: number;
      serverNow: number;
    }
  | {
      type: 'auth:ok';
      room: OnlineRoomPublicView;
      playerId: string;
      serverNow: number;
    }
  | {
      type: 'room:state';
      room: OnlineRoomPublicView;
      flights?: ChipFlightBroadcast[];
      toast?: {
        level: 'success' | 'info' | 'warning' | 'error';
        title: string;
        description?: string;
        dedupeKey?: string;
      };
      serverNow: number;
    }
  | {
      type: 'action:ack';
      actionId: string;
      ok: boolean;
      error?: string;
    }
  | {
      type: 'room:inactivity-warning';
      roomId: string;
      remainingMs: number;
      hasActiveHand: boolean;
      activePotTotal: number;
    }
  | {
      type: 'room:closed';
      roomId: string;
      summary: CompletedGameSummary;
      closureReason: SessionClosureReason;
      unfinishedHandRefunded: boolean;
      refundedTotal: number;
    }
  | {
      type: 'error';
      code: string;
      message: string;
    };

export interface AppSettings {
  soundEnabled: boolean;
  animationsEnabled: boolean;
  theme: 'dark' | 'light' | 'celestial';
  chipAppearance: ChipAppearance;
  defaultDenominations: ChipDenomination[];
  defaultSmallBlind: number;
  defaultBigBlind: number;
  defaultAnte: number;
  defaultStartingStack: number;
  defaultBettingConfig: BettingConfig;
}

export interface PokerVaultBackup {
  version: number;
  exportedAt: number;
  players: PlayerProfile[];
  activeGame: ActiveGame | null;
  history: CompletedGameSummary[];
  settings: AppSettings;
}

export const DEFAULT_DENOMINATIONS: ChipDenomination[] = [
  { id: 'chip-1', value: 1, color: '#F2EFE9', accentColor: '#1E293B', label: 'White' },
  { id: 'chip-5', value: 5, color: '#B91C1C', accentColor: '#F5F2EB', label: 'Red' },
  { id: 'chip-10', value: 10, color: '#1D4ED8', accentColor: '#F5F2EB', label: 'Blue' },
  { id: 'chip-25', value: 25, color: '#15803D', accentColor: '#F5F2EB', label: 'Green' },
  { id: 'chip-100', value: 100, color: '#18181B', accentColor: '#D4AF37', label: 'Black' },
  { id: 'chip-500', value: 500, color: '#6D28D9', accentColor: '#F5F2EB', label: 'Purple' },
  { id: 'chip-1000', value: 1000, color: '#C89B2B', accentColor: '#111827', label: 'Gold' },
];

export const DEFAULT_BETTING_CONFIG: BettingConfig = {
  format: 'no-limit',
  smallBlind: 10,
  bigBlind: 20,
  ante: 0,
  fixedBetSmall: 20,
  fixedBetBig: 40,
  minRaiseIncrement: 20,
  maxRaisesPerRound: null,
  rounds: ['Pre-Flop', 'Flop', 'Turn', 'River'],
};

export const DEFAULT_SETTINGS: AppSettings = {
  soundEnabled: true,
  animationsEnabled: true,
  theme: 'dark',
  chipAppearance: 'classic-clay',
  defaultDenominations: DEFAULT_DENOMINATIONS,
  defaultSmallBlind: 10,
  defaultBigBlind: 20,
  defaultAnte: 0,
  defaultStartingStack: 2500,
  defaultBettingConfig: DEFAULT_BETTING_CONFIG,
};
