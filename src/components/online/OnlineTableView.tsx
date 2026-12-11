import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
  Award,
  Coins,
  Copy,
  Crown,
  Edit3,
  Eye,
  Flag,
  Globe,
  KeyRound,
  PauseCircle,
  Play,
  PlayCircle,
  ShieldCheck,
  SkipForward,
  UserMinus,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  BettingActionType,
  getBlindPositions,
  getSortedSeatedPlayers,
  getTotalPotAmount,
  getValidActions,
} from '../../engine/bettingEngine';
import {
  ChipCountItem,
  computeInventoryTotal,
  createEmptyInventory,
  decomposeAmountToInventory,
  hasInventory,
  inventoryToItems,
  itemsToInventory,
  normalizeInventory,
  selectExactOrClosestFromInventory,
} from '../../engine/chipInventory';
import { PotWinnerSelection } from '../../engine/payoutEngine';
import { calculatePotsWithInventory } from '../../engine/potCalculator';
import { useViewportOrientation } from '../../hooks/useViewportOrientation';
import {
  buildInviteUrl,
  OnlineActionPayload,
  SocketConnectionStatus,
} from '../../services/onlineClient';
import {
  AppSettings,
  ChipDenomination,
  ChipFlightBroadcast,
  OnlinePlayerCredentials,
  OnlineRoomPublicView,
  TablePlayer,
} from '../../types/poker';
import { formatChips, generateId } from '../../utils/format';
import { soundEngine } from '../../utils/sound';
import { SeatRotationDeg, TableEdge } from '../../utils/seatLayout';
import { ActiveChipDrag, DragChipItem, DropTargetInfo, useChipDrag } from '../chips/ChipDragProvider';
import { ConfirmDialog, ToastPayload, ToastType } from '../ui/ConfirmDialog';
import { CommunityBoard } from '../ui/PlayingCard';
import { ChipStack, PokerChip } from '../ui/PokerChip';
import { SelectDropdown } from '../ui/SelectDropdown';
import { MakeChangeModal } from './../table/MakeChangeModal';
import { PlayerBettingZone } from './../table/PlayerBettingZone';
import { RotatedSeatFrame } from './../table/RotatedSeatFrame';
import { ShowdownModal } from './../table/ShowdownModal';
import { WinnerCelebrationOverlay } from './../table/WinnerCelebrationOverlay';
import { MobileOnlineTableView } from '../mobile/MobileOnlineTableView';


interface OnlineTableViewProps {
  room: OnlineRoomPublicView;
  credentials: OnlinePlayerCredentials;
  settings: AppSettings;
  socketStatus: SocketConnectionStatus;
  incomingFlights: ChipFlightBroadcast[];
  onSendAction: (payload: OnlineActionPayload) => Promise<void>;
  onLeaveToDashboard: () => void;
  onRequestEndRoom: () => void;
  onNotify: (input: string | ToastPayload, type?: ToastType) => void;
}

interface ChipFlight {
  id: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  chips: ChipDenomination[];
  amount: number;
  label?: string;
}

interface OnlineSeatPlacement {
  player: TablePlayer;
  edge: TableEdge;
  rotation: SeatRotationDeg;
  xPct?: number;
  yPct?: number;
}

function clampToViewport(pt: { x: number; y: number }): { x: number; y: number } {
  if (typeof window === 'undefined') return pt;
  return {
    x: Math.max(28, Math.min(window.innerWidth - 28, pt.x)),
    y: Math.max(28, Math.min(window.innerHeight - 28, pt.y)),
  };
}

function getAnchorCenter(anchor: string): { x: number; y: number } {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return { x: 200, y: 200 };
  }
  const el = document.querySelector(`[data-flight-anchor="${anchor}"]`);
  if (el instanceof HTMLElement) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return clampToViewport({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    }
  }
  const potFallback =
    anchor !== 'pot' ? document.querySelector('[data-flight-anchor="pot"]') : null;
  if (potFallback instanceof HTMLElement) {
    const rect = potFallback.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return clampToViewport({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    }
  }
  return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}

/**
 * Rotates table seat order so the viewing player is always anchored at the bottom (0 deg).
 * Opponents appear clockwise around the top/sides.
 * In 2-player portrait mode on mobile, the remote opponent sits at top rotated 180 deg facing inward.
 */
function rotatePlayersForViewer(sortedPlayers: TablePlayer[], myPlayerId: string): TablePlayer[] {
  const idx = sortedPlayers.findIndex((p) => p.profileId === myPlayerId);
  if (idx <= 0) return sortedPlayers;
  return [...sortedPlayers.slice(idx), ...sortedPlayers.slice(0, idx)];
}

const OPPONENT_OVAL_SLOTS: Record<number, Array<{ edge: TableEdge; xPct: number; yPct: number }>> = {
  1: [{ edge: 'top', xPct: 50, yPct: 14 }],
  2: [
    { edge: 'top', xPct: 28, yPct: 16 },
    { edge: 'top', xPct: 72, yPct: 16 },
  ],
  3: [
    { edge: 'left', xPct: 13, yPct: 48 },
    { edge: 'top', xPct: 50, yPct: 14 },
    { edge: 'right', xPct: 87, yPct: 48 },
  ],
  4: [
    { edge: 'left', xPct: 13, yPct: 50 },
    { edge: 'top', xPct: 33, yPct: 15 },
    { edge: 'top', xPct: 67, yPct: 15 },
    { edge: 'right', xPct: 87, yPct: 50 },
  ],
  5: [
    { edge: 'left', xPct: 13, yPct: 50 },
    { edge: 'top', xPct: 26, yPct: 15 },
    { edge: 'top', xPct: 50, yPct: 12 },
    { edge: 'top', xPct: 74, yPct: 15 },
    { edge: 'right', xPct: 87, yPct: 50 },
  ],
  6: [
    { edge: 'left', xPct: 12, yPct: 62 },
    { edge: 'left', xPct: 13, yPct: 28 },
    { edge: 'top', xPct: 36, yPct: 14 },
    { edge: 'top', xPct: 64, yPct: 14 },
    { edge: 'right', xPct: 87, yPct: 28 },
    { edge: 'right', xPct: 88, yPct: 62 },
  ],
  7: [
    { edge: 'left', xPct: 12, yPct: 64 },
    { edge: 'left', xPct: 12, yPct: 30 },
    { edge: 'top', xPct: 29, yPct: 14 },
    { edge: 'top', xPct: 50, yPct: 12 },
    { edge: 'top', xPct: 71, yPct: 14 },
    { edge: 'right', xPct: 88, yPct: 30 },
    { edge: 'right', xPct: 88, yPct: 64 },
  ],
};

export const OnlineTableView: React.FC<OnlineTableViewProps> = ({
  room,
  credentials,
  settings,
  socketStatus,
  incomingFlights,
  onSendAction,
  onLeaveToDashboard,
  onRequestEndRoom,
  onNotify,
}) => {
  const game = room.game;
  const viewport = useViewportOrientation();
  const { activeDrag, hoveredTarget, isHoveredValid, startDrag, registerValidator, registerDropHandler } =
    useChipDrag();

  const myPlayerId = credentials.playerId;
  const isHost = room.hostPlayerId === myPlayerId;
  const isPaused = room.status === 'paused';
  const isCardMode = (room.config.cardMode ?? 'coins-only') === 'cards';
  const cardTable = isCardMode ? room.cardTable : undefined;

  const sortedPlayers = useMemo(
    () => (game ? getSortedSeatedPlayers(game.players) : []),
    [game]
  );

  const viewerOrderedPlayers = useMemo(
    () => rotatePlayersForViewer(sortedPlayers, myPlayerId),
    [sortedPlayers, myPlayerId]
  );

  const myPlayer = useMemo(
    () => sortedPlayers.find((p) => p.profileId === myPlayerId) ?? null,
    [sortedPlayers, myPlayerId]
  );

  const opponents = useMemo(
    () => viewerOrderedPlayers.filter((p) => p.profileId !== myPlayerId),
    [viewerOrderedPlayers, myPlayerId]
  );

  const presenceById = useMemo(
    () => new Map(room.presences.map((p) => [p.playerId, p])),
    [room.presences]
  );

  const hostPresence = presenceById.get(room.hostPlayerId);

  const activePlayer = useMemo(
    () =>
      game ? sortedPlayers.find((p) => p.seatIndex === game.activeSeatIndex) ?? null : null,
    [game, sortedPlayers]
  );

  const isMyTurn = Boolean(
    game &&
      room.status === 'playing' &&
      game.phase === 'betting' &&
      activePlayer?.profileId === myPlayerId
  );

  const validLimits = useMemo(
    () => (game && activePlayer ? getValidActions(game, activePlayer) : null),
    [game, activePlayer]
  );

  const potCalc = useMemo(
    () =>
      game
        ? calculatePotsWithInventory(game.players, game.potInventory, game.denominations, {
            isShowdown: game.phase === 'showdown',
          })
        : { pots: [], totalPot: 0, mainPot: 0, unmatchedExcessByPlayer: [] },
    [game]
  );
  const totalPot = useMemo(() => (game ? getTotalPotAmount(game) : 0), [game]);
  const { smallBlindPlayer, bigBlindPlayer } = useMemo(
    () =>
      game
        ? getBlindPositions(game)
        : { dealerPlayer: undefined, smallBlindPlayer: undefined, bigBlindPlayer: undefined },
    [game]
  );

  // Staged unconfirmed chips inside the center Betting Area for MY seat
  const [stagedChips, setStagedChips] = useState<Record<string, number>>({});
  const [stagedHistory, setStagedHistory] = useState<string[]>([]);
  const [actionBusy, setActionBusy] = useState(false);

  const [showdownOpen, setShowdownOpen] = useState(false);
  const [makeChangeOpen, setMakeChangeOpen] = useState(false);
  const [seatsModalOpen, setSeatsModalOpen] = useState(false);
  const [recoveryModalOpen, setRecoveryModalOpen] = useState(false);
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [boardNoteDraft, setBoardNoteDraft] = useState(room.boardNote);
  const [editingBoardNote, setEditingBoardNote] = useState(false);

  // Seat management modal local state
  const [rebuyAmounts, setRebuyAmounts] = useState<Record<string, number>>({});
  const [bankAmount, setBankAmount] = useState<number>(room.config.bettingConfig.bigBlind * 5 || 100);
  const [bankTargetId, setBankTargetId] = useState<string>('');

  const [chipFlights, setChipFlights] = useState<ChipFlight[]>([]);
  const [potPulseKey, setPotPulseKey] = useState(0);
  const flightTimersRef = useRef<Set<number>>(new Set());
  const seenBroadcastFlightsRef = useRef<Set<string>>(new Set());

  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => void;
  } | null>(null);

  useEffect(() => {
    setBoardNoteDraft(room.boardNote);
  }, [room.boardNote]);

  useEffect(() => {
    const timers = flightTimersRef.current;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
    };
  }, []);

  // Reset staged chips when turn/round/bet level/phase/hand shifts
  useEffect(() => {
    setStagedChips({});
    setStagedHistory([]);
  }, [
    game?.activeSeatIndex,
    game?.currentRoundIndex,
    game?.currentHighestBet,
    game?.phase,
    game?.handNumber,
  ]);

  useEffect(() => {
    if (game?.phase === 'showdown' && isHost) {
      setShowdownOpen(true);
    } else if (game?.phase !== 'showdown') {
      setShowdownOpen(false);
    }
  }, [game?.phase, isHost]);

  // Play crisp card deal audio when hole cards or community board cards advance
  const prevCardCountsRef = useRef<{ hand: number; hole: number; board: number }>({
    hand: game?.handNumber ?? 0,
    hole: cardTable?.myHoleCards.length ?? 0,
    board: cardTable?.boardCards.length ?? 0,
  });

  useEffect(() => {
    if (!isCardMode || !cardTable) return;
    const handNum = game?.handNumber ?? 0;
    const holeCount = cardTable.myHoleCards.length;
    const boardCount = cardTable.boardCards.length;
    const prev = prevCardCountsRef.current;

    if (
      settings.soundEnabled &&
      (handNum !== prev.hand
        ? holeCount > 0 || boardCount > 0
        : holeCount > prev.hole || boardCount > prev.board)
    ) {
      soundEngine.play('card-deal');
    }

    prevCardCountsRef.current = { hand: handNum, hole: holeCount, board: boardCount };
  }, [
    isCardMode,
    cardTable,
    game?.handNumber,
    settings.soundEnabled,
  ]);

  const enqueueFlightPoints = useCallback(
    (
      fromPt: { x: number; y: number },
      toPt: { x: number; y: number },
      amount: number,
      explicitChips?: ChipDenomination[],
      label?: string,
      pulsePot = false
    ) => {
      if (!settings.animationsEnabled || amount <= 0 || !game) return;
      const visualChips =
        explicitChips && explicitChips.length > 0
          ? [...explicitChips].sort((a, b) => b.value - a.value).slice(0, 4).reverse()
          : inventoryToItems(
              decomposeAmountToInventory(amount, game.denominations),
              game.denominations
            )
              .slice(-4)
              .map((i) => i.denomination);

      const id = generateId('fly');
      setChipFlights((prev) => [
        ...prev.slice(-8),
        {
          id,
          fromX: fromPt.x,
          fromY: fromPt.y,
          toX: toPt.x,
          toY: toPt.y,
          chips: visualChips,
          amount,
          label,
        },
      ]);
      if (pulsePot) {
        setPotPulseKey((k) => k + 1);
      }
      const timerId = window.setTimeout(() => {
        flightTimersRef.current.delete(timerId);
        setChipFlights((prev) => prev.filter((f) => f.id !== id));
      }, 650);
      flightTimersRef.current.add(timerId);
    },
    [settings.animationsEnabled, game]
  );

  const launchAnchorFlight = useCallback(
    (
      fromAnchor: string,
      toAnchor: string,
      amount: number,
      explicitChips?: ChipDenomination[],
      label?: string
    ) => {
      if (!settings.animationsEnabled || amount <= 0) return;
      const fromPt = getAnchorCenter(fromAnchor);
      const toPt = getAnchorCenter(toAnchor);
      const pulsePot =
        toAnchor === 'pot' || toAnchor === 'main-pot' || toAnchor.startsWith('side-pot');
      enqueueFlightPoints(fromPt, toPt, amount, explicitChips, label, pulsePot);
    },
    [settings.animationsEnabled, enqueueFlightPoints]
  );

  // Trigger synchronized chip flight animations whenever server broadcasts flights
  useEffect(() => {
    if (!game || !settings.animationsEnabled || incomingFlights.length === 0) return;
    window.requestAnimationFrame(() => {
      for (const fl of incomingFlights) {
        if (seenBroadcastFlightsRef.current.has(fl.id)) continue;
        seenBroadcastFlightsRef.current.add(fl.id);
        const denoms = fl.denominationIds
          ?.map((did) => game.denominations.find((d) => d.id === did))
          .filter((d): d is ChipDenomination => Boolean(d));
        launchAnchorFlight(fl.fromAnchor, fl.toAnchor, fl.amount, denoms, fl.label);
      }
      if (seenBroadcastFlightsRef.current.size > 120) {
        seenBroadcastFlightsRef.current.clear();
      }
    });
  }, [incomingFlights, game, settings.animationsEnabled, launchAnchorFlight]);

  const dispatchAction = useCallback(
    async (payload: OnlineActionPayload): Promise<boolean> => {
      if (actionBusy) return false;
      setActionBusy(true);
      try {
        await onSendAction(payload);
        return true;
      } catch (err) {
        onNotify({
          type: 'error',
          title: 'Action rejected',
          description: err instanceof Error ? err.message : 'Unable to apply table action.',
        });
        return false;
      } finally {
        setActionBusy(false);
      }
    },
    [actionBusy, onSendAction, onNotify]
  );

  const stagedItems = useMemo(() => {
    if (!game) return [];
    return game.denominations
      .map((d) => ({ denomination: d, count: stagedChips[d.id] ?? 0 }))
      .filter((item) => item.count > 0);
  }, [game, stagedChips]);

  const stagedTotal = useMemo(
    () => stagedItems.reduce((sum, item) => sum + item.denomination.value * item.count, 0),
    [stagedItems]
  );

  const myPlayerInv = useMemo(
    () =>
      game && myPlayer
        ? normalizeInventory(myPlayer.chipInventory, game.denominations)
        : createEmptyInventory(game?.denominations ?? []),
    [game, myPlayer]
  );

  const myAvailableInv = useMemo(() => {
    if (!game) return {};
    const next = { ...myPlayerInv };
    for (const d of game.denominations) {
      next[d.id] = Math.max(0, (next[d.id] ?? 0) - (stagedChips[d.id] ?? 0));
    }
    return next;
  }, [myPlayerInv, game, stagedChips]);

  const effectiveMyBalance = myPlayer && game
    ? Math.max(0, computeInventoryTotal(myAvailableInv, game.denominations))
    : 0;

  const stagedValidation = useMemo(() => {
    if (!game || !myPlayer || !isMyTurn || !validLimits || game.phase !== 'betting') {
      return { valid: false, action: null as BettingActionType | null, label: '', reason: '' };
    }
    if (stagedTotal <= 0) {
      return {
        valid: false,
        action: null,
        label: 'Drag chips here',
        reason: 'Drag chips from your stack into the Betting Area.',
      };
    }
    if (stagedTotal > myPlayer.balance) {
      return {
        valid: false,
        action: null,
        label: 'Exceeds stack',
        reason: `Cannot bet more than ${formatChips(myPlayer.balance)} available chips.`,
      };
    }
    if (stagedTotal === myPlayer.balance && validLimits.canAllIn) {
      return {
        valid: true,
        action: 'all-in' as BettingActionType,
        label: `Confirm All-In (${formatChips(stagedTotal)})`,
        reason: '',
      };
    }
    if (validLimits.canCall && stagedTotal === validLimits.callAmount) {
      return {
        valid: true,
        action: 'call' as BettingActionType,
        label: `Confirm Call (${formatChips(stagedTotal)})`,
        reason: '',
      };
    }
    if (validLimits.canBet) {
      if (stagedTotal < validLimits.minBet) {
        return {
          valid: false,
          action: null,
          label: `Need ${formatChips(validLimits.minBet - stagedTotal)} more`,
          reason: `Minimum bet is ${formatChips(validLimits.minBet)}.`,
        };
      }
      if (stagedTotal > validLimits.maxBet) {
        return {
          valid: false,
          action: null,
          label: `Over limit by ${formatChips(stagedTotal - validLimits.maxBet)}`,
          reason: `Maximum allowed bet is ${formatChips(validLimits.maxBet)}.`,
        };
      }
      return {
        valid: true,
        action: 'bet' as BettingActionType,
        label: `Confirm Bet (${formatChips(stagedTotal)})`,
        reason: '',
      };
    }
    if (validLimits.canRaise) {
      const targetRoundBet = myPlayer.currentRoundBet + stagedTotal;
      if (validLimits.canCall && stagedTotal < validLimits.callAmount) {
        return {
          valid: false,
          action: null,
          label: `Short ${formatChips(validLimits.callAmount - stagedTotal)} to Call`,
          reason: `Need at least ${formatChips(validLimits.callAmount)} to call.`,
        };
      }
      if (targetRoundBet < validLimits.minRaiseTo) {
        return {
          valid: false,
          action: null,
          label: `Add ${formatChips(validLimits.minRaiseTo - targetRoundBet)} to Raise`,
          reason: `Minimum raise total is ${formatChips(validLimits.minRaiseTo)} (or match ${formatChips(
            validLimits.callAmount
          )} to Call).`,
        };
      }
      if (targetRoundBet > validLimits.maxRaiseTo) {
        return {
          valid: false,
          action: null,
          label: `Over limit by ${formatChips(targetRoundBet - validLimits.maxRaiseTo)}`,
          reason: `Maximum raise total is ${formatChips(validLimits.maxRaiseTo)}.`,
        };
      }
      return {
        valid: true,
        action: 'raise' as BettingActionType,
        label: `Confirm Raise To ${formatChips(targetRoundBet)}`,
        reason: '',
      };
    }
    if (validLimits.canCall && stagedTotal > validLimits.callAmount) {
      return {
        valid: false,
        action: null,
        label: `Return ${formatChips(stagedTotal - validLimits.callAmount)} to Call`,
        reason: `Raise is capped; match ${formatChips(validLimits.callAmount)} to Call.`,
      };
    }
    return {
      valid: false,
      action: null,
      label: 'Invalid wager',
      reason: 'Remove chips or adjust wager to match betting rules.',
    };
  }, [game, myPlayer, isMyTurn, validLimits, stagedTotal]);

  const addChipsToStaging = useCallback(
    (items: DragChipItem[]) => {
      if (!game || !myPlayer || !isMyTurn) return;
      const incomingTotal = items.reduce((s, i) => s + i.denomination.value * i.count, 0);
      const incomingInv = itemsToInventory(items, game.denominations);
      if (
        stagedTotal + incomingTotal > myPlayer.balance ||
        !hasInventory(myAvailableInv, incomingInv, game.denominations)
      ) {
        onNotify({
          type: 'warning',
          title: 'Insufficient chip denominations',
          description: `Cannot stage ${formatChips(incomingTotal)} from your available inventory.`,
        });
        return;
      }
      setStagedChips((prev) => {
        const next = { ...prev };
        for (const item of items) {
          next[item.denomination.id] = (next[item.denomination.id] ?? 0) + item.count;
        }
        return next;
      });
      setStagedHistory((prev) => {
        const pushed: string[] = [];
        for (const item of items) {
          for (let c = 0; c < item.count; c++) pushed.push(item.denomination.id);
        }
        return [...prev, ...pushed];
      });
      const flightChips: ChipDenomination[] = [];
      const sortedItemsDesc = [...items].sort(
        (a, b) => b.denomination.value - a.denomination.value
      );
      let stagedCount = 0;
      for (const it of sortedItemsDesc) {
        stagedCount += it.count;
        if (flightChips.length < 4 && it.count > 0) {
          flightChips.push(it.denomination);
        }
      }
      soundEngine.play(stagedCount > 1 ? 'chip-stack' : 'chip');
      launchAnchorFlight(
        `player-${myPlayer.profileId}`,
        'betting-area',
        incomingTotal,
        flightChips.reverse()
      );
    },
    [game, myPlayer, isMyTurn, stagedTotal, myAvailableInv, onNotify, launchAnchorFlight]
  );

  const removeSingleStagedChip = useCallback((denomId: string) => {
    setStagedChips((prev) => {
      const curr = prev[denomId] ?? 0;
      if (curr <= 1) {
        const copy = { ...prev };
        delete copy[denomId];
        return copy;
      }
      return { ...prev, [denomId]: curr - 1 };
    });
    setStagedHistory((prev) => {
      const idx = prev.lastIndexOf(denomId);
      if (idx === -1) return prev;
      const copy = [...prev];
      copy.splice(idx, 1);
      return copy;
    });
  }, []);

  const undoLastStagedChip = useCallback(() => {
    if (stagedHistory.length === 0) return;
    const lastId = stagedHistory[stagedHistory.length - 1];
    removeSingleStagedChip(lastId);
  }, [stagedHistory, removeSingleStagedChip]);

  const clearStagedChips = useCallback(() => {
    setStagedChips({});
    setStagedHistory([]);
  }, []);

  const setExactStagedAmount = useCallback(
    (targetAmount: number) => {
      if (!game || !myPlayer) return;
      const clamped = Math.min(myPlayer.balance, Math.max(0, Math.round(targetAmount)));
      const selected = selectExactOrClosestFromInventory(
        myPlayerInv,
        clamped,
        game.denominations
      );
      if (clamped > 0 && !selected.exact) {
        onNotify({
          type: 'warning',
          title: 'Use Make Change for exact chips',
          description: `Staged ${formatChips(selected.total)} using available denominations.`,
        });
      }
      const map: Record<string, number> = {};
      const hist: string[] = [];
      let totalCount = 0;
      for (const it of selected.items) {
        map[it.denomination.id] = it.count;
        totalCount += it.count;
        for (let i = 0; i < it.count; i++) hist.push(it.denomination.id);
      }
      setStagedChips(map);
      setStagedHistory(hist);
      if (totalCount > 0) {
        soundEngine.play(totalCount > 1 ? 'chip-stack' : 'chip');
      }
    },
    [game, myPlayer, myPlayerInv, onNotify]
  );

  // Register global drag validator & drop handler for Online Mode
  useEffect(() => {
    if (!game) return;
    const unregisterValidator = registerValidator(
      (drag: ActiveChipDrag, target: DropTargetInfo) => {
        if (isPaused) {
          return { valid: false, reason: 'Table is paused by host' };
        }
        const dragInv = itemsToInventory(drag.items, game.denominations);

        if (target.kind === 'betting-area') {
          if (drag.sourceKind !== 'player' || drag.sourceId !== myPlayerId) {
            return { valid: false, reason: 'You can only drag your own chips' };
          }
          if (!isMyTurn || !myPlayer) {
            return {
              valid: false,
              reason: activePlayer ? `Waiting for ${activePlayer.name}` : 'Betting not active',
            };
          }
          if (
            stagedTotal + drag.totalAmount > myPlayer.balance ||
            !hasInventory(myAvailableInv, dragInv, game.denominations)
          ) {
            return { valid: false, reason: 'Exceeds available chip inventory' };
          }
          return { valid: true };
        }

        if (target.kind === 'player') {
          if (drag.sourceKind === 'betting-area') {
            if (target.id !== myPlayerId) {
              return { valid: false, reason: 'Return unconfirmed chips to your own stack' };
            }
            return { valid: true };
          }
          if (drag.sourceKind === 'bank') {
            if (!isHost) {
              return { valid: false, reason: 'Only host can issue chips from Bank' };
            }
            return { valid: true };
          }
          return { valid: false, reason: 'Bet chips into Betting Area during your turn' };
        }

        if (target.kind === 'bank') {
          if (!isHost) {
            return { valid: false, reason: 'Only host can manage Chip Bank' };
          }
          if (drag.sourceKind !== 'player') {
            return { valid: false, reason: 'Drop player chips here to return to Bank' };
          }
          const sender = game.players.find((p) => p.profileId === drag.sourceId);
          if (
            game.phase === 'betting' &&
            sender &&
            (sender.status === 'active' || sender.status === 'all-in')
          ) {
            return { valid: false, reason: 'Cannot return chips while active in hand' };
          }
          const senderInv =
            drag.sourceId === myPlayerId
              ? myAvailableInv
              : normalizeInventory(sender?.chipInventory, game.denominations);
          if (
            !sender ||
            sender.balance < drag.totalAmount ||
            !hasInventory(senderInv, dragInv, game.denominations)
          ) {
            return { valid: false, reason: 'Insufficient chip inventory' };
          }
          return { valid: true };
        }

        return { valid: false };
      }
    );

    const unregisterDrop = registerDropHandler(async (drag: ActiveChipDrag, target: DropTargetInfo) => {
      if (isPaused) {
        onNotify({ type: 'warning', title: 'Table is paused', description: 'Resume before moving chips.' });
        return;
      }

      if (drag.sourceKind === 'player' && target.kind === 'betting-area') {
        if (!isMyTurn || drag.sourceId !== myPlayerId) {
          onNotify({
            type: 'warning',
            title: 'Not your turn',
            description: activePlayer ? `Waiting for ${activePlayer.name}.` : 'Betting is not active.',
          });
          return;
        }
        addChipsToStaging(drag.items);
        return;
      }

      if (drag.sourceKind === 'betting-area' && target.kind === 'player') {
        if (target.id !== myPlayerId) return;
        for (const it of drag.items) {
          for (let c = 0; c < it.count; c++) {
            removeSingleStagedChip(it.denomination.id);
          }
        }
        launchAnchorFlight('betting-area', `player-${myPlayerId}`, drag.totalAmount);
        return;
      }

      if (drag.sourceKind === 'bank' && target.kind === 'player') {
        if (!isHost) return;
        await dispatchAction({
          kind: 'host-bank-distribute',
          targetPlayerId: target.id,
          amount: drag.totalAmount,
          mintIfBankShort: true,
          note: `Host issued ${formatChips(drag.totalAmount)} from Bank`,
        });
        return;
      }

      if (drag.sourceKind === 'player' && target.kind === 'bank') {
        if (!isHost) return;
        if (drag.sourceId === myPlayerId && stagedTotal > 0) {
          clearStagedChips();
        }
        await dispatchAction({
          kind: 'host-bank-collect',
          targetPlayerId: drag.sourceId,
          amount: drag.totalAmount,
          isFullReturn: false,
          note: `Host returned ${formatChips(drag.totalAmount)} to Bank`,
        });
      }
    });

    return () => {
      unregisterValidator();
      unregisterDrop();
    };
  }, [
    registerValidator,
    registerDropHandler,
    game,
    isPaused,
    myPlayerId,
    myPlayer,
    isMyTurn,
    isHost,
    activePlayer,
    stagedTotal,
    myAvailableInv,
    addChipsToStaging,
    removeSingleStagedChip,
    clearStagedChips,
    launchAnchorFlight,
    dispatchAction,
    onNotify,
  ]);

  if (!game || !myPlayer) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-3">
        <p className="text-sm text-[var(--text-secondary)]">Synchronizing table state...</p>
      </div>
    );
  }

  const currentRoundName =
    game.bettingConfig.rounds[game.currentRoundIndex] ?? `Round ${game.currentRoundIndex + 1}`;

  const submitBetAction = async (
    action: BettingActionType,
    amount?: number,
    options?: { fromBettingArea?: boolean; explicitItems?: DragChipItem[] }
  ) => {
    if (!isMyTurn || isPaused) return;
    const ok = await dispatchAction({
      kind: 'bet-action',
      betAction: action,
      amount,
      fromBettingArea: options?.fromBettingArea,
      explicitItems: options?.explicitItems?.map((it) => ({
        denominationId: it.denomination.id,
        count: it.count,
      })),
    });
    if (ok) {
      setStagedChips({});
      setStagedHistory([]);
    }
  };

  const handleConfirmStagedBet = () => {
    if (!stagedValidation.valid || !stagedValidation.action) return;
    const opts = { fromBettingArea: true, explicitItems: stagedItems };
    if (stagedValidation.action === 'all-in') {
      void submitBetAction('all-in', undefined, opts);
    } else if (stagedValidation.action === 'call') {
      void submitBetAction('call', undefined, opts);
    } else if (stagedValidation.action === 'bet') {
      void submitBetAction('bet', stagedTotal, opts);
    } else if (stagedValidation.action === 'raise') {
      void submitBetAction('raise', myPlayer.currentRoundBet + stagedTotal, opts);
    }
  };

  const requestConfirmFold = () => {
    setConfirmAction({
      title: `Confirm Fold — ${myPlayer.name}`,
      message: `Forfeit your current contribution (${formatChips(
        myPlayer.totalHandContribution
      )} chips) in Hand #${game.handNumber}?`,
      confirmLabel: 'Confirm Fold',
      destructive: true,
      onConfirm: () => {
        setConfirmAction(null);
        void submitBetAction('fold');
      },
    });
  };

  const requestConfirmAllIn = () => {
    setConfirmAction({
      title: `Confirm All-In — ${myPlayer.name}`,
      message: `Commit your full stack of ${formatChips(myPlayer.balance)} chips into Hand #${
        game.handNumber
      }?`,
      confirmLabel: `Go All-In (${formatChips(myPlayer.balance)})`,
      onConfirm: () => {
        setConfirmAction(null);
        void submitBetAction('all-in');
      },
    });
  };

  const handleManualForcedPost = (
    playerId: string,
    kind: 'ante' | 'small-blind' | 'big-blind'
  ) => {
    void dispatchAction({ kind: 'manual-forced-post', targetPlayerId: playerId, forcedKind: kind });
  };

  const handleShowdownConfirm = async (selections: PotWinnerSelection[]) => {
    const ok = await dispatchAction({
      kind: 'host-showdown-payout',
      selections,
    });
    if (ok) setShowdownOpen(false);
  };

  const handleRemoteMakeChange = async (
    _playerId: string,
    giveItems: ChipCountItem[],
    receiveItems: ChipCountItem[]
  ) => {
    const ok = await dispatchAction({
      kind: 'make-change',
      giveItems: giveItems.map((i) => ({ denominationId: i.denomination.id, count: i.count })),
      receiveItems: receiveItems.map((i) => ({ denominationId: i.denomination.id, count: i.count })),
    });
    if (ok) {
      setMakeChangeOpen(false);
    }
  };

  const handleCopyInvite = async () => {
    if (!room.inviteToken) return;
    const codeHint =
      room.roomCode && !room.roomCodeRevoked ? ` Room Code: ${room.roomCode}.` : '';
    try {
      await navigator.clipboard.writeText(buildInviteUrl(room.roomId, room.inviteToken));
      onNotify({
        type: 'success',
        title: 'Invite link copied',
        description: `Share with friends to join.${codeHint}`,
      });
    } catch {
      onNotify({
        type: 'info',
        title: 'Invite URL',
        description: `${buildInviteUrl(room.roomId, room.inviteToken)}${codeHint}`,
      });
    }
  };

  const handleSaveBoardNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await dispatchAction({ kind: 'host-board-note', note: boardNoteDraft });
    if (ok) setEditingBoardNote(false);
  };

  const handleClaimHostRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await dispatchAction({
      kind: 'claim-host-recovery',
      recoveryCode: recoveryCodeInput.trim().toUpperCase(),
    });
    if (ok) {
      setRecoveryModalOpen(false);
      setRecoveryCodeInput('');
    }
  };

  const isBettingAreaTargeted = hoveredTarget?.kind === 'betting-area';
  const isBankTargeted = hoveredTarget?.kind === 'bank';

  const renderSeatComponent = (
    player: TablePlayer,
    options: {
      rotation?: SeatRotationDeg;
      edge?: TableEdge;
      forceFull?: boolean;
      compact?: boolean;
      tight?: boolean;
      className?: string;
      fixedWidth?: number;
      fixedHeight?: number;
    } = {}
  ) => {
    const {
      rotation = 0,
      edge = 'bottom',
      forceFull = false,
      compact = false,
      tight = false,
      className = '',
      fixedWidth,
      fixedHeight,
    } = options;

    const isMe = player.profileId === myPlayerId;
    const isTurn = game.phase === 'betting' && game.activeSeatIndex === player.seatIndex;
    const isDealer = game.dealerSeatIndex === player.seatIndex;
    const isSB = smallBlindPlayer?.profileId === player.profileId;
    const isBB = bigBlindPlayer?.profileId === player.profileId;
    const presence = presenceById.get(player.profileId);

    // Non-local opponents are strictly read-only summary seats; my seat is interactive full controls
    const isOpponent = !isMe;
    const canActThisSeat = isMe && isMyTurn && !isPaused;
    const variant = forceFull || isMe ? 'full' : 'seat-idle';

    return (
      <RotatedSeatFrame
        key={player.profileId}
        rotation={rotation}
        edge={edge}
        className={className}
        fixedWidth={fixedWidth}
        fixedHeight={fixedHeight}
      >
        <PlayerBettingZone
          player={player}
          game={game}
          settings={settings}
          isTurn={isTurn}
          isDealer={isDealer}
          isSB={isSB}
          isBB={isBB}
          validLimits={canActThisSeat ? validLimits : null}
          stagedItems={canActThisSeat ? stagedItems : []}
          stagedTotal={canActThisSeat ? stagedTotal : 0}
          stagedValidation={
            canActThisSeat
              ? stagedValidation
              : { valid: false, action: null, label: '', reason: '' }
          }
          totalPot={totalPot}
          variant={variant}
          compact={compact}
          tight={tight}
          isOpponentReadOnly={isOpponent}
          onlineConnected={presence ? presence.connected : true}
          isYou={isMe}
          isHostBadge={player.profileId === room.hostPlayerId}
          holeCards={
            cardTable
              ? isMe
                ? cardTable.myHoleCards
                : cardTable.revealedHoleCards[player.profileId]
              : undefined
          }
          faceDownCount={
            cardTable && !isMe && !cardTable.revealedHoleCards[player.profileId]
              ? cardTable.playerCardCounts[player.profileId] ?? 0
              : 0
          }
          handStrengthLabel={
            cardTable?.evaluatedHands?.[player.profileId]?.detail
          }
          canHideOwnCards={Boolean(
            isCardMode && isMe && (cardTable?.myHoleCards.length ?? 0) > 0
          )}
          activeDrag={activeDrag}
          hoveredTarget={hoveredTarget}
          isHoveredValid={isHoveredValid}
          onStartDrag={startDrag}
          onStageChips={addChipsToStaging}
          onSetStagedAmount={setExactStagedAmount}
          onUndoChip={undoLastStagedChip}
          onClearStaged={clearStagedChips}
          onConfirmStaged={handleConfirmStagedBet}
          onQuickAction={(action, amount) => {
            void submitBetAction(action, amount);
          }}
          onManualForcedPost={
            isHost || isMe ? handleManualForcedPost : undefined
          }
          onRequestFold={requestConfirmFold}
          onRequestAllIn={requestConfirmAllIn}
          onError={(msg) => onNotify({ type: 'warning', title: 'Table notice', description: msg })}
        />
      </RotatedSeatFrame>
    );
  };

  const renderCenterPotAndBettingArea = (options: {
    compact?: boolean;
    ultraCompact?: boolean;
    embedHostControls?: boolean;
  } = {}) => {
    const { compact = false, ultraCompact = false, embedHostControls = false } = options;

    return (
      <div
        data-shared-table-element="center-pot-area"
        className={`relative z-10 flex flex-col items-center text-center w-full min-w-0 ${
          ultraCompact ? 'space-y-1.5' : compact ? 'space-y-2' : 'space-y-3'
        }`}
      >
        <div className="flex flex-wrap items-center justify-center gap-2 max-w-full">
          <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--gold-bright)] truncate">
            {isPaused
              ? 'Table Paused by Host'
              : game.phase === 'setup-hand'
              ? `Hand #${game.handNumber} · Ready`
              : game.phase === 'showdown'
              ? 'Showdown — Winner'
              : game.phase === 'hand-complete'
              ? `Hand #${game.handNumber} Settled`
              : `${currentRoundName} · #${game.handNumber}`}
          </p>
          {game.phase === 'betting' && activePlayer && !isPaused && (
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                isMyTurn
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                  : 'bg-black/40 text-slate-200 border border-white/15'
              }`}
            >
              {isMyTurn ? 'Your Turn' : `${activePlayer.name}'s Turn`}
            </span>
          )}
        </div>

        {/* Physical Board Reminder Note */}
        {room.boardNote && (
          <div className="max-w-full rounded-lg border border-[var(--gold-accent)]/30 bg-black/45 px-2.5 py-1 text-[11px] text-slate-100 truncate">
            Board: <strong className="text-[var(--gold-bright)]">{room.boardNote}</strong>
          </div>
        )}

        {/* Shared Texas Hold'em Community Cards (Online With Cards mode) */}
        {isCardMode && (
          <CommunityBoard
            boardCards={cardTable?.boardCards ?? []}
            compact={compact}
            ultraCompact={ultraCompact}
            animate={settings.animationsEnabled}
          />
        )}

        {/* Pot Stacks */}
        <motion.div
          key={potPulseKey}
          data-flight-anchor="pot"
          initial={settings.animationsEnabled ? { scale: 0.96 } : false}
          animate={{ scale: 1 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-wrap items-end justify-center gap-1.5 sm:gap-2 max-w-full"
        >
          {potCalc.pots.length > 0 ? (
            potCalc.pots.map((pot, idx) => (
              <div
                key={pot.id}
                data-flight-anchor={idx === 0 ? 'main-pot' : `side-pot-${idx}`}
                className={`flex items-center gap-1.5 sm:gap-2 rounded-xl border shadow-lg ${
                  ultraCompact
                    ? 'px-2 py-1'
                    : compact
                    ? 'px-2.5 py-1.5'
                    : 'px-3.5 py-2.5 rounded-2xl shadow-xl'
                } ${
                  idx === 0
                    ? 'bg-black/45 border-[var(--gold-accent)]/50'
                    : 'bg-black/35 border-[var(--gold-accent)]/30'
                }`}
              >
                <ChipStack
                  amount={pot.amount}
                  denominations={game.denominations}
                  inventory={pot.chipInventory}
                  appearance={settings.chipAppearance}
                  chipSize={ultraCompact ? 18 : compact ? 22 : idx === 0 ? 32 : 26}
                  maxChips={compact ? 4 : 5}
                  showTotal={false}
                  animate={settings.animationsEnabled}
                  multiColumn={!compact && idx === 0}
                  compact={compact || ultraCompact}
                />
                <div className="text-left">
                  <span className="block text-[9px] sm:text-[10px] uppercase tracking-wider text-slate-300">
                    {pot.name}
                  </span>
                  <span
                    className={`font-mono-tabular font-bold text-[var(--gold-bright)] ${
                      compact ? 'text-sm' : 'text-base'
                    }`}
                  >
                    {formatChips(pot.amount)}
                  </span>
                </div>
              </div>
            ))
          ) : (
            <div className="rounded-xl bg-black/35 border border-white/15 px-3.5 py-1.5">
              <span className="text-xs text-slate-300">
                Pot:{' '}
                <strong className="font-mono-tabular text-sm text-[var(--gold-bright)]">
                  {formatChips(totalPot)}
                </strong>
              </span>
            </div>
          )}
        </motion.div>

        {/* Interactive Center Betting Drop Area (preserved drag-and-drop) */}
        {game.phase === 'betting' && activePlayer && (
          <div
            data-flight-anchor="betting-area"
            data-chip-drop-target="true"
            data-chip-drop-kind="betting-area"
            data-chip-drop-id="BETTING_AREA"
            data-chip-drop-label="Betting Area"
            className={`w-full max-w-md rounded-xl sm:rounded-2xl border-2 border-dashed transition-all ${
              ultraCompact ? 'px-2 py-1.5' : compact ? 'px-3 py-2' : 'px-4 py-3'
            } ${
              isBettingAreaTargeted
                ? isHoveredValid
                  ? 'border-emerald-400 bg-emerald-950/60 ring-4 ring-emerald-400/25 scale-[1.02]'
                  : 'border-red-400 bg-red-950/50'
                : activeDrag?.sourceKind === 'player' && activeDrag.sourceId === myPlayerId && isMyTurn
                ? 'border-[var(--gold-bright)] bg-black/45 ring-2 ring-[var(--gold-accent)]/30'
                : 'border-[var(--gold-accent)]/45 bg-black/35'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] mb-1">
              <span className="font-semibold uppercase tracking-wider text-[var(--gold-bright)] truncate">
                {isMyTurn
                  ? 'Betting Area · Your Turn'
                  : `Betting Area · Waiting on ${activePlayer.name}`}
              </span>
              {isMyTurn && (
                <span className="font-mono-tabular text-slate-100 shrink-0">
                  <strong className="text-[var(--gold-bright)]">{formatChips(stagedTotal)}</strong>
                </span>
              )}
            </div>

            {isMyTurn ? (
              stagedItems.length > 0 ? (
                <div className="flex flex-col items-center gap-1.5">
                  <div className="flex flex-wrap items-end justify-center gap-2.5 py-0.5">
                    {stagedItems.map((item) => (
                      <div key={item.denomination.id} className="flex flex-col items-center gap-0.5">
                        <div
                          onPointerDown={(e) =>
                            startDrag(e, {
                              sourceKind: 'betting-area',
                              sourceId: 'BETTING_AREA',
                              sourceLabel: 'Betting Area',
                              items: [{ denomination: item.denomination, count: 1 }],
                              totalAmount: item.denomination.value,
                            })
                          }
                          onClick={() => removeSingleStagedChip(item.denomination.id)}
                          title="Tap or drag back to your stack to remove 1 chip"
                          className="relative touch-none cursor-grab active:cursor-grabbing flex flex-col-reverse items-center"
                          style={{
                            height: (compact ? 24 : 32) + Math.min(3, item.count - 1) * 4,
                            width: compact ? 24 : 32,
                          }}
                        >
                          {Array.from({ length: Math.min(4, item.count) }).map((_, idx) => (
                            <div
                              key={idx}
                              className="absolute left-0"
                              style={{ bottom: idx * 4, zIndex: idx + 1 }}
                            >
                              <PokerChip
                                value={item.denomination.value}
                                color={item.denomination.color}
                                accentColor={item.denomination.accentColor}
                                appearance={settings.chipAppearance}
                                size={compact ? 24 : 32}
                                thickness={3}
                              />
                            </div>
                          ))}
                        </div>
                        <span className="font-mono-tabular text-[10px] text-slate-200">
                          {item.count}×{formatChips(item.denomination.value)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-slate-300 py-0.5">
                  Drag your chips here to bet or raise
                </p>
              )
            ) : (
              <p className="text-[11px] text-slate-300 py-0.5">
                {activePlayer.name} is deciding...
              </p>
            )}
          </div>
        )}

        {/* Embedded Phase Controls for 2-Player Self-Contained Table */}
        {embedHostControls && (
          <div className="w-full flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
            {isHost ? (
              <>
                {game.phase === 'setup-hand' && (
                  <>
                    <button
                      type="button"
                      disabled={isPaused || actionBusy}
                      onClick={() => void dispatchAction({ kind: 'host-start-betting' })}
                      className="rounded-lg border border-white/20 bg-black/40 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-[var(--gold-accent)] cursor-pointer"
                    >
                      No Blinds
                    </button>
                    <button
                      type="button"
                      disabled={isPaused || actionBusy}
                      data-testid="online-post-blinds-btn"
                      onClick={() => void dispatchAction({ kind: 'host-post-blinds' })}
                      className="inline-flex items-center gap-1.5 rounded-lg luxury-gold-btn px-3 py-1.5 text-xs font-bold cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Post Blinds &amp; Start</span>
                    </button>
                  </>
                )}

                {game.phase === 'betting' && (
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    <button
                      type="button"
                      disabled={isPaused || actionBusy}
                      onClick={() =>
                        void dispatchAction({ kind: 'host-advance-round', forceShowdown: false })
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-black/35 px-2.5 py-1 text-[11px] text-slate-200 hover:border-[var(--gold-accent)] cursor-pointer"
                    >
                      <SkipForward className="w-3 h-3" />
                      <span>Next Round</span>
                    </button>
                    <button
                      type="button"
                      disabled={isPaused || actionBusy}
                      data-testid="online-showdown-btn"
                      onClick={() =>
                        void dispatchAction({ kind: 'host-advance-round', forceShowdown: true })
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--gold-accent)]/40 bg-black/35 px-2.5 py-1 text-[11px] text-[var(--gold-bright)] hover:bg-[var(--gold-accent)]/15 cursor-pointer"
                    >
                      <Award className="w-3 h-3" />
                      <span>Showdown</span>
                    </button>
                  </div>
                )}

                {game.phase === 'showdown' && (
                  <button
                    type="button"
                    disabled={isPaused}
                    data-testid="online-award-pots-btn"
                    onClick={() => setShowdownOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg luxury-gold-btn px-4 py-1.5 text-xs font-bold cursor-pointer"
                  >
                    <Award className="w-4 h-4" />
                    <span>Select Winner &amp; Award Pot</span>
                  </button>
                )}

                {game.phase === 'hand-complete' && (
                  <button
                    type="button"
                    disabled={isPaused || actionBusy}
                    data-testid="online-next-hand-btn"
                    onClick={() => void dispatchAction({ kind: 'host-next-hand' })}
                    className="inline-flex items-center gap-1.5 rounded-lg luxury-gold-btn px-4 py-1.5 text-xs font-bold cursor-pointer"
                  >
                    <Play className="w-4 h-4" />
                    <span>Start Hand #{game.handNumber + 1}</span>
                  </button>
                )}
              </>
            ) : (
              <span className="text-[11px] text-slate-300">
                {game.phase === 'setup-hand'
                  ? `Waiting for ${room.hostName} to deal Hand #${game.handNumber}...`
                  : game.phase === 'showdown'
                  ? `Showdown — ${room.hostName} is selecting winner(s)...`
                  : game.phase === 'hand-complete'
                  ? `Hand settled — waiting for ${room.hostName} to start next hand...`
                  : null}
              </span>
            )}
            {isCardMode &&
              cardTable &&
              (game.phase === 'showdown' || game.phase === 'hand-complete') &&
              cardTable.myHoleCards.length === 2 &&
              !cardTable.revealedHoleCards[myPlayerId] && (
                <button
                  type="button"
                  disabled={actionBusy}
                  data-testid="online-reveal-hand-btn"
                  onClick={() => void dispatchAction({ kind: 'reveal-hand' })}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--gold-accent)]/45 bg-black/40 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--gold-bright)] hover:bg-[var(--gold-accent)]/15 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Show My Cards</span>
                </button>
              )}
          </div>
        )}

        <div
          className={`flex flex-wrap items-center justify-center gap-2 text-slate-200/90 font-mono-tabular bg-black/30 rounded-lg border border-white/10 ${
            compact ? 'px-2.5 py-1 text-[10px]' : 'px-4 py-1.5 text-xs'
          }`}
        >
          <span>High: {formatChips(game.currentHighestBet)}</span>
          <span aria-hidden="true">·</span>
          <span>
            Blinds: {formatChips(game.bettingConfig.smallBlind)}/
            {formatChips(game.bettingConfig.bigBlind)}
          </span>
          {game.bettingConfig.ante > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>Ante: {formatChips(game.bettingConfig.ante)}</span>
            </>
          )}
        </div>
      </div>
    );
  };

  const renderSharedControlsBar = () => (
    <section
      data-shared-table-element="host-controls"
      className="luxury-card celestial-prism-border rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 sm:p-4 shadow-lg"
    >
      {game.phase === 'setup-hand' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)]">
              Hand #{game.handNumber} Setup
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {isHost
                ? isCardMode
                  ? 'Post blinds & antes (or start without blinds) to deal hole cards and open betting.'
                  : 'Deal physical cards at the table, then post blinds & antes to open betting.'
                : `Waiting for ${room.hostName} to post blinds and start Hand #${game.handNumber}.`}
            </p>
          </div>
          {isHost && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isPaused || actionBusy}
                onClick={() => void dispatchAction({ kind: 'host-start-betting' })}
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Start Without Blinds
              </button>
              <button
                type="button"
                disabled={isPaused || actionBusy}
                data-testid="online-post-blinds-btn"
                onClick={() => void dispatchAction({ kind: 'host-post-blinds' })}
                className="inline-flex items-center gap-1.5 rounded-lg luxury-gold-btn px-3.5 py-1.5 text-xs sm:text-sm font-semibold cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>Post Blinds &amp; Start Betting</span>
              </button>
            </div>
          )}
        </div>
      )}

      {game.phase === 'betting' && activePlayer && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[var(--gold-accent)] uppercase tracking-wider">
              {currentRoundName} · Hand #{game.handNumber}
            </p>
            <p className="text-xs sm:text-sm text-[var(--text-primary)] truncate">
              Active Turn: <strong className="font-display">{activePlayer.name}</strong>{' '}
              {isMyTurn ? (
                <span className="font-mono-tabular text-xs text-emerald-400">
                  (Your turn · {formatChips(effectiveMyBalance)} available)
                </span>
              ) : (
                <span className="text-xs text-[var(--text-secondary)]">(Remote player acting)</span>
              )}
            </p>
          </div>
          {isHost && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isPaused || actionBusy}
                onClick={() =>
                  void dispatchAction({ kind: 'host-advance-round', forceShowdown: false })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>Advance Round</span>
              </button>
              <button
                type="button"
                disabled={isPaused || actionBusy}
                data-testid="online-showdown-btn"
                onClick={() =>
                  void dispatchAction({ kind: 'host-advance-round', forceShowdown: true })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--gold-accent)]/40 px-3 py-1.5 text-xs font-medium text-[var(--gold-accent)] hover:bg-[var(--gold-accent)]/10 cursor-pointer"
              >
                <Award className="w-3.5 h-3.5" />
                <span>Go to Showdown</span>
              </button>
            </div>
          )}
        </div>
      )}

      {game.phase === 'showdown' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)]">
              Showdown Reached
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {isHost
                ? isCardMode
                  ? 'Review revealed Texas Hold\'em hands and confirm winner(s) to award virtual pots.'
                  : 'Verify physical cards with players, then select winner(s) to award virtual pots.'
                : `Waiting for ${room.hostName} to confirm showdown winner(s) and award pots.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isCardMode &&
              cardTable &&
              cardTable.myHoleCards.length === 2 &&
              !cardTable.revealedHoleCards[myPlayerId] && (
                <button
                  type="button"
                  disabled={actionBusy}
                  data-testid="online-reveal-hand-btn"
                  onClick={() => void dispatchAction({ kind: 'reveal-hand' })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--gold-accent)]/45 px-3 py-2 text-xs font-semibold text-[var(--gold-accent)] hover:bg-[var(--gold-accent)]/10 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Show My Cards</span>
                </button>
              )}
            {isHost && (
              <button
                type="button"
                disabled={isPaused}
                data-testid="online-award-pots-btn"
                onClick={() => setShowdownOpen(true)}
                className="inline-flex items-center gap-2 rounded-lg luxury-gold-btn px-4 py-2 text-xs sm:text-sm font-semibold cursor-pointer"
              >
                <Award className="w-4 h-4" />
                <span>Select Winners &amp; Award Pots</span>
              </button>
            )}
          </div>
        </div>
      )}

      {game.phase === 'hand-complete' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)]">
              Hand #{game.handNumber} Payouts Distributed
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {game.completedHands[game.completedHands.length - 1]?.payouts
                .map((p) => `${p.playerName} +${formatChips(p.amount)} (${p.potName})`)
                .join(' · ') || 'Pots distributed.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isCardMode &&
              cardTable &&
              cardTable.myHoleCards.length === 2 &&
              !cardTable.revealedHoleCards[myPlayerId] && (
                <button
                  type="button"
                  disabled={actionBusy}
                  data-testid="online-reveal-hand-btn"
                  onClick={() => void dispatchAction({ kind: 'reveal-hand' })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--gold-accent)]/45 px-3 py-2 text-xs font-semibold text-[var(--gold-accent)] hover:bg-[var(--gold-accent)]/10 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Show My Cards</span>
                </button>
              )}
            {isHost && (
              <button
                type="button"
                disabled={isPaused || actionBusy}
                data-testid="online-next-hand-btn"
                onClick={() => void dispatchAction({ kind: 'host-next-hand' })}
                className="inline-flex items-center gap-2 rounded-lg luxury-gold-btn px-4 py-2 text-xs sm:text-sm font-semibold cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>Start Next Hand (#{game.handNumber + 1})</span>
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );

  const isTwoPlayerMode = sortedPlayers.length === 2;
  const desktopOvalOpponents = useMemo(() => {
    const slots = OPPONENT_OVAL_SLOTS[opponents.length] ?? OPPONENT_OVAL_SLOTS[7];
    return opponents.map((player, i) => ({
      player,
      ...(slots[i] ?? { edge: 'top' as TableEdge, xPct: 50, yPct: 14 }),
    }));
  }, [opponents]);

  const renderOnlineModals = () => (
    <>
      {/* Make Change Modal (Synced to Server) */}
      <MakeChangeModal
        open={makeChangeOpen}
        game={game}
        settings={settings}
        defaultPlayerId={myPlayerId}
        lockedPlayerId={isHost ? undefined : myPlayerId}
        onApplyGame={() => {}}
        onSubmitRemote={handleRemoteMakeChange}
        onError={(msg) => onNotify({ type: 'warning', title: 'Make change notice', description: msg })}
        onClose={() => setMakeChangeOpen(false)}
      />

      {/* Showdown Modal (Host Only) */}
      {isHost && (
        <ShowdownModal
          open={showdownOpen}
          game={game}
          cardTable={cardTable}
          onConfirmPayouts={(sel) => {
            void handleShowdownConfirm(sel);
          }}
          onClose={() => setShowdownOpen(false)}
        />
      )}

      {/* Manage Seats & Host Controls Modal */}
      {seatsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-[var(--gold-accent)]/40 bg-[var(--bg-elevated)] shadow-2xl overflow-hidden celestial-prism-border">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  {isHost ? 'Table Seats, Rebuys & Host Controls' : 'Seated Players'}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Room {room.roomId} · Host: {room.hostName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSeatsModalOpen(false)}
                className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <div className="space-y-2.5">
                {sortedPlayers.map((tp) => {
                  const pres = presenceById.get(tp.profileId);
                  const isSeatHost = tp.profileId === room.hostPlayerId;
                  const rebuyAmt = rebuyAmounts[tp.profileId] ?? room.config.startingStack;

                  return (
                    <div
                      key={tp.profileId}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3 h-3 rounded-full"
                            style={{ backgroundColor: tp.avatarColor }}
                          />
                          <span className="text-sm font-semibold text-[var(--text-primary)]">
                            {tp.name}
                          </span>
                          {isSeatHost && (
                            <Crown
                              className="w-3.5 h-3.5 text-[var(--gold-accent)] shrink-0"
                              aria-label="Room host"
                            />
                          )}
                          <span
                            className={`text-[11px] font-medium ${
                              pres?.connected ? 'text-emerald-400' : 'text-amber-400'
                            }`}
                          >
                            {pres?.connected ? 'Online' : 'Disconnected'}
                          </span>
                        </div>
                        <span className="font-mono-tabular text-sm font-bold text-[var(--gold-accent)]">
                          {formatChips(tp.balance)} chips
                        </span>
                      </div>

                      {isHost && (
                        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[var(--border-subtle)] text-xs">
                          <input
                            type="number"
                            min={1}
                            value={rebuyAmt}
                            onChange={(e) => {
                              const raw = Number(e.target.value);
                              setRebuyAmounts((prev) => ({
                                ...prev,
                                [tp.profileId]: Number.isFinite(raw) ? Math.max(1, Math.round(raw)) : 1,
                              }));
                            }}
                            className="w-24 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 font-mono-tabular"
                          />
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() =>
                              void dispatchAction({
                                kind: 'host-rebuy',
                                targetPlayerId: tp.profileId,
                                amount: rebuyAmt,
                                mintIfBankShort: true,
                              })
                            }
                            className="rounded-md luxury-gold-btn px-2.5 py-1 font-semibold cursor-pointer"
                          >
                            Rebuy
                          </button>

                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() =>
                              void dispatchAction({
                                kind: 'host-sit-out',
                                targetPlayerId: tp.profileId,
                                sittingOut: !tp.voluntarySitOut,
                              })
                            }
                            className="rounded-md border border-[var(--border-subtle)] px-2.5 py-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            {tp.voluntarySitOut ? 'Sit Back In' : 'Sit Out'}
                          </button>

                          {!isSeatHost && (
                            <>
                              <button
                                type="button"
                                disabled={actionBusy}
                                onClick={() =>
                                  void dispatchAction({
                                    kind: 'host-transfer',
                                    newHostPlayerId: tp.profileId,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-[var(--gold-accent)]/40 px-2.5 py-1 text-[var(--gold-accent)] hover:bg-[var(--gold-accent)]/10 cursor-pointer"
                              >
                                <ShieldCheck className="w-3 h-3" />
                                <span>Make Host</span>
                              </button>
                              <button
                                type="button"
                                disabled={actionBusy}
                                onClick={() =>
                                  void dispatchAction({
                                    kind: 'host-remove-seat',
                                    targetPlayerId: tp.profileId,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-red-500/35 px-2.5 py-1 text-red-400 hover:bg-red-500/10 cursor-pointer"
                              >
                                <UserMinus className="w-3 h-3" />
                                <span>Remove</span>
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {isHost && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--gold-accent)]">
                    Host Chip Bank Operations
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <SelectDropdown
                      ariaLabel="Select target player for bank operation"
                      value={bankTargetId || sortedPlayers[0]?.profileId || ''}
                      onChange={setBankTargetId}
                      options={sortedPlayers.map((p) => ({
                        value: p.profileId,
                        label: `${p.name} (${formatChips(p.balance)})`,
                      }))}
                      size="sm"
                      className="min-w-[180px]"
                    />
                    <input
                      type="number"
                      min={1}
                      value={bankAmount}
                      onChange={(e) => {
                        const raw = Number(e.target.value);
                        setBankAmount(Number.isFinite(raw) ? Math.max(1, Math.round(raw)) : 1);
                      }}
                      className="w-24 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono-tabular"
                    />
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() =>
                        void dispatchAction({
                          kind: 'host-bank-distribute',
                          targetPlayerId: bankTargetId || sortedPlayers[0]?.profileId,
                          amount: bankAmount,
                          mintIfBankShort: true,
                        })
                      }
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500 cursor-pointer"
                    >
                      Issue Chips
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() =>
                        void dispatchAction({
                          kind: 'host-bank-collect',
                          targetPlayerId: bankTargetId || sortedPlayers[0]?.profileId,
                          amount: bankAmount,
                        })
                      }
                      className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 font-medium text-[var(--text-primary)] hover:border-[var(--gold-accent)] cursor-pointer"
                    >
                      Collect to Bank
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Host Recovery Code Modal */}
      {recoveryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleClaimHostRecovery}
            className="w-full max-w-md rounded-2xl border border-[var(--gold-accent)]/40 bg-[var(--bg-elevated)] p-6 space-y-4 shadow-2xl celestial-prism-border"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                Claim Host Recovery
              </h2>
              <button
                type="button"
                onClick={() => setRecoveryModalOpen(false)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Enter the room&apos;s Host Recovery Code while the host is disconnected to assume
              host permissions.
            </p>
            <input
              type="text"
              required
              value={recoveryCodeInput}
              onChange={(e) => setRecoveryCodeInput(e.target.value)}
              placeholder="e.g. A1B2C3D4"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 font-mono-tabular text-sm uppercase tracking-wider"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRecoveryModalOpen(false)}
                className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs text-[var(--text-secondary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!recoveryCodeInput.trim() || actionBusy}
                className="rounded-lg luxury-gold-btn px-4 py-2 text-xs font-bold cursor-pointer"
              >
                Verify &amp; Claim Host
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={confirmAction?.title ?? ''}
        message={confirmAction?.message ?? ''}
        confirmLabel={confirmAction?.confirmLabel ?? 'Confirm'}
        destructive={confirmAction?.destructive}
        onConfirm={() => confirmAction?.onConfirm()}
        onCancel={() => setConfirmAction(null)}
      />
    </>
  );



  const renderFlyingChipsOverlay = () => (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      <AnimatePresence>
        {chipFlights.map((flight) => (
          <motion.div
            key={flight.id}
            initial={{
              left: flight.fromX,
              top: flight.fromY,
              opacity: 0.96,
              scale: 0.85,
            }}
            animate={{
              left: flight.toX,
              top: flight.toY,
              opacity: [0.96, 1, 0],
              scale: [0.85, 1.1, 0.92],
            }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="fixed -translate-x-1/2 -translate-y-1/2 flex items-center gap-1"
          >
            <div className="flex -space-x-3 drop-shadow-[0_6px_12px_rgba(0,0,0,0.75)]">
              {flight.chips.slice(0, 3).map((c, idx) => (
                <PokerChip
                  key={`${flight.id}-${idx}`}
                  value={c.value}
                  color={c.color}
                  accentColor={c.accentColor}
                  appearance={settings.chipAppearance}
                  size={30}
                  thickness={3}
                />
              ))}
            </div>
            <span className="font-mono-tabular text-[11px] font-bold text-[var(--gold-bright)] bg-black/80 border border-[var(--gold-accent)]/40 px-1.5 py-0.5 rounded shadow">
              {flight.label ? `${flight.label} ` : ''}
              {formatChips(flight.amount)}
            </span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );

  if (viewport.isMobile) {
    return (
      <>
        <MobileOnlineTableView
          room={room}
          game={game}
          credentials={credentials}
          settings={settings}
          viewport={viewport}
          socketStatus={socketStatus}
          isHost={isHost}
          isPaused={isPaused}
          isMyTurn={isMyTurn}
          actionBusy={actionBusy}
          myPlayer={myPlayer}
          opponents={opponents}
          activePlayer={activePlayer}
          smallBlindPlayer={smallBlindPlayer ?? null}
          bigBlindPlayer={bigBlindPlayer ?? null}
          hostPresence={hostPresence}
          presenceById={presenceById}
          validLimits={validLimits}
          potCalc={potCalc}
          totalPot={totalPot}
          potPulseKey={potPulseKey}
          currentRoundName={currentRoundName}
          stagedItems={stagedItems}
          stagedTotal={stagedTotal}
          stagedValidation={stagedValidation}
          activeDrag={activeDrag}
          hoveredTarget={hoveredTarget}
          isHoveredValid={isHoveredValid}
          boardNoteDraft={boardNoteDraft}
          setBoardNoteDraft={setBoardNoteDraft}
          editingBoardNote={editingBoardNote}
          setEditingBoardNote={setEditingBoardNote}
          onSaveBoardNote={(e) => {
            void handleSaveBoardNote(e);
          }}
          onStartDrag={startDrag}
          onRemoveSingleStagedChip={removeSingleStagedChip}
          onStageChips={addChipsToStaging}
          onSetStagedAmount={setExactStagedAmount}
          onUndoChip={undoLastStagedChip}
          onClearStaged={clearStagedChips}
          onConfirmStaged={handleConfirmStagedBet}
          onQuickAction={(action, amount) => {
            void submitBetAction(action, amount);
          }}
          onManualForcedPost={handleManualForcedPost}
          onDispatchAction={dispatchAction}
          onOpenShowdown={() => setShowdownOpen(true)}
          onRequestFold={requestConfirmFold}
          onRequestAllIn={requestConfirmAllIn}
          onOpenMakeChange={() => setMakeChangeOpen(true)}
          onOpenManageSeats={() => setSeatsModalOpen(true)}
          onOpenRecoveryModal={() => setRecoveryModalOpen(true)}
          onCopyInvite={() => {
            void handleCopyInvite();
          }}
          onLeaveToDashboard={onLeaveToDashboard}
          onRequestEndRoom={onRequestEndRoom}
          onError={(msg) => onNotify({ type: 'warning', title: 'Table notice', description: msg })}
        />
        {renderFlyingChipsOverlay()}
        <WinnerCelebrationOverlay game={game} settings={settings} />
        {renderOnlineModals()}
      </>
    );
  }

  return (
    <div className="space-y-2.5 sm:space-y-3 overflow-x-hidden">
      {/* Compact Online Table Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-400 shrink-0">
            <Globe className="w-3 h-3" />
            <span>Online</span>
          </span>
          <h1 className="font-display text-sm sm:text-lg font-bold text-[var(--text-primary)] truncate">
            {room.roomName}
          </h1>
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-medium shrink-0 ${
              socketStatus === 'connected'
                ? 'text-emerald-400'
                : socketStatus === 'reconnecting'
                ? 'text-amber-400'
                : 'text-red-400'
            }`}
          >
            {socketStatus === 'connected' ? (
              <Wifi className="w-3 h-3" />
            ) : (
              <WifiOff className="w-3 h-3" />
            )}
            <span className="hidden sm:inline capitalize">{socketStatus}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {/* Chip Bank Dock (Host can drag bank chips / accept returned chips) */}
          <div
            data-flight-anchor="bank"
            data-chip-drop-target="true"
            data-chip-drop-kind="bank"
            data-chip-drop-id="BANK"
            data-chip-drop-label="Chip Bank"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
              isBankTargeted
                ? isHoveredValid
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                  : 'border-red-400 bg-red-500/20 text-red-200'
                : activeDrag?.sourceKind === 'player' && isHost
                ? 'border-[var(--gold-accent)] bg-[var(--gold-accent)]/15 text-[var(--text-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
            }`}
          >
            <Coins className="w-3.5 h-3.5 text-[var(--gold-accent)]" />
            <span className="hidden sm:inline">Bank:</span>
            <strong className="font-mono-tabular text-[var(--text-primary)]">
              {formatChips(game.bankBalance)}
            </strong>
            {isHost && !isPaused && (
              <div className="hidden xl:flex items-center gap-1 pl-1 border-l border-[var(--border-subtle)]">
                {game.denominations.slice(-3).map((chip) => (
                  <PokerChip
                    key={`online-bank-${chip.id}`}
                    value={chip.value}
                    color={chip.color}
                    accentColor={chip.accentColor}
                    appearance={settings.chipAppearance}
                    size={22}
                    thickness={2}
                    onPointerDown={(e) =>
                      startDrag(e, {
                        sourceKind: 'bank',
                        sourceId: 'BANK',
                        sourceLabel: 'Chip Bank',
                        items: [{ denomination: chip, count: 1 }],
                        totalAmount: chip.value,
                      })
                    }
                    title={`Host: Drag ${formatChips(chip.value)} from Bank to any player`}
                  />
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMakeChangeOpen(true)}
            disabled={isPaused}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--gold-accent)] disabled:opacity-45 cursor-pointer"
            title="Make Change with Chip Bank"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--gold-accent)]" />
            <span className="hidden sm:inline">Change</span>
          </button>

          {isHost && room.inviteToken && !room.inviteRevoked && (
            <button
              type="button"
              onClick={handleCopyInvite}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--gold-accent)] cursor-pointer"
              title="Copy Private Invite Link"
            >
              <Copy className="w-3.5 h-3.5 text-[var(--gold-accent)]" />
              <span className="hidden md:inline">Invite</span>
            </button>
          )}

          {isHost && (
            <>
              <button
                type="button"
                onClick={() => setEditingBoardNote((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--gold-accent)] cursor-pointer"
                title="Update optional physical card reminder note"
              >
                <Edit3 className="w-3.5 h-3.5 text-[var(--gold-accent)]" />
                <span className="hidden md:inline">Note</span>
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() =>
                  void dispatchAction(
                    isPaused
                      ? { kind: 'host-resume' }
                      : { kind: 'host-pause', reason: 'Host paused the table briefly' }
                  )
                }
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                  isPaused
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--gold-accent)]'
                }`}
              >
                {isPaused ? (
                  <PlayCircle className="w-3.5 h-3.5" />
                ) : (
                  <PauseCircle className="w-3.5 h-3.5 text-[var(--gold-accent)]" />
                )}
                <span className="hidden sm:inline">{isPaused ? 'Resume' : 'Pause'}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setSeatsModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--gold-accent)] cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-[var(--gold-accent)]" />
            <span className="hidden sm:inline">
              {isHost ? 'Manage' : 'Players'} ({room.presences.length})
            </span>
          </button>

          {isHost ? (
            <button
              type="button"
              data-testid="online-end-session-btn"
              onClick={onRequestEndRoom}
              className="inline-flex items-center gap-1 rounded-lg border border-red-500/35 px-2.5 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/10 cursor-pointer"
            >
              <Flag className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">End Session</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onLeaveToDashboard}
              className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Dashboard
            </button>
          )}
        </div>
      </div>

      {/* Host Disconnected Recovery Banner for Remote Players */}
      {!isHost && hostPresence && !hostPresence.connected && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/12 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-amber-200">
            Host <strong>{room.hostName}</strong> is currently offline. Waiting for reconnection, or
            claim host using the room&apos;s Host Recovery Code.
          </span>
          <button
            type="button"
            onClick={() => setRecoveryModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg luxury-gold-btn px-3 py-1.5 text-xs font-bold cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Recover Host</span>
          </button>
        </div>
      )}

      {/* Paused Table Banner */}
      {isPaused && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/12 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-amber-200">
            <strong>Table Paused:</strong> {room.pausedReason || 'Paused by host.'}
          </span>
          {isHost && (
            <button
              type="button"
              onClick={() => void dispatchAction({ kind: 'host-resume' })}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 cursor-pointer"
            >
              Resume Play
            </button>
          )}
        </div>
      )}

      {/* Optional Physical Card Board Note Editor (Host) */}
      {isHost && editingBoardNote && (
        <form
          onSubmit={handleSaveBoardNote}
          className="rounded-xl border border-[var(--gold-accent)]/35 bg-[var(--bg-surface)] p-3 flex flex-wrap items-center gap-2 celestial-prism-border"
        >
          <input
            type="text"
            maxLength={60}
            value={boardNoteDraft}
            onChange={(e) => setBoardNoteDraft(e.target.value)}
            placeholder="Optional physical card reminder (e.g., Flop dealt)"
            className="flex-1 min-w-[200px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
          />
          <button
            type="submit"
            className="rounded-lg luxury-gold-btn px-3 py-1.5 text-xs font-bold cursor-pointer"
          >
            Save Note
          </button>
          <button
            type="button"
            onClick={() => setEditingBoardNote(false)}
            className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] cursor-pointer"
          >
            Cancel
          </button>
        </form>
      )}

      {/* LAYOUT BRANCH 1: 2 PLAYERS — MOBILE PORTRAIT (Opponent TOP 180° | Center | MY Seat BOTTOM 0°) */}
      {isTwoPlayerMode && viewport.isPortrait && (
        <div className="min-h-[calc(100dvh-6rem)] flex flex-col justify-between gap-2">
          {opponents.map((opp) => (
            <div key={opp.profileId} className="shrink-0">
              {renderSeatComponent(opp, {
                rotation: 180,
                edge: 'top',
                compact: true,
                className: 'w-full',
              })}
            </div>
          ))}

          <div className="shrink-0 rounded-2xl mahogany-rail p-1.5 shadow-xl">
            <div className="rounded-xl poker-felt-surface border border-[var(--gold-accent)]/35 px-2.5 py-2">
              {renderCenterPotAndBettingArea({
                compact: true,
                ultraCompact: viewport.height < 760,
                embedHostControls: true,
              })}
            </div>
          </div>

          <div className="flex-1 min-h-0 flex flex-col justify-end">
            {renderSeatComponent(myPlayer, {
              rotation: 0,
              edge: 'bottom',
              forceFull: true,
              compact: viewport.height < 780,
              className: 'w-full',
            })}
          </div>
        </div>
      )}

      {/* LAYOUT BRANCH 2: 2 PLAYERS — LANDSCAPE OR DESKTOP */}
      {isTwoPlayerMode && !viewport.isPortrait && (
        <div className="space-y-3">
          <div className="max-w-md mx-auto w-full">
            {opponents.map((opp) =>
              renderSeatComponent(opp, {
                rotation: 0,
                edge: 'top',
                compact: true,
                className: 'w-full',
              })
            )}
          </div>

          <div className="rounded-2xl mahogany-rail p-2 shadow-xl max-w-2xl mx-auto">
            <div className="rounded-xl poker-felt-surface border border-[var(--gold-accent)]/35 px-4 py-3.5">
              {renderCenterPotAndBettingArea({ compact: viewport.isCompactHeight, embedHostControls: true })}
            </div>
          </div>

          <div className="max-w-xl mx-auto w-full">
            {renderSeatComponent(myPlayer, {
              rotation: 0,
              edge: 'bottom',
              forceFull: true,
              compact: viewport.isCompactHeight,
              className: 'w-full',
            })}
          </div>
        </div>
      )}

      {/* LAYOUT BRANCH 3: 3–8 PLAYERS — DESKTOP OVAL TABLE */}
      {!isTwoPlayerMode && viewport.isDesktopOval && (
        <>
          <div className="relative w-full max-w-6xl mx-auto h-[640px] rounded-3xl">
            <div className="absolute inset-x-[172px] inset-y-[104px] rounded-[220px] mahogany-rail p-4">
              <div className="w-full h-full rounded-[200px] poker-felt-surface border-2 border-[var(--gold-accent)]/35 flex flex-col items-center justify-center px-6 py-4 relative">
                <div className="pointer-events-none absolute inset-4 rounded-[185px] border border-[var(--gold-accent)]/20" />
                <div className="max-w-[440px] w-full">
                  {renderCenterPotAndBettingArea({ compact: false, embedHostControls: false })}
                </div>
              </div>
            </div>

            {/* Opponents around top & sides (upright 0 deg on their remote viewer) */}
            {desktopOvalOpponents.map((slot) => (
              <div
                key={slot.player.profileId}
                className="absolute -translate-x-1/2 -translate-y-1/2 z-20"
                style={{ left: `${slot.xPct}%`, top: `${slot.yPct}%` }}
              >
                {renderSeatComponent(slot.player, {
                  rotation: 0,
                  edge: slot.edge,
                  compact: true,
                  tight: sortedPlayers.length >= 7,
                  fixedWidth: slot.edge === 'left' || slot.edge === 'right' ? 168 : 196,
                })}
              </div>
            ))}

            {/* MY Seat always anchored bottom upright */}
            <div
              className="absolute -translate-x-1/2 -translate-y-1/2 z-30 w-full max-w-[420px]"
              style={{ left: '50%', top: '87%' }}
            >
              {renderSeatComponent(myPlayer, {
                rotation: 0,
                edge: 'bottom',
                forceFull: true,
                compact: true,
                className: 'w-full',
              })}
            </div>
          </div>

          {renderSharedControlsBar()}
        </>
      )}

      {/* LAYOUT BRANCH 4: 3–8 PLAYERS — MOBILE / TABLET COMPACT VIEW */}
      {!isTwoPlayerMode && !viewport.isDesktopOval && (
        <div className="space-y-2.5">
          {/* Opponents grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {opponents.map((opp) =>
              renderSeatComponent(opp, {
                rotation: 0,
                edge: 'top',
                compact: true,
                tight: true,
                className: 'w-full',
              })
            )}
          </div>

          {/* Center Pot + Interactive Betting Area */}
          <div className="rounded-2xl mahogany-rail p-1.5 shadow-xl">
            <div className="rounded-xl poker-felt-surface border border-[var(--gold-accent)]/35 px-2.5 py-2.5">
              {renderCenterPotAndBettingArea({
                compact: true,
                ultraCompact: viewport.isPortrait,
                embedHostControls: false,
              })}
            </div>
          </div>

          {/* MY Interactive Bottom Seat */}
          {renderSeatComponent(myPlayer, {
            rotation: 0,
            edge: 'bottom',
            forceFull: true,
            compact: true,
            className: 'w-full',
          })}

          {renderSharedControlsBar()}
        </div>
      )}

      {/* Synchronized Flying Chips Overlay */}
      <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
        <AnimatePresence>
          {chipFlights.map((flight) => (
            <motion.div
              key={flight.id}
              initial={{
                left: flight.fromX,
                top: flight.fromY,
                opacity: 0.96,
                scale: 0.85,
              }}
              animate={{
                left: flight.toX,
                top: flight.toY,
                opacity: [0.96, 1, 0],
                scale: [0.85, 1.1, 0.92],
              }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
              className="fixed -translate-x-1/2 -translate-y-1/2 flex items-center gap-1"
            >
              <div className="flex -space-x-3 drop-shadow-[0_6px_12px_rgba(0,0,0,0.75)]">
                {flight.chips.slice(0, 3).map((c, idx) => (
                  <PokerChip
                    key={`${flight.id}-${idx}`}
                    value={c.value}
                    color={c.color}
                    accentColor={c.accentColor}
                    appearance={settings.chipAppearance}
                    size={30}
                    thickness={3}
                  />
                ))}
              </div>
              <span className="font-mono-tabular text-[11px] font-bold text-[var(--gold-bright)] bg-black/80 border border-[var(--gold-accent)]/40 px-1.5 py-0.5 rounded shadow">
                {flight.label ? `${flight.label} ` : ''}
                {formatChips(flight.amount)}
              </span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <WinnerCelebrationOverlay game={game} settings={settings} />
      {renderOnlineModals()}
    </div>
  );
};
