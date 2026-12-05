import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
  Award,
  Check,
  Coins,
  Flag,
  Layers,
  Play,
  RotateCcw,
  SkipForward,
  Sliders,
  Trash2,
  Undo2,
  Users,
} from 'lucide-react';
import {
  createAuditedAdjustment,
  distributeChipsFromBank,
  collectChipsToBank,
  transferChipsBetweenPlayers,
} from '../../engine/bankEngine';
import {
  applyBettingAction,
  BettingActionType,
  getBlindPositions,
  getSortedSeatedPlayers,
  getTotalPotAmount,
  getValidActions,
  hostAdvanceRoundOrShowdown,
  postBlindsAndAntes,
  postManualForcedBet,
  startBettingDirectly,
} from '../../engine/bettingEngine';
import {
  computeInventoryTotal,
  createEmptyInventory,
  decomposeAmountToInventory,
  hasInventory,
  inventoryToItems,
  itemsToInventory,
  normalizeInventory,
  selectExactOrClosestFromInventory,
} from '../../engine/chipInventory';
import { confirmShowdownPayouts, PotWinnerSelection, prepareNextHand } from '../../engine/payoutEngine';
import { calculatePotsWithInventory } from '../../engine/potCalculator';
import { useViewportOrientation } from '../../hooks/useViewportOrientation';
import {
  ActiveGame,
  AppSection,
  AppSettings,
  ChipDenomination,
  HandRecord,
  PlayerProfile,
  TablePlayer,
} from '../../types/poker';
import { formatChips, generateId } from '../../utils/format';
import { ActiveChipDrag, DragChipItem, DropTargetInfo, useChipDrag } from '../chips/ChipDragProvider';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ChipStack, PokerChip } from '../ui/PokerChip';
import { MakeChangeModal } from './MakeChangeModal';
import { MidGamePlayersModal } from './MidGamePlayersModal';
import { PlayerBettingZone } from './PlayerBettingZone';
import { ShowdownModal } from './ShowdownModal';

interface PokerTableViewProps {
  game: ActiveGame;
  settings: AppSettings;
  savedPlayers: PlayerProfile[];
  onAddPlayerInline: (name: string, color: string) => PlayerProfile;
  onUpdateGame: (game: ActiveGame, sound?: 'chip' | 'check' | 'fold' | 'win' | 'click') => void;
  onHandCompleted: (updatedGame: ActiveGame, handRecord: HandRecord) => void;
  onEndSession: () => void;
  onNavigate: (section: AppSection) => void;
  onError: (msg: string) => void;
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

function splitPortraitRingSeats(players: TablePlayer[]): {
  top: TablePlayer[];
  bottom: TablePlayer[];
} {
  const n = players.length;
  if (n === 3) return { top: [players[1], players[2]], bottom: [players[0]] };
  if (n === 4) return { top: [players[1], players[2]], bottom: [players[3], players[0]] };
  if (n === 5) return { top: [players[1], players[2], players[3]], bottom: [players[4], players[0]] };
  if (n === 6) return { top: [players[2], players[3], players[4]], bottom: [players[1], players[0], players[5]] };
  if (n === 7) return { top: [players[2], players[3], players[4], players[5]], bottom: [players[1], players[0], players[6]] };
  return {
    top: [players[2], players[3], players[4], players[5]],
    bottom: [players[1], players[0], players[7], players[6]],
  };
}

function splitLandscapeRingSeats(players: TablePlayer[]): {
  left: TablePlayer[];
  top: TablePlayer[];
  bottom: TablePlayer[];
  right: TablePlayer[];
} {
  const n = players.length;
  if (n === 3) return { left: [players[1]], top: [], bottom: [players[0]], right: [players[2]] };
  if (n === 4) return { left: [players[1]], top: [players[2]], bottom: [players[0]], right: [players[3]] };
  if (n === 5) return { left: [players[1], players[2]], top: [], bottom: [players[0]], right: [players[3], players[4]] };
  if (n === 6) return { left: [players[1], players[2]], top: [players[3]], bottom: [players[0]], right: [players[4], players[5]] };
  if (n === 7) return { left: [players[1], players[2]], top: [players[3], players[4]], bottom: [players[0]], right: [players[5], players[6]] };
  return {
    left: [players[1], players[2]],
    top: [players[3], players[4]],
    bottom: [players[0], players[7]],
    right: [players[5], players[6]],
  };
}

export const PokerTableView: React.FC<PokerTableViewProps> = ({
  game,
  settings,
  savedPlayers,
  onAddPlayerInline,
  onUpdateGame,
  onHandCompleted,
  onEndSession,
  onNavigate,
  onError,
}) => {
  const viewport = useViewportOrientation();
  const { activeDrag, hoveredTarget, isHoveredValid, startDrag, registerValidator, registerDropHandler } =
    useChipDrag();

  const sortedPlayers = useMemo(() => getSortedSeatedPlayers(game.players), [game.players]);
  const isTwoPlayerMode = sortedPlayers.length === 2;

  const activePlayer = useMemo(
    () => sortedPlayers.find((p) => p.seatIndex === game.activeSeatIndex) ?? null,
    [sortedPlayers, game.activeSeatIndex]
  );

  const validLimits = useMemo(
    () => (activePlayer ? getValidActions(game, activePlayer) : null),
    [game, activePlayer]
  );

  const potCalc = useMemo(
    () => calculatePotsWithInventory(game.players, game.potInventory, game.denominations),
    [game.players, game.potInventory, game.denominations]
  );
  const totalPot = useMemo(() => getTotalPotAmount(game), [game]);
  const { smallBlindPlayer, bigBlindPlayer } = useMemo(() => getBlindPositions(game), [game]);

  // Staged unconfirmed chips inside the center Betting Area
  const [stagedChips, setStagedChips] = useState<Record<string, number>>({});
  const [stagedHistory, setStagedHistory] = useState<string[]>([]);

  // Multi-chip bundle builder + drag multiplier ("all" = entire stack) for 3-8 player active rack
  const [dragMultiplier, setDragMultiplier] = useState<1 | 2 | 5 | 'all'>(1);
  const [bundleChips, setBundleChips] = useState<Record<string, number>>({});
  const [bundleMode, setBundleMode] = useState(false);

  // Undo history for Bank <-> Player / Player <-> Player transfers done on table
  const [lastUndoableTxId, setLastUndoableTxId] = useState<string | null>(null);

  const [showdownOpen, setShowdownOpen] = useState(false);
  const [manageSeatsOpen, setManageSeatsOpen] = useState(false);
  const [makeChangeOpen, setMakeChangeOpen] = useState(false);
  const [chipFlights, setChipFlights] = useState<ChipFlight[]>([]);
  const [potPulseKey, setPotPulseKey] = useState(0);
  const flightTimersRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    const timers = flightTimersRef.current;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
    };
  }, []);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => void;
  } | null>(null);

  // Synchronous double-tap lock preventing accidental duplicate betting actions against a stale game state
  const actionInFlightRef = useRef(false);
  useEffect(() => {
    actionInFlightRef.current = false;
  }, [game]);

  // Clear staged bet & bundle only when turn / round / bet level / phase / hand changes (preserved across phone rotation!)
  useEffect(() => {
    setStagedChips({});
    setStagedHistory([]);
    setBundleChips({});
  }, [game.activeSeatIndex, game.currentRoundIndex, game.currentHighestBet, game.phase, game.handNumber]);

  useEffect(() => {
    if (game.phase === 'showdown') {
      setShowdownOpen(true);
    }
  }, [game.phase]);

  const stagedItems = useMemo(() => {
    return game.denominations
      .map((d) => ({ denomination: d, count: stagedChips[d.id] ?? 0 }))
      .filter((item) => item.count > 0);
  }, [game.denominations, stagedChips]);

  const stagedTotal = useMemo(
    () => stagedItems.reduce((sum, item) => sum + item.denomination.value * item.count, 0),
    [stagedItems]
  );

  const activePlayerInv = useMemo(
    () =>
      activePlayer
        ? normalizeInventory(activePlayer.chipInventory, game.denominations)
        : createEmptyInventory(game.denominations),
    [activePlayer, game.denominations]
  );

  const activeAvailableInv = useMemo(() => {
    const next = { ...activePlayerInv };
    for (const d of game.denominations) {
      next[d.id] = Math.max(0, (next[d.id] ?? 0) - (stagedChips[d.id] ?? 0));
    }
    return next;
  }, [activePlayerInv, game.denominations, stagedChips]);

  const activeAvailableItems = useMemo(
    () => inventoryToItems(activeAvailableInv, game.denominations),
    [activeAvailableInv, game.denominations]
  );

  const effectiveActiveBalance = activePlayer
    ? Math.max(0, activePlayer.balance - stagedTotal)
    : 0;

  const bundleItems = useMemo(() => {
    return game.denominations
      .map((d) => ({ denomination: d, count: bundleChips[d.id] ?? 0 }))
      .filter((item) => item.count > 0);
  }, [game.denominations, bundleChips]);

  const bundleTotal = useMemo(
    () => bundleItems.reduce((sum, item) => sum + item.denomination.value * item.count, 0),
    [bundleItems]
  );

  // Validate staged total against poker betting rules
  const stagedValidation = useMemo(() => {
    if (!activePlayer || !validLimits || game.phase !== 'betting') {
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
    if (stagedTotal > activePlayer.balance) {
      return {
        valid: false,
        action: null,
        label: 'Exceeds stack',
        reason: `Cannot bet more than ${formatChips(activePlayer.balance)} available chips.`,
      };
    }

    if (stagedTotal === activePlayer.balance && validLimits.canAllIn) {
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
      const targetRoundBet = activePlayer.currentRoundBet + stagedTotal;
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
  }, [activePlayer, validLimits, game.phase, stagedTotal]);

  const enqueueFlightPoints = useCallback(
    (
      fromPt: { x: number; y: number },
      toPt: { x: number; y: number },
      amount: number,
      explicitChips?: ChipDenomination[],
      label?: string,
      pulsePot = false
    ) => {
      if (!settings.animationsEnabled || amount <= 0) return;
      const visualChips =
        explicitChips && explicitChips.length > 0
          ? explicitChips.slice(0, 4)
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
    [settings.animationsEnabled, game.denominations]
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

  const schedulePostCommitFlight = useCallback(
    (
      fromPt: { x: number; y: number },
      toAnchor: string,
      amount: number,
      explicitChips?: ChipDenomination[],
      label?: string
    ) => {
      if (!settings.animationsEnabled || amount <= 0) return;
      const pulsePot =
        toAnchor === 'pot' || toAnchor === 'main-pot' || toAnchor.startsWith('side-pot');
      window.requestAnimationFrame(() => {
        const toPt = getAnchorCenter(toAnchor);
        enqueueFlightPoints(fromPt, toPt, amount, explicitChips, label, pulsePot);
      });
    },
    [settings.animationsEnabled, enqueueFlightPoints]
  );

  const addChipsToStaging = useCallback(
    (items: DragChipItem[]) => {
      if (!activePlayer) return;
      const incomingTotal = items.reduce((s, i) => s + i.denomination.value * i.count, 0);
      const incomingInv = itemsToInventory(items, game.denominations);
      if (
        stagedTotal + incomingTotal > activePlayer.balance ||
        !hasInventory(activeAvailableInv, incomingInv, game.denominations)
      ) {
        onError(
          `Cannot stage ${formatChips(incomingTotal)}: insufficient unallocated chips in ${activePlayer.name}'s inventory.`
        );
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
      for (const it of items) {
        for (let i = 0; i < it.count && flightChips.length < 4; i++) {
          flightChips.push(it.denomination);
        }
      }
      launchAnchorFlight(
        `player-${activePlayer.profileId}`,
        'betting-area',
        incomingTotal,
        flightChips
      );
    },
    [
      activePlayer,
      stagedTotal,
      game.denominations,
      activeAvailableInv,
      onError,
      launchAnchorFlight,
    ]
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
      if (!activePlayer) return;
      const clamped = Math.min(activePlayer.balance, Math.max(0, Math.round(targetAmount)));
      const selected = selectExactOrClosestFromInventory(
        activePlayerInv,
        clamped,
        game.denominations
      );
      if (clamped > 0 && !selected.exact) {
        onError(
          `Staged ${formatChips(selected.total)} using owned chips. Use "Make Change" if you need exact denominations for ${formatChips(clamped)}.`
        );
      }
      const map: Record<string, number> = {};
      const hist: string[] = [];
      for (const it of selected.items) {
        map[it.denomination.id] = it.count;
        for (let i = 0; i < it.count; i++) hist.push(it.denomination.id);
      }
      setStagedChips(map);
      setStagedHistory(hist);
    },
    [activePlayer, activePlayerInv, game.denominations, onError]
  );

  const triggerSeatToPotFlight = useCallback(
    (playerId: string, amount: number, targetAnchor = 'pot', label?: string) => {
      if (amount <= 0) return;
      launchAnchorFlight(`player-${playerId}`, targetAnchor, amount, undefined, label);
    },
    [launchAnchorFlight]
  );

  // Register global drag validation & drop execution for Table View
  useEffect(() => {
    const unregisterValidator = registerValidator(
      (drag: ActiveChipDrag, target: DropTargetInfo) => {
        const dragInv = itemsToInventory(drag.items, game.denominations);

        if (target.kind === 'betting-area') {
          if (drag.sourceKind !== 'player') {
            return { valid: false, reason: 'Only player chips can be bet' };
          }
          if (game.phase !== 'betting' || !activePlayer) {
            return { valid: false, reason: 'Betting is not active' };
          }
          if (drag.sourceId !== activePlayer.profileId) {
            return { valid: false, reason: `Only ${activePlayer.name} can act now` };
          }
          if (
            stagedTotal + drag.totalAmount > activePlayer.balance ||
            !hasInventory(activeAvailableInv, dragInv, game.denominations)
          ) {
            return { valid: false, reason: 'Exceeds available chip inventory' };
          }
          return { valid: true };
        }

        if (target.kind === 'player') {
          if (drag.sourceKind === 'betting-area') {
            if (!activePlayer || target.id !== activePlayer.profileId) {
              return { valid: false, reason: 'Return unconfirmed chips to active player' };
            }
            return { valid: true };
          }
          if (drag.sourceKind === 'player' && drag.sourceId === target.id) {
            return { valid: false, reason: 'Same player' };
          }
          if (drag.sourceKind === 'player') {
            const sender = game.players.find((p) => p.profileId === drag.sourceId);
            const senderInv =
              activePlayer?.profileId === drag.sourceId
                ? activeAvailableInv
                : normalizeInventory(sender?.chipInventory, game.denominations);
            if (
              !sender ||
              sender.balance < drag.totalAmount ||
              !hasInventory(senderInv, dragInv, game.denominations)
            ) {
              return { valid: false, reason: 'Insufficient chip inventory' };
            }
          }
          return { valid: true };
        }

        if (target.kind === 'bank') {
          if (drag.sourceKind !== 'player') {
            return { valid: false, reason: 'Drop player chips here to return to Bank' };
          }
          const sender = game.players.find((p) => p.profileId === drag.sourceId);
          if (
            game.phase === 'betting' &&
            sender &&
            (sender.status === 'active' || sender.status === 'all-in')
          ) {
            return {
              valid: false,
              reason: 'Cannot return chips to Bank while active in live hand',
            };
          }
          const senderInv =
            activePlayer?.profileId === drag.sourceId
              ? activeAvailableInv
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

    const unregisterDrop = registerDropHandler((drag: ActiveChipDrag, target: DropTargetInfo) => {
      try {
        if (drag.sourceKind === 'player' && target.kind === 'betting-area') {
          if (game.phase !== 'betting' || !activePlayer || drag.sourceId !== activePlayer.profileId) {
            throw new Error(
              activePlayer
                ? `Only ${activePlayer.name} can place bets right now.`
                : 'Start betting first.'
            );
          }
          addChipsToStaging(drag.items);
          if (drag.sourceId === activePlayer.profileId) {
            setBundleChips({});
          }
          onUpdateGame(game, 'chip');
          return;
        }

        if (drag.sourceKind === 'betting-area' && target.kind === 'player') {
          if (!activePlayer || target.id !== activePlayer.profileId) {
            throw new Error('Unconfirmed chips can only return to the active player.');
          }
          for (const it of drag.items) {
            for (let c = 0; c < it.count; c++) {
              removeSingleStagedChip(it.denomination.id);
            }
          }
          launchAnchorFlight('betting-area', `player-${target.id}`, drag.totalAmount);
          onUpdateGame(game, 'click');
          return;
        }

        if (drag.sourceKind === 'bank' && target.kind === 'player') {
          const updated = distributeChipsFromBank(
            game,
            target.id,
            drag.totalAmount,
            true,
            `Table drag-issued ${formatChips(drag.totalAmount)} from Bank`,
            drag.items
          );
          const createdTx = updated.ledger[updated.ledger.length - 1];
          setLastUndoableTxId(createdTx?.id ?? null);
          launchAnchorFlight('bank', `player-${target.id}`, drag.totalAmount);
          onUpdateGame(updated, 'chip');
          return;
        }

        if (drag.sourceKind === 'player' && target.kind === 'bank') {
          const sender = game.players.find((p) => p.profileId === drag.sourceId);
          if (
            game.phase === 'betting' &&
            sender &&
            (sender.status === 'active' || sender.status === 'all-in')
          ) {
            throw new Error('Cannot return chips to Bank while active in live hand.');
          }
          if (activePlayer?.profileId === drag.sourceId && stagedTotal > 0) {
            clearStagedChips();
          }
          const updated = collectChipsToBank(
            game,
            drag.sourceId,
            drag.totalAmount,
            false,
            `Table drag-returned ${formatChips(drag.totalAmount)} to Bank`,
            drag.items
          );
          const createdTx = updated.ledger[updated.ledger.length - 1];
          setLastUndoableTxId(createdTx?.id ?? null);
          launchAnchorFlight(`player-${drag.sourceId}`, 'bank', drag.totalAmount);
          onUpdateGame(updated, 'chip');
          return;
        }

        if (drag.sourceKind === 'player' && target.kind === 'player') {
          if (drag.sourceId === target.id) return;
          if (activePlayer?.profileId === drag.sourceId && stagedTotal > 0) {
            clearStagedChips();
          }
          const updated = transferChipsBetweenPlayers(
            game,
            drag.sourceId,
            target.id,
            drag.totalAmount,
            `Table drag-transfer (${formatChips(drag.totalAmount)})`,
            drag.items
          );
          const createdTx = updated.ledger[updated.ledger.length - 1];
          setLastUndoableTxId(createdTx?.id ?? null);
          launchAnchorFlight(
            `player-${drag.sourceId}`,
            `player-${target.id}`,
            drag.totalAmount
          );
          onUpdateGame(updated, 'chip');
        }
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Invalid chip drop.');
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
    activePlayer,
    activeAvailableInv,
    stagedTotal,
    addChipsToStaging,
    removeSingleStagedChip,
    clearStagedChips,
    launchAnchorFlight,
    onUpdateGame,
    onError,
  ]);

  const handleUndoTableTransfer = () => {
    if (!lastUndoableTxId) return;
    try {
      const updated = createAuditedAdjustment(
        game,
        lastUndoableTxId,
        'Undo accidental table chip drag movement'
      );
      setLastUndoableTxId(null);
      onUpdateGame(updated, 'click');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to undo movement.');
    }
  };

  const currentRoundName =
    game.bettingConfig.rounds[game.currentRoundIndex] ?? `Round ${game.currentRoundIndex + 1}`;

  const handlePostBlindsAndStart = () => {
    if (actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    try {
      const updated = postBlindsAndAntes(game);
      if (settings.animationsEnabled) {
        updated.players.forEach((p) => {
          const prevContrib =
            game.players.find((op) => op.profileId === p.profileId)?.totalHandContribution ?? 0;
          const delta = Math.max(0, p.totalHandContribution - prevContrib);
          if (delta > 0) {
            triggerSeatToPotFlight(p.profileId, delta, 'pot');
          }
        });
      }
      onUpdateGame(updated, 'chip');
    } catch (err) {
      actionInFlightRef.current = false;
      onError(err instanceof Error ? err.message : 'Unable to post blinds.');
    }
  };

  const handleManualForcedPost = (
    playerId: string,
    kind: 'ante' | 'small-blind' | 'big-blind'
  ) => {
    if (actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    try {
      const prevPlayer = game.players.find((p) => p.profileId === playerId);
      const updated = postManualForcedBet(game, playerId, kind);
      const nextPlayer = updated.players.find((p) => p.profileId === playerId);
      const delta = Math.max(
        0,
        (prevPlayer?.balance ?? 0) - (nextPlayer?.balance ?? 0)
      );
      if (delta > 0) {
        triggerSeatToPotFlight(
          playerId,
          delta,
          'pot',
          kind === 'small-blind' ? 'SB' : kind === 'big-blind' ? 'BB' : 'Ante'
        );
      }
      onUpdateGame(updated, 'chip');
    } catch (err) {
      actionInFlightRef.current = false;
      onError(err instanceof Error ? err.message : 'Unable to post blind/ante.');
    }
  };

  const handleStartWithoutForced = () => {
    if (actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    try {
      onUpdateGame(startBettingDirectly(game), 'click');
    } catch (err) {
      actionInFlightRef.current = false;
      onError(err instanceof Error ? err.message : 'Unable to start betting.');
    }
  };

  const handleBettingAction = (
    action: BettingActionType,
    amount?: number,
    options?: { fromBettingArea?: boolean; explicitItems?: DragChipItem[] }
  ) => {
    if (!activePlayer || actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    try {
      const prevBal = activePlayer.balance;
      const fromPt = getAnchorCenter(
        options?.fromBettingArea ? 'betting-area' : `player-${activePlayer.profileId}`
      );
      const updated = applyBettingAction(
        game,
        activePlayer.profileId,
        action,
        amount,
        options?.explicitItems
      );
      const afterPlayer = updated.players.find((p) => p.profileId === activePlayer.profileId);
      const committed = Math.max(0, prevBal - (afterPlayer?.balance ?? prevBal));

      if (committed > 0) {
        const nextPots = calculatePotsWithInventory(
          updated.players,
          updated.potInventory,
          updated.denominations
        ).pots;
        const targetAnchor =
          nextPots.length > 1 ? `side-pot-${nextPots.length - 1}` : 'main-pot';
        const movedDenoms = options?.explicitItems?.map((i) => i.denomination);
        schedulePostCommitFlight(
          fromPt,
          targetAnchor,
          committed,
          movedDenoms,
          nextPots.length > 1 ? `Side Pot ${nextPots.length - 1}` : undefined
        );
      }

      setStagedChips({});
      setStagedHistory([]);
      setBundleChips({});

      const sound =
        action === 'check'
          ? 'check'
          : action === 'fold'
          ? 'fold'
          : 'chip';
      onUpdateGame(updated, sound);
    } catch (err) {
      actionInFlightRef.current = false;
      onError(err instanceof Error ? err.message : 'Action rejected.');
    }
  };

  const handleConfirmStagedBet = () => {
    if (!activePlayer || !stagedValidation.valid || !stagedValidation.action) return;
    const opts = { fromBettingArea: true, explicitItems: stagedItems };
    if (stagedValidation.action === 'all-in') {
      handleBettingAction('all-in', undefined, opts);
    } else if (stagedValidation.action === 'call') {
      handleBettingAction('call', undefined, opts);
    } else if (stagedValidation.action === 'bet') {
      handleBettingAction('bet', stagedTotal, opts);
    } else if (stagedValidation.action === 'raise') {
      handleBettingAction('raise', activePlayer.currentRoundBet + stagedTotal, opts);
    }
  };

  const requestConfirmFold = () => {
    if (!activePlayer) return;
    setConfirmAction({
      title: `Confirm Fold — ${activePlayer.name}`,
      message: `${activePlayer.name} will forfeit their current hand contribution (${formatChips(
        activePlayer.totalHandContribution
      )} chips) and cannot win any pots in Hand #${game.handNumber}.`,
      confirmLabel: 'Confirm Fold',
      destructive: true,
      onConfirm: () => {
        setConfirmAction(null);
        handleBettingAction('fold');
      },
    });
  };

  const requestConfirmAllIn = () => {
    if (!activePlayer) return;
    setConfirmAction({
      title: `Confirm All-In — ${activePlayer.name}`,
      message: `Commit ${activePlayer.name}'s entire remaining stack of ${formatChips(
        activePlayer.balance
      )} chips into Hand #${game.handNumber}?`,
      confirmLabel: `Go All-In (${formatChips(activePlayer.balance)})`,
      onConfirm: () => {
        setConfirmAction(null);
        handleBettingAction('all-in');
      },
    });
  };

  const handleShowdownConfirm = (selections: PotWinnerSelection[]) => {
    try {
      const { updatedGame, handRecord } = confirmShowdownPayouts(game, selections);
      const capturedOrigins = handRecord.payouts.map((pay) => {
        const potAnchor =
          pay.potId === 'pot-main' ? 'main-pot' : pay.potId.replace('pot-side-', 'side-pot-');
        return getAnchorCenter(potAnchor);
      });
      setShowdownOpen(false);
      if (settings.animationsEnabled) {
        handRecord.payouts.forEach((pay, idx) => {
          if (pay.amount > 0) {
            const payDenoms = pay.chipItems
              ?.map((ci) => game.denominations.find((d) => d.id === ci.denominationId))
              .filter((d): d is ChipDenomination => Boolean(d));
            schedulePostCommitFlight(
              capturedOrigins[idx],
              `player-${pay.playerId}`,
              pay.amount,
              payDenoms,
              pay.potName
            );
          }
        });
      }
      onHandCompleted(updatedGame, handRecord);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to distribute pot.');
    }
  };

  const handleDealNextHand = () => {
    if (actionInFlightRef.current) return;
    const eligibleCount = game.players.filter(
      (p) => p.balance > 0 && !p.voluntarySitOut
    ).length;
    if (eligibleCount < 2) {
      onError(
        'Fewer than 2 active players have chips remaining. Open Seats to rebuy/reactivate or End Session.'
      );
      return;
    }
    actionInFlightRef.current = true;
    onUpdateGame(prepareNextHand(game), 'chip');
  };

  const startSeatStackDrag = (e: React.PointerEvent, player: TablePlayer) => {
    const pInv = normalizeInventory(player.chipInventory, game.denominations);
    const isTurnPlayer = activePlayer?.profileId === player.profileId;
    const availableInv = isTurnPlayer ? activeAvailableInv : pInv;
    const availableItems = inventoryToItems(availableInv, game.denominations);
    const availableTotal = computeInventoryTotal(availableInv, game.denominations);
    if (availableTotal <= 0 || availableItems.length === 0) return;

    if (dragMultiplier === 'all') {
      startDrag(e, {
        sourceKind: 'player',
        sourceId: player.profileId,
        sourceLabel: player.name,
        items: availableItems,
        totalAmount: availableTotal,
        isFullStack: true,
      });
      return;
    }

    const highestOwned = availableItems[availableItems.length - 1];
    const count = Math.min(dragMultiplier, highestOwned.count);
    if (count <= 0) return;

    startDrag(e, {
      sourceKind: 'player',
      sourceId: player.profileId,
      sourceLabel: player.name,
      items: [{ denomination: highestOwned.denomination, count }],
      totalAmount: highestOwned.denomination.value * count,
    });
  };

  const isBettingAreaTargeted = hoveredTarget?.kind === 'betting-area';
  const isBankTargeted = hoveredTarget?.kind === 'bank';

  const renderSeatCard = (player: TablePlayer, compact = false, tight = false) => {
    const isTurn = game.phase === 'betting' && game.activeSeatIndex === player.seatIndex;
    const isDealer = game.dealerSeatIndex === player.seatIndex;
    const isSB = smallBlindPlayer?.profileId === player.profileId;
    const isBB = bigBlindPlayer?.profileId === player.profileId;
    const displayInv = isTurn
      ? activeAvailableInv
      : normalizeInventory(player.chipInventory, game.denominations);
    const displayBalance =
      isTurn ? Math.max(0, player.balance - stagedTotal) : player.balance;

    const isTargeted =
      hoveredTarget?.kind === 'player' && hoveredTarget.id === player.profileId;
    const canAcceptDrop =
      Boolean(activeDrag) &&
      ((activeDrag?.sourceKind === 'player' && activeDrag.sourceId !== player.profileId) ||
        activeDrag?.sourceKind === 'bank' ||
        (activeDrag?.sourceKind === 'betting-area' && isTurn));

    const statusText =
      player.status === 'folded'
        ? 'Folded'
        : player.status === 'all-in'
        ? 'All-In'
        : player.status === 'sitting-out'
        ? 'Sitting Out'
        : isTurn
        ? 'Your Turn'
        : 'Active';

    const showManualForcedButtons =
      game.phase === 'setup-hand' && player.status === 'active' && player.balance > 0;

    return (
      <div
        key={player.profileId}
        data-flight-anchor={`player-${player.profileId}`}
        data-chip-drop-target="true"
        data-chip-drop-kind="player"
        data-chip-drop-id={player.profileId}
        data-chip-drop-label={player.name}
        className={`rounded-xl border transition-all duration-150 shadow-lg backdrop-blur-sm ${
          tight
            ? 'p-2'
            : compact
            ? 'p-2.5'
            : 'p-3 w-[190px] xl:w-[206px]'
        } ${
          isTargeted
            ? isHoveredValid
              ? 'border-emerald-400 bg-[#0F261A]/95 ring-2 ring-emerald-400/70 scale-[1.03]'
              : 'border-red-400 bg-[#261214]/95 ring-2 ring-red-400/60'
            : canAcceptDrop
            ? 'border-[#D4AF37]/65 bg-[#161C20]/95 ring-1 ring-[#D4AF37]/40'
            : isTurn
            ? 'border-[#E6C665] bg-[#161E19]/95 ring-2 ring-[#D4AF37]/50'
            : player.status === 'folded' || player.status === 'sitting-out'
            ? 'border-white/10 bg-[#101417]/75 opacity-60'
            : 'border-white/15 bg-[#121619]/92'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: player.avatarColor }}
            />
            <span className={`${tight ? 'text-xs' : 'text-xs sm:text-sm'} font-semibold text-[#F5F2EB] truncate`}>
              {player.name}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {isDealer && (
              <span
                title="Dealer Button"
                className="w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-gradient-to-br from-[#F5DE8C] to-[#A67F1E] text-[#0B0D0E] text-[9px] sm:text-[10px] font-bold flex items-center justify-center shadow"
              >
                D
              </span>
            )}
            {isSB && !isDealer && (
              <span className="text-[10px] font-mono-tabular font-bold text-[#E6C665]">SB</span>
            )}
            {isBB && (
              <span className="text-[10px] font-mono-tabular font-bold text-[#E6C665]">BB</span>
            )}
          </div>
        </div>

        <div className={`${tight ? 'mt-1' : 'mt-2'} flex items-end justify-between gap-1.5`}>
          <div>
            {!tight && (
              <span className="block text-[10px] text-[#B8B3A8]">
                {isTurn && stagedTotal > 0 ? 'Remaining' : 'Balance'}
              </span>
            )}
            <span className={`font-mono-tabular ${tight ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'} font-bold text-[#F5F2EB]`}>
              {formatChips(displayBalance)}
            </span>
          </div>
          {displayBalance > 0 && (
            <div
              onPointerDown={(e) => startSeatStackDrag(e, player)}
              title={
                dragMultiplier === 'all'
                  ? `Drag ${player.name}'s entire ${formatChips(displayBalance)} stack`
                  : `Drag chips from ${player.name}'s stack`
              }
              className="touch-none cursor-grab active:cursor-grabbing p-0.5 rounded hover:bg-white/5"
            >
              <ChipStack
                amount={displayBalance}
                denominations={game.denominations}
                inventory={displayInv}
                appearance={settings.chipAppearance}
                chipSize={tight ? 18 : 24}
                maxChips={tight ? 3 : 5}
                showTotal={false}
                compact
                multiColumn={!compact && !tight}
              />
            </div>
          )}
        </div>

        <div className={`${tight ? 'mt-1 pt-1 text-[10px]' : 'mt-2 pt-1.5 text-[11px]'} border-t border-white/10 flex items-center justify-between gap-1`}>
          <span
            className={`font-medium truncate ${
              isTurn
                ? 'text-[#E6C665]'
                : player.status === 'all-in'
                ? 'text-amber-400'
                : player.status === 'folded'
                ? 'text-red-400'
                : 'text-[#B8B3A8]'
            }`}
          >
            {statusText}
          </span>
          <span className="font-mono-tabular text-[#E6C665] shrink-0">
            {player.currentRoundBet > 0
              ? `Bet ${formatChips(player.currentRoundBet)}`
              : player.totalHandContribution > 0
              ? `In ${formatChips(player.totalHandContribution)}`
              : '—'}
          </span>
        </div>

        {showManualForcedButtons && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {game.bettingConfig.smallBlind > 0 && !player.postedBlind && (
              <button
                type="button"
                onClick={() => handleManualForcedPost(player.profileId, 'small-blind')}
                className={`text-[10px] rounded border px-1.5 py-0.5 cursor-pointer ${
                  isSB
                    ? 'border-[#D4AF37] bg-[#D4AF37]/20 text-[#F5DE8C] font-semibold'
                    : 'border-white/20 text-[#E2DFD7] hover:border-[#D4AF37]/60'
                }`}
              >
                +SB
              </button>
            )}
            {game.bettingConfig.bigBlind > 0 && !player.postedBlind && (
              <button
                type="button"
                onClick={() => handleManualForcedPost(player.profileId, 'big-blind')}
                className={`text-[10px] rounded border px-1.5 py-0.5 cursor-pointer ${
                  isBB
                    ? 'border-[#D4AF37] bg-[#D4AF37]/20 text-[#F5DE8C] font-semibold'
                    : 'border-white/20 text-[#E2DFD7] hover:border-[#D4AF37]/60'
                }`}
              >
                +BB
              </button>
            )}
            {game.bettingConfig.ante > 0 && !player.postedAnte && (
              <button
                type="button"
                onClick={() => handleManualForcedPost(player.profileId, 'ante')}
                className="text-[10px] rounded border border-[#D4AF37]/40 px-1.5 py-0.5 text-[#E6C665] hover:bg-[#D4AF37]/15 cursor-pointer"
              >
                +Ante
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  /**
   * Reusable Central Pot + Interactive Betting Drop Zone
   * Used inside Desktop Oval, 2-Player Portrait/Landscape, and 3-8 Player Portrait/Landscape.
   */
  const renderCenterPotAndBettingArea = (options: {
    compact?: boolean;
    embedHostControls?: boolean;
  } = {}) => {
    const { compact = false, embedHostControls = false } = options;

    return (
      <div className={`relative z-10 flex flex-col items-center text-center w-full ${compact ? 'space-y-2' : 'space-y-3'}`}>
        <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.18em] text-[#E6C665]">
          {game.phase === 'setup-hand'
            ? `Hand #${game.handNumber} · Ready for Blinds`
            : game.phase === 'showdown'
            ? 'Showdown — Select Winner'
            : game.phase === 'hand-complete'
            ? `Hand #${game.handNumber} Settled`
            : `${currentRoundName} · Hand #${game.handNumber}`}
        </p>

        {/* Committed Main Pot + Side Pot Chip Stacks */}
        <motion.div
          key={potPulseKey}
          data-flight-anchor="pot"
          initial={settings.animationsEnabled ? { scale: 0.96 } : false}
          animate={{ scale: 1 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-wrap items-end justify-center gap-2"
        >
          {potCalc.pots.length > 0 ? (
            potCalc.pots.map((pot, idx) => (
              <div
                key={pot.id}
                data-flight-anchor={idx === 0 ? 'main-pot' : `side-pot-${idx}`}
                className={`flex items-center gap-2 rounded-xl border shadow-lg ${
                  compact ? 'px-2.5 py-1.5' : 'px-3.5 py-2.5 rounded-2xl shadow-xl'
                } ${
                  idx === 0
                    ? 'bg-black/45 border-[#D4AF37]/50'
                    : 'bg-black/35 border-[#D4AF37]/30'
                }`}
              >
                <ChipStack
                  amount={pot.amount}
                  denominations={game.denominations}
                  inventory={pot.chipInventory}
                  appearance={settings.chipAppearance}
                  chipSize={compact ? 22 : idx === 0 ? 32 : 26}
                  maxChips={compact ? 4 : 5}
                  showTotal={false}
                  animate={settings.animationsEnabled}
                  multiColumn={!compact && idx === 0}
                  compact={compact}
                />
                <div className="text-left">
                  <span className="block text-[9px] sm:text-[10px] uppercase tracking-wider text-[#B8B3A8]">
                    {pot.name}
                  </span>
                  <span className={`font-mono-tabular font-bold text-[#E6C665] ${compact ? 'text-sm' : 'text-base'}`}>
                    {formatChips(pot.amount)}
                  </span>
                  {!compact && pot.chipInventory && (
                    <span className="block font-mono-tabular text-[9px] text-[#B8B3A8]">
                      {inventoryToItems(pot.chipInventory, game.denominations)
                        .map((i) => `${i.count}×${formatChips(i.denomination.value)}`)
                        .join(' · ')}
                    </span>
                  )}
                </div>
              </div>
            ))
          ) : (
            <div className="rounded-xl bg-black/35 border border-white/15 px-3.5 py-1.5">
              <span className="text-xs text-[#B8B3A8]">
                Pot:{' '}
                <strong className="font-mono-tabular text-sm text-[#E6C665]">
                  {formatChips(totalPot)}
                </strong>
              </span>
            </div>
          )}
        </motion.div>

        {/* Interactive Center Betting Drop Area */}
        {game.phase === 'betting' && activePlayer && (
          <div
            data-flight-anchor="betting-area"
            data-chip-drop-target="true"
            data-chip-drop-kind="betting-area"
            data-chip-drop-id="BETTING_AREA"
            data-chip-drop-label="Betting Area"
            className={`w-full max-w-md rounded-xl sm:rounded-2xl border-2 border-dashed transition-all ${
              compact ? 'px-3 py-2' : 'px-4 py-3'
            } ${
              isBettingAreaTargeted
                ? isHoveredValid
                  ? 'border-emerald-400 bg-emerald-950/60 ring-4 ring-emerald-400/25 scale-[1.02]'
                  : 'border-red-400 bg-red-950/50'
                : activeDrag?.sourceKind === 'player' &&
                  activeDrag.sourceId === activePlayer.profileId
                ? 'border-[#E6C665] bg-black/45 ring-2 ring-[#D4AF37]/30'
                : 'border-[#D4AF37]/45 bg-black/35'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
              <span className="font-semibold uppercase tracking-wider text-[#E6C665] truncate">
                Betting Area · {activePlayer.name}
              </span>
              <span className="font-mono-tabular text-[#F5F2EB] shrink-0">
                Staged: <strong className="text-[#E6C665]">{formatChips(stagedTotal)}</strong>
              </span>
            </div>

            {stagedItems.length > 0 ? (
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
                        title="Tap or drag back to player to remove 1 chip"
                        className="relative touch-none cursor-grab active:cursor-grabbing flex flex-col-reverse items-center"
                        style={{
                          height: (compact ? 26 : 34) + Math.min(3, item.count - 1) * 4,
                          width: compact ? 26 : 34,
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
                              size={compact ? 26 : 34}
                              thickness={3}
                            />
                          </div>
                        ))}
                      </div>
                      <span className="font-mono-tabular text-[10px] text-[#E2DFD7]">
                        {item.count}×{formatChips(item.denomination.value)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={undoLastStagedChip}
                    className="inline-flex items-center gap-1 rounded border border-white/20 bg-black/40 px-2 py-1 text-[11px] text-[#E2DFD7] hover:border-[#D4AF37] cursor-pointer"
                  >
                    <Undo2 className="w-3 h-3" />
                    <span>Remove 1</span>
                  </button>
                  <button
                    type="button"
                    onClick={clearStagedChips}
                    className="inline-flex items-center gap-1 rounded border border-white/20 bg-black/40 px-2 py-1 text-[11px] text-[#E2DFD7] hover:border-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Return</span>
                  </button>
                  <button
                    type="button"
                    disabled={!stagedValidation.valid}
                    onClick={handleConfirmStagedBet}
                    className="inline-flex items-center gap-1 rounded bg-[#D4AF37] px-2.5 py-1 text-[11px] font-bold text-[#0B0D0E] hover:bg-[#E6C665] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    <span>{stagedValidation.label}</span>
                  </button>
                </div>
                {!stagedValidation.valid && stagedValidation.reason && (
                  <p className="text-[10px] text-amber-300">{stagedValidation.reason}</p>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-[#B8B3A8] py-0.5">
                Drag {activePlayer.name}&apos;s chips here to bet
              </p>
            )}
          </div>
        )}

        {/* Embedded Phase Controls for 2-Player Self-Contained Table */}
        {embedHostControls && (
          <div className="w-full flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
            {game.phase === 'setup-hand' && (
              <>
                {smallBlindPlayer &&
                  game.bettingConfig.smallBlind > 0 &&
                  !smallBlindPlayer.postedBlind &&
                  smallBlindPlayer.balance > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        handleManualForcedPost(smallBlindPlayer.profileId, 'small-blind')
                      }
                      className="rounded-lg border border-[#D4AF37]/45 bg-black/40 px-2.5 py-1.5 text-[11px] font-medium text-[#E6C665] hover:bg-[#D4AF37]/15 cursor-pointer"
                    >
                      +SB ({smallBlindPlayer.name})
                    </button>
                  )}
                {bigBlindPlayer &&
                  game.bettingConfig.bigBlind > 0 &&
                  !bigBlindPlayer.postedBlind &&
                  bigBlindPlayer.balance > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        handleManualForcedPost(bigBlindPlayer.profileId, 'big-blind')
                      }
                      className="rounded-lg border border-[#D4AF37]/45 bg-black/40 px-2.5 py-1.5 text-[11px] font-medium text-[#E6C665] hover:bg-[#D4AF37]/15 cursor-pointer"
                    >
                      +BB ({bigBlindPlayer.name})
                    </button>
                  )}
                <button
                  type="button"
                  onClick={handleStartWithoutForced}
                  className="rounded-lg border border-white/20 bg-black/40 px-3 py-1.5 text-xs font-medium text-[#E2DFD7] hover:border-[#D4AF37] cursor-pointer"
                >
                  Start Without Blinds
                </button>
                <button
                  type="button"
                  onClick={handlePostBlindsAndStart}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3.5 py-1.5 text-xs font-bold text-[#0B0D0E] hover:bg-[#E6C665] cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Post Blinds &amp; Start</span>
                </button>
              </>
            )}

            {game.phase === 'betting' && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => onUpdateGame(hostAdvanceRoundOrShowdown(game, false), 'click')}
                  className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-black/35 px-2.5 py-1 text-[11px] text-[#E2DFD7] hover:border-[#D4AF37] cursor-pointer"
                >
                  <SkipForward className="w-3 h-3" />
                  <span>Next Round</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateGame(hostAdvanceRoundOrShowdown(game, true), 'click')}
                  className="inline-flex items-center gap-1 rounded-md border border-[#D4AF37]/40 bg-black/35 px-2.5 py-1 text-[11px] text-[#E6C665] hover:bg-[#D4AF37]/15 cursor-pointer"
                >
                  <Award className="w-3 h-3" />
                  <span>Showdown</span>
                </button>
              </div>
            )}

            {game.phase === 'showdown' && (
              <button
                type="button"
                onClick={() => setShowdownOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#0B0D0E] hover:bg-[#E6C665] cursor-pointer"
              >
                <Award className="w-4 h-4" />
                <span>Select Winner &amp; Award Pot</span>
              </button>
            )}

            {game.phase === 'hand-complete' && (
              <button
                type="button"
                onClick={handleDealNextHand}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#0B0D0E] hover:bg-[#E6C665] cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>Start Hand #{game.handNumber + 1}</span>
              </button>
            )}
          </div>
        )}

        <div className={`flex flex-wrap items-center justify-center gap-2.5 text-[#E2DFD7]/85 font-mono-tabular bg-black/30 rounded-lg border border-white/10 ${compact ? 'px-2.5 py-1 text-[10px]' : 'px-4 py-1.5 text-xs'}`}>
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

  /**
   * 3–8 Player Host & Active Player Action Control Dock
   */
  const renderMultiPlayerActionDock = () => (
    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-lg">
      {game.phase === 'setup-hand' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)]">
              Hand #{game.handNumber} Setup
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Once players have their physical cards at the table, post blinds &amp; antes to start betting.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleStartWithoutForced}
              className="rounded-lg border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Start Without Blinds
            </button>
            <button
              type="button"
              onClick={handlePostBlindsAndStart}
              className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs sm:text-sm font-semibold text-[#0B0D0E] hover:bg-[#E6C665] cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>Post Blinds &amp; Start Betting</span>
            </button>
          </div>
        </div>
      )}

      {game.phase === 'betting' && activePlayer && validLimits && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-[var(--border-subtle)]">
            <div>
              <p className="text-[11px] font-semibold text-[var(--gold-accent)] uppercase tracking-wider">
                Active Turn · {currentRoundName}
              </p>
              <h2 className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)]">
                {activePlayer.name}{' '}
                <span className="font-mono-tabular text-xs sm:text-sm font-normal text-[var(--text-secondary)]">
                  (Available: {formatChips(effectiveActiveBalance)} chips
                  {stagedTotal > 0 ? ` · ${formatChips(stagedTotal)} staged` : ''})
                </span>
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onUpdateGame(hostAdvanceRoundOrShowdown(game, false), 'click')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>Advance Round</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateGame(hostAdvanceRoundOrShowdown(game, true), 'click')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 px-3 py-1.5 text-xs font-medium text-[var(--gold-accent)] hover:bg-[#D4AF37]/10 cursor-pointer"
              >
                <Award className="w-3.5 h-3.5" />
                <span>Go to Showdown</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {validLimits.canCheck && stagedTotal === 0 && (
              <button
                type="button"
                onClick={() => handleBettingAction('check')}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-500 transition-colors cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Check</span>
              </button>
            )}

            {validLimits.canCall && (
              <button
                type="button"
                onClick={() => handleBettingAction('call')}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-500 transition-colors cursor-pointer"
              >
                <span>
                  {validLimits.isAllInCall ? 'Call All-In' : 'Call'}{' '}
                  <span className="font-mono-tabular">
                    {formatChips(validLimits.callAmount)}
                  </span>
                </span>
              </button>
            )}

            {game.bettingConfig.format === 'fixed-limit' &&
              validLimits.canBet &&
              stagedTotal === 0 && (
                <button
                  type="button"
                  onClick={() => handleBettingAction('bet', validLimits.minBet)}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs sm:text-sm font-bold text-[#0B0D0E] hover:bg-[#E6C665] transition-colors cursor-pointer"
                >
                  <span>Bet {formatChips(validLimits.minBet)}</span>
                </button>
              )}

            {game.bettingConfig.format === 'fixed-limit' &&
              validLimits.canRaise &&
              stagedTotal === 0 && (
                <button
                  type="button"
                  onClick={() => handleBettingAction('raise', validLimits.minRaiseTo)}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs sm:text-sm font-bold text-[#0B0D0E] hover:bg-[#E6C665] transition-colors cursor-pointer"
                >
                  <span>Raise To {formatChips(validLimits.minRaiseTo)}</span>
                </button>
              )}

            {stagedTotal > 0 && (
              <button
                type="button"
                disabled={!stagedValidation.valid}
                onClick={handleConfirmStagedBet}
                className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs sm:text-sm font-semibold text-[#0B0D0E] hover:bg-[#E6C665] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{stagedValidation.label}</span>
              </button>
            )}

            {validLimits.canAllIn && (
              <button
                type="button"
                onClick={requestConfirmAllIn}
                className="inline-flex items-center gap-2 rounded-lg border border-amber-500/50 bg-amber-500/15 px-3.5 py-2 text-xs sm:text-sm font-semibold text-amber-400 hover:bg-amber-500/25 transition-colors cursor-pointer"
              >
                <span>All-In ({formatChips(activePlayer.balance)})</span>
              </button>
            )}

            {validLimits.canFold && (
              <button
                type="button"
                onClick={requestConfirmFold}
                className="inline-flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2 text-xs sm:text-sm font-semibold text-red-400 hover:bg-red-500/20 transition-colors cursor-pointer ml-auto"
              >
                <span>Fold</span>
              </button>
            )}
          </div>

          {(validLimits.canBet || validLimits.canRaise || validLimits.canCall) && (
            <div className="pt-3 border-t border-[var(--border-subtle)] grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-7 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    {activePlayer.name}&apos;s Chips (Drag onto Betting Area, Player, or Bank)
                  </span>
                  <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-[11px]">
                    {([1, 2, 5, 'all'] as const).map((mult) => (
                      <button
                        key={String(mult)}
                        type="button"
                        onClick={() => {
                          setBundleMode(false);
                          setDragMultiplier(mult);
                        }}
                        className={`px-2 py-1 rounded font-mono-tabular cursor-pointer ${
                          !bundleMode && dragMultiplier === mult
                            ? 'bg-[#D4AF37] text-[#0B0D0E] font-bold'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {mult === 'all' ? 'All' : `${mult}×`}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setBundleMode((b) => !b)}
                      className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                        bundleMode
                          ? 'bg-[#D4AF37] text-[#0B0D0E] font-bold'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Bundle
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                  {game.denominations.map((chip) => {
                    const ownedCount = activeAvailableInv[chip.id] ?? 0;
                    const canAffordOne = ownedCount > 0;
                    const isAllMode = !bundleMode && dragMultiplier === 'all';
                    const maxDragCount = bundleMode
                      ? 1
                      : dragMultiplier === 'all'
                      ? ownedCount
                      : Math.min(dragMultiplier, ownedCount);
                    const dragItems = isAllMode
                      ? activeAvailableItems
                      : [{ denomination: chip, count: Math.max(1, maxDragCount) }];
                    const dragAmt = isAllMode
                      ? effectiveActiveBalance
                      : chip.value * Math.max(1, maxDragCount);
                    const inBundle = bundleChips[chip.id] ?? 0;

                    return (
                      <div
                        key={chip.id}
                        className={`flex flex-col items-center gap-1 ${
                          canAffordOne ? '' : 'opacity-30 pointer-events-none'
                        }`}
                      >
                        <PokerChip
                          value={chip.value}
                          color={chip.color}
                          accentColor={chip.accentColor}
                          appearance={settings.chipAppearance}
                          size={44}
                          thickness={4}
                          onPointerDown={
                            bundleMode
                              ? undefined
                              : (e) => {
                                  if (!canAffordOne || dragItems.length === 0) return;
                                  startDrag(e, {
                                    sourceKind: 'player',
                                    sourceId: activePlayer.profileId,
                                    sourceLabel: activePlayer.name,
                                    items: dragItems,
                                    totalAmount: dragAmt,
                                    isFullStack: isAllMode,
                                  });
                                }
                          }
                          onClick={() => {
                            if (!canAffordOne) return;
                            if (bundleMode) {
                              if (inBundle + 1 > ownedCount) {
                                onError(
                                  `Only ${ownedCount} × ${formatChips(chip.value)} chip${ownedCount === 1 ? '' : 's'} owned.`
                                );
                                return;
                              }
                              setBundleChips((prev) => ({
                                ...prev,
                                [chip.id]: (prev[chip.id] ?? 0) + 1,
                              }));
                            } else {
                              addChipsToStaging(dragItems);
                            }
                          }}
                        />
                        <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                          {bundleMode
                            ? `${inBundle}/${ownedCount}×${formatChips(chip.value)}`
                            : isAllMode
                            ? `All (${ownedCount}×${formatChips(chip.value)})`
                            : `${ownedCount}×${formatChips(chip.value)}`}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {!bundleMode && dragMultiplier === 'all' && activeAvailableItems.length > 0 && (
                  <div className="rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/12 p-2.5 flex flex-wrap items-center justify-between gap-2.5">
                    <div
                      onPointerDown={(e) =>
                        startDrag(e, {
                          sourceKind: 'player',
                          sourceId: activePlayer.profileId,
                          sourceLabel: activePlayer.name,
                          items: activeAvailableItems,
                          totalAmount: effectiveActiveBalance,
                          isFullStack: true,
                        })
                      }
                      className="touch-none cursor-grab active:cursor-grabbing flex items-center gap-2.5 rounded-lg bg-black/40 border border-[#D4AF37] px-3 py-1.5 flex-1 min-w-[200px]"
                    >
                      <ChipStack
                        amount={effectiveActiveBalance}
                        denominations={game.denominations}
                        inventory={activeAvailableInv}
                        appearance={settings.chipAppearance}
                        chipSize={26}
                        maxChips={5}
                        showTotal={false}
                        compact
                      />
                      <div className="min-w-0">
                        <span className="block font-mono-tabular text-xs font-bold text-[#E6C665]">
                          Drag Entire Stack · {formatChips(effectiveActiveBalance)} chips
                        </span>
                        <span className="block text-[10px] text-[#E2DFD7] font-mono-tabular">
                          {activeAvailableItems
                            .map((it) => `${it.count}×${formatChips(it.denomination.value)}`)
                            .join(' · ')}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDragMultiplier(1)}
                      className="rounded-lg border border-white/20 px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {bundleMode && (
                  <div className="rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 p-2.5 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5">
                      {bundleItems.length > 0 ? (
                        <div
                          onPointerDown={(e) =>
                            startDrag(e, {
                              sourceKind: 'player',
                              sourceId: activePlayer.profileId,
                              sourceLabel: activePlayer.name,
                              items: bundleItems,
                              totalAmount: bundleTotal,
                            })
                          }
                          className="touch-none cursor-grab active:cursor-grabbing flex items-center gap-2 rounded-lg bg-black/40 border border-[#D4AF37] px-2.5 py-1"
                        >
                          <div className="flex -space-x-3">
                            {bundleItems.slice(0, 4).map((b) => (
                              <PokerChip
                                key={b.denomination.id}
                                value={b.denomination.value}
                                color={b.denomination.color}
                                accentColor={b.denomination.accentColor}
                                appearance={settings.chipAppearance}
                                size={26}
                                thickness={3}
                              />
                            ))}
                          </div>
                          <span className="font-mono-tabular text-xs font-bold text-[#E6C665]">
                            Drag {formatChips(bundleTotal)}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-[var(--text-secondary)]">
                          Tap chips above to build a mixed-denomination stack.
                        </span>
                      )}
                    </div>
                    {bundleItems.length > 0 && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setBundleChips({})}
                          className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          Clear
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            addChipsToStaging(bundleItems);
                            setBundleChips({});
                          }}
                          className="rounded bg-[#D4AF37] px-2.5 py-1 text-xs font-semibold text-[#0B0D0E] cursor-pointer"
                        >
                          Stage Bundle
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {(validLimits.canBet || validLimits.canRaise) && (
                <div className="lg:col-span-5 space-y-2">
                  <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>Quick Stage ({formatChips(stagedTotal)} staged)</span>
                    </span>
                    {stagedTotal > 0 && (
                      <button
                        type="button"
                        onClick={clearStagedChips}
                        className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Clear</span>
                      </button>
                    )}
                  </div>

                  <input
                    type="range"
                    min={0}
                    max={activePlayer.balance}
                    value={stagedTotal}
                    onChange={(e) => setExactStagedAmount(Number(e.target.value))}
                    className="w-full accent-[#D4AF37] cursor-pointer"
                  />

                  {game.bettingConfig.format !== 'fixed-limit' && (
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        {
                          label: validLimits.canCall ? 'Min Raise' : 'Min Bet',
                          val: validLimits.canBet
                            ? validLimits.minBet
                            : Math.max(0, validLimits.minRaiseTo - activePlayer.currentRoundBet),
                        },
                        {
                          label: '1/2 Pot',
                          val: Math.min(
                            activePlayer.balance,
                            Math.max(
                              validLimits.canBet
                                ? validLimits.minBet
                                : validLimits.minRaiseTo - activePlayer.currentRoundBet,
                              Math.round(totalPot * 0.5) + validLimits.callAmount
                            )
                          ),
                        },
                        {
                          label: 'Pot',
                          val: Math.min(
                            activePlayer.balance,
                            Math.max(
                              validLimits.canBet
                                ? validLimits.minBet
                                : validLimits.minRaiseTo - activePlayer.currentRoundBet,
                              totalPot + validLimits.callAmount
                            )
                          ),
                        },
                        {
                          label: 'All-In',
                          val: activePlayer.balance,
                        },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setExactStagedAmount(preset.val)}
                          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:border-[#D4AF37] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {game.phase === 'showdown' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)]">
              Showdown Reached
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Check the physical cards at your table, then select the winner(s) to distribute virtual chips.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowdownOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs sm:text-sm font-semibold text-[#0B0D0E] hover:bg-[#E6C665] cursor-pointer"
          >
            <Award className="w-4 h-4" />
            <span>Select Winners &amp; Award Pots</span>
          </button>
        </div>
      )}

      {game.phase === 'hand-complete' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)]">
              Hand #{game.handNumber} Payouts Distributed
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {game.completedHands[game.completedHands.length - 1]?.payouts
                .map((p) => `${p.playerName} +${formatChips(p.amount)} (${p.potName})`)
                .join(' · ') || 'Pots distributed.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleDealNextHand}
            className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs sm:text-sm font-semibold text-[#0B0D0E] hover:bg-[#E6C665] cursor-pointer"
          >
            <Play className="w-4 h-4" />
            <span>Start Next Hand (#{game.handNumber + 1})</span>
          </button>
        </div>
      )}
    </section>
  );

  const renderPlayerZoneForTwo = (player: TablePlayer, compact: boolean) => {
    const isTurn = game.phase === 'betting' && game.activeSeatIndex === player.seatIndex;
    const isDealer = game.dealerSeatIndex === player.seatIndex;
    const isSB = smallBlindPlayer?.profileId === player.profileId;
    const isBB = bigBlindPlayer?.profileId === player.profileId;

    return (
      <PlayerBettingZone
        key={player.profileId}
        player={player}
        game={game}
        settings={settings}
        isTurn={isTurn}
        isDealer={isDealer}
        isSB={isSB}
        isBB={isBB}
        validLimits={isTurn ? validLimits : null}
        stagedItems={isTurn ? stagedItems : []}
        stagedTotal={isTurn ? stagedTotal : 0}
        stagedValidation={
          isTurn
            ? stagedValidation
            : { valid: false, action: null, label: '', reason: '' }
        }
        totalPot={totalPot}
        compact={compact}
        activeDrag={activeDrag}
        hoveredTarget={hoveredTarget}
        isHoveredValid={isHoveredValid}
        onStartDrag={startDrag}
        onStageChips={addChipsToStaging}
        onSetStagedAmount={setExactStagedAmount}
        onUndoChip={undoLastStagedChip}
        onClearStaged={clearStagedChips}
        onConfirmStaged={handleConfirmStagedBet}
        onQuickAction={(action, amount) => handleBettingAction(action, amount)}
        onRequestFold={requestConfirmFold}
        onRequestAllIn={requestConfirmAllIn}
        onError={onError}
      />
    );
  };

  const portraitSeats = useMemo(
    () => (sortedPlayers.length >= 3 ? splitPortraitRingSeats(sortedPlayers) : null),
    [sortedPlayers]
  );

  const landscapeSeats = useMemo(
    () => (sortedPlayers.length >= 3 ? splitLandscapeRingSeats(sortedPlayers) : null),
    [sortedPlayers]
  );

  const bustedPlayers = useMemo(
    () => game.players.filter((p) => p.balance === 0 && p.totalHandContribution === 0),
    [game.players]
  );

  return (
    <div className={isTwoPlayerMode ? 'space-y-2.5' : 'space-y-3 sm:space-y-4'}>
      {/* Compact Table Header + Quick Bank Drop Dock */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="font-display text-base sm:text-xl font-bold text-[var(--text-primary)] truncate">
              Hand #{game.handNumber}
            </h1>
            <span className="text-xs text-[var(--text-secondary)] truncate">
              {game.bettingConfig.format.replace('-', ' ')} ·{' '}
              <span className="font-mono-tabular">
                {formatChips(game.bettingConfig.smallBlind)}/{formatChips(game.bettingConfig.bigBlind)}
              </span>
              {game.bettingConfig.ante > 0 && (
                <span className="font-mono-tabular"> · Ante {formatChips(game.bettingConfig.ante)}</span>
              )}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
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
                : activeDrag?.sourceKind === 'player'
                ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[var(--text-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
            }`}
          >
            <Coins className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span className="hidden sm:inline">Bank:</span>
            <strong className="font-mono-tabular text-[var(--text-primary)]">
              {formatChips(game.bankBalance)}
            </strong>
            <div className="hidden xl:flex items-center gap-1 pl-1 border-l border-[var(--border-subtle)]">
              {game.denominations.slice(-3).map((chip) => (
                <PokerChip
                  key={`tbl-bank-${chip.id}`}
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
                  title={`Drag ${formatChips(chip.value)} from Bank onto any player`}
                />
              ))}
            </div>
          </div>

          {lastUndoableTxId && (
            <button
              type="button"
              onClick={handleUndoTableTransfer}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium text-amber-400 hover:bg-amber-500/20 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Undo</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMakeChangeOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#D4AF37] cursor-pointer"
            title="Make Change with Chip Bank"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span className="hidden sm:inline">Change</span>
          </button>

          <button
            type="button"
            onClick={() => setManageSeatsOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#D4AF37] cursor-pointer"
            title="Manage Seats, Sit Out & Rebuys"
          >
            <Users className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span className="hidden sm:inline">Seats ({game.players.length}/8)</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('pots')}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#D4AF37] cursor-pointer"
            title="Pot Manager"
          >
            <Layers className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span className="hidden md:inline">Pots</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('bank')}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#D4AF37] cursor-pointer"
            title="Chip Bank"
          >
            <Coins className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span className="hidden md:inline">Bank</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setConfirmAction({
                title: 'End Poker Session?',
                message:
                  'Closing this session saves final player chip balances and hand logs to Game History, then clears the active table.',
                confirmLabel: 'Finish & Save Session',
                onConfirm: () => {
                  setConfirmAction(null);
                  onEndSession();
                },
              })
            }
            className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/10 cursor-pointer"
          >
            <Flag className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">End</span>
          </button>
        </div>
      </div>

      {/* Busted Player Prompt between hands */}
      {bustedPlayers.length > 0 && (game.phase === 'setup-hand' || game.phase === 'hand-complete') && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-amber-200">
            Out of chips: <strong>{bustedPlayers.map((b) => b.name).join(', ')}</strong>
          </span>
          <button
            type="button"
            onClick={() => setManageSeatsOpen(true)}
            className="rounded-md bg-[#D4AF37] px-2.5 py-1 text-[11px] font-semibold text-[#0B0D0E] hover:bg-[#E6C665] cursor-pointer"
          >
            Rebuy / Manage Seats
          </button>
        </div>
      )}

      {/* BRANCH 1: TWO PLAYERS — PORTRAIT MODE (Upper Half = P1 | Center Pot | Lower Half = P2) */}
      {isTwoPlayerMode && viewport.isPortrait && (
        <div className="min-h-[calc(100dvh-6.25rem)] flex flex-col justify-between gap-2.5">
          <div className="flex-1 flex flex-col">
            {renderPlayerZoneForTwo(sortedPlayers[0], viewport.height < 760)}
          </div>

          <div className="shrink-0 rounded-2xl mahogany-rail p-1.5 shadow-xl">
            <div className="rounded-xl poker-felt-surface border border-[#D4AF37]/35 px-3 py-2.5">
              {renderCenterPotAndBettingArea({ compact: true, embedHostControls: true })}
            </div>
          </div>

          <div className="flex-1 flex flex-col">
            {renderPlayerZoneForTwo(sortedPlayers[1], viewport.height < 760)}
          </div>
        </div>
      )}

      {/* BRANCH 2: TWO PLAYERS — LANDSCAPE MODE (Left = P1 | Center Pot | Right = P2) */}
      {isTwoPlayerMode && viewport.isLandscape && (
        <div className="min-h-[calc(100dvh-5.75rem)] grid grid-cols-[1fr_minmax(215px,31%)_1fr] gap-2.5 sm:gap-3 items-stretch">
          <div>{renderPlayerZoneForTwo(sortedPlayers[0], viewport.isCompactHeight)}</div>

          <div className="rounded-2xl mahogany-rail p-1.5 sm:p-2 shadow-xl flex flex-col">
            <div className="flex-1 rounded-xl poker-felt-surface border border-[#D4AF37]/35 px-2.5 py-3 flex flex-col items-center justify-center">
              {renderCenterPotAndBettingArea({
                compact: viewport.isCompactHeight || viewport.width < 900,
                embedHostControls: true,
              })}
            </div>
          </div>

          <div>{renderPlayerZoneForTwo(sortedPlayers[1], viewport.isCompactHeight)}</div>
        </div>
      )}

      {/* BRANCH 3: 3–8 PLAYERS — DESKTOP OVAL FELT TABLE */}
      {!isTwoPlayerMode && viewport.isDesktopOval && (
        <>
          <div className="relative w-full h-[540px] lg:h-[580px] rounded-3xl p-6">
            <div className="absolute inset-x-14 inset-y-12 rounded-[220px] mahogany-rail p-4">
              <div className="w-full h-full rounded-[200px] poker-felt-surface border-2 border-[#D4AF37]/35 flex flex-col items-center justify-center px-8 py-6 relative">
                <div className="pointer-events-none absolute inset-4 rounded-[185px] border border-[#D4AF37]/20" />
                <div className="max-w-xl w-full">
                  {renderCenterPotAndBettingArea({ compact: false, embedHostControls: false })}
                </div>
              </div>
            </div>

            {/* Perimeter Seats */}
            {sortedPlayers.map((player, idx) => {
              const seats =
                sortedPlayers.length === 3
                  ? [
                      [50, 88],
                      [14, 24],
                      [86, 24],
                    ]
                  : sortedPlayers.length === 4
                  ? [
                      [50, 88],
                      [10, 50],
                      [50, 12],
                      [90, 50],
                    ]
                  : sortedPlayers.length === 5
                  ? [
                      [50, 88],
                      [12, 66],
                      [22, 16],
                      [78, 16],
                      [88, 66],
                    ]
                  : sortedPlayers.length === 6
                  ? [
                      [50, 88],
                      [11, 68],
                      [11, 30],
                      [50, 11],
                      [89, 30],
                      [89, 68],
                    ]
                  : sortedPlayers.length === 7
                  ? [
                      [50, 89],
                      [16, 77],
                      [9, 44],
                      [28, 13],
                      [72, 13],
                      [91, 44],
                      [84, 77],
                    ]
                  : [
                      [50, 89],
                      [18, 79],
                      [8, 50],
                      [18, 20],
                      [50, 11],
                      [82, 20],
                      [92, 50],
                      [82, 79],
                    ];
              const [x, y] = seats[idx] ?? [50, 50];
              return (
                <div
                  key={player.profileId}
                  className="absolute -translate-x-1/2 -translate-y-1/2 z-20"
                  style={{ left: `${x}%`, top: `${y}%` }}
                >
                  {renderSeatCard(player)}
                </div>
              );
            })}
          </div>

          {renderMultiPlayerActionDock()}
        </>
      )}

      {/* BRANCH 4A: 3–8 PLAYERS — MOBILE/TABLET PORTRAIT ADAPTIVE TABLE */}
      {!isTwoPlayerMode && !viewport.isDesktopOval && viewport.isPortrait && portraitSeats && (
        <>
          <div className="space-y-2.5">
            <div
              className={`grid gap-2 ${
                portraitSeats.top.length === 1
                  ? 'grid-cols-1 max-w-xs mx-auto'
                  : portraitSeats.top.length === 2
                  ? 'grid-cols-2'
                  : portraitSeats.top.length === 3
                  ? 'grid-cols-3'
                  : 'grid-cols-2 sm:grid-cols-4'
              }`}
            >
              {portraitSeats.top.map((p) => renderSeatCard(p, true, sortedPlayers.length >= 7))}
            </div>

            <div className="rounded-2xl mahogany-rail p-2 shadow-xl">
              <div className="rounded-xl poker-felt-surface border border-[#D4AF37]/35 p-3">
                {renderCenterPotAndBettingArea({ compact: true, embedHostControls: false })}
              </div>
            </div>

            <div
              className={`grid gap-2 ${
                portraitSeats.bottom.length === 1
                  ? 'grid-cols-1 max-w-xs mx-auto'
                  : portraitSeats.bottom.length === 2
                  ? 'grid-cols-2'
                  : portraitSeats.bottom.length === 3
                  ? 'grid-cols-3'
                  : 'grid-cols-2 sm:grid-cols-4'
              }`}
            >
              {portraitSeats.bottom.map((p) => renderSeatCard(p, true, sortedPlayers.length >= 7))}
            </div>
          </div>

          {renderMultiPlayerActionDock()}
        </>
      )}

      {/* BRANCH 4B: 3–8 PLAYERS — MOBILE/TABLET COMPACT LANDSCAPE ADAPTIVE TABLE */}
      {!isTwoPlayerMode && !viewport.isDesktopOval && viewport.isLandscape && landscapeSeats && (
        <>
          <div className="grid grid-cols-[minmax(140px,22%)_1fr_minmax(140px,22%)] gap-2 items-stretch">
            <div className="flex flex-col justify-center gap-2">
              {landscapeSeats.left.map((p) => renderSeatCard(p, true, sortedPlayers.length >= 6))}
            </div>

            <div className="flex flex-col justify-between gap-2 min-w-0">
              {landscapeSeats.top.length > 0 && (
                <div
                  className={`grid gap-2 ${
                    landscapeSeats.top.length === 1 ? 'grid-cols-1 max-w-xs mx-auto w-full' : 'grid-cols-2'
                  }`}
                >
                  {landscapeSeats.top.map((p) => renderSeatCard(p, true, true))}
                </div>
              )}

              <div className="flex-1 rounded-2xl mahogany-rail p-1.5 shadow-xl flex flex-col">
                <div className="flex-1 rounded-xl poker-felt-surface border border-[#D4AF37]/35 p-2.5 flex flex-col items-center justify-center">
                  {renderCenterPotAndBettingArea({ compact: true, embedHostControls: false })}
                </div>
              </div>

              {landscapeSeats.bottom.length > 0 && (
                <div
                  className={`grid gap-2 ${
                    landscapeSeats.bottom.length === 1 ? 'grid-cols-1 max-w-xs mx-auto w-full' : 'grid-cols-2'
                  }`}
                >
                  {landscapeSeats.bottom.map((p) => renderSeatCard(p, true, true))}
                </div>
              )}
            </div>

            <div className="flex flex-col justify-center gap-2">
              {landscapeSeats.right.map((p) => renderSeatCard(p, true, sortedPlayers.length >= 6))}
            </div>
          </div>

          {renderMultiPlayerActionDock()}
        </>
      )}

      {/* Universal Viewport-Anchored Flying Chip Animation Overlay (Works across all 4 layouts!) */}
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
              <span className="font-mono-tabular text-[11px] font-bold text-[#E6C665] bg-black/80 border border-[#D4AF37]/40 px-1.5 py-0.5 rounded shadow">
                {flight.label ? `${flight.label} ` : ''}
                {formatChips(flight.amount)}
              </span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <MidGamePlayersModal
        open={manageSeatsOpen}
        game={game}
        savedPlayers={savedPlayers}
        onAddPlayerInline={onAddPlayerInline}
        onApplyGameUpdate={(updated, _msg, flight) => {
          if (flight) {
            launchAnchorFlight(flight.from, `player-${flight.toPlayerId}`, flight.amount);
          }
          onUpdateGame(updated, 'chip');
        }}
        onError={onError}
        onClose={() => setManageSeatsOpen(false)}
      />

      <MakeChangeModal
        open={makeChangeOpen}
        game={game}
        settings={settings}
        defaultPlayerId={activePlayer?.profileId}
        onApplyGame={(updated, flight) => {
          if (flight) {
            launchAnchorFlight(flight.from, `player-${flight.toPlayerId}`, flight.amount);
          }
          onUpdateGame(updated, 'chip');
        }}
        onError={onError}
        onClose={() => setMakeChangeOpen(false)}
      />

      <ShowdownModal
        open={showdownOpen}
        game={game}
        onConfirmPayouts={handleShowdownConfirm}
        onClose={() => setShowdownOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={confirmAction?.title ?? ''}
        message={confirmAction?.message ?? ''}
        confirmLabel={confirmAction?.confirmLabel ?? 'Confirm'}
        destructive={confirmAction?.destructive}
        onConfirm={() => confirmAction?.onConfirm()}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
};
