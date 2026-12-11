import React, { useEffect, useMemo, useState } from 'react';
import { Check, Crown, Eye, EyeOff, RotateCcw, Trash2, Trophy, Undo2 } from 'lucide-react';
import { BettingActionType, ValidActionLimits } from '../../engine/bettingEngine';
import {
  computeInventoryTotal,
  inventoryToItems,
  itemsToInventory,
  normalizeInventory,
  subtractInventory,
} from '../../engine/chipInventory';
import {
  ActiveGame,
  AppSettings,
  ChipDenomination,
  PlayingCard as PlayingCardType,
  TablePlayer,
} from '../../types/poker';
import { formatChips } from '../../utils/format';
import { ActiveChipDrag, DragChipItem, DropTargetInfo } from '../chips/ChipDragProvider';
import { PlayingCard } from '../ui/PlayingCard';
import { ChipStack, PokerChip } from '../ui/PokerChip';

export type PlayerZoneVariant = 'full' | 'seat-active' | 'seat-idle';

interface PlayerBettingZoneProps {
  player: TablePlayer;
  game: ActiveGame;
  settings: AppSettings;
  isTurn: boolean;
  isDealer: boolean;
  isSB: boolean;
  isBB: boolean;
  validLimits: ValidActionLimits | null;
  stagedItems: DragChipItem[];
  stagedTotal: number;
  stagedValidation: {
    valid: boolean;
    action: BettingActionType | null;
    label: string;
    reason: string;
  };
  totalPot: number;
  variant?: PlayerZoneVariant;
  compact?: boolean;
  tight?: boolean;
  activeDrag: ActiveChipDrag | null;
  hoveredTarget: DropTargetInfo | null;
  isHoveredValid: boolean;
  onStartDrag: (
    e: React.PointerEvent,
    payload: Omit<ActiveChipDrag, 'clientX' | 'clientY'>
  ) => void;
  onStageChips: (items: DragChipItem[]) => void;
  onSetStagedAmount: (amount: number) => void;
  onUndoChip: () => void;
  onClearStaged: () => void;
  onConfirmStaged: () => void;
  onQuickAction: (action: BettingActionType, amount?: number) => void;
  onManualForcedPost?: (playerId: string, kind: 'ante' | 'small-blind' | 'big-blind') => void;
  onRequestFold: () => void;
  onRequestAllIn: () => void;
  onError: (msg: string) => void;
  isOpponentReadOnly?: boolean;
  onlineConnected?: boolean;
  isYou?: boolean;
  isHostBadge?: boolean;
  holeCards?: PlayingCardType[];
  faceDownCount?: number;
  handStrengthLabel?: string;
  canHideOwnCards?: boolean;
}

export const PlayerBettingZone: React.FC<PlayerBettingZoneProps> = ({
  player,
  game,
  settings,
  isTurn,
  isDealer,
  isSB,
  isBB,
  validLimits,
  stagedItems,
  stagedTotal,
  stagedValidation,
  totalPot,
  variant = 'full',
  compact = false,
  tight = false,
  activeDrag,
  hoveredTarget,
  isHoveredValid,
  onStartDrag,
  onStageChips,
  onSetStagedAmount,
  onUndoChip,
  onClearStaged,
  onConfirmStaged,
  onQuickAction,
  onManualForcedPost,
  onRequestFold,
  onRequestAllIn,
  onError,
  isOpponentReadOnly = false,
  onlineConnected = true,
  isYou = false,
  isHostBadge = false,
  holeCards,
  faceDownCount = 0,
  handStrengthLabel,
  canHideOwnCards = false,
}) => {
  const [multiplier, setMultiplier] = useState<1 | 2 | 5 | 'all'>(1);
  const [bundleMode, setBundleMode] = useState(false);
  const [bundleMap, setBundleMap] = useState<Record<string, number>>({});
  const [cardsHidden, setCardsHidden] = useState(false);

  useEffect(() => {
    setBundleMap({});
  }, [isTurn, game.handNumber, game.currentRoundIndex, game.phase]);

  const playerInv = useMemo(
    () => normalizeInventory(player.chipInventory, game.denominations),
    [player.chipInventory, game.denominations]
  );

  const availableInv = useMemo(() => {
    if (!isTurn || stagedItems.length === 0) return playerInv;
    const stagedInv = itemsToInventory(stagedItems, game.denominations);
    try {
      return subtractInventory(playerInv, stagedInv, game.denominations);
    } catch {
      return playerInv;
    }
  }, [isTurn, stagedItems, playerInv, game.denominations]);

  const availableItems = useMemo(
    () => inventoryToItems(availableInv, game.denominations),
    [availableInv, game.denominations]
  );

  const effectiveBalance = isTurn
    ? Math.max(0, computeInventoryTotal(availableInv, game.denominations))
    : player.balance;
  const isBettingActive = game.phase === 'betting';
  const controlsEnabled = !isOpponentReadOnly && isBettingActive && isTurn && Boolean(validLimits);

  const isTargeted = hoveredTarget?.kind === 'player' && hoveredTarget.id === player.profileId;
  const canAcceptDrop =
    Boolean(activeDrag) &&
    ((activeDrag?.sourceKind === 'player' && activeDrag.sourceId !== player.profileId) ||
      activeDrag?.sourceKind === 'bank' ||
      (activeDrag?.sourceKind === 'betting-area' && isTurn && !isOpponentReadOnly));

  const bundleItems = game.denominations
    .map((d) => ({ denomination: d, count: bundleMap[d.id] ?? 0 }))
    .filter((i) => i.count > 0);
  const bundleTotal = bundleItems.reduce((s, i) => s + i.denomination.value * i.count, 0);

  const statusLabel =
    player.status === 'folded'
      ? 'Folded'
      : player.status === 'all-in'
      ? 'All-In'
      : player.status === 'sitting-out'
      ? 'Sitting Out'
      : isTurn && isBettingActive
      ? 'Your Turn'
      : isBettingActive
      ? 'Waiting'
      : 'Ready';

  const startSeatDrag = (e: React.PointerEvent, forceAllStack = false) => {
    if (isOpponentReadOnly) return;
    if (effectiveBalance <= 0 || availableItems.length === 0) return;

    if (forceAllStack || multiplier === 'all') {
      onStartDrag(e, {
        sourceKind: 'player',
        sourceId: player.profileId,
        sourceLabel: player.name,
        items: availableItems,
        totalAmount: effectiveBalance,
        isFullStack: true,
      });
      return;
    }

    const highestOwned = availableItems[availableItems.length - 1];
    const count = Math.min(multiplier, highestOwned.count);
    if (count <= 0) return;

    onStartDrag(e, {
      sourceKind: 'player',
      sourceId: player.profileId,
      sourceLabel: player.name,
      items: [{ denomination: highestOwned.denomination, count }],
      totalAmount: highestOwned.denomination.value * count,
    });
  };

  const quickPresets =
    controlsEnabled &&
    validLimits &&
    (validLimits.canBet || validLimits.canRaise) &&
    game.bettingConfig.format !== 'fixed-limit'
      ? [
          {
            label: validLimits.canCall ? 'Min Raise' : 'Min Bet',
            val: validLimits.canBet
              ? validLimits.minBet
              : Math.max(0, validLimits.minRaiseTo - player.currentRoundBet),
          },
          {
            label: '1/2 Pot',
            val: Math.min(
              player.balance,
              Math.max(
                validLimits.canBet
                  ? validLimits.minBet
                  : validLimits.minRaiseTo - player.currentRoundBet,
                Math.round(totalPot * 0.5) + validLimits.callAmount
              )
            ),
          },
          {
            label: 'Pot',
            val: Math.min(
              player.balance,
              Math.max(
                validLimits.canBet
                  ? validLimits.minBet
                  : validLimits.minRaiseTo - player.currentRoundBet,
                totalPot + validLimits.callAmount
              )
            ),
          },
        ]
      : [];

  const showManualForcedButtons =
    Boolean(onManualForcedPost) &&
    game.phase === 'setup-hand' &&
    player.status === 'active' &&
    player.balance > 0 &&
    ((game.bettingConfig.smallBlind > 0 && !player.postedBlind) ||
      (game.bettingConfig.bigBlind > 0 && !player.postedBlind) ||
      (game.bettingConfig.ante > 0 && !player.postedAnte));

  const lastCompletedHand =
    game.phase === 'hand-complete' ? game.completedHands[game.completedHands.length - 1] : undefined;
  const handWonAmount = useMemo(() => {
    if (!lastCompletedHand || lastCompletedHand.handNumber !== game.handNumber) return 0;
    return lastCompletedHand.payouts
      .filter((p) => p.playerId === player.profileId && p.amount > 0)
      .reduce((sum, p) => sum + p.amount, 0);
  }, [lastCompletedHand, game.handNumber, player.profileId]);
  const isHandWinner = handWonAmount > 0;

  const containerStateClasses = isTargeted
    ? isHoveredValid
      ? 'border-emerald-400 bg-emerald-950/50 ring-2 ring-emerald-400/60'
      : 'border-red-400 bg-red-950/45 ring-2 ring-red-400/60'
    : canAcceptDrop
    ? 'border-[var(--gold-accent)] bg-[var(--gold-accent)]/12 ring-1 ring-[var(--gold-accent)]/40'
    : isHandWinner
    ? settings.theme === 'celestial'
      ? 'border-sky-200/75 bg-[var(--bg-surface)] ring-2 ring-sky-200/55 shadow-[0_0_28px_-6px_rgba(186,230,253,0.55)]'
      : 'border-[#F0D57B] bg-[var(--bg-surface)] ring-2 ring-[#D4AF37]/65 shadow-[0_0_28px_-6px_rgba(212,175,55,0.55)]'
    : isTurn && isBettingActive
    ? 'border-[var(--gold-bright)] bg-[var(--bg-surface)] ring-2 ring-[var(--gold-accent)]/50 shadow-xl'
    : player.status === 'folded' || player.status === 'sitting-out'
    ? 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/65 opacity-65'
    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/92';

  // VARIANT 1: COMPACT IDLE SEAT (for waiting/folded/all-in seats in 3-8 player layouts)
  if (variant === 'seat-idle') {
    return (
      <div
        data-player-panel={player.profileId}
        data-flight-anchor={`player-${player.profileId}`}
        data-chip-drop-target="true"
        data-chip-drop-kind="player"
        data-chip-drop-id={player.profileId}
        data-chip-drop-label={player.name}
        className={`w-full h-full flex flex-col justify-between rounded-xl border transition-all duration-150 shadow-lg backdrop-blur-sm overflow-hidden ${
          tight ? 'p-1.5 gap-0.5' : 'p-2 gap-1'
        } ${containerStateClasses}`}
      >
        {/* Row 1: Identity & Role Badges */}
        <div className="flex items-center justify-between gap-1 min-w-0">
          <div className="flex items-center gap-1 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: player.avatarColor }}
            />
            <span
              className={`${
                tight ? 'text-[11px]' : 'text-xs'
              } font-semibold text-[var(--text-primary)] truncate`}
            >
              {player.name}
            </span>
            {isHostBadge && (
              <Crown className="w-3 h-3 text-[var(--gold-accent)] shrink-0" aria-label="Room host" />
            )}
            {isHandWinner && (
              <span className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9px] font-bold bg-[var(--gold-accent)]/20 text-[var(--gold-bright)] border border-[var(--gold-accent)]/45 shrink-0">
                <Trophy className="w-2.5 h-2.5" />
                +{formatChips(handWonAmount)}
              </span>
            )}
            {!onlineConnected && (
              <span className="text-[9px] font-semibold text-amber-400 shrink-0">Offline</span>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {isDealer && (
              <span
                title="Dealer Button"
                className={`w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center shadow ${
                  settings.theme === 'celestial'
                    ? 'bg-gradient-to-br from-white via-[#DCE4F0] to-[#94A3B8] text-[#05070B] ring-1 ring-white/60'
                    : 'bg-gradient-to-br from-[#F5DE8C] to-[#A67F1E] text-[#0B0D0E]'
                }`}
              >
                D
              </span>
            )}
            {isSB && !isDealer && (
              <span className="text-[9px] font-mono-tabular font-bold text-[var(--gold-accent)]">
                SB
              </span>
            )}
            {isBB && (
              <span className="text-[9px] font-mono-tabular font-bold text-[var(--gold-accent)]">
                BB
              </span>
            )}
          </div>
        </div>

        {/* Row 2: Balance & Visual Chip Stack (Draggable) */}
        <div className="flex items-center justify-between gap-1 min-w-0">
          <div className="min-w-0">
            {!tight && (
              <span className="block text-[9px] leading-none text-[var(--text-muted)]">
                Balance
              </span>
            )}
            <span
              className={`font-mono-tabular font-bold text-[var(--text-primary)] block truncate ${
                tight ? 'text-xs' : 'text-sm'
              }`}
            >
              {formatChips(effectiveBalance)}
            </span>
          </div>
          {effectiveBalance > 0 && (
            <div
              onPointerDown={isOpponentReadOnly ? undefined : (e) => startSeatDrag(e, true)}
              title={
                isOpponentReadOnly
                  ? `${player.name}: ${formatChips(effectiveBalance)} chips`
                  : `Drag ${player.name}'s entire ${formatChips(effectiveBalance)} stack`
              }
              className={`${
                isOpponentReadOnly
                  ? 'p-0.5 shrink-0'
                  : 'touch-none cursor-grab active:cursor-grabbing p-0.5 rounded hover:bg-white/5 shrink-0'
              }`}
            >
              <ChipStack
                amount={effectiveBalance}
                denominations={game.denominations}
                inventory={availableInv}
                appearance={settings.chipAppearance}
                chipSize={tight ? 16 : 20}
                maxChips={tight ? 3 : 4}
                showTotal={false}
                compact
              />
            </div>
          )}
        </div>

        {/* Optional Hole Cards Row (Online With Cards mode) */}
        {((holeCards && holeCards.length > 0) || faceDownCount > 0) && (
          <div className="flex items-center justify-between gap-1.5 py-0.5">
            <div className="flex items-center gap-1 shrink-0">
              {holeCards && holeCards.length > 0
                ? holeCards.map((card, idx) => (
                    <PlayingCard
                      key={`${card.suit}-${card.rank}-${idx}`}
                      card={card}
                      size="xs"
                      animate={settings.animationsEnabled}
                    />
                  ))
                : Array.from({ length: faceDownCount }).map((_, idx) => (
                    <PlayingCard
                      key={`back-${idx}`}
                      faceDown
                      size="xs"
                      animate={false}
                    />
                  ))}
            </div>
            {handStrengthLabel && (
              <span className="text-[9px] font-semibold text-[var(--gold-bright)] truncate text-right">
                {handStrengthLabel}
              </span>
            )}
          </div>
        )}

        {/* Row 3: Status, Current Bet & Forced Blind/Ante */}
        <div className="pt-0.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-1 text-[10px]">
          <span
            className={`font-medium truncate ${
              isTurn
                ? 'text-[var(--gold-accent)]'
                : player.status === 'all-in'
                ? 'text-amber-400'
                : player.status === 'folded'
                ? 'text-red-400'
                : 'text-[var(--text-muted)]'
            }`}
          >
            {statusLabel}
          </span>
          <span className="font-mono-tabular text-[var(--gold-accent)] shrink-0">
            {player.currentRoundBet > 0
              ? `Bet ${formatChips(player.currentRoundBet)}`
              : player.totalHandContribution > 0
              ? `In ${formatChips(player.totalHandContribution)}`
              : '—'}
          </span>
        </div>

        {showManualForcedButtons && onManualForcedPost && !isOpponentReadOnly && (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {game.bettingConfig.smallBlind > 0 && !player.postedBlind && (
              <button
                type="button"
                onClick={() => onManualForcedPost(player.profileId, 'small-blind')}
                className={`text-[9px] rounded border px-1 py-0.5 cursor-pointer ${
                  isSB
                    ? 'border-[var(--gold-accent)] bg-[var(--gold-accent)]/20 text-[var(--gold-accent)] font-semibold'
                    : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--gold-accent)]'
                }`}
              >
                +SB
              </button>
            )}
            {game.bettingConfig.bigBlind > 0 && !player.postedBlind && (
              <button
                type="button"
                onClick={() => onManualForcedPost(player.profileId, 'big-blind')}
                className={`text-[9px] rounded border px-1 py-0.5 cursor-pointer ${
                  isBB
                    ? 'border-[var(--gold-accent)] bg-[var(--gold-accent)]/20 text-[var(--gold-accent)] font-semibold'
                    : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--gold-accent)]'
                }`}
              >
                +BB
              </button>
            )}
            {game.bettingConfig.ante > 0 && !player.postedAnte && (
              <button
                type="button"
                onClick={() => onManualForcedPost(player.profileId, 'ante')}
                className="text-[9px] rounded border border-[var(--gold-accent)]/40 px-1 py-0.5 text-[var(--gold-accent)] hover:bg-[var(--gold-accent)]/15 cursor-pointer"
              >
                +Ante
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  const isSeatActiveVariant = variant === 'seat-active';
  const chipButtonSize = isSeatActiveVariant ? (tight ? 26 : 30) : compact ? 32 : 40;

  // VARIANT 2 & 3: FULL PLAYER INTERFACE OR COMPACT SEAT-ACTIVE ROTATED COMMAND CARD
  return (
    <div
      data-player-panel={player.profileId}
      data-flight-anchor={`player-${player.profileId}`}
      data-chip-drop-target="true"
      data-chip-drop-kind="player"
      data-chip-drop-id={player.profileId}
      data-chip-drop-label={player.name}
      className={`w-full h-full flex flex-col justify-between rounded-2xl border transition-all overflow-y-auto overflow-x-hidden ${
        isSeatActiveVariant
          ? tight
            ? 'p-1.5 gap-1'
            : 'p-2 gap-1.5'
          : compact
          ? 'p-2.5 gap-1.5'
          : 'p-3.5 sm:p-4 gap-2.5'
      } ${containerStateClasses}`}
    >
      {/* Header: Player Identity, Role Badges, Balance & Stack */}
      <div className="flex items-start justify-between gap-1.5 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: player.avatarColor }}
            />
            <h2
              className={`font-display font-bold text-[var(--text-primary)] truncate ${
                isSeatActiveVariant ? 'text-xs sm:text-sm' : 'text-sm sm:text-lg'
              }`}
            >
              {player.name}
              {isYou ? ' (You)' : ''}
            </h2>
            {isHostBadge && (
              <Crown className="w-3.5 h-3.5 text-[var(--gold-accent)] shrink-0" aria-label="Room host" />
            )}
            {isHandWinner && (
              <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold bg-[var(--gold-accent)]/20 text-[var(--gold-bright)] border border-[var(--gold-accent)]/45 shrink-0">
                <Trophy className="w-3 h-3" />
                <span>Won +{formatChips(handWonAmount)}</span>
              </span>
            )}
            {!onlineConnected && (
              <span className="rounded bg-amber-500/15 border border-amber-500/35 px-1 py-0.5 text-[9px] font-semibold text-amber-400 shrink-0">
                Offline
              </span>
            )}
            {isDealer && (
              <span
                title="Dealer"
                className={`w-4 h-4 sm:w-5 sm:h-5 rounded-full text-[9px] sm:text-[10px] font-bold flex items-center justify-center shrink-0 ${
                  settings.theme === 'celestial'
                    ? 'bg-gradient-to-br from-white via-[#DCE4F0] to-[#94A3B8] text-[#05070B] ring-1 ring-white/60'
                    : 'bg-gradient-to-br from-[#F5DE8C] to-[#A67F1E] text-[#0B0D0E]'
                }`}
              >
                D
              </span>
            )}
            {isSB && !isDealer && (
              <span className="text-[10px] font-mono-tabular font-bold text-[var(--gold-accent)]">
                SB
              </span>
            )}
            {isBB && (
              <span className="text-[10px] font-mono-tabular font-bold text-[var(--gold-accent)]">
                BB
              </span>
            )}
          </div>
          <p
            className={`mt-0.5 font-medium ${isSeatActiveVariant ? 'text-[10px]' : 'text-xs'} ${
              isTurn && isBettingActive
                ? 'text-[var(--gold-accent)]'
                : player.status === 'all-in'
                ? 'text-amber-400'
                : player.status === 'folded'
                ? 'text-red-400'
                : 'text-[var(--text-muted)]'
            }`}
          >
            {statusLabel}
            <span aria-hidden="true"> · </span>
            <span className="font-mono-tabular">Bet {formatChips(player.currentRoundBet)}</span>
            {player.totalHandContribution > player.currentRoundBet && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="font-mono-tabular">
                  In {formatChips(player.totalHandContribution)}
                </span>
              </>
            )}
          </p>
        </div>

        {/* Balance + Visual 3D Stack */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="text-right">
            {!isSeatActiveVariant && (
              <span className="block text-[10px] text-[var(--text-muted)]">
                {isTurn && stagedTotal > 0 ? 'Remaining' : 'Balance'}
              </span>
            )}
            <span
              className={`font-mono-tabular font-bold text-[var(--text-primary)] ${
                isSeatActiveVariant ? 'text-sm' : compact ? 'text-base' : 'text-lg sm:text-xl'
              }`}
            >
              {formatChips(effectiveBalance)}
            </span>
          </div>
          {effectiveBalance > 0 && (
            <div
              onPointerDown={(e) => startSeatDrag(e, true)}
              title={`Drag ${player.name}'s entire ${formatChips(effectiveBalance)} stack`}
              className="touch-none cursor-grab active:cursor-grabbing p-0.5 rounded hover:bg-black/15"
            >
              <ChipStack
                amount={effectiveBalance}
                denominations={game.denominations}
                inventory={availableInv}
                appearance={settings.chipAppearance}
                chipSize={isSeatActiveVariant ? 18 : compact ? 22 : 26}
                maxChips={4}
                showTotal={false}
                compact
              />
            </div>
          )}
        </div>
      </div>

      {/* Optional Hole Cards Strip (Online With Cards mode) */}
      {((holeCards && holeCards.length > 0) || faceDownCount > 0) && (
        <div
          data-testid={`player-hole-cards-${player.profileId}`}
          className={`flex items-center justify-between gap-2 rounded-xl border border-[var(--gold-accent)]/30 bg-black/25 ${
            isSeatActiveVariant ? 'px-2 py-1' : 'px-2.5 py-1.5'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <div className="flex items-center gap-1 shrink-0">
              {holeCards && holeCards.length > 0
                ? cardsHidden
                  ? holeCards.map((_, idx) => (
                      <PlayingCard
                        key={`hidden-${idx}`}
                        faceDown
                        size={isSeatActiveVariant || compact ? 'sm' : 'md'}
                        animate={false}
                      />
                    ))
                  : holeCards.map((card, idx) => (
                      <PlayingCard
                        key={`${card.suit}-${card.rank}-${idx}`}
                        card={card}
                        size={isSeatActiveVariant || compact ? 'sm' : 'md'}
                        animate={settings.animationsEnabled}
                      />
                    ))
                : Array.from({ length: faceDownCount }).map((_, idx) => (
                    <PlayingCard
                      key={`back-${idx}`}
                      faceDown
                      size={isSeatActiveVariant ? 'xs' : 'sm'}
                      animate={false}
                    />
                  ))}
            </div>
            <div className="min-w-0">
              <span className="block text-[9px] uppercase tracking-wider text-[var(--text-muted)]">
                {isYou ? 'Your Hand' : 'Cards'}
              </span>
              <span className="block text-xs font-semibold text-[var(--gold-bright)] truncate">
                {cardsHidden
                  ? 'Hidden (tap eye to peek)'
                  : handStrengthLabel || (holeCards && holeCards.length > 0 ? 'Dealt' : 'Face-down')}
              </span>
            </div>
          </div>
          {canHideOwnCards && holeCards && holeCards.length > 0 && (
            <button
              type="button"
              onClick={() => setCardsHidden((v) => !v)}
              title={cardsHidden ? 'Show your hole cards' : 'Hide your hole cards'}
              aria-label={cardsHidden ? 'Show your hole cards' : 'Hide your hole cards'}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1.5 text-[var(--text-secondary)] hover:border-[var(--gold-accent)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
            >
              {cardsHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      )}

      {/* Player's Own Draggable Chip Denominations */}
      <div className={isSeatActiveVariant ? 'space-y-1' : 'space-y-1.5'}>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className={`${isSeatActiveVariant ? 'text-[10px]' : 'text-[11px]'} text-[var(--text-muted)] truncate`}>
            {controlsEnabled
              ? stagedItems.length > 0
                ? `Staged ${formatChips(stagedTotal)} (${stagedItems.reduce((s, i) => s + i.count, 0)} chips)`
                : isSeatActiveVariant
                ? 'Tap/drag chips'
                : 'Drag or tap coins to bet'
              : isBettingActive
              ? 'Locked until your turn'
              : 'Your virtual coins'}
          </span>
          <div className="inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-[10px]">
            {([1, 2, 5, 'all'] as const).map((m) => (
              <button
                key={String(m)}
                type="button"
                disabled={!controlsEnabled}
                onClick={() => {
                  setBundleMode(false);
                  setMultiplier(m);
                }}
                className={`px-1.5 py-0.5 rounded font-mono-tabular cursor-pointer disabled:opacity-40 ${
                  !bundleMode && multiplier === m
                    ? 'bg-[var(--gold-accent)] text-[var(--accent-ink)] font-bold'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {m === 'all' ? 'All' : `${m}×`}
              </button>
            ))}
            <button
              type="button"
              disabled={!controlsEnabled}
              onClick={() => setBundleMode((b) => !b)}
              className={`px-1.5 py-0.5 rounded font-medium cursor-pointer disabled:opacity-40 ${
                bundleMode
                  ? 'bg-[var(--gold-accent)] text-[var(--accent-ink)] font-bold'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {isSeatActiveVariant ? 'Mix' : 'Bundle'}
            </button>
          </div>
        </div>

        <div
          className={`flex flex-wrap items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] ${
            isSeatActiveVariant ? 'gap-1 p-1' : 'gap-1.5 sm:gap-2 p-1.5 sm:p-2'
          } ${!controlsEnabled ? 'opacity-45 pointer-events-none' : ''}`}
        >
          {game.denominations.map((chip: ChipDenomination) => {
            const ownedCount = availableInv[chip.id] ?? 0;
            const canAfford = ownedCount > 0;
            const count = bundleMode
              ? 1
              : multiplier === 'all'
              ? ownedCount
              : Math.min(multiplier, ownedCount);
            const dragAmt = chip.value * Math.max(0, count);

            return (
              <div
                key={chip.id}
                className={`flex flex-col items-center ${
                  canAfford ? '' : 'opacity-25 pointer-events-none'
                }`}
              >
                <PokerChip
                  value={chip.value}
                  color={chip.color}
                  accentColor={chip.accentColor}
                  appearance={settings.chipAppearance}
                  size={chipButtonSize}
                  thickness={isSeatActiveVariant ? 2 : 3}
                  onPointerDown={
                    !controlsEnabled || bundleMode || !canAfford
                      ? undefined
                      : (e) => {
                          if (multiplier === 'all') {
                            onStartDrag(e, {
                              sourceKind: 'player',
                              sourceId: player.profileId,
                              sourceLabel: player.name,
                              items: availableItems,
                              totalAmount: effectiveBalance,
                              isFullStack: true,
                            });
                          } else {
                            onStartDrag(e, {
                              sourceKind: 'player',
                              sourceId: player.profileId,
                              sourceLabel: player.name,
                              items: [{ denomination: chip, count }],
                              totalAmount: dragAmt,
                            });
                          }
                        }
                  }
                  onClick={() => {
                    if (!controlsEnabled || !canAfford) return;
                    if (bundleMode) {
                      const nextPicked = (bundleMap[chip.id] ?? 0) + 1;
                      if (nextPicked > ownedCount) {
                        onError(
                          `Only ${ownedCount} × ${formatChips(chip.value)} chips remaining.`
                        );
                        return;
                      }
                      setBundleMap((prev) => ({
                        ...prev,
                        [chip.id]: nextPicked,
                      }));
                    } else if (multiplier === 'all') {
                      onStageChips(availableItems);
                    } else {
                      onStageChips([{ denomination: chip, count }]);
                    }
                  }}
                />
                <span className="font-mono-tabular text-[9px] text-[var(--text-muted)]">
                  {bundleMode
                    ? `${bundleMap[chip.id] ?? 0}/${ownedCount}`
                    : `${ownedCount}×${formatChips(chip.value)}`}
                </span>
              </div>
            );
          })}
        </div>

        {multiplier === 'all' && !bundleMode && controlsEnabled && availableItems.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-[var(--gold-accent)]/50 bg-[var(--gold-accent)]/12 px-2 py-1 text-xs">
            <div
              onPointerDown={(e) => startSeatDrag(e, true)}
              className="touch-none cursor-grab active:cursor-grabbing flex items-center gap-1.5 min-w-0 flex-1"
            >
              <ChipStack
                amount={effectiveBalance}
                denominations={game.denominations}
                inventory={availableInv}
                appearance={settings.chipAppearance}
                chipSize={20}
                maxChips={4}
                showTotal={false}
                compact
              />
              <div className="min-w-0">
                <span className="block font-mono-tabular text-[11px] font-bold text-[var(--gold-bright)]">
                  Drag Entire Stack: {formatChips(effectiveBalance)}
                </span>
                <span className="block text-[9px] text-[var(--text-secondary)] truncate">
                  {availableItems
                    .map((it) => `${it.count}×${formatChips(it.denomination.value)}`)
                    .join(' · ')}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMultiplier(1)}
              className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
            >
              Cancel
            </button>
          </div>
        )}

        {bundleMode && controlsEnabled && bundleItems.length > 0 && (
          <div className="flex items-center justify-between gap-1.5 rounded-lg border border-[var(--gold-accent)]/40 bg-[var(--gold-accent)]/10 px-2 py-1 text-xs">
            <div
              onPointerDown={(e) =>
                onStartDrag(e, {
                  sourceKind: 'player',
                  sourceId: player.profileId,
                  sourceLabel: player.name,
                  items: bundleItems,
                  totalAmount: bundleTotal,
                })
              }
              className="touch-none cursor-grab font-mono-tabular text-[11px] font-bold text-[var(--gold-bright)]"
            >
              Drag {formatChips(bundleTotal)} Bundle
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setBundleMap({})}
                className="text-[10px] text-[var(--text-muted)] cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => {
                  onStageChips(bundleItems);
                  setBundleMap({});
                }}
                className="rounded bg-[var(--gold-accent)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-ink)] cursor-pointer"
              >
                Stage
              </button>
            </div>
          </div>
        )}

        {quickPresets.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            {quickPresets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => onSetStagedAmount(preset.val)}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] hover:border-[var(--gold-accent)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
        )}

        {showManualForcedButtons && onManualForcedPost && (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {game.bettingConfig.smallBlind > 0 && !player.postedBlind && (
              <button
                type="button"
                onClick={() => onManualForcedPost(player.profileId, 'small-blind')}
                className="text-[10px] rounded border border-[var(--gold-accent)]/45 bg-[var(--gold-accent)]/10 px-2 py-0.5 font-medium text-[var(--gold-accent)] hover:bg-[var(--gold-accent)]/20 cursor-pointer"
              >
                +SB ({formatChips(game.bettingConfig.smallBlind)})
              </button>
            )}
            {game.bettingConfig.bigBlind > 0 && !player.postedBlind && (
              <button
                type="button"
                onClick={() => onManualForcedPost(player.profileId, 'big-blind')}
                className="text-[10px] rounded border border-[var(--gold-accent)]/45 bg-[var(--gold-accent)]/10 px-2 py-0.5 font-medium text-[var(--gold-accent)] hover:bg-[var(--gold-accent)]/20 cursor-pointer"
              >
                +BB ({formatChips(game.bettingConfig.bigBlind)})
              </button>
            )}
            {game.bettingConfig.ante > 0 && !player.postedAnte && (
              <button
                type="button"
                onClick={() => onManualForcedPost(player.profileId, 'ante')}
                className="text-[10px] rounded border border-[var(--gold-accent)]/45 bg-[var(--gold-accent)]/10 px-2 py-0.5 font-medium text-[var(--gold-accent)] hover:bg-[var(--gold-accent)]/20 cursor-pointer"
              >
                +Ante ({formatChips(game.bettingConfig.ante)})
              </button>
            )}
          </div>
        )}
      </div>

      {/* Player's Own Independent Betting Controls */}
      <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-[var(--border-subtle)] shrink-0">
        {controlsEnabled && validLimits ? (
          <>
            {validLimits.canCheck && stagedTotal === 0 && (
              <button
                type="button"
                onClick={() => onQuickAction('check')}
                className={`flex-1 min-w-[58px] rounded-lg bg-emerald-600 font-semibold text-white hover:bg-emerald-500 cursor-pointer ${
                  isSeatActiveVariant ? 'px-2 py-1.5 text-[11px]' : 'px-2.5 py-2 text-xs'
                }`}
              >
                Check
              </button>
            )}

            {validLimits.canCall && (
              <button
                type="button"
                onClick={() => onQuickAction('call')}
                className={`flex-1 min-w-[66px] rounded-lg bg-emerald-600 font-semibold text-white hover:bg-emerald-500 cursor-pointer ${
                  isSeatActiveVariant ? 'px-2 py-1.5 text-[11px]' : 'px-2.5 py-2 text-xs'
                }`}
              >
                {validLimits.isAllInCall ? 'Call All-In' : `Call ${formatChips(validLimits.callAmount)}`}
              </button>
            )}

            {game.bettingConfig.format === 'fixed-limit' && validLimits.canBet && stagedTotal === 0 && (
              <button
                type="button"
                onClick={() => onQuickAction('bet', validLimits.minBet)}
                className={`luxury-gold-btn flex-1 min-w-[74px] rounded-lg font-bold cursor-pointer ${
                  isSeatActiveVariant ? 'px-2 py-1.5 text-[11px]' : 'px-2.5 py-2 text-xs'
                }`}
              >
                Bet {formatChips(validLimits.minBet)}
              </button>
            )}

            {game.bettingConfig.format === 'fixed-limit' && validLimits.canRaise && stagedTotal === 0 && (
              <button
                type="button"
                onClick={() => onQuickAction('raise', validLimits.minRaiseTo)}
                className={`luxury-gold-btn flex-1 min-w-[82px] rounded-lg font-bold cursor-pointer ${
                  isSeatActiveVariant ? 'px-2 py-1.5 text-[11px]' : 'px-2.5 py-2 text-xs'
                }`}
              >
                Raise To {formatChips(validLimits.minRaiseTo)}
              </button>
            )}

            {stagedTotal > 0 && (
              <>
                <button
                  type="button"
                  onClick={onUndoChip}
                  title="Remove last staged chip"
                  className={`rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer ${
                    isSeatActiveVariant ? 'px-1.5 py-1.5 text-[11px]' : 'px-2 py-2 text-xs'
                  }`}
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onClearStaged}
                  title="Return all staged chips"
                  className={`rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-red-400 cursor-pointer ${
                    isSeatActiveVariant ? 'px-1.5 py-1.5 text-[11px]' : 'px-2 py-2 text-xs'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!stagedValidation.valid}
                  data-testid="online-confirm-staged-btn"
                  onClick={onConfirmStaged}
                  className={`luxury-gold-btn flex-1 min-w-[88px] inline-flex items-center justify-center gap-1 rounded-lg font-bold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                    isSeatActiveVariant ? 'px-2 py-1.5 text-[11px]' : 'px-2.5 py-2 text-xs'
                  }`}
                >
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{stagedValidation.label}</span>
                </button>
              </>
            )}

            {validLimits.canAllIn && (
              <button
                type="button"
                onClick={onRequestAllIn}
                className={`rounded-lg border border-amber-500/45 bg-amber-500/15 font-semibold text-amber-400 hover:bg-amber-500/25 cursor-pointer ${
                  isSeatActiveVariant ? 'px-2 py-1.5 text-[11px]' : 'px-2.5 py-2 text-xs'
                }`}
              >
                All-In
              </button>
            )}

            {validLimits.canFold && (
              <button
                type="button"
                onClick={onRequestFold}
                className={`rounded-lg border border-red-500/40 bg-red-500/10 font-semibold text-red-400 hover:bg-red-500/20 cursor-pointer ${
                  isSeatActiveVariant ? 'px-2 py-1.5 text-[11px]' : 'px-2.5 py-2 text-xs'
                }`}
              >
                Fold
              </button>
            )}

            {stagedTotal > 0 && !stagedValidation.valid && stagedValidation.reason && (
              <div className="w-full text-center text-[10px] text-amber-400 font-medium pt-0.5">
                {stagedValidation.reason}
              </div>
            )}
          </>
        ) : (
          <div className="w-full py-1 flex items-center justify-between gap-2 text-[10px] sm:text-[11px] text-[var(--text-muted)]">
            <span className="truncate">
              {isBettingActive
                ? `Waiting for ${game.players.find((p) => p.seatIndex === game.activeSeatIndex)?.name ?? 'active player'}`
                : game.phase === 'setup-hand'
                ? 'Ready — post blinds in center'
                : game.phase === 'showdown'
                ? 'Showdown in progress'
                : 'Hand complete'}
            </span>
            {isTurn && stagedTotal > 0 && !stagedValidation.valid && (
              <span className="text-amber-400 inline-flex items-center gap-1 truncate">
                <RotateCcw className="w-3 h-3 shrink-0" />
                <span className="truncate">{stagedValidation.reason}</span>
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
