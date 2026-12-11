import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Crown,
  Eye,
  EyeOff,
  SlidersHorizontal,
  Trash2,
  Undo2,
} from 'lucide-react';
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

interface MobileBettingDockProps {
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
  compact?: boolean;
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
  onOpenMakeChange?: () => void;
  onError: (msg: string) => void;
  disabled?: boolean;
  disabledReason?: string;
  isYou?: boolean;
  isHostBadge?: boolean;
  holeCards?: PlayingCardType[];
  faceDownCount?: number;
  handStrengthLabel?: string;
  canHideOwnCards?: boolean;
}

export const MobileBettingDock: React.FC<MobileBettingDockProps> = ({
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
  compact = false,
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
  onOpenMakeChange,
  onError,
  disabled = false,
  disabledReason,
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
  const [customOpen, setCustomOpen] = useState(false);
  const [customInput, setCustomInput] = useState('');
  const [cardsHidden, setCardsHidden] = useState(false);

  useEffect(() => {
    setBundleMap({});
    setCustomOpen(false);
    setCustomInput('');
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
  const controlsEnabled = !disabled && isBettingActive && isTurn && Boolean(validLimits);

  const isTargeted = hoveredTarget?.kind === 'player' && hoveredTarget.id === player.profileId;
  const canAcceptDrop =
    Boolean(activeDrag) &&
    ((activeDrag?.sourceKind === 'player' && activeDrag.sourceId !== player.profileId) ||
      activeDrag?.sourceKind === 'bank' ||
      (activeDrag?.sourceKind === 'betting-area' && isTurn && !disabled));

  const bundleItems = game.denominations
    .map((d) => ({ denomination: d, count: bundleMap[d.id] ?? 0 }))
    .filter((i) => i.count > 0);
  const bundleTotal = bundleItems.reduce((s, i) => s + i.denomination.value * i.count, 0);

  const startSeatDrag = (e: React.PointerEvent, forceAllStack = false) => {
    if (disabled || !controlsEnabled) return;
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
            label: validLimits.canCall ? 'Min' : 'Min',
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

  const roleMarkers = [
    isDealer ? 'D' : null,
    isSB ? 'SB' : null,
    isBB ? 'BB' : null,
  ].filter(Boolean);

  const borderClasses = isTargeted
    ? isHoveredValid
      ? 'border-emerald-400 bg-emerald-950/45 ring-2 ring-emerald-400/60'
      : 'border-red-400 bg-red-950/40 ring-2 ring-red-400/60'
    : canAcceptDrop
    ? 'border-[var(--gold-accent)] bg-[var(--gold-accent)]/10'
    : isTurn && isBettingActive
    ? 'border-[var(--gold-bright)]/75 bg-[var(--bg-surface)]'
    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]';

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const val = Math.round(Number(customInput));
    if (!val || val <= 0) return;
    onSetStagedAmount(val);
    setCustomOpen(false);
    setCustomInput('');
  };

  return (
    <section
      data-player-panel={player.profileId}
      data-flight-anchor={`player-${player.profileId}`}
      data-chip-drop-target="true"
      data-chip-drop-kind="player"
      data-chip-drop-id={player.profileId}
      data-chip-drop-label={player.name}
      className={`rounded-2xl border transition-colors shadow-xl ${
        compact ? 'p-2.5 space-y-2' : 'p-3 space-y-2.5'
      } ${borderClasses}`}
    >
      {/* Top Player Identity & Stack */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: player.avatarColor }}
            />
            <h2 className="font-display text-sm font-bold text-[var(--text-primary)] truncate">
              {player.name}
              {isYou ? ' (You)' : ''}
            </h2>
            {isHostBadge && (
              <Crown className="w-3.5 h-3.5 text-[var(--gold-accent)] shrink-0" aria-label="Room host" />
            )}
            {roleMarkers.length > 0 && (
              <span className="font-mono-tabular text-[11px] font-bold text-[var(--gold-accent)] shrink-0">
                · {roleMarkers.join(' · ')}
              </span>
            )}
          </div>
          <p className="text-[11px] text-[var(--text-secondary)] font-mono-tabular mt-0.5 truncate">
            {isTurn && isBettingActive ? (
              <span className="text-emerald-400 font-semibold">Your Turn</span>
            ) : (
              <span>
                {player.status === 'folded'
                  ? 'Folded'
                  : player.status === 'all-in'
                  ? 'All-In'
                  : player.status === 'sitting-out'
                  ? 'Sitting Out'
                  : 'Waiting'}
              </span>
            )}
            <span aria-hidden="true"> · </span>
            <span>Bet {formatChips(player.currentRoundBet)}</span>
            {stagedTotal > 0 && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="text-[var(--gold-bright)]">Staged {formatChips(stagedTotal)}</span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="text-right">
            <span className="block text-[10px] text-[var(--text-muted)] leading-none">
              {isTurn && stagedTotal > 0 ? 'Left' : 'Stack'}
            </span>
            <span className="font-mono-tabular text-base font-bold text-[var(--text-primary)]">
              {formatChips(effectiveBalance)}
            </span>
          </div>
          {effectiveBalance > 0 && (
            <div
              onPointerDown={(e) => startSeatDrag(e, true)}
              title={`Drag ${player.name}'s full ${formatChips(effectiveBalance)} stack`}
              className="touch-none cursor-grab active:cursor-grabbing p-0.5 rounded-lg"
            >
              <ChipStack
                amount={effectiveBalance}
                denominations={game.denominations}
                inventory={availableInv}
                appearance={settings.chipAppearance}
                chipSize={compact ? 20 : 24}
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
          data-testid={`mobile-hole-cards-${player.profileId}`}
          className="flex items-center justify-between gap-2 rounded-xl border border-[var(--gold-accent)]/30 bg-[var(--bg-canvas)] px-2.5 py-1.5"
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex items-center gap-1 shrink-0">
              {holeCards && holeCards.length > 0
                ? cardsHidden
                  ? holeCards.map((_, idx) => (
                      <PlayingCard
                        key={`hidden-${idx}`}
                        faceDown
                        size="sm"
                        animate={false}
                      />
                    ))
                  : holeCards.map((card, idx) => (
                      <PlayingCard
                        key={`${card.suit}-${card.rank}-${idx}`}
                        card={card}
                        size="sm"
                        animate={settings.animationsEnabled}
                      />
                    ))
                : Array.from({ length: faceDownCount }).map((_, idx) => (
                    <PlayingCard key={`back-${idx}`} faceDown size="sm" animate={false} />
                  ))}
            </div>
            <div className="min-w-0">
              <span className="block text-[9px] uppercase tracking-wider text-[var(--text-muted)]">
                Your Hand
              </span>
              <span className="block text-xs font-semibold text-[var(--gold-bright)] truncate">
                {cardsHidden
                  ? 'Hidden'
                  : handStrengthLabel || (holeCards && holeCards.length > 0 ? 'Dealt' : 'Face-down')}
              </span>
            </div>
          </div>
          {canHideOwnCards && holeCards && holeCards.length > 0 && (
            <button
              type="button"
              onClick={() => setCardsHidden((v) => !v)}
              aria-label={cardsHidden ? 'Show your hole cards' : 'Hide your hole cards'}
              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] cursor-pointer shrink-0"
            >
              {cardsHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      )}

      {/* Multiplier Bar + Make Change */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-[11px]">
          {([1, 2, 5, 'all'] as const).map((m) => (
            <button
              key={String(m)}
              type="button"
              disabled={!controlsEnabled}
              onClick={() => {
                setBundleMode(false);
                setMultiplier(m);
              }}
              className={`min-h-[34px] min-w-[36px] px-2 rounded-lg font-mono-tabular cursor-pointer disabled:opacity-40 whitespace-nowrap ${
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
            className={`min-h-[34px] px-2.5 rounded-lg font-medium cursor-pointer disabled:opacity-40 whitespace-nowrap ${
              bundleMode
                ? 'bg-[var(--gold-accent)] text-[var(--accent-ink)] font-bold'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Bundle
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {controlsEnabled &&
            validLimits &&
            (validLimits.canBet || validLimits.canRaise) &&
            game.bettingConfig.format !== 'fixed-limit' && (
              <button
                type="button"
                onClick={() => setCustomOpen((v) => !v)}
                aria-label="Custom wager amount"
                className={`min-h-[34px] inline-flex items-center gap-1 rounded-xl border px-2.5 text-[11px] font-medium cursor-pointer ${
                  customOpen
                    ? 'border-[var(--gold-accent)] bg-[var(--gold-accent)]/15 text-[var(--gold-bright)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Amt</span>
              </button>
            )}
          {onOpenMakeChange && (
            <button
              type="button"
              onClick={onOpenMakeChange}
              className="min-h-[34px] inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--gold-accent)] cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--gold-accent)]" />
              <span>Change</span>
            </button>
          )}
        </div>
      </div>

      {/* Custom Amount Row */}
      {customOpen && controlsEnabled && (
        <form onSubmit={handleApplyCustom} className="flex items-center gap-2">
          <input
            type="number"
            min={1}
            max={player.balance}
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            placeholder={`Amount (max ${formatChips(player.balance)})`}
            className="flex-1 min-w-0 min-h-[42px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono-tabular text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--gold-accent)]"
          />
          <button
            type="submit"
            disabled={!customInput || Number(customInput) <= 0}
            className="luxury-gold-btn min-h-[42px] rounded-xl px-3.5 text-xs font-bold disabled:opacity-45 cursor-pointer shrink-0"
          >
            Stage
          </button>
        </form>
      )}

      {/* Draggable / Tappable Chip Denomination Rack */}
      <div
        className={`flex items-center gap-2 overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2 ${
          !controlsEnabled ? 'opacity-45 pointer-events-none' : ''
        }`}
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
              data-testid={`mobile-rack-chip-${chip.value}`}
              className={`flex flex-col items-center gap-0.5 shrink-0 min-w-[44px] ${
                canAfford ? '' : 'opacity-25 pointer-events-none'
              }`}
            >
              <PokerChip
                value={chip.value}
                color={chip.color}
                accentColor={chip.accentColor}
                appearance={settings.chipAppearance}
                size={compact ? 34 : 40}
                thickness={3}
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
              <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                {bundleMode
                  ? `${bundleMap[chip.id] ?? 0}/${ownedCount}`
                  : `${ownedCount}×${formatChips(chip.value)}`}
              </span>
            </div>
          );
        })}
      </div>

      {/* Drag All Stack Helper */}
      {multiplier === 'all' && !bundleMode && controlsEnabled && availableItems.length > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--gold-accent)]/50 bg-[var(--gold-accent)]/12 px-3 py-2 text-xs">
          <div
            onPointerDown={(e) => startSeatDrag(e, true)}
            className="touch-none cursor-grab active:cursor-grabbing flex items-center gap-2 min-w-0 flex-1"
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
            <span className="font-mono-tabular font-bold text-[var(--gold-bright)] truncate">
              Drag All ({formatChips(effectiveBalance)})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMultiplier(1)}
            className="min-h-[32px] rounded-lg border border-[var(--border-subtle)] px-2.5 text-[11px] text-[var(--text-secondary)] cursor-pointer shrink-0"
          >
            Done
          </button>
        </div>
      )}

      {/* Bundle Mode Staging & Drag Strip */}
      {bundleMode && controlsEnabled && bundleItems.length > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--gold-accent)]/45 bg-[var(--gold-accent)]/12 px-3 py-2 text-xs">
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
            className="touch-none cursor-grab font-mono-tabular font-bold text-[var(--gold-bright)] truncate"
          >
            Drag Bundle ({formatChips(bundleTotal)})
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setBundleMap({})}
              className="min-h-[34px] px-2 text-xs text-[var(--text-muted)] cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => {
                onStageChips(bundleItems);
                setBundleMap({});
              }}
              className="min-h-[34px] rounded-lg bg-[var(--gold-accent)] px-3 text-xs font-bold text-[var(--accent-ink)] cursor-pointer"
            >
              Stage
            </button>
          </div>
        </div>
      )}

      {/* Quick Presets & Manual Forced Posts */}
      {(quickPresets.length > 0 || showManualForcedButtons) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {quickPresets.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => onSetStagedAmount(preset.val)}
              className="min-h-[34px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium text-[var(--text-secondary)] active:border-[var(--gold-accent)] cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
          {showManualForcedButtons && onManualForcedPost && (
            <>
              {game.bettingConfig.smallBlind > 0 && !player.postedBlind && (
                <button
                  type="button"
                  onClick={() => onManualForcedPost(player.profileId, 'small-blind')}
                  className="min-h-[34px] rounded-lg border border-[var(--gold-accent)]/45 bg-[var(--gold-accent)]/10 px-2.5 text-xs font-medium text-[var(--gold-accent)] cursor-pointer"
                >
                  +SB ({formatChips(game.bettingConfig.smallBlind)})
                </button>
              )}
              {game.bettingConfig.bigBlind > 0 && !player.postedBlind && (
                <button
                  type="button"
                  onClick={() => onManualForcedPost(player.profileId, 'big-blind')}
                  className="min-h-[34px] rounded-lg border border-[var(--gold-accent)]/45 bg-[var(--gold-accent)]/10 px-2.5 text-xs font-medium text-[var(--gold-accent)] cursor-pointer"
                >
                  +BB ({formatChips(game.bettingConfig.bigBlind)})
                </button>
              )}
              {game.bettingConfig.ante > 0 && !player.postedAnte && (
                <button
                  type="button"
                  onClick={() => onManualForcedPost(player.profileId, 'ante')}
                  className="min-h-[34px] rounded-lg border border-[var(--gold-accent)]/45 bg-[var(--gold-accent)]/10 px-2.5 text-xs font-medium text-[var(--gold-accent)] cursor-pointer"
                >
                  +Ante ({formatChips(game.bettingConfig.ante)})
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* Primary Thumb-Zone Betting Actions */}
      {controlsEnabled && validLimits ? (
        <div className="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
          {stagedTotal > 0 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onUndoChip}
                aria-label="Remove last chip"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--text-secondary)] cursor-pointer shrink-0"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onClearStaged}
                aria-label="Return staged chips"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--text-secondary)] cursor-pointer shrink-0"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={!stagedValidation.valid}
                data-testid="online-confirm-staged-btn"
                onClick={onConfirmStaged}
                className="luxury-gold-btn flex-1 min-w-0 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold disabled:opacity-45 cursor-pointer"
              >
                <Check className="w-4 h-4 shrink-0" />
                <span className="truncate">{stagedValidation.label}</span>
              </button>
            </div>
          )}

          {stagedTotal > 0 && !stagedValidation.valid && stagedValidation.reason && (
            <p className="text-[11px] text-amber-400 text-center">{stagedValidation.reason}</p>
          )}

          <div className="flex items-center gap-1.5">
            {validLimits.canCheck && stagedTotal === 0 && (
              <button
                type="button"
                onClick={() => onQuickAction('check')}
                className="flex-1 min-h-[44px] rounded-xl bg-gradient-to-b from-emerald-500 to-emerald-700 border border-emerald-400/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] px-3 text-xs font-bold text-white active:scale-[0.98] transition-transform whitespace-nowrap cursor-pointer"
              >
                Check
              </button>
            )}

            {validLimits.canCall && (
              <button
                type="button"
                onClick={() => onQuickAction('call')}
                className="flex-1 min-h-[44px] rounded-xl bg-gradient-to-b from-emerald-500 to-emerald-700 border border-emerald-400/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] px-3 text-xs font-bold text-white active:scale-[0.98] transition-transform whitespace-nowrap cursor-pointer"
              >
                {validLimits.isAllInCall ? 'Call All-In' : `Call ${formatChips(validLimits.callAmount)}`}
              </button>
            )}

            {game.bettingConfig.format === 'fixed-limit' &&
              validLimits.canBet &&
              stagedTotal === 0 && (
                <button
                  type="button"
                  onClick={() => onQuickAction('bet', validLimits.minBet)}
                  className="luxury-gold-btn flex-1 min-h-[44px] rounded-xl px-3 text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  Bet {formatChips(validLimits.minBet)}
                </button>
              )}

            {game.bettingConfig.format === 'fixed-limit' &&
              validLimits.canRaise &&
              stagedTotal === 0 && (
                <button
                  type="button"
                  onClick={() => onQuickAction('raise', validLimits.minRaiseTo)}
                  className="luxury-gold-btn flex-1 min-h-[44px] rounded-xl px-3 text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  Raise {formatChips(validLimits.minRaiseTo)}
                </button>
              )}

            {validLimits.canAllIn && (
              <button
                type="button"
                onClick={onRequestAllIn}
                className="min-h-[44px] rounded-xl border border-amber-500/45 bg-amber-500/15 px-3 text-xs font-bold text-amber-400 whitespace-nowrap cursor-pointer"
              >
                All-In
              </button>
            )}

            {validLimits.canFold && (
              <button
                type="button"
                onClick={onRequestFold}
                className="min-h-[44px] rounded-xl border border-red-500/40 bg-red-500/12 px-3 text-xs font-bold text-red-400 whitespace-nowrap cursor-pointer"
              >
                Fold
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="pt-1.5 border-t border-[var(--border-subtle)] text-xs text-[var(--text-muted)] text-center">
          {disabledReason
            ? disabledReason
            : isBettingActive
            ? `Waiting for ${game.players.find((p) => p.seatIndex === game.activeSeatIndex)?.name ?? 'active player'}`
            : game.phase === 'setup-hand'
            ? 'Ready — post blinds or start hand above'
            : game.phase === 'showdown'
            ? 'Showdown — award pot to winner(s)'
            : 'Hand complete'}
        </div>
      )}
    </section>
  );
};
