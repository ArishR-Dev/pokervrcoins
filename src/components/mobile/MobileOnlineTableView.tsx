import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeftRight,
  Award,
  Coins,
  Copy,
  Edit3,
  Flag,
  Globe,
  KeyRound,
  MoreHorizontal,
  PauseCircle,
  Play,
  PlayCircle,
  SkipForward,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { BettingActionType, ValidActionLimits } from '../../engine/bettingEngine';
import { PotCalculationResult } from '../../engine/potCalculator';
import { ViewportState } from '../../hooks/useViewportOrientation';
import { OnlineActionPayload, SocketConnectionStatus } from '../../services/onlineClient';
import {
  ActiveGame,
  AppSettings,
  OnlinePlayerCredentials,
  OnlinePlayerPresence,
  OnlineRoomPublicView,
  TablePlayer,
} from '../../types/poker';
import { formatChips } from '../../utils/format';
import { ActiveChipDrag, DragChipItem, DropTargetInfo } from '../chips/ChipDragProvider';
import { ChipStack, PokerChip } from '../ui/PokerChip';
import { MobileBettingDock } from './MobileBettingDock';
import { MobileBottomSheet } from './MobileBottomSheet';

interface MobileOnlineTableViewProps {
  room: OnlineRoomPublicView;
  game: ActiveGame;
  credentials: OnlinePlayerCredentials;
  settings: AppSettings;
  viewport: ViewportState;
  socketStatus: SocketConnectionStatus;
  isHost: boolean;
  isPaused: boolean;
  isMyTurn: boolean;
  actionBusy: boolean;
  myPlayer: TablePlayer;
  opponents: TablePlayer[];
  activePlayer: TablePlayer | null;
  smallBlindPlayer: TablePlayer | null;
  bigBlindPlayer: TablePlayer | null;
  hostPresence?: OnlinePlayerPresence;
  presenceById: Map<string, OnlinePlayerPresence>;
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
  activeDrag: ActiveChipDrag | null;
  hoveredTarget: DropTargetInfo | null;
  isHoveredValid: boolean;
  boardNoteDraft: string;
  setBoardNoteDraft: (val: string) => void;
  editingBoardNote: boolean;
  setEditingBoardNote: (val: boolean) => void;
  onSaveBoardNote: (e: React.FormEvent) => void;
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
  onDispatchAction: (payload: OnlineActionPayload) => Promise<boolean>;
  onOpenShowdown: () => void;
  onRequestFold: () => void;
  onRequestAllIn: () => void;
  onOpenMakeChange: () => void;
  onOpenManageSeats: () => void;
  onOpenRecoveryModal: () => void;
  onCopyInvite: () => void;
  onLeaveToDashboard: () => void;
  onRequestEndRoom: () => void;
  onError: (msg: string) => void;
}

export const MobileOnlineTableView: React.FC<MobileOnlineTableViewProps> = ({
  room,
  game,
  credentials,
  settings,
  viewport,
  socketStatus,
  isHost,
  isPaused,
  isMyTurn,
  actionBusy,
  myPlayer,
  opponents,
  activePlayer,
  smallBlindPlayer,
  bigBlindPlayer,
  hostPresence,
  presenceById,
  validLimits,
  potCalc,
  totalPot,
  potPulseKey,
  currentRoundName,
  stagedItems,
  stagedTotal,
  stagedValidation,
  activeDrag,
  hoveredTarget,
  isHoveredValid,
  boardNoteDraft,
  setBoardNoteDraft,
  editingBoardNote,
  setEditingBoardNote,
  onSaveBoardNote,
  onStartDrag,
  onRemoveSingleStagedChip,
  onStageChips,
  onSetStagedAmount,
  onUndoChip,
  onClearStaged,
  onConfirmStaged,
  onQuickAction,
  onManualForcedPost,
  onDispatchAction,
  onOpenShowdown,
  onRequestFold,
  onRequestAllIn,
  onOpenMakeChange,
  onOpenManageSeats,
  onOpenRecoveryModal,
  onCopyInvite,
  onLeaveToDashboard,
  onRequestEndRoom,
  onError,
}) => {
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [inspectPlayer, setInspectPlayer] = useState<TablePlayer | null>(null);

  const isBettingAreaTargeted = hoveredTarget?.kind === 'betting-area';
  const isBankTargeted = hoveredTarget?.kind === 'bank';
  const isShortLandscape = viewport.isLandscape && viewport.height < 500;
  const isTwoPlayerMode = opponents.length === 1;

  const renderCenterFelt = () => (
    <div
      data-shared-table-element="center-pot-area"
      className="relative z-10 flex flex-col items-center text-center w-full min-w-0 space-y-1.5"
    >
      <div className="flex flex-wrap items-center justify-center gap-1.5 max-w-full">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#E6C665] truncate">
          {isPaused
            ? 'Paused by Host'
            : game.phase === 'setup-hand'
            ? `Hand #${game.handNumber} · Ready`
            : game.phase === 'showdown'
            ? 'Showdown — Select Winner'
            : game.phase === 'hand-complete'
            ? `Hand #${game.handNumber} Settled`
            : `${currentRoundName} · #${game.handNumber}`}
        </p>
        {game.phase === 'betting' && activePlayer && !isPaused && (
          <span
            className={`text-[10px] font-bold uppercase tracking-wider ${
              isMyTurn ? 'text-emerald-300' : 'text-[#E2DFD7]/80'
            }`}
          >
            · {isMyTurn ? 'Your Turn' : `${activePlayer.name}'s Turn`}
          </span>
        )}
      </div>

      {room.boardNote && (
        <div className="max-w-full rounded-lg border border-[#D4AF37]/30 bg-black/45 px-2.5 py-0.5 text-[11px] text-[#F5F2EB] truncate">
          Board: <strong className="text-[#E6C665]">{room.boardNote}</strong>
        </div>
      )}

      {/* Pot Stacks */}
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
                  ? 'bg-black/45 border-[#D4AF37]/50'
                  : 'bg-black/35 border-[#D4AF37]/30'
              }`}
            >
              <ChipStack
                amount={pot.amount}
                denominations={game.denominations}
                inventory={pot.chipInventory}
                appearance={settings.chipAppearance}
                chipSize={18}
                maxChips={4}
                showTotal={false}
                compact
              />
              <div className="text-left">
                <span className="block text-[9px] uppercase tracking-wider text-[#B8B3A8]">
                  {pot.name}
                </span>
                <span className="font-mono-tabular text-sm font-bold text-[#E6C665]">
                  {formatChips(pot.amount)}
                </span>
              </div>
            </div>
          ))
        ) : (
          <div className="rounded-xl bg-black/35 border border-white/15 px-3 py-1">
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
          className={`w-full rounded-xl border-2 border-dashed transition-all px-2.5 py-1.5 ${
            isBettingAreaTargeted
              ? isHoveredValid
                ? 'border-emerald-400 bg-emerald-950/60 ring-2 ring-emerald-400/25'
                : 'border-red-400 bg-red-950/50'
              : activeDrag?.sourceKind === 'player' &&
                activeDrag.sourceId === credentials.playerId &&
                isMyTurn
              ? 'border-[#E6C665] bg-black/45 ring-2 ring-[#D4AF37]/30'
              : 'border-[#D4AF37]/45 bg-black/35'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[10px]">
            <span className="font-semibold uppercase tracking-wider text-[#E6C665] truncate">
              {isMyTurn ? 'Bet Area · Your Turn' : `Bet Area · ${activePlayer.name}`}
            </span>
            {isMyTurn && (
              <span className="font-mono-tabular font-bold text-[#E6C665] shrink-0">
                {formatChips(stagedTotal)}
              </span>
            )}
          </div>

          {isMyTurn ? (
            stagedItems.length > 0 ? (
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
                        height: 24 + Math.min(3, item.count - 1) * 4,
                        width: 24,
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
                            size={24}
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
                Tap or drag your chips here to bet
              </p>
            )
          ) : (
            <p className="text-[11px] text-[#B8B3A8] py-0.5">
              {activePlayer.name} is acting...
            </p>
          )}
        </div>
      )}

      {/* Host Phase Controls */}
      <div className="w-full flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
        {isHost ? (
          <>
            {game.phase === 'setup-hand' && (
              <>
                <button
                  type="button"
                  disabled={isPaused || actionBusy}
                  onClick={() => void onDispatchAction({ kind: 'host-start-betting' })}
                  className="min-h-[36px] rounded-lg border border-white/20 bg-black/40 px-3 text-xs font-medium text-[#E2DFD7] cursor-pointer"
                >
                  No Blinds
                </button>
                <button
                  type="button"
                  disabled={isPaused || actionBusy}
                  data-testid="online-post-blinds-btn"
                  onClick={() => void onDispatchAction({ kind: 'host-post-blinds' })}
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-lg bg-[#D4AF37] px-3 text-xs font-bold text-[#0B0D0E] cursor-pointer"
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
                  disabled={isPaused || actionBusy}
                  onClick={() =>
                    void onDispatchAction({ kind: 'host-advance-round', forceShowdown: false })
                  }
                  className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black/35 px-2.5 text-[11px] text-[#E2DFD7] cursor-pointer"
                >
                  <SkipForward className="w-3 h-3" />
                  <span>Next Round</span>
                </button>
                <button
                  type="button"
                  disabled={isPaused || actionBusy}
                  data-testid="online-showdown-btn"
                  onClick={() =>
                    void onDispatchAction({ kind: 'host-advance-round', forceShowdown: true })
                  }
                  className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-[#D4AF37]/40 bg-black/35 px-2.5 text-[11px] text-[#E6C665] cursor-pointer"
                >
                  <Award className="w-3 h-3" />
                  <span>Showdown</span>
                </button>
              </>
            )}

            {game.phase === 'showdown' && (
              <button
                type="button"
                disabled={isPaused}
                data-testid="online-award-pots-btn"
                onClick={onOpenShowdown}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-4 text-xs font-bold text-[#0B0D0E] cursor-pointer"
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
                onClick={() => void onDispatchAction({ kind: 'host-next-hand' })}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-4 text-xs font-bold text-[#0B0D0E] cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>Start Hand #{game.handNumber + 1}</span>
              </button>
            )}
          </>
        ) : (
          game.phase !== 'betting' && (
            <span className="text-[11px] text-[#B8B3A8]">
              {game.phase === 'setup-hand'
                ? `Waiting for ${room.hostName} to start Hand #${game.handNumber}...`
                : game.phase === 'showdown'
                ? `Showdown — ${room.hostName} is selecting winner(s)...`
                : `Settled — waiting for ${room.hostName} to deal next hand...`}
            </span>
          )
        )}
      </div>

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

  return (
    <div className="space-y-2">
      {/* Slim Mobile Online Table Top Bar */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <p className="font-display text-xs font-bold text-[var(--text-primary)] truncate">
              {room.roomName}
            </p>
          </div>
          <p className="text-[10px] font-mono-tabular flex items-center gap-1.5 truncate">
            <span
              className={`inline-flex items-center gap-1 font-medium ${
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
              <span className="capitalize">{socketStatus}</span>
            </span>
            <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
            <span className="text-[var(--text-muted)] truncate">
              Hand #{game.handNumber} · {opponents.length + 1}P
            </span>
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
            <Coins className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>{formatChips(game.bankBalance)}</span>
          </div>

          <button
            type="button"
            onClick={onOpenManageSeats}
            aria-label="Manage seats"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-[#D4AF37]" />
          </button>

          <button
            type="button"
            onClick={() => setMoreSheetOpen(true)}
            aria-label="Room controls"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] cursor-pointer"
          >
            <MoreHorizontal className="w-4 h-4 text-[#D4AF37]" />
          </button>
        </div>
      </div>

      {/* Host Offline Recovery Banner */}
      {!isHost && hostPresence && !hostPresence.connected && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/12 px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <span className="text-amber-200 truncate">
            Host <strong>{room.hostName}</strong> is offline.
          </span>
          <button
            type="button"
            onClick={onOpenRecoveryModal}
            className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-[#D4AF37] px-2.5 text-[11px] font-bold text-[#0B0D0E] shrink-0 cursor-pointer"
          >
            <KeyRound className="w-3 h-3" />
            <span>Recover</span>
          </button>
        </div>
      )}

      {/* Paused Table Banner */}
      {isPaused && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/12 px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <span className="text-amber-200 truncate">
            <strong>Paused:</strong> {room.pausedReason || 'Paused by host.'}
          </span>
          {isHost && (
            <button
              type="button"
              onClick={() => void onDispatchAction({ kind: 'host-resume' })}
              className="min-h-[32px] rounded-lg bg-emerald-600 px-2.5 text-[11px] font-bold text-white shrink-0 cursor-pointer"
            >
              Resume
            </button>
          )}
        </div>
      )}

      {/* Board Note Editor (Host) */}
      {isHost && editingBoardNote && (
        <form
          onSubmit={onSaveBoardNote}
          className="rounded-xl border border-[#D4AF37]/35 bg-[var(--bg-surface)] p-2.5 flex items-center gap-2"
        >
          <input
            type="text"
            maxLength={60}
            value={boardNoteDraft}
            onChange={(e) => setBoardNoteDraft(e.target.value)}
            placeholder="Board reminder note (e.g., Flop dealt)"
            className="flex-1 min-w-0 min-h-[38px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)]"
          />
          <button
            type="submit"
            className="min-h-[38px] rounded-lg bg-[#D4AF37] px-3 text-xs font-bold text-[#0B0D0E] cursor-pointer shrink-0"
          >
            Save
          </button>
        </form>
      )}

      {/* Responsive Table Grid (Vertical portrait vs 2-Col short landscape) */}
      <div
        className={
          isShortLandscape
            ? 'grid grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] gap-2 items-start'
            : 'space-y-2'
        }
      >
        {/* Top / Left Column: Opponent(s) Upright + Emerald Felt */}
        <div className="space-y-2 min-w-0">
          {isTwoPlayerMode ? (
            opponents.map((opp) => {
              const pres = presenceById.get(opp.profileId);
              const isTurn = game.phase === 'betting' && game.activeSeatIndex === opp.seatIndex;
              const isDealer = game.dealerSeatIndex === opp.seatIndex;
              const isTargeted = hoveredTarget?.kind === 'player' && hoveredTarget.id === opp.profileId;
              const markers = [
                isDealer ? 'D' : null,
                smallBlindPlayer?.profileId === opp.profileId ? 'SB' : null,
                bigBlindPlayer?.profileId === opp.profileId ? 'BB' : null,
              ].filter(Boolean);

              return (
                <button
                  key={opp.profileId}
                  type="button"
                  onClick={() => setInspectPlayer(opp)}
                  data-flight-anchor={`player-${opp.profileId}`}
                  data-chip-drop-target="true"
                  data-chip-drop-kind="player"
                  data-chip-drop-id={opp.profileId}
                  data-chip-drop-label={opp.name}
                  className={`w-full rounded-2xl border p-3 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                    isTargeted
                      ? isHoveredValid
                        ? 'border-emerald-400 bg-emerald-950/50'
                        : 'border-red-400 bg-red-950/45'
                      : isTurn
                      ? 'border-[#E6C665] bg-[#D4AF37]/12'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: opp.avatarColor }}
                      />
                      <span className="font-display text-sm font-bold text-[var(--text-primary)] truncate">
                        {opp.name}
                      </span>
                      {markers.length > 0 && (
                        <span className="font-mono-tabular text-[11px] font-bold text-[#D4AF37] shrink-0">
                          · {markers.join('/')}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-mono-tabular text-[var(--text-muted)] mt-0.5 truncate">
                      <span className={pres?.connected !== false ? 'text-emerald-400' : 'text-amber-400'}>
                        {pres?.connected !== false ? 'Online' : 'Offline'}
                      </span>
                      {' · '}
                      {opp.status === 'folded'
                        ? 'Folded'
                        : opp.status === 'all-in'
                        ? 'All-In'
                        : opp.currentRoundBet > 0
                        ? `Bet ${formatChips(opp.currentRoundBet)}`
                        : isTurn
                        ? 'Acting...'
                        : 'Waiting'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="block text-[10px] text-[var(--text-muted)]">Stack</span>
                    <span className="font-mono-tabular text-base font-bold text-[var(--gold-accent)]">
                      {formatChips(opp.balance)}
                    </span>
                  </div>
                </button>
              );
            })
          ) : (
            <div className="flex items-stretch gap-1.5 overflow-x-auto pb-0.5">
              {opponents.map((opp) => {
                const pres = presenceById.get(opp.profileId);
                const isTurn = game.phase === 'betting' && game.activeSeatIndex === opp.seatIndex;
                const isDealer = game.dealerSeatIndex === opp.seatIndex;
                const isTargeted =
                  hoveredTarget?.kind === 'player' && hoveredTarget.id === opp.profileId;
                const markers = [
                  isDealer ? 'D' : null,
                  smallBlindPlayer?.profileId === opp.profileId ? 'SB' : null,
                  bigBlindPlayer?.profileId === opp.profileId ? 'BB' : null,
                ].filter(Boolean);

                return (
                  <button
                    key={opp.profileId}
                    type="button"
                    onClick={() => setInspectPlayer(opp)}
                    data-flight-anchor={`player-${opp.profileId}`}
                    data-chip-drop-target="true"
                    data-chip-drop-kind="player"
                    data-chip-drop-id={opp.profileId}
                    data-chip-drop-label={opp.name}
                    className={`min-w-[112px] max-w-[144px] shrink-0 rounded-xl border p-2 text-left transition-colors cursor-pointer ${
                      isTargeted
                        ? isHoveredValid
                          ? 'border-emerald-400 bg-emerald-950/50'
                          : 'border-red-400 bg-red-950/45'
                        : isTurn
                        ? 'border-[#E6C665] bg-[#D4AF37]/12'
                        : opp.status === 'folded'
                        ? 'border-[var(--border-subtle)] bg-[var(--bg-surface)] opacity-60'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            pres?.connected !== false ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                        />
                        <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {opp.name}
                        </span>
                      </span>
                      {markers.length > 0 && (
                        <span className="font-mono-tabular text-[10px] font-bold text-[#D4AF37] shrink-0">
                          {markers.join('/')}
                        </span>
                      )}
                    </div>
                    <p className="font-mono-tabular text-xs font-bold text-[var(--text-primary)] mt-1">
                      {formatChips(opp.balance)}
                    </p>
                    <p className="text-[10px] font-mono-tabular text-[var(--text-muted)] truncate">
                      {opp.status === 'folded'
                        ? 'Folded'
                        : opp.status === 'all-in'
                        ? 'All-In'
                        : opp.status === 'sitting-out'
                        ? 'Out'
                        : opp.currentRoundBet > 0
                        ? `Bet ${formatChips(opp.currentRoundBet)}`
                        : 'Ready'}
                    </p>
                  </button>
                );
              })}
            </div>
          )}

          {/* Emerald Felt Center Pot + Interactive Betting Area */}
          <div className="rounded-2xl mahogany-rail p-1.5 shadow-xl">
            <div className="rounded-xl poker-felt-surface border border-[#D4AF37]/35 px-2.5 py-2.5">
              {renderCenterFelt()}
            </div>
          </div>
        </div>

        {/* Bottom / Right Column: MY Ergonomic Betting Dock */}
        <MobileBettingDock
          player={myPlayer}
          game={game}
          settings={settings}
          isTurn={isMyTurn}
          isDealer={game.dealerSeatIndex === myPlayer.seatIndex}
          isSB={smallBlindPlayer?.profileId === myPlayer.profileId}
          isBB={bigBlindPlayer?.profileId === myPlayer.profileId}
          validLimits={isMyTurn && !isPaused ? validLimits : null}
          stagedItems={isMyTurn && !isPaused ? stagedItems : []}
          stagedTotal={isMyTurn && !isPaused ? stagedTotal : 0}
          stagedValidation={stagedValidation}
          totalPot={totalPot}
          compact={isShortLandscape || viewport.height < 760}
          disabled={isPaused}
          disabledReason={isPaused ? 'Table paused by host' : undefined}
          isYou
          isHostBadge={isHost}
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
      </div>

      {/* Inspect Opponent Sheet */}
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
                <span className="text-[var(--text-muted)] block">Hand Contribution</span>
                <strong className="font-mono-tabular text-base text-[var(--text-primary)]">
                  {formatChips(inspectPlayer.totalHandContribution)}
                </strong>
              </div>
            </div>

            {isHost &&
              game.phase === 'setup-hand' &&
              inspectPlayer.status === 'active' &&
              inspectPlayer.balance > 0 && (
                <div className="flex flex-wrap gap-2">
                  {game.bettingConfig.smallBlind > 0 && !inspectPlayer.postedBlind && (
                    <button
                      type="button"
                      onClick={() => {
                        onManualForcedPost(inspectPlayer.profileId, 'small-blind');
                        setInspectPlayer(null);
                      }}
                      className="min-h-[42px] rounded-xl border border-[#D4AF37]/45 bg-[#D4AF37]/15 px-3.5 text-xs font-semibold text-[#E6C665] cursor-pointer"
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
                      className="min-h-[42px] rounded-xl border border-[#D4AF37]/45 bg-[#D4AF37]/15 px-3.5 text-xs font-semibold text-[#E6C665] cursor-pointer"
                    >
                      Post BB ({formatChips(game.bettingConfig.bigBlind)})
                    </button>
                  )}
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
              {isHost ? 'Manage Seats, Rebuys & Bank' : 'View Seated Players'}
            </button>
          </div>
        )}
      </MobileBottomSheet>

      {/* More Online Room Controls Sheet */}
      <MobileBottomSheet
        open={moreSheetOpen}
        onClose={() => setMoreSheetOpen(false)}
        title="Online Room Controls"
        subtitle={`${room.roomName} · Bank ${formatChips(game.bankBalance)}`}
      >
        <div className="space-y-2">
          <button
            type="button"
            disabled={isPaused}
            onClick={() => {
              setMoreSheetOpen(false);
              onOpenMakeChange();
            }}
            className="w-full min-h-[48px] flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-left text-sm font-medium text-[var(--text-primary)] disabled:opacity-45 cursor-pointer"
          >
            <ArrowLeftRight className="w-4 h-4 text-[#D4AF37]" />
            <span>Make Change with Bank</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMoreSheetOpen(false);
              onOpenManageSeats();
            }}
            className="w-full min-h-[48px] flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-left text-sm font-medium text-[var(--text-primary)] cursor-pointer"
          >
            <Users className="w-4 h-4 text-[#D4AF37]" />
            <span>{isHost ? 'Manage Seats, Rebuys & Bank' : 'View Seated Players'}</span>
          </button>

          {isHost && room.inviteToken && !room.inviteRevoked && (
            <button
              type="button"
              onClick={() => {
                setMoreSheetOpen(false);
                onCopyInvite();
              }}
              className="w-full min-h-[48px] flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-left text-sm font-medium text-[var(--text-primary)] cursor-pointer"
            >
              <Copy className="w-4 h-4 text-[#D4AF37]" />
              <span>Copy Invite Link{room.roomCode ? ` (Code ${room.roomCode})` : ''}</span>
            </button>
          )}

          {isHost && (
            <>
              <button
                type="button"
                onClick={() => {
                  setMoreSheetOpen(false);
                  setEditingBoardNote(!editingBoardNote);
                }}
                className="w-full min-h-[48px] flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-left text-sm font-medium text-[var(--text-primary)] cursor-pointer"
              >
                <Edit3 className="w-4 h-4 text-[#D4AF37]" />
                <span>{editingBoardNote ? 'Hide Board Note' : 'Update Board Note'}</span>
              </button>

              <button
                type="button"
                disabled={actionBusy}
                onClick={() => {
                  setMoreSheetOpen(false);
                  void onDispatchAction(
                    isPaused
                      ? { kind: 'host-resume' }
                      : { kind: 'host-pause', reason: 'Host paused the table briefly' }
                  );
                }}
                className="w-full min-h-[48px] flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-left text-sm font-medium text-[var(--text-primary)] cursor-pointer"
              >
                {isPaused ? (
                  <PlayCircle className="w-4 h-4 text-emerald-400" />
                ) : (
                  <PauseCircle className="w-4 h-4 text-[#D4AF37]" />
                )}
                <span>{isPaused ? 'Resume Table' : 'Pause Table'}</span>
              </button>
            </>
          )}

          {!isHost && (
            <button
              type="button"
              onClick={() => {
                setMoreSheetOpen(false);
                onOpenRecoveryModal();
              }}
              className="w-full min-h-[48px] flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-left text-sm font-medium text-[var(--text-primary)] cursor-pointer"
            >
              <KeyRound className="w-4 h-4 text-[#D4AF37]" />
              <span>Claim Host Recovery</span>
            </button>
          )}

          {isHost ? (
            <button
              type="button"
              data-testid="online-end-session-btn"
              onClick={() => {
                setMoreSheetOpen(false);
                onRequestEndRoom();
              }}
              className="w-full min-h-[48px] flex items-center gap-3 rounded-xl border border-red-500/35 bg-red-500/10 px-4 text-left text-sm font-semibold text-red-400 cursor-pointer"
            >
              <Flag className="w-4 h-4" />
              <span>End Online Session</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMoreSheetOpen(false);
                onLeaveToDashboard();
              }}
              className="w-full min-h-[48px] flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-left text-sm font-medium text-[var(--text-secondary)] cursor-pointer"
            >
              <span>Return to Dashboard</span>
            </button>
          )}
        </div>
      </MobileBottomSheet>
    </div>
  );
};
