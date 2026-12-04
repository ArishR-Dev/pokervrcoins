import React, { useEffect, useMemo, useState } from 'react';
import { Check, RotateCcw, Trash2, Undo2 } from 'lucide-react';
import { BettingActionType, ValidActionLimits } from '../../engine/bettingEngine';
import {
  computeInventoryTotal,
  inventoryToItems,
  itemsToInventory,
  normalizeInventory,
  subtractInventory,
} from '../../engine/chipInventory';
import { ActiveGame, AppSettings, ChipDenomination, TablePlayer } from '../../types/poker';
import { formatChips } from '../../utils/format';
import { ActiveChipDrag, DragChipItem, DropTargetInfo } from '../chips/ChipDragProvider';
import { ChipStack, PokerChip } from '../ui/PokerChip';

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
  onRequestFold: () => void;
  onRequestAllIn: () => void;
  onError: (msg: string) => void;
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
  onRequestFold,
  onRequestAllIn,
  onError,
}) => {
  const [multiplier, setMultiplier] = useState<1 | 2 | 5 | 'all'>(1);
  const [bundleMode, setBundleMode] = useState(false);
  const [bundleMap, setBundleMap] = useState<Record<string, number>>({});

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
  const controlsEnabled = isBettingActive && isTurn && Boolean(validLimits);

  const isTargeted = hoveredTarget?.kind === 'player' && hoveredTarget.id === player.profileId;
  const canAcceptDrop =
    Boolean(activeDrag) &&
    ((activeDrag?.sourceKind === 'player' && activeDrag.sourceId !== player.profileId) ||
      activeDrag?.sourceKind === 'bank' ||
      (activeDrag?.sourceKind === 'betting-area' && isTurn));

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
    controlsEnabled && validLimits && (validLimits.canBet || validLimits.canRaise) && game.bettingConfig.format !== 'fixed-limit'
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

  return (
    <div
      data-flight-anchor={`player-${player.profileId}`}
      data-chip-drop-target="true"
      data-chip-drop-kind="player"
      data-chip-drop-id={player.profileId}
      data-chip-drop-label={player.name}
      className={`h-full flex flex-col justify-between rounded-2xl border transition-all ${
        compact ? 'p-2.5 gap-1.5' : 'p-3.5 sm:p-4 gap-2.5'
      } ${
        isTargeted
          ? isHoveredValid
            ? 'border-emerald-400 bg-emerald-950/40 ring-2 ring-emerald-400/60'
            : 'border-red-400 bg-red-950/35 ring-2 ring-red-400/60'
          : canAcceptDrop
          ? 'border-[#D4AF37] bg-[#D4AF37]/10'
          : isTurn && isBettingActive
          ? 'border-[#E6C665] bg-[var(--bg-surface)] ring-2 ring-[#D4AF37]/45 shadow-xl'
          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 opacity-85'
      }`}
    >
      {/* Header: Player Identity, Role Badges, Balance & Stack */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="w-3 h-3 rounded-full shrink-0"
              style={{ backgroundColor: player.avatarColor }}
            />
            <h2 className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)] truncate">
              {player.name}
            </h2>
            {isDealer && (
              <span
                title="Dealer"
                className="w-5 h-5 rounded-full bg-gradient-to-br from-[#F5DE8C] to-[#A67F1E] text-[#0B0D0E] text-[10px] font-bold flex items-center justify-center shrink-0"
              >
                D
              </span>
            )}
            {isSB && !isDealer && (
              <span className="text-[11px] font-mono-tabular font-bold text-[var(--gold-accent)]">
                SB
              </span>
            )}
            {isBB && (
              <span className="text-[11px] font-mono-tabular font-bold text-[var(--gold-accent)]">
                BB
              </span>
            )}
          </div>
          <p
            className={`mt-0.5 text-xs font-medium ${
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
            <span className="font-mono-tabular">
              Bet {formatChips(player.currentRoundBet)}
            </span>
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
        <div className="flex items-center gap-2 shrink-0">
          <div className="text-right">
            <span className="block text-[10px] text-[var(--text-muted)]">
              {isTurn && stagedTotal > 0 ? 'Remaining' : 'Balance'}
            </span>
            <span className="font-mono-tabular text-lg sm:text-xl font-bold text-[var(--text-primary)]">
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
                chipSize={compact ? 22 : 26}
                maxChips={4}
                showTotal={false}
                compact
              />
            </div>
          )}
        </div>
      </div>

      {/* Player's Own Draggable Chip Denominations */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-[var(--text-muted)]">
            {controlsEnabled
              ? stagedItems.length > 0
                ? `Staged ${formatChips(stagedTotal)} (${stagedItems.reduce((s, i) => s + i.count, 0)} chips)`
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
                    ? 'bg-[#D4AF37] text-[#0B0D0E] font-bold'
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
                  ? 'bg-[#D4AF37] text-[#0B0D0E] font-bold'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Bundle
            </button>
          </div>
        </div>

        <div
          className={`flex flex-wrap items-center gap-1.5 sm:gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1.5 sm:p-2 ${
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
                className={`flex flex-col items-center ${
                  canAfford ? '' : 'opacity-25 pointer-events-none'
                }`}
              >
                <PokerChip
                  value={chip.value}
                  color={chip.color}
                  accentColor={chip.accentColor}
                  appearance={settings.chipAppearance}
                  size={compact ? 36 : 42}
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
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/12 px-2.5 py-1.5 text-xs">
            <div
              onPointerDown={(e) => startSeatDrag(e, true)}
              className="touch-none cursor-grab active:cursor-grabbing flex items-center gap-2 min-w-0 flex-1"
            >
              <ChipStack
                amount={effectiveBalance}
                denominations={game.denominations}
                inventory={availableInv}
                appearance={settings.chipAppearance}
                chipSize={22}
                maxChips={4}
                showTotal={false}
                compact
              />
              <div className="min-w-0">
                <span className="block font-mono-tabular font-bold text-[#E6C665]">
                  Drag Entire Stack: {formatChips(effectiveBalance)}
                </span>
                <span className="block text-[10px] text-[#E2DFD7] truncate">
                  {availableItems
                    .map((it) => `${it.count}×${formatChips(it.denomination.value)}`)
                    .join(' · ')}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMultiplier(1)}
              className="rounded border border-white/20 px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
            >
              Cancel
            </button>
          </div>
        )}

        {bundleMode && controlsEnabled && bundleItems.length > 0 && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-2.5 py-1 text-xs">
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
              className="touch-none cursor-grab font-mono-tabular font-bold text-[#E6C665]"
            >
              Drag {formatChips(bundleTotal)} Bundle
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setBundleMap({})}
                className="text-[11px] text-[var(--text-muted)] cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => {
                  onStageChips(bundleItems);
                  setBundleMap({});
                }}
                className="rounded bg-[#D4AF37] px-2 py-0.5 text-[11px] font-bold text-[#0B0D0E] cursor-pointer"
              >
                Stage
              </button>
            </div>
          </div>
        )}

        {quickPresets.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {quickPresets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => onSetStagedAmount(preset.val)}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] hover:border-[#D4AF37] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Player's Own Independent Betting Controls */}
      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[var(--border-subtle)]">
        {controlsEnabled && validLimits ? (
          <>
            {validLimits.canCheck && stagedTotal === 0 && (
              <button
                type="button"
                onClick={() => onQuickAction('check')}
                className="flex-1 min-w-[68px] rounded-lg bg-emerald-600 px-2.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
              >
                Check
              </button>
            )}

            {validLimits.canCall && (
              <button
                type="button"
                onClick={() => onQuickAction('call')}
                className="flex-1 min-w-[78px] rounded-lg bg-emerald-600 px-2.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
              >
                {validLimits.isAllInCall ? 'Call All-In' : `Call ${formatChips(validLimits.callAmount)}`}
              </button>
            )}

            {game.bettingConfig.format === 'fixed-limit' && validLimits.canBet && stagedTotal === 0 && (
              <button
                type="button"
                onClick={() => onQuickAction('bet', validLimits.minBet)}
                className="flex-1 min-w-[84px] rounded-lg bg-[#D4AF37] px-2.5 py-2 text-xs font-bold text-[#0B0D0E] hover:bg-[#E6C665] cursor-pointer"
              >
                Bet {formatChips(validLimits.minBet)}
              </button>
            )}

            {game.bettingConfig.format === 'fixed-limit' && validLimits.canRaise && stagedTotal === 0 && (
              <button
                type="button"
                onClick={() => onQuickAction('raise', validLimits.minRaiseTo)}
                className="flex-1 min-w-[92px] rounded-lg bg-[#D4AF37] px-2.5 py-2 text-xs font-bold text-[#0B0D0E] hover:bg-[#E6C665] cursor-pointer"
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
                  className="rounded-lg border border-[var(--border-subtle)] px-2 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onClearStaged}
                  title="Return all staged chips"
                  className="rounded-lg border border-[var(--border-subtle)] px-2 py-2 text-xs text-[var(--text-secondary)] hover:text-red-400 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!stagedValidation.valid}
                  onClick={onConfirmStaged}
                  className="flex-1 min-w-[104px] inline-flex items-center justify-center gap-1 rounded-lg bg-[#D4AF37] px-2.5 py-2 text-xs font-bold text-[#0B0D0E] hover:bg-[#E6C665] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span className="truncate">{stagedValidation.label}</span>
                </button>
              </>
            )}

            {validLimits.canAllIn && (
              <button
                type="button"
                onClick={onRequestAllIn}
                className="rounded-lg border border-amber-500/45 bg-amber-500/15 px-2.5 py-2 text-xs font-semibold text-amber-400 hover:bg-amber-500/25 cursor-pointer"
              >
                All-In
              </button>
            )}

            {validLimits.canFold && (
              <button
                type="button"
                onClick={onRequestFold}
                className="rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-2 text-xs font-semibold text-red-400 hover:bg-red-500/20 cursor-pointer"
              >
                Fold
              </button>
            )}
          </>
        ) : (
          <div className="w-full py-1.5 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
            <span>
              {isBettingActive
                ? `Waiting for ${game.players.find((p) => p.seatIndex === game.activeSeatIndex)?.name ?? 'active player'}`
                : game.phase === 'setup-hand'
                ? 'Post blinds in center to begin'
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
