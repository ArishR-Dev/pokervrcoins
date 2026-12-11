import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeftRight,
  Award,
  Coins,
  Flag,
  Home,
  Layers,
  MoreHorizontal,
  Play,
  SkipForward,
  Undo2,
  Users,
} from 'lucide-react';
import { BettingActionType, ValidActionLimits } from '../../engine/bettingEngine';
import { PotCalculationResult } from '../../engine/potCalculator';
import { ViewportState } from '../../hooks/useViewportOrientation';
import { ActiveGame, AppSection, AppSettings, TablePlayer } from '../../types/poker';
import { formatChips } from '../../utils/format';
import { SeatPlacement } from '../../utils/seatLayout';
import { ActiveChipDrag, DragChipItem, DropTargetInfo } from '../chips/ChipDragProvider';
import { ChipStack, PokerChip } from '../ui/PokerChip';
import { MobileBettingDock } from './MobileBettingDock';
import { MobileBottomSheet } from './MobileBottomSheet';

interface MobilePokerTableViewProps {
  game: ActiveGame;
  settings: AppSettings;
  viewport: ViewportState;
  sortedPlayers: TablePlayer[];
  isTwoPlayerMode: boolean;
  activePlayer: TablePlayer | null;
  smallBlindPlayer: TablePlayer | null;
  bigBlindPlayer: TablePlayer | null;
  validLimits: ValidActionLimits | null;
  potCalc: PotCalculationResult;
  totalPot: number;
  potPulseKey: number;
  currentRoundName: string;
  stagedItems: DragChipItem[];
  stagedTotal: number;
  stagedValidation: {
    valid: boolean;
    action: BettingActionType | null;
    label: string;
    reason: string;
  };
  lastUndoableTxId: string | null;
  bustedPlayers: TablePlayer[];
  twoPlayerPortraitLayout: {
    top: SeatPlacement[];
    bottom: SeatPlacement[];
  } | null;
  twoPlayerLandscapeLayout: {
    left: SeatPlacement[];
    right: SeatPlacement[];
  } | null;
  activeDrag: ActiveChipDrag | null;
  hoveredTarget: DropTargetInfo | null;
  isHoveredValid: boolean;
  onStartDrag: (
    e: React.PointerEvent,
    payload: Omit<ActiveChipDrag, 'clientX' | 'clientY'>
  ) => void;
  onRemoveSingleStagedChip: (denomId: string) => void;
  onStageChips: (items: DragChipItem[]) => void;
  onSetStagedAmount: (amount: number) => void;
  onUndoChip: () => void;
  onClearStaged: () => void;
  onConfirmStaged: () => void;
  onQuickAction: (action: BettingActionType, amount?: number) => void;
  onManualForcedPost: (playerId: string, kind: 'ante' | 'small-blind' | 'big-blind') => void;
  onPostBlindsAndStart: () => void;
  onStartWithoutForced: () => void;
  onAdvanceRound: (forceShowdown: boolean) => void;
  onOpenShowdown: () => void;
  onDealNextHand: () => void;
  onRequestFold: () => void;
  onRequestAllIn: () => void;
  onUndoTableTransfer: () => void;
  onOpenMakeChange: () => void;
  onOpenManageSeats: () => void;
  onEndSession: () => void;
  onNavigate: (section: AppSection) => void;
  onError: (msg: string) => void;
  renderRotatedSeat: (
    placement: SeatPlacement,
    options?: {
      forceFull?: boolean;
      compact?: boolean;
      tight?: boolean;
      className?: string;
      minVisualWidth?: number;
      minVisualHeight?: number;
    }
  ) => React.ReactNode;
}

export const MobilePokerTableView: React.FC<MobilePokerTableViewProps> = ({
  game,
  settings,
  viewport,
  sortedPlayers,
  isTwoPlayerMode,
  activePlayer,
  smallBlindPlayer,
  bigBlindPlayer,
  validLimits,
  potCalc,
  totalPot,
  potPulseKey,
  currentRoundName,
  stagedItems,
  stagedTotal,
  stagedValidation,
  lastUndoableTxId,
  bustedPlayers,
  twoPlayerPortraitLayout,
  twoPlayerLandscapeLayout,
  activeDrag,
  hoveredTarget,
  isHoveredValid,
  onStartDrag,
  onRemoveSingleStagedChip,
  onStageChips,
  onSetStagedAmount,
  onUndoChip,
  onClearStaged,
  onConfirmStaged,
  onQuickAction,
  onManualForcedPost,
  onPostBlindsAndStart,
  onStartWithoutForced,
  onAdvanceRound,
  onOpenShowdown,
  onDealNextHand,
  onRequestFold,
  onRequestAllIn,
  onUndoTableTransfer,
  onOpenMakeChange,
  onOpenManageSeats,
  onEndSession,
  onNavigate,
  onError,
  renderRotatedSeat,
}) => {
  const [toolsSheetOpen, setToolsSheetOpen] = useState(false);
  const [inspectPlayer, setInspectPlayer] = useState<TablePlayer | null>(null);

  const isBettingAreaTargeted = hoveredTarget?.kind === 'betting-area';
  const isBankTargeted = hoveredTarget?.kind === 'bank';
  const isShortLandscape = viewport.isLandscape && viewport.height < 500;

  const renderCenterFelt = (options: { compact?: boolean; embedHostControls?: boolean } = {}) => {
    const { compact = false, embedHostControls = false } = options;

    return (
      <div
        data-shared-table-element="center-pot-area"
        className={`relative z-10 flex flex-col items-center text-center w-full min-w-0 ${
          compact ? 'space-y-1.5' : 'space-y-2'
        }`}
      >
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--gold-bright)] max-w-full truncate">
          {game.phase === 'setup-hand'
            ? `Hand #${game.handNumber} · Ready`
            : game.phase === 'showdown'
            ? 'Showdown — Select Winner'
            : game.phase === 'hand-complete'
            ? `Hand #${game.handNumber} Settled`
            : `${currentRoundName} · #${game.handNumber}`}
        </p>

        {/* Pot Display */}
        <motion.div
          key={potPulseKey}
          data-flight-anchor="pot"
          initial={settings.animationsEnabled ? { scale: 0.96 } : false}
          animate={{ scale: 1 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-wrap items-center justify-center gap-1.5 max-w-full"
        >
          {potCalc.pots.length > 0 ? (
            potCalc.pots.map((pot, idx) => (
              <div
                key={pot.id}
                data-flight-anchor={idx === 0 ? 'main-pot' : `side-pot-${idx}`}
                className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1 shadow ${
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
                  chipSize={compact ? 18 : 22}
                  maxChips={4}
                  showTotal={false}
                  compact
                />
                <div className="text-left">
                  <span className="block text-[9px] uppercase tracking-wider text-slate-300">
                    {pot.name}
                  </span>
                  <span className="font-mono-tabular text-sm font-bold text-[var(--gold-bright)]">
                    {formatChips(pot.amount)}
                  </span>
                </div>
              </div>
            ))
          ) : (
            <div className="rounded-xl bg-black/35 border border-white/15 px-3 py-1">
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
            className={`w-full rounded-xl border-2 border-dashed transition-all px-2.5 py-1.5 ${
              isBettingAreaTargeted
                ? isHoveredValid
                  ? 'border-emerald-400 bg-emerald-950/60 ring-2 ring-emerald-400/25'
                  : 'border-red-400 bg-red-950/50'
                : activeDrag?.sourceKind === 'player' &&
                  activeDrag.sourceId === activePlayer.profileId
                ? 'border-[var(--gold-bright)] bg-black/45 ring-2 ring-[var(--gold-accent)]/30'
                : 'border-[var(--gold-accent)]/45 bg-black/35'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <span className="font-semibold uppercase tracking-wider text-[var(--gold-bright)] truncate">
                Bet Area · {activePlayer.name}
              </span>
              <span className="font-mono-tabular font-bold text-[var(--gold-bright)] shrink-0">
                {formatChips(stagedTotal)}
              </span>
            </div>

            {stagedItems.length > 0 ? (
              <div className="flex flex-wrap items-end justify-center gap-2 pt-1.5 pb-0.5">
                {stagedItems.map((item) => (
                  <div key={item.denomination.id} className="flex flex-col items-center gap-0.5">
                    <div
                      onPointerDown={(e) =>
                        onStartDrag(e, {
                          sourceKind: 'betting-area',
                          sourceId: 'BETTING_AREA',
                          sourceLabel: 'Betting Area',
                          items: [{ denomination: item.denomination, count: 1 }],
                          totalAmount: item.denomination.value,
                        })
                      }
                      onClick={() => onRemoveSingleStagedChip(item.denomination.id)}
                      title="Tap or drag back to remove 1 chip"
                      className="relative touch-none cursor-grab active:cursor-grabbing flex flex-col-reverse items-center"
                      style={{
                        height: (compact ? 24 : 28) + Math.min(3, item.count - 1) * 4,
                        width: compact ? 24 : 28,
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
                            size={compact ? 24 : 28}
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
            ) : (
              <p className="text-[11px] text-[#B8B3A8] py-0.5">
                Tap or drag {activePlayer.name}&apos;s chips here
              </p>
            )}
          </div>
        )}

        {/* Phase Controls */}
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
                      onClick={() => onManualForcedPost(smallBlindPlayer.profileId, 'small-blind')}
                      className="min-h-[34px] rounded-lg border border-[var(--gold-accent)]/45 bg-black/40 px-2.5 text-[11px] font-medium text-[var(--gold-bright)] cursor-pointer"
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
                      onClick={() => onManualForcedPost(bigBlindPlayer.profileId, 'big-blind')}
                      className="min-h-[34px] rounded-lg border border-[var(--gold-accent)]/45 bg-black/40 px-2.5 text-[11px] font-medium text-[var(--gold-bright)] cursor-pointer"
                    >
                      +BB ({bigBlindPlayer.name})
                    </button>
                  )}
                <button
                  type="button"
                  onClick={onStartWithoutForced}
                  className="min-h-[36px] rounded-lg border border-white/20 bg-black/40 px-3 text-xs font-medium text-[#E2DFD7] cursor-pointer"
                >
                  No Blinds
                </button>
                <button
                  type="button"
                  onClick={onPostBlindsAndStart}
                  className="luxury-gold-btn min-h-[36px] inline-flex items-center gap-1 rounded-lg px-3 text-xs font-bold cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Post Blinds &amp; Start</span>
                </button>
              </>
            )}

            {game.phase === 'betting' && (
              <>
                <button
                  type="button"
                  onClick={() => onAdvanceRound(false)}
                  className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black/35 px-2.5 text-[11px] text-[#E2DFD7] cursor-pointer"
                >
                  <SkipForward className="w-3 h-3" />
                  <span>Next Round</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAdvanceRound(true)}
                  className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-[var(--gold-accent)]/40 bg-black/35 px-2.5 text-[11px] text-[var(--gold-bright)] cursor-pointer"
                >
                  <Award className="w-3 h-3" />
                  <span>Showdown</span>
                </button>
              </>
            )}

            {game.phase === 'showdown' && (
              <button
                type="button"
                onClick={onOpenShowdown}
                className="luxury-gold-btn min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-4 text-xs font-bold cursor-pointer"
              >
                <Award className="w-4 h-4" />
                <span>Select Winner &amp; Award Pot</span>
              </button>
            )}

            {game.phase === 'hand-complete' && (
              <button
                type="button"
                onClick={onDealNextHand}
                className="luxury-gold-btn min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-4 text-xs font-bold cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>Start Hand #{game.handNumber + 1}</span>
              </button>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2 text-[10px] text-[#E2DFD7]/85 font-mono-tabular">
          <span>High {formatChips(game.currentHighestBet)}</span>
          <span aria-hidden="true">·</span>
          <span>
            Blinds {formatChips(game.bettingConfig.smallBlind)}/
            {formatChips(game.bettingConfig.bigBlind)}
          </span>
          {game.bettingConfig.ante > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>Ante {formatChips(game.bettingConfig.ante)}</span>
            </>
          )}
        </div>
      </div>
    );
  };

  // Opponents for 3–8 player mobile table, ordered clockwise starting after dockPlayer
  const dockPlayer = activePlayer ?? sortedPlayers[0] ?? null;
  const dockIdx = dockPlayer
    ? sortedPlayers.findIndex((p) => p.profileId === dockPlayer.profileId)
    : -1;
  const otherPlayers =
    dockIdx >= 0
      ? [...sortedPlayers.slice(dockIdx + 1), ...sortedPlayers.slice(0, dockIdx)]
      : sortedPlayers.filter((p) => p.profileId !== dockPlayer?.profileId);

  const opponentsGridClass =
    otherPlayers.length <= 1
      ? 'grid grid-cols-1 gap-1.5'
      : otherPlayers.length === 2
      ? 'grid grid-cols-2 gap-1.5'
      : otherPlayers.length === 3
      ? 'grid grid-cols-3 gap-1.5'
      : otherPlayers.length === 4
      ? 'grid grid-cols-2 min-[460px]:grid-cols-4 gap-1.5'
      : otherPlayers.length <= 6
      ? 'grid grid-cols-3 gap-1.5'
      : 'grid grid-cols-2 min-[440px]:grid-cols-4 gap-1.5';

  return (
    <div className="space-y-2">
      {/* Slim Mobile Table Status & Quick Tools Bar */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5">
        <div className="min-w-0">
          <p className="font-display text-xs font-bold text-[var(--text-primary)] truncate">
            Hand #{game.handNumber} · {currentRoundName}
          </p>
          <p className="text-[10px] font-mono-tabular text-[var(--text-muted)] truncate">
            Blinds {formatChips(game.bettingConfig.smallBlind)}/
            {formatChips(game.bettingConfig.bigBlind)} · {sortedPlayers.length} players
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <div
            data-flight-anchor="bank"
            data-chip-drop-target="true"
            data-chip-drop-kind="bank"
            data-chip-drop-id="BANK"
            data-chip-drop-label="Chip Bank"
            className={`min-h-[34px] inline-flex items-center gap-1 rounded-lg border px-2 text-[11px] font-mono-tabular ${
              isBankTargeted
                ? isHoveredValid
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                  : 'border-red-400 bg-red-500/20 text-red-200'
                : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)]'
            }`}
          >
            <Coins className="w-3.5 h-3.5 text-[var(--gold-accent)]" />
            <span>{formatChips(game.bankBalance)}</span>
          </div>

          {lastUndoableTxId && (
            <button
              type="button"
              onClick={onUndoTableTransfer}
              aria-label="Undo chip movement"
              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-400 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenManageSeats}
            aria-label="Manage seats"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-[var(--gold-accent)]" />
          </button>

          <button
            type="button"
            onClick={() => setToolsSheetOpen(true)}
            aria-label="Table tools"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] cursor-pointer"
          >
            <MoreHorizontal className="w-4 h-4 text-[var(--gold-accent)]" />
          </button>
        </div>
      </div>

      {/* Busted Player Reminder */}
      {bustedPlayers.length > 0 && (game.phase === 'setup-hand' || game.phase === 'hand-complete') && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <span className="text-amber-200 truncate">
            Out of chips: <strong>{bustedPlayers.map((b) => b.name).join(', ')}</strong>
          </span>
          <button
            type="button"
            onClick={onOpenManageSeats}
            className="luxury-gold-btn min-h-[32px] rounded-lg px-2.5 text-[11px] font-bold shrink-0 cursor-pointer"
          >
            Rebuy
          </button>
        </div>
      )}

      {/* 2-PLAYER PORTRAIT: Top 180° | Upright Center | Bottom 0° */}
      {isTwoPlayerMode && viewport.isPortrait && twoPlayerPortraitLayout && (
        <div className="min-h-[calc(100dvh-6.25rem)] flex flex-col justify-between gap-2">
          {twoPlayerPortraitLayout.top.map((seat) => (
            <div key={seat.player.profileId} className="flex-1 min-h-0 flex flex-col">
              {renderRotatedSeat(seat, {
                forceFull: true,
                compact: viewport.height < 780,
                className: 'w-full h-full flex-1',
              })}
            </div>
          ))}

          <div className="shrink-0 rounded-2xl mahogany-rail p-1.5 shadow-xl">
            <div className="rounded-xl poker-felt-surface border border-[var(--gold-accent)]/35 px-2.5 py-2">
              {renderCenterFelt({ compact: true, embedHostControls: true })}
            </div>
          </div>

          {twoPlayerPortraitLayout.bottom.map((seat) => (
            <div key={seat.player.profileId} className="flex-1 min-h-0 flex flex-col">
              {renderRotatedSeat(seat, {
                forceFull: true,
                compact: viewport.height < 780,
                className: 'w-full h-full flex-1',
              })}
            </div>
          ))}
        </div>
      )}

      {/* 2-PLAYER LANDSCAPE: Left 90° | Upright Center | Right 270° */}
      {isTwoPlayerMode && viewport.isLandscape && twoPlayerLandscapeLayout && (
        <div className="min-h-[calc(100dvh-5.75rem)] grid grid-cols-[1fr_minmax(200px,34%)_1fr] gap-2 items-stretch">
          {twoPlayerLandscapeLayout.left.map((seat) =>
            renderRotatedSeat(seat, {
              forceFull: true,
              compact: true,
              className: 'w-full h-full',
              minVisualHeight: isShortLandscape ? 250 : 280,
            })
          )}

          <div className="rounded-2xl mahogany-rail p-1.5 shadow-xl flex flex-col min-w-0">
            <div className="flex-1 rounded-xl poker-felt-surface border border-[var(--gold-accent)]/35 px-2.5 py-2 flex flex-col items-center justify-center min-w-0">
              {renderCenterFelt({ compact: true, embedHostControls: true })}
            </div>
          </div>

          {twoPlayerLandscapeLayout.right.map((seat) =>
            renderRotatedSeat(seat, {
              forceFull: true,
              compact: true,
              className: 'w-full h-full',
              minVisualHeight: isShortLandscape ? 250 : 280,
            })
          )}
        </div>
      )}

      {/* 3–8 PLAYERS MOBILE LAYOUT */}
      {!isTwoPlayerMode && (
        <div
          className={
            isShortLandscape
              ? 'grid grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] gap-2 items-start'
              : 'space-y-2'
          }
        >
          {/* Left / Top Column: Opponent Seats Strip + Emerald Felt Center */}
          <div className="space-y-2 min-w-0">
            {/* Responsive Clockwise Opponent Seats Grid */}
            <div className={opponentsGridClass}>
              {otherPlayers.map((p) => {
                const isTurn = game.phase === 'betting' && game.activeSeatIndex === p.seatIndex;
                const isDealer = game.dealerSeatIndex === p.seatIndex;
                const isTargeted = hoveredTarget?.kind === 'player' && hoveredTarget.id === p.profileId;
                const markers = [
                  isDealer ? 'D' : null,
                  smallBlindPlayer?.profileId === p.profileId ? 'SB' : null,
                  bigBlindPlayer?.profileId === p.profileId ? 'BB' : null,
                ].filter(Boolean);

                return (
                  <button
                    key={p.profileId}
                    type="button"
                    onClick={() => setInspectPlayer(p)}
                    data-flight-anchor={`player-${p.profileId}`}
                    data-chip-drop-target="true"
                    data-chip-drop-kind="player"
                    data-chip-drop-id={p.profileId}
                    data-chip-drop-label={p.name}
                    className={`w-full min-w-0 rounded-xl border p-2 text-left transition-colors cursor-pointer ${
                      isTargeted
                        ? isHoveredValid
                          ? 'border-emerald-400 bg-emerald-950/50'
                          : 'border-red-400 bg-red-950/45'
                        : isTurn
                        ? 'border-[var(--gold-bright)] bg-[var(--gold-accent)]/12'
                        : p.status === 'folded'
                        ? 'border-[var(--border-subtle)] bg-[var(--bg-surface)] opacity-60'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: p.avatarColor }}
                        />
                        <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {p.name}
                        </span>
                      </span>
                      {markers.length > 0 && (
                        <span className="font-mono-tabular text-[10px] font-bold text-[var(--gold-accent)] shrink-0">
                          {markers.join('/')}
                        </span>
                      )}
                    </div>
                    <p className="font-mono-tabular text-xs font-bold text-[var(--text-primary)] mt-1">
                      {formatChips(p.balance)}
                    </p>
                    <p className="text-[10px] font-mono-tabular text-[var(--text-muted)] truncate">
                      {p.status === 'folded'
                        ? 'Folded'
                        : p.status === 'all-in'
                        ? 'All-In'
                        : p.status === 'sitting-out'
                        ? 'Out'
                        : p.currentRoundBet > 0
                        ? `Bet ${formatChips(p.currentRoundBet)}`
                        : 'Ready'}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Emerald Felt Pot & Interactive Drop Area */}
            <div className="rounded-2xl mahogany-rail p-1.5 shadow-xl">
              <div className="rounded-xl poker-felt-surface border border-[var(--gold-accent)]/35 px-2.5 py-2.5">
                {renderCenterFelt({ compact: true, embedHostControls: true })}
              </div>
            </div>
          </div>

          {/* Bottom / Right Column: Ergonomic Active Player Staging Dock */}
          {dockPlayer && (
            <MobileBettingDock
              player={dockPlayer}
              game={game}
              settings={settings}
              isTurn={game.phase === 'betting' && game.activeSeatIndex === dockPlayer.seatIndex}
              isDealer={game.dealerSeatIndex === dockPlayer.seatIndex}
              isSB={smallBlindPlayer?.profileId === dockPlayer.profileId}
              isBB={bigBlindPlayer?.profileId === dockPlayer.profileId}
              validLimits={
                game.phase === 'betting' && game.activeSeatIndex === dockPlayer.seatIndex
                  ? validLimits
                  : null
              }
              stagedItems={stagedItems}
              stagedTotal={stagedTotal}
              stagedValidation={stagedValidation}
              totalPot={totalPot}
              compact={isShortLandscape || viewport.height < 760}
              activeDrag={activeDrag}
              hoveredTarget={hoveredTarget}
              isHoveredValid={isHoveredValid}
              onStartDrag={onStartDrag}
              onStageChips={onStageChips}
              onSetStagedAmount={onSetStagedAmount}
              onUndoChip={onUndoChip}
              onClearStaged={onClearStaged}
              onConfirmStaged={onConfirmStaged}
              onQuickAction={onQuickAction}
              onManualForcedPost={onManualForcedPost}
              onRequestFold={onRequestFold}
              onRequestAllIn={onRequestAllIn}
              onOpenMakeChange={onOpenMakeChange}
              onError={onError}
            />
          )}
        </div>
      )}

      {/* Inspect Opponent Seat Sheet (for Manual Forced Blinds / Stack details) */}
      <MobileBottomSheet
        open={Boolean(inspectPlayer)}
        onClose={() => setInspectPlayer(null)}
        title={inspectPlayer ? inspectPlayer.name : 'Player Seat'}
        subtitle={
          inspectPlayer
            ? `Seat ${inspectPlayer.seatIndex + 1} · Stack ${formatChips(inspectPlayer.balance)}`
            : undefined
        }
      >
        {inspectPlayer && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <span className="text-[var(--text-muted)] block">Balance</span>
                <strong className="font-mono-tabular text-base text-[var(--gold-accent)]">
                  {formatChips(inspectPlayer.balance)}
                </strong>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <span className="text-[var(--text-muted)] block">Current Hand Bet</span>
                <strong className="font-mono-tabular text-base text-[var(--text-primary)]">
                  {formatChips(inspectPlayer.totalHandContribution)}
                </strong>
              </div>
            </div>

            {game.phase === 'setup-hand' &&
              inspectPlayer.status === 'active' &&
              inspectPlayer.balance > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">
                    Manual Forced Bets
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {game.bettingConfig.smallBlind > 0 && !inspectPlayer.postedBlind && (
                      <button
                        type="button"
                        onClick={() => {
                          onManualForcedPost(inspectPlayer.profileId, 'small-blind');
                          setInspectPlayer(null);
                        }}
                        className="min-h-[42px] rounded-xl border border-[var(--gold-accent)]/45 bg-[var(--gold-accent)]/15 px-3.5 text-xs font-semibold text-[var(--gold-bright)] cursor-pointer"
                      >
                        Post SB ({formatChips(game.bettingConfig.smallBlind)})
                      </button>
                    )}
                    {game.bettingConfig.bigBlind > 0 && !inspectPlayer.postedBlind && (
                      <button
                        type="button"
                        onClick={() => {
                          onManualForcedPost(inspectPlayer.profileId, 'big-blind');
                          setInspectPlayer(null);
                        }}
                        className="min-h-[42px] rounded-xl border border-[var(--gold-accent)]/45 bg-[var(--gold-accent)]/15 px-3.5 text-xs font-semibold text-[var(--gold-bright)] cursor-pointer"
                      >
                        Post BB ({formatChips(game.bettingConfig.bigBlind)})
                      </button>
                    )}
                    {game.bettingConfig.ante > 0 && !inspectPlayer.postedAnte && (
                      <button
                        type="button"
                        onClick={() => {
                          onManualForcedPost(inspectPlayer.profileId, 'ante');
                          setInspectPlayer(null);
                        }}
                        className="min-h-[42px] rounded-xl border border-[var(--gold-accent)]/45 bg-[var(--gold-accent)]/15 px-3.5 text-xs font-semibold text-[var(--gold-bright)] cursor-pointer"
                      >
                        Post Ante ({formatChips(game.bettingConfig.ante)})
                      </button>
                    )}
                  </div>
                </div>
              )}

            <button
              type="button"
              onClick={() => {
                setInspectPlayer(null);
                onOpenManageSeats();
              }}
              className="w-full min-h-[46px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
            >
              Manage Seats &amp; Rebuys
            </button>
          </div>
        )}
      </MobileBottomSheet>

      {/* Table Tools Bottom Sheet */}
      <MobileBottomSheet
        open={toolsSheetOpen}
        onClose={() => setToolsSheetOpen(false)}
        title="Table Controls"
        subtitle={`Hand #${game.handNumber} · Bank ${formatChips(game.bankBalance)}`}
      >
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => {
              setToolsSheetOpen(false);
              onOpenMakeChange();
            }}
            className="w-full min-h-[48px] flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-left text-sm font-medium text-[var(--text-primary)] cursor-pointer"
          >
            <ArrowLeftRight className="w-4 h-4 text-[var(--gold-accent)]" />
            <span>Make Change with Chip Bank</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setToolsSheetOpen(false);
              onOpenManageSeats();
            }}
            className="w-full min-h-[48px] flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-left text-sm font-medium text-[var(--text-primary)] cursor-pointer"
          >
            <Users className="w-4 h-4 text-[var(--gold-accent)]" />
            <span>Manage Seats, Sit Out &amp; Rebuys</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setToolsSheetOpen(false);
              onNavigate('pots');
            }}
            className="w-full min-h-[48px] flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-left text-sm font-medium text-[var(--text-primary)] cursor-pointer"
          >
            <Layers className="w-4 h-4 text-[var(--gold-accent)]" />
            <span>Pot Manager &amp; Side Pots</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setToolsSheetOpen(false);
              onNavigate('bank');
            }}
            className="w-full min-h-[48px] flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-left text-sm font-medium text-[var(--text-primary)] cursor-pointer"
          >
            <Coins className="w-4 h-4 text-[var(--gold-accent)]" />
            <span>Open Full Chip Bank</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setToolsSheetOpen(false);
              onNavigate('dashboard');
            }}
            className="w-full min-h-[48px] flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-left text-sm font-medium text-[var(--text-secondary)] cursor-pointer"
          >
            <Home className="w-4 h-4 text-[var(--gold-accent)]" />
            <span>Return to Dashboard</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setToolsSheetOpen(false);
              onEndSession();
            }}
            className="w-full min-h-[48px] flex items-center gap-3 rounded-xl border border-red-500/35 bg-red-500/10 px-4 text-left text-sm font-semibold text-red-400 cursor-pointer"
          >
            <Flag className="w-4 h-4" />
            <span>End Poker Session</span>
          </button>
        </div>
      </MobileBottomSheet>
    </div>
  );
};
