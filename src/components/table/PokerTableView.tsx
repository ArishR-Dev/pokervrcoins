import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
  Award,
  Coins,
  Flag,
  Layers,
  Play,
  SkipForward,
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
import { soundEngine, SoundType } from '../../utils/sound';
import {
  computeDesktopOvalLayout,
  computeRingGridLayout,
  SeatPlacement,
} from '../../utils/seatLayout';
import { ActiveChipDrag, DragChipItem, DropTargetInfo, useChipDrag } from '../chips/ChipDragProvider';
import { ConfirmDialog, ToastPayload, ToastType } from '../ui/ConfirmDialog';
import { ChipStack, PokerChip } from '../ui/PokerChip';
import { MakeChangeModal } from './MakeChangeModal';
import { MidGamePlayersModal } from './MidGamePlayersModal';
import { PlayerBettingZone } from './PlayerBettingZone';
import { RotatedSeatFrame } from './RotatedSeatFrame';
import { ShowdownModal } from './ShowdownModal';
import { WinnerCelebrationOverlay } from './WinnerCelebrationOverlay';
import { MobilePokerTableView } from '../mobile/MobilePokerTableView';


interface PokerTableViewProps {
  game: ActiveGame;
  settings: AppSettings;
  savedPlayers: PlayerProfile[];
  onAddPlayerInline: (name: string, color: string) => PlayerProfile;
  onUpdateGame: (game: ActiveGame, sound?: SoundType) => void;
  onHandCompleted: (updatedGame: ActiveGame, handRecord: HandRecord) => void;
  onEndSession: () => void;
  onNavigate: (section: AppSection) => void;
  onError: (msg: string) => void;
  onNotify?: (input: string | ToastPayload, type?: ToastType) => void;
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
  onNotify,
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
    () =>
      calculatePotsWithInventory(game.players, game.potInventory, game.denominations, {
        isShowdown: game.phase === 'showdown',
      }),
    [game.players, game.potInventory, game.denominations, game.phase]
  );
  const totalPot = useMemo(() => getTotalPotAmount(game), [game]);
  const { smallBlindPlayer, bigBlindPlayer } = useMemo(() => getBlindPositions(game), [game]);

  // Staged unconfirmed chips inside the center Betting Area
  const [stagedChips, setStagedChips] = useState<Record<string, number>>({});
  const [stagedHistory, setStagedHistory] = useState<string[]>([]);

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

  // Clear staged bet when turn / round / bet level / phase / hand changes (preserved across phone rotation!)
  useEffect(() => {
    setStagedChips({});
    setStagedHistory([]);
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

  const effectiveActiveBalance = activePlayer
    ? Math.max(0, computeInventoryTotal(activeAvailableInv, game.denominations))
    : 0;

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
        `player-${activePlayer.profileId}`,
        'betting-area',
        incomingTotal,
        flightChips.reverse()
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
          onUpdateGame(game);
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
          const dragChipCount = drag.items.reduce((s, i) => s + i.count, 0);
          launchAnchorFlight('bank', `player-${target.id}`, drag.totalAmount);
          onUpdateGame(updated, dragChipCount > 1 ? 'chip-stack' : 'chip');
          onNotify?.({
            type: 'success',
            title: 'Chips distributed successfully',
            description: `Issued ${formatChips(drag.totalAmount)} from Bank to ${target.label}.`,
          });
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
          const dragChipCount = drag.items.reduce((s, i) => s + i.count, 0);
          launchAnchorFlight(`player-${drag.sourceId}`, 'bank', drag.totalAmount);
          onUpdateGame(updated, dragChipCount > 1 ? 'chip-stack' : 'chip');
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
          const dragChipCount = drag.items.reduce((s, i) => s + i.count, 0);
          launchAnchorFlight(
            `player-${drag.sourceId}`,
            `player-${target.id}`,
            drag.totalAmount
          );
          onUpdateGame(updated, dragChipCount > 1 ? 'chip-stack' : 'chip');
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
    onNotify,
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
          updated.denominations,
          { isShowdown: updated.phase === 'showdown' }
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

      const isAllIn = action === 'all-in' || afterPlayer?.status === 'all-in';
      const stagedCount =
        options?.explicitItems?.reduce((sum, item) => sum + item.count, 0) ?? 0;
      const sound: SoundType = isAllIn
        ? 'all-in'
        : action === 'bet' || action === 'raise'
        ? 'raise'
        : action === 'check'
        ? 'check'
        : action === 'fold'
        ? 'fold'
        : stagedCount > 1
        ? 'chip-stack'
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

  const isBettingAreaTargeted = hoveredTarget?.kind === 'betting-area';
  const isBankTargeted = hoveredTarget?.kind === 'bank';

  /**
   * Reusable Central Pot + Interactive Betting Drop Zone (always upright 0 deg)
   * Used inside Desktop Oval, 2-Player Portrait/Landscape, and 3-8 Player Portrait/Landscape.
   */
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
        <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--gold-bright)] max-w-full truncate">
          {game.phase === 'setup-hand'
            ? `Hand #${game.handNumber} · Ready`
            : game.phase === 'showdown'
            ? 'Showdown — Winner'
            : game.phase === 'hand-complete'
            ? `Hand #${game.handNumber} Settled`
            : `${currentRoundName} · #${game.handNumber}`}
        </p>

        {/* Committed Main Pot + Side Pot Chip Stacks */}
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
                  <span className={`font-mono-tabular font-bold text-[var(--gold-bright)] ${compact ? 'text-sm' : 'text-base'}`}>
                    {formatChips(pot.amount)}
                  </span>
                  {!compact && pot.chipInventory && (
                    <span className="block font-mono-tabular text-[9px] text-slate-300">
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
              <span className="text-xs text-slate-300">
                Pot:{' '}
                <strong className="font-mono-tabular text-sm text-[var(--gold-bright)]">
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
              ultraCompact ? 'px-2 py-1.5' : compact ? 'px-3 py-2' : 'px-4 py-3'
            } ${
              isBettingAreaTargeted
                ? isHoveredValid
                  ? 'border-emerald-400 bg-emerald-950/60 ring-4 ring-emerald-400/25 scale-[1.02]'
                  : 'border-red-400 bg-red-950/50'
                : activeDrag?.sourceKind === 'player' &&
                  activeDrag.sourceId === activePlayer.profileId
                ? 'border-[var(--gold-bright)] bg-black/45 ring-2 ring-[var(--gold-accent)]/30'
                : 'border-[var(--gold-accent)]/45 bg-black/35'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] mb-1">
              <span className="font-semibold uppercase tracking-wider text-[var(--gold-bright)] truncate">
                {ultraCompact ? `Bet · ${activePlayer.name}` : `Betting Area · ${activePlayer.name}`}
              </span>
              <span className="font-mono-tabular text-[#F5F2EB] shrink-0">
                <strong className="text-[var(--gold-bright)]">{formatChips(stagedTotal)}</strong>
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
                      className="rounded-lg border border-[var(--gold-accent)]/45 bg-black/40 px-2.5 py-1.5 text-[11px] font-medium text-[var(--gold-bright)] hover:bg-[var(--gold-accent)]/15 cursor-pointer"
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
                      className="rounded-lg border border-[var(--gold-accent)]/45 bg-black/40 px-2.5 py-1.5 text-[11px] font-medium text-[var(--gold-bright)] hover:bg-[var(--gold-accent)]/15 cursor-pointer"
                    >
                      +BB ({bigBlindPlayer.name})
                    </button>
                  )}
                <button
                  type="button"
                  onClick={handleStartWithoutForced}
                  className="rounded-lg border border-white/20 bg-black/40 px-3 py-1.5 text-xs font-medium text-[#E2DFD7] hover:border-[var(--gold-accent)] cursor-pointer"
                >
                  Start Without Blinds
                </button>
                <button
                  type="button"
                  onClick={handlePostBlindsAndStart}
                  className="luxury-gold-btn inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold cursor-pointer"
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
                  className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-black/35 px-2.5 py-1 text-[11px] text-[#E2DFD7] hover:border-[var(--gold-accent)] cursor-pointer"
                >
                  <SkipForward className="w-3 h-3" />
                  <span>Next Round</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateGame(hostAdvanceRoundOrShowdown(game, true), 'click')}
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
                onClick={() => setShowdownOpen(true)}
                className="luxury-gold-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer"
              >
                <Award className="w-4 h-4" />
                <span>Select Winner &amp; Award Pot</span>
              </button>
            )}

            {game.phase === 'hand-complete' && (
              <button
                type="button"
                onClick={handleDealNextHand}
                className="luxury-gold-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer"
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
   * Shared Upright (0°) Host Control Bar for 3–8 Player Layouts.
   * Per-player betting buttons, chips, and status always rotate inside each player's own seat frame.
   */
  const renderSharedHostControlsBar = () => (
    <section
      data-shared-table-element="host-controls"
      className="luxury-card celestial-prism-border rounded-2xl p-3 sm:p-4 shadow-lg"
    >
      {game.phase === 'setup-hand' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)]">
              Hand #{game.handNumber} Setup
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Post blinds &amp; antes to begin betting, or tap +SB/+BB/+Ante on individual seats.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleStartWithoutForced}
              className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Start Without Blinds
            </button>
            <button
              type="button"
              onClick={handlePostBlindsAndStart}
              className="luxury-gold-btn inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs sm:text-sm font-semibold cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>Post Blinds &amp; Start Betting</span>
            </button>
          </div>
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
              <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                ({formatChips(effectiveActiveBalance)} available
                {stagedTotal > 0 ? ` · ${formatChips(stagedTotal)} staged` : ''})
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--gold-accent)]/40 px-3 py-1.5 text-xs font-medium text-[var(--gold-accent)] hover:bg-[var(--gold-accent)]/10 cursor-pointer"
            >
              <Award className="w-3.5 h-3.5" />
              <span>Go to Showdown</span>
            </button>
          </div>
        </div>
      )}

      {game.phase === 'showdown' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)]">
              Showdown Reached
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Check physical cards at your table, then select the winner(s) to distribute virtual chips.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowdownOpen(true)}
            className="luxury-gold-btn inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold cursor-pointer"
          >
            <Award className="w-4 h-4" />
            <span>Select Winners &amp; Award Pots</span>
          </button>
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
          <button
            type="button"
            onClick={handleDealNextHand}
            className="luxury-gold-btn inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold cursor-pointer"
          >
            <Play className="w-4 h-4" />
            <span>Start Next Hand (#{game.handNumber + 1})</span>
          </button>
        </div>
      )}
    </section>
  );

  const renderRotatedSeat = (
    placement: SeatPlacement,
    options: {
      forceFull?: boolean;
      compact?: boolean;
      tight?: boolean;
      className?: string;
      minVisualWidth?: number;
      minVisualHeight?: number;
      fixedWidth?: number;
      fixedHeight?: number;
    } = {}
  ) => {
    const {
      forceFull = false,
      compact = false,
      tight = false,
      className = '',
      minVisualWidth,
      minVisualHeight,
      fixedWidth,
      fixedHeight,
    } = options;

    const { player, rotation, edge } = placement;
    const isTurn = game.phase === 'betting' && game.activeSeatIndex === player.seatIndex;
    const isDealer = game.dealerSeatIndex === player.seatIndex;
    const isSB = smallBlindPlayer?.profileId === player.profileId;
    const isBB = bigBlindPlayer?.profileId === player.profileId;

    const variant = forceFull
      ? 'full'
      : isTurn
      ? 'seat-active'
      : 'seat-idle';

    return (
      <RotatedSeatFrame
        key={player.profileId}
        rotation={rotation}
        edge={edge}
        className={className}
        minVisualWidth={minVisualWidth}
        minVisualHeight={minVisualHeight}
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
          validLimits={isTurn ? validLimits : null}
          stagedItems={isTurn ? stagedItems : []}
          stagedTotal={isTurn ? stagedTotal : 0}
          stagedValidation={
            isTurn
              ? stagedValidation
              : { valid: false, action: null, label: '', reason: '' }
          }
          totalPot={totalPot}
          variant={variant}
          compact={compact}
          tight={tight}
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
          onManualForcedPost={handleManualForcedPost}
          onRequestFold={requestConfirmFold}
          onRequestAllIn={requestConfirmAllIn}
          onError={onError}
        />
      </RotatedSeatFrame>
    );
  };

  const twoPlayerPortraitLayout = useMemo(
    () => (isTwoPlayerMode ? computeRingGridLayout(sortedPlayers, 'portrait') : null),
    [isTwoPlayerMode, sortedPlayers]
  );

  const twoPlayerLandscapeLayout = useMemo(
    () => (isTwoPlayerMode ? computeRingGridLayout(sortedPlayers, 'landscape') : null),
    [isTwoPlayerMode, sortedPlayers]
  );

  const multiDesktopOvalPlacements = useMemo(
    () => (!isTwoPlayerMode ? computeDesktopOvalLayout(sortedPlayers) : []),
    [isTwoPlayerMode, sortedPlayers]
  );

  const multiPortraitRing = useMemo(
    () => (!isTwoPlayerMode ? computeRingGridLayout(sortedPlayers, 'portrait') : null),
    [isTwoPlayerMode, sortedPlayers]
  );

  const multiLandscapeRing = useMemo(
    () => (!isTwoPlayerMode ? computeRingGridLayout(sortedPlayers, 'landscape') : null),
    [isTwoPlayerMode, sortedPlayers]
  );

  const hasActiveSeat = (seats: SeatPlacement[]) =>
    game.phase === 'betting' && seats.some((s) => s.player.seatIndex === game.activeSeatIndex);

  const rowColsClass = (seats: SeatPlacement[]) => {
    if (seats.length <= 1) return 'grid-cols-1 max-w-[270px] mx-auto w-full';
    if (seats.length === 2 && game.phase === 'betting') {
      if (seats[0].player.seatIndex === game.activeSeatIndex) {
        return 'grid-cols-[1.35fr_1fr]';
      }
      if (seats[1].player.seatIndex === game.activeSeatIndex) {
        return 'grid-cols-[1fr_1.35fr]';
      }
    }
    return 'grid-cols-2';
  };

  const bustedPlayers = useMemo(
    () => game.players.filter((p) => p.balance === 0 && p.totalHandContribution === 0),
    [game.players]
  );

  const renderModals = () => (
    <>
      <MidGamePlayersModal
        open={manageSeatsOpen}
        game={game}
        savedPlayers={savedPlayers}
        onAddPlayerInline={onAddPlayerInline}
        onApplyGameUpdate={(updated, msg, flight) => {
          if (flight) {
            launchAnchorFlight(flight.from, `player-${flight.toPlayerId}`, flight.amount);
          }
          onUpdateGame(updated, 'chip');
          const lower = msg.toLowerCase();
          if (lower.includes('rebuy') || lower.includes('rebought')) {
            onNotify?.({
              type: 'success',
              title: 'Chips distributed successfully',
              description: msg,
            });
          } else {
            onNotify?.({
              type: 'info',
              title: 'Player joined or left the table',
              description: msg,
            });
          }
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
          onNotify?.({
            type: 'success',
            title: 'Chips distributed successfully',
            description: 'Exact denomination change completed with Bank.',
          });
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
        <MobilePokerTableView
          game={game}
          settings={settings}
          viewport={viewport}
          sortedPlayers={sortedPlayers}
          isTwoPlayerMode={isTwoPlayerMode}
          activePlayer={activePlayer}
          smallBlindPlayer={smallBlindPlayer ?? null}
          bigBlindPlayer={bigBlindPlayer ?? null}
          validLimits={validLimits}
          potCalc={potCalc}
          totalPot={totalPot}
          potPulseKey={potPulseKey}
          currentRoundName={currentRoundName}
          stagedItems={stagedItems}
          stagedTotal={stagedTotal}
          stagedValidation={stagedValidation}
          lastUndoableTxId={lastUndoableTxId}
          bustedPlayers={bustedPlayers}
          twoPlayerPortraitLayout={twoPlayerPortraitLayout}
          twoPlayerLandscapeLayout={twoPlayerLandscapeLayout}
          activeDrag={activeDrag}
          hoveredTarget={hoveredTarget}
          isHoveredValid={isHoveredValid}
          onStartDrag={startDrag}
          onRemoveSingleStagedChip={removeSingleStagedChip}
          onStageChips={addChipsToStaging}
          onSetStagedAmount={setExactStagedAmount}
          onUndoChip={undoLastStagedChip}
          onClearStaged={clearStagedChips}
          onConfirmStaged={handleConfirmStagedBet}
          onQuickAction={(action, amount) => handleBettingAction(action, amount)}
          onManualForcedPost={handleManualForcedPost}
          onPostBlindsAndStart={handlePostBlindsAndStart}
          onStartWithoutForced={handleStartWithoutForced}
          onAdvanceRound={(forceShowdown) =>
            onUpdateGame(hostAdvanceRoundOrShowdown(game, forceShowdown), 'click')
          }
          onOpenShowdown={() => setShowdownOpen(true)}
          onDealNextHand={handleDealNextHand}
          onRequestFold={requestConfirmFold}
          onRequestAllIn={requestConfirmAllIn}
          onUndoTableTransfer={handleUndoTableTransfer}
          onOpenMakeChange={() => setMakeChangeOpen(true)}
          onOpenManageSeats={() => setManageSeatsOpen(true)}
          onEndSession={onEndSession}
          onNavigate={onNavigate}
          onError={onError}
          renderRotatedSeat={renderRotatedSeat}
        />
        {renderFlyingChipsOverlay()}
        <WinnerCelebrationOverlay game={game} settings={settings} />
        {renderModals()}
      </>
    );
  }

  return (
    <div className={isTwoPlayerMode ? 'space-y-2.5' : 'space-y-2.5 sm:space-y-3.5'}>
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
                ? 'border-[var(--gold-accent)] bg-[var(--gold-accent)]/15 text-[var(--text-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
            }`}
          >
            <Coins className="w-3.5 h-3.5 text-[var(--gold-accent)]" />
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
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--gold-accent)] cursor-pointer"
            title="Make Change with Chip Bank"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--gold-accent)]" />
            <span className="hidden sm:inline">Change</span>
          </button>

          <button
            type="button"
            onClick={() => setManageSeatsOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--gold-accent)] cursor-pointer"
            title="Manage Seats, Sit Out & Rebuys"
          >
            <Users className="w-3.5 h-3.5 text-[var(--gold-accent)]" />
            <span className="hidden sm:inline">Seats ({game.players.length}/8)</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('pots')}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--gold-accent)] cursor-pointer"
            title="Pot Manager"
          >
            <Layers className="w-3.5 h-3.5 text-[var(--gold-accent)]" />
            <span className="hidden md:inline">Pots</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('bank')}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--gold-accent)] cursor-pointer"
            title="Chip Bank"
          >
            <Coins className="w-3.5 h-3.5 text-[var(--gold-accent)]" />
            <span className="hidden md:inline">Bank</span>
          </button>
          <button
            type="button"
            onClick={onEndSession}
            title="End Session"
            className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/10 cursor-pointer"
          >
            <Flag className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">End Session</span>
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
            className="luxury-gold-btn rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
          >
            Rebuy / Manage Seats
          </button>
        </div>
      )}

      {/* BRANCH 1: TWO PLAYERS — PORTRAIT MODE (Top 180° | Upright Center | Bottom 0°) */}
      {isTwoPlayerMode && viewport.isPortrait && twoPlayerPortraitLayout && (
        <div className="min-h-[calc(100dvh-6.25rem)] flex flex-col justify-between gap-2.5">
          {twoPlayerPortraitLayout.top.map((seat) => (
            <div key={seat.player.profileId} className="flex-1 min-h-0 flex flex-col">
              {renderRotatedSeat(seat, {
                forceFull: true,
                compact: viewport.height < 760,
                className: 'w-full h-full flex-1',
              })}
            </div>
          ))}

          <div className="shrink-0 rounded-2xl mahogany-rail p-1.5 shadow-xl">
            <div className="rounded-xl poker-felt-surface border border-[var(--gold-accent)]/35 px-3 py-2.5">
              {renderCenterPotAndBettingArea({ compact: true, embedHostControls: true })}
            </div>
          </div>

          {twoPlayerPortraitLayout.bottom.map((seat) => (
            <div key={seat.player.profileId} className="flex-1 min-h-0 flex flex-col">
              {renderRotatedSeat(seat, {
                forceFull: true,
                compact: viewport.height < 760,
                className: 'w-full h-full flex-1',
              })}
            </div>
          ))}
        </div>
      )}

      {/* BRANCH 2: TWO PLAYERS — LANDSCAPE MODE (Left 90° | Upright Center | Right 270°) */}
      {isTwoPlayerMode && viewport.isLandscape && twoPlayerLandscapeLayout && (
        <div className="min-h-[calc(100dvh-5.75rem)] grid grid-cols-[1fr_minmax(215px,30%)_1fr] gap-2.5 sm:gap-3 items-stretch">
          {twoPlayerLandscapeLayout.left.map((seat) =>
            renderRotatedSeat(seat, {
              forceFull: true,
              compact: viewport.isCompactHeight,
              className: 'w-full h-full',
              minVisualHeight: 292,
            })
          )}

          <div className="rounded-2xl mahogany-rail p-1.5 sm:p-2 shadow-xl flex flex-col min-w-0">
            <div className="flex-1 rounded-xl poker-felt-surface border border-[var(--gold-accent)]/35 px-2.5 py-2.5 flex flex-col items-center justify-center min-w-0">
              {renderCenterPotAndBettingArea({
                compact: viewport.isCompactHeight || viewport.width < 900,
                embedHostControls: true,
              })}
            </div>
          </div>

          {twoPlayerLandscapeLayout.right.map((seat) =>
            renderRotatedSeat(seat, {
              forceFull: true,
              compact: viewport.isCompactHeight,
              className: 'w-full h-full',
              minVisualHeight: 292,
            })
          )}
        </div>
      )}

      {/* BRANCH 3: 3–8 PLAYERS — DESKTOP OVAL FELT TABLE */}
      {!isTwoPlayerMode && viewport.isDesktopOval && (
        <>
          <div className="relative w-full max-w-6xl mx-auto h-[660px] rounded-3xl">
            <div className="absolute inset-x-[172px] inset-y-[110px] rounded-[220px] mahogany-rail p-4">
              <div className="w-full h-full rounded-[200px] poker-felt-surface border-2 border-[var(--gold-accent)]/35 flex flex-col items-center justify-center px-6 py-4 relative">
                <div className="pointer-events-none absolute inset-4 rounded-[185px] border border-[var(--gold-accent)]/20" />
                <div className="max-w-[440px] w-full">
                  {renderCenterPotAndBettingArea({ compact: false, embedHostControls: false })}
                </div>
              </div>
            </div>

            {multiDesktopOvalPlacements.map((seat) => {
              const isTurn =
                game.phase === 'betting' && game.activeSeatIndex === seat.player.seatIndex;
              const isSide = seat.edge === 'left' || seat.edge === 'right';

              return (
                <div
                  key={seat.player.profileId}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 ${
                    isTurn ? 'z-30' : 'z-20'
                  }`}
                  style={{ left: `${seat.xPct}%`, top: `${seat.yPct}%` }}
                >
                  {renderRotatedSeat(seat, {
                    compact: true,
                    tight: sortedPlayers.length >= 7 && !isTurn,
                    fixedWidth: isSide ? (isTurn ? 166 : 102) : isTurn ? 248 : 192,
                    fixedHeight: isSide
                      ? isTurn
                        ? 230
                        : 162
                      : isTurn
                      ? 188
                      : undefined,
                  })}
                </div>
              );
            })}
          </div>

          {renderSharedHostControlsBar()}
        </>
      )}

      {/* BRANCH 4A: 3–8 PLAYERS — MOBILE/TABLET PORTRAIT LUDO-RING TABLE */}
      {!isTwoPlayerMode && !viewport.isDesktopOval && viewport.isPortrait && multiPortraitRing && (() => {
        const leftActive = hasActiveSeat(multiPortraitRing.left);
        const rightActive = hasActiveSeat(multiPortraitRing.right);
        const hasSides = multiPortraitRing.left.length > 0 || multiPortraitRing.right.length > 0;
        const leftWidth = multiPortraitRing.left.length
          ? leftActive
            ? '122px'
            : '76px'
          : '';
        const rightWidth = multiPortraitRing.right.length
          ? rightActive
            ? '122px'
            : '76px'
          : '';
        const middleGridTemplate = [leftWidth, 'minmax(0,1fr)', rightWidth]
          .filter(Boolean)
          .join(' ');

        return (
          <>
            <div className="space-y-2">
              {multiPortraitRing.top.length > 0 && (
                <div className={`grid gap-1.5 ${rowColsClass(multiPortraitRing.top)}`}>
                  {multiPortraitRing.top.map((seat) => {
                    const isTurn =
                      game.phase === 'betting' && game.activeSeatIndex === seat.player.seatIndex;
                    return renderRotatedSeat(seat, {
                      compact: true,
                      tight: sortedPlayers.length >= 6 && !isTurn,
                      className: `w-full h-full ${isTurn ? 'min-h-[156px]' : 'min-h-[86px]'}`,
                    });
                  })}
                </div>
              )}

              {hasSides ? (
                <div
                  className="grid gap-1.5 items-stretch"
                  style={{ gridTemplateColumns: middleGridTemplate }}
                >
                  {multiPortraitRing.left.length > 0 && (
                    <div className="flex flex-col justify-center gap-1.5 min-w-0">
                      {multiPortraitRing.left.map((seat) => {
                        const isTurn =
                          game.phase === 'betting' &&
                          game.activeSeatIndex === seat.player.seatIndex;
                        return renderRotatedSeat(seat, {
                          compact: true,
                          tight: true,
                          className: 'w-full h-full flex-1',
                          minVisualWidth: isTurn ? 122 : 76,
                          minVisualHeight: isTurn
                            ? 190
                            : multiPortraitRing.left.length > 1
                            ? 138
                            : 158,
                        });
                      })}
                    </div>
                  )}

                  <div className="rounded-2xl mahogany-rail p-1.5 shadow-xl flex flex-col min-w-0">
                    <div className="flex-1 rounded-xl poker-felt-surface border border-[var(--gold-accent)]/35 px-2 py-2.5 flex flex-col items-center justify-center min-w-0 overflow-hidden">
                      {renderCenterPotAndBettingArea({
                        compact: true,
                        ultraCompact: true,
                        embedHostControls: false,
                      })}
                    </div>
                  </div>

                  {multiPortraitRing.right.length > 0 && (
                    <div className="flex flex-col justify-center gap-1.5 min-w-0">
                      {multiPortraitRing.right.map((seat) => {
                        const isTurn =
                          game.phase === 'betting' &&
                          game.activeSeatIndex === seat.player.seatIndex;
                        return renderRotatedSeat(seat, {
                          compact: true,
                          tight: true,
                          className: 'w-full h-full flex-1',
                          minVisualWidth: isTurn ? 122 : 76,
                          minVisualHeight: isTurn
                            ? 190
                            : multiPortraitRing.right.length > 1
                            ? 138
                            : 158,
                        });
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl mahogany-rail p-2 shadow-xl">
                  <div className="rounded-xl poker-felt-surface border border-[var(--gold-accent)]/35 p-3">
                    {renderCenterPotAndBettingArea({ compact: true, embedHostControls: false })}
                  </div>
                </div>
              )}

              {multiPortraitRing.bottom.length > 0 && (
                <div className={`grid gap-1.5 ${rowColsClass(multiPortraitRing.bottom)}`}>
                  {multiPortraitRing.bottom.map((seat) => {
                    const isTurn =
                      game.phase === 'betting' && game.activeSeatIndex === seat.player.seatIndex;
                    return renderRotatedSeat(seat, {
                      compact: true,
                      tight: sortedPlayers.length >= 6 && !isTurn,
                      className: `w-full h-full ${isTurn ? 'min-h-[156px]' : 'min-h-[86px]'}`,
                    });
                  })}
                </div>
              )}
            </div>

            {renderSharedHostControlsBar()}
          </>
        );
      })()}

      {/* BRANCH 4B: 3–8 PLAYERS — MOBILE/TABLET LANDSCAPE LUDO-RING TABLE */}
      {!isTwoPlayerMode && !viewport.isDesktopOval && viewport.isLandscape && multiLandscapeRing && (() => {
        const leftActive = hasActiveSeat(multiLandscapeRing.left);
        const rightActive = hasActiveSeat(multiLandscapeRing.right);
        const leftTrack = multiLandscapeRing.left.length
          ? leftActive
            ? 'minmax(164px,24%)'
            : 'minmax(108px,16%)'
          : '';
        const rightTrack = multiLandscapeRing.right.length
          ? rightActive
            ? 'minmax(164px,24%)'
            : 'minmax(108px,16%)'
          : '';
        const gridTemplate = [leftTrack, 'minmax(0,1fr)', rightTrack].filter(Boolean).join(' ');

        return (
          <>
            <div className="grid gap-2 items-stretch" style={{ gridTemplateColumns: gridTemplate }}>
              {multiLandscapeRing.left.length > 0 && (
                <div className="flex flex-col justify-center gap-2 min-w-0">
                  {multiLandscapeRing.left.map((seat) => {
                    const isTurn =
                      game.phase === 'betting' && game.activeSeatIndex === seat.player.seatIndex;
                    return renderRotatedSeat(seat, {
                      compact: true,
                      tight: sortedPlayers.length >= 6 && !isTurn,
                      className: 'w-full h-full flex-1',
                      minVisualWidth: isTurn ? 160 : 108,
                      minVisualHeight: isTurn
                        ? multiLandscapeRing.left.length > 1
                          ? 166
                          : 210
                        : multiLandscapeRing.left.length > 1
                        ? 138
                        : 170,
                    });
                  })}
                </div>
              )}

              <div className="flex flex-col justify-between gap-2 min-w-0">
                {multiLandscapeRing.top.length > 0 && (
                  <div className={`grid gap-2 ${rowColsClass(multiLandscapeRing.top)}`}>
                    {multiLandscapeRing.top.map((seat) => {
                      const isTurn =
                        game.phase === 'betting' &&
                        game.activeSeatIndex === seat.player.seatIndex;
                      return renderRotatedSeat(seat, {
                        compact: true,
                        tight: !isTurn,
                        className: 'w-full h-full',
                      });
                    })}
                  </div>
                )}

                <div className="flex-1 rounded-2xl mahogany-rail p-1.5 shadow-xl flex flex-col min-w-0">
                  <div className="flex-1 rounded-xl poker-felt-surface border border-[var(--gold-accent)]/35 p-2.5 flex flex-col items-center justify-center min-w-0">
                    {renderCenterPotAndBettingArea({ compact: true, embedHostControls: false })}
                  </div>
                </div>

                {multiLandscapeRing.bottom.length > 0 && (
                  <div className={`grid gap-2 ${rowColsClass(multiLandscapeRing.bottom)}`}>
                    {multiLandscapeRing.bottom.map((seat) => {
                      const isTurn =
                        game.phase === 'betting' &&
                        game.activeSeatIndex === seat.player.seatIndex;
                      return renderRotatedSeat(seat, {
                        compact: true,
                        tight: !isTurn,
                        className: 'w-full h-full',
                      });
                    })}
                  </div>
                )}
              </div>

              {multiLandscapeRing.right.length > 0 && (
                <div className="flex flex-col justify-center gap-2 min-w-0">
                  {multiLandscapeRing.right.map((seat) => {
                    const isTurn =
                      game.phase === 'betting' && game.activeSeatIndex === seat.player.seatIndex;
                    return renderRotatedSeat(seat, {
                      compact: true,
                      tight: sortedPlayers.length >= 6 && !isTurn,
                      className: 'w-full h-full flex-1',
                      minVisualWidth: isTurn ? 160 : 108,
                      minVisualHeight: isTurn
                        ? multiLandscapeRing.right.length > 1
                          ? 166
                          : 210
                        : multiLandscapeRing.right.length > 1
                        ? 138
                        : 170,
                    });
                  })}
                </div>
              )}
            </div>

            {renderSharedHostControlsBar()}
          </>
        );
      })()}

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
              <span className="font-mono-tabular text-[11px] font-bold text-[var(--gold-bright)] bg-black/80 border border-[var(--gold-accent)]/40 px-1.5 py-0.5 rounded shadow">
                {flight.label ? `${flight.label} ` : ''}
                {formatChips(flight.amount)}
              </span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <WinnerCelebrationOverlay game={game} settings={settings} />
      {renderModals()}
    </div>
  );
};
