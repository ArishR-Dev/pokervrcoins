import React, { useState } from 'react';
import {
  ArrowRight,
  ChevronRight,
  Clock,
  Coins,
  Flag,
  Globe,
  Hash,
  History,
  PlayCircle,
  Settings,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { getClosureReasonLabel } from '../../engine/sessionEngine';
import {
  ActiveGame,
  AppSection,
  AppSettings,
  CompletedGameSummary,
  OnlineRoomPublicView,
  PlayerProfile,
} from '../../types/poker';
import { formatChips, formatDateTime, formatShortDate, formatSignedChips } from '../../utils/format';
import { AutoClosedSessionNotice } from '../dashboard/DashboardView';
import { PokerChip } from '../ui/PokerChip';

interface MobileDashboardViewProps {
  activeGame: ActiveGame | null;
  onlineRoom?: OnlineRoomPublicView | null;
  players: PlayerProfile[];
  history: CompletedGameSummary[];
  settings: AppSettings;
  onNavigate: (section: AppSection) => void;
  onSelectHistoryGame: (gameId: string) => void;
  onQuickJoinCode?: (code: string) => void;
  onRequestEndSession?: () => void;
  autoClosedNotice?: AutoClosedSessionNotice | null;
  onDismissAutoClosedNotice?: () => void;
}

export const MobileDashboardView: React.FC<MobileDashboardViewProps> = ({
  activeGame,
  onlineRoom,
  players,
  history,
  settings,
  onNavigate,
  onSelectHistoryGame,
  onQuickJoinCode,
  onRequestEndSession,
  autoClosedNotice,
  onDismissAutoClosedNotice,
}) => {
  const [quickCode, setQuickCode] = useState('');

  const latestGame = history[0] ?? null;
  const recentHistory = history.slice(0, 4);
  const totalHandsRecorded = history.reduce((sum, g) => sum + g.handsPlayed, 0);
  const activePotTotal = activeGame
    ? activeGame.players.reduce((s, p) => s + p.totalHandContribution, 0)
    : 0;

  const handleQuickCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);
    if (!cleaned) return;
    if (onQuickJoinCode) {
      onQuickJoinCode(cleaned);
    } else {
      onNavigate('online-lobby');
    }
  };

  return (
    <div className="space-y-4">
      {autoClosedNotice && (
        <div
          role="status"
          data-testid="auto-closed-banner"
          className="rounded-2xl border border-amber-500/45 bg-amber-500/12 p-3.5 space-y-2.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Session Auto-Closed (2h Inactivity)
                </p>
                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                  Ended {formatDateTime(autoClosedNotice.endedAt)} · {autoClosedNotice.handsPlayed}{' '}
                  hands saved.
                </p>
              </div>
            </div>
            {onDismissAutoClosedNotice && (
              <button
                type="button"
                onClick={onDismissAutoClosedNotice}
                aria-label="Dismiss notice"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[var(--text-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => onSelectHistoryGame(autoClosedNotice.gameId)}
            className="w-full min-h-[40px] rounded-xl bg-[#D4AF37] px-3 py-2 text-xs font-semibold text-[#0B0D0E] cursor-pointer"
          >
            View Session Summary
          </button>
        </div>
      )}

      {/* Hero Companion Card */}
      <section className="rounded-3xl border border-[#D4AF37]/30 poker-felt-surface p-4 shadow-xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold tracking-[0.22em] uppercase text-[#E6C665]">
              YOUR GAME. YOUR TABLE.
            </p>
            <h1 className="font-display text-2xl font-bold tracking-[0.06em] text-[#F5F2EB] mt-1">
              {activeGame ? 'Table in Session' : 'CHIPORA'}
            </h1>
          </div>

          <div className="flex items-center -space-x-2.5 shrink-0 pt-0.5">
            {settings.defaultDenominations.slice(0, 3).map((chip) => (
              <PokerChip
                key={chip.id}
                value={chip.value}
                color={chip.color}
                accentColor={chip.accentColor}
                appearance={settings.chipAppearance}
                size={34}
                thickness={3}
              />
            ))}
          </div>
        </div>

        <p className="text-xs leading-relaxed text-[#E2DFD7]/85">
          {activeGame
            ? `Hand #${activeGame.handNumber} · ${activeGame.players.length} seated · Blinds ${formatChips(activeGame.bettingConfig.smallBlind)}/${formatChips(activeGame.bettingConfig.bigBlind)} · Pot ${formatChips(activePotTotal)}`
            : 'Deal real cards at your table while CHIPORA tracks stacks, blinds, side pots, and multiplayer chip synchronization.'}
        </p>

        {/* Primary Play Actions */}
        <div className="space-y-2.5">
          {activeGame ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => onNavigate('table')}
                className="w-full min-h-[48px] flex items-center justify-between rounded-2xl bg-[#D4AF37] px-4 py-3 text-sm font-bold text-[#0B0D0E] active:scale-[0.98] transition-transform cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <PlayCircle className="w-5 h-5" />
                  <span>Resume Local Table</span>
                </span>
                <span className="font-mono-tabular text-xs">Hand #{activeGame.handNumber}</span>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('bank')}
                  className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-[#F5F2EB]/20 bg-black/30 px-3 py-2 text-xs font-medium text-[#F5F2EB] cursor-pointer"
                >
                  <Coins className="w-4 h-4 text-[#D4AF37]" />
                  <span>Chip Bank</span>
                </button>
                {onRequestEndSession && (
                  <button
                    type="button"
                    onClick={onRequestEndSession}
                    className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-red-400/35 bg-red-950/35 px-3 py-2 text-xs font-medium text-red-200 cursor-pointer"
                  >
                    <Flag className="w-4 h-4 text-red-400" />
                    <span>End Session</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('start-game')}
              className="w-full min-h-[48px] flex items-center justify-between rounded-2xl bg-[#D4AF37] px-4 py-3 text-sm font-bold text-[#0B0D0E] active:scale-[0.98] transition-transform cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <PlayCircle className="w-5 h-5" />
                <span>Start Local Table</span>
              </span>
              <span className="text-xs font-semibold opacity-80">2–8 Players</span>
            </button>
          )}

          <button
            type="button"
            data-testid="dashboard-online-table-btn"
            onClick={() =>
              onNavigate(
                onlineRoom && (onlineRoom.status === 'playing' || onlineRoom.status === 'paused')
                  ? 'online-table'
                  : 'online-lobby'
              )
            }
            className="w-full min-h-[48px] flex items-center justify-between rounded-2xl border border-emerald-400/40 bg-emerald-950/50 px-4 py-3 text-sm font-semibold text-emerald-100 active:scale-[0.98] transition-transform cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <Globe className="w-5 h-5 text-emerald-400 shrink-0" />
              <span className="truncate">
                {onlineRoom
                  ? onlineRoom.status === 'lobby'
                    ? `Online Lobby (${onlineRoom.presences.length})`
                    : `Continue: ${onlineRoom.roomName}`
                  : 'Online Table (Remote)'}
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-emerald-400 shrink-0" />
          </button>
        </div>
      </section>

      {/* Quick Join Room by 6-Character Code */}
      {!onlineRoom && (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-[var(--text-primary)] flex items-center gap-1.5">
              <Hash className="w-4 h-4 text-[#D4AF37]" />
              <span>Join Online Room Code</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('online-lobby')}
              className="text-xs font-medium text-[var(--gold-accent)] cursor-pointer"
            >
              Create Room →
            </button>
          </div>
          <form onSubmit={handleQuickCodeSubmit} className="flex items-center gap-2">
            <input
              type="text"
              inputMode="text"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              maxLength={6}
              value={quickCode}
              onChange={(e) =>
                setQuickCode(
                  e.target.value
                    .replace(/[^A-Za-z0-9]/g, '')
                    .toUpperCase()
                    .slice(0, 6)
                )
              }
              placeholder="AB7K92"
              className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 font-mono-tabular text-sm font-bold tracking-[0.22em] uppercase text-[var(--text-primary)] placeholder:tracking-[0.15em] placeholder:text-[var(--text-muted)]/60 focus:outline-none focus:border-[#D4AF37]"
            />
            <button
              type="submit"
              disabled={quickCode.length < 6}
              className="min-h-[44px] rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-4 py-2 text-xs font-bold text-[#D4AF37] disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Verify Code
            </button>
          </form>
        </section>
      )}

      {/* Quick Utilities: Players & Settings */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onNavigate('players')}
          className="min-h-[56px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-3 flex items-center justify-between text-left cursor-pointer"
        >
          <div className="min-w-0">
            <span className="block text-xs text-[var(--text-muted)]">Saved Roster</span>
            <span className="font-mono-tabular text-lg font-bold text-[var(--text-primary)]">
              {players.length} Players
            </span>
          </div>
          <Users className="w-5 h-5 text-[#D4AF37] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className="min-h-[56px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-3 flex items-center justify-between text-left cursor-pointer"
        >
          <div className="min-w-0">
            <span className="block text-xs text-[var(--text-muted)]">Preferences</span>
            <span className="block text-sm font-bold text-[var(--text-primary)] truncate">
              Settings &amp; Backup
            </span>
          </div>
          <Settings className="w-5 h-5 text-[#D4AF37] shrink-0" />
        </button>
      </div>

      {/* Compact 2x2 Metrics */}
      <section className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
          <span className="text-[11px] text-[var(--text-muted)] block">Sessions Played</span>
          <span className="font-mono-tabular text-xl font-bold text-[var(--text-primary)] mt-1 block">
            {history.length}
          </span>
          <span className="font-mono-tabular text-[11px] text-[var(--text-secondary)]">
            {totalHandsRecorded} total hands
          </span>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
          <span className="text-[11px] text-[var(--text-muted)] block">Latest Winner</span>
          <span className="text-base font-bold text-[var(--text-primary)] mt-1 block truncate">
            {latestGame ? latestGame.topWinnerNames.join(', ') : '—'}
          </span>
          <span className="font-mono-tabular text-[11px] text-emerald-500">
            {latestGame ? `${formatChips(latestGame.totalPotsAwarded)} pot vol.` : 'No games yet'}
          </span>
        </div>
      </section>

      {/* Previous Game Standings Preview */}
      {latestGame && (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">
              Last Session Standings
            </h2>
            <button
              type="button"
              onClick={() => onSelectHistoryGame(latestGame.id)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--gold-accent)] cursor-pointer"
            >
              <span>Full report</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-xs text-[var(--text-muted)] font-mono-tabular">
            {formatShortDate(latestGame.endedAt)} · {getClosureReasonLabel(latestGame.closureReason)}{' '}
            · {latestGame.handsPlayed} hands
          </p>
          <div className="divide-y divide-[var(--border-subtle)]">
            {[...latestGame.players]
              .sort((a, b) => b.netProfit - a.netProfit)
              .slice(0, 4)
              .map((p) => (
                <div
                  key={p.profileId}
                  className="py-2 flex items-center justify-between text-xs gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: p.avatarColor }}
                    />
                    <span className="font-medium text-[var(--text-primary)] truncate">
                      {p.name}
                    </span>
                  </div>
                  <span
                    className={`font-mono-tabular font-semibold shrink-0 ${
                      p.netProfit > 0
                        ? 'text-emerald-500'
                        : p.netProfit < 0
                        ? 'text-red-400'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {formatSignedChips(p.netProfit)}
                  </span>
                </div>
              ))}
          </div>
        </section>
      )}

      {/* Recent Game History List */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">
            Recent Sessions
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--gold-accent)] cursor-pointer"
          >
            <span>All ({history.length})</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentHistory.length > 0 ? (
          <div className="divide-y divide-[var(--border-subtle)]">
            {recentHistory.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectHistoryGame(item.id)}
                className="w-full min-h-[56px] py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                    {item.isOnline && item.roomName
                      ? item.roomName
                      : item.topWinnerNames.join(', ')}
                  </p>
                  <p className="text-xs text-[var(--text-muted)] font-mono-tabular truncate">
                    {formatShortDate(item.endedAt)} · {item.isOnline ? 'Online' : 'Local'} ·{' '}
                    {item.handsPlayed} hands · {item.players.length} players
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="font-mono-tabular text-xs font-bold text-[var(--gold-accent)]">
                    {formatChips(item.totalPotsAwarded)}
                  </span>
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="py-6 text-center space-y-2">
            <History className="w-7 h-7 mx-auto text-[var(--text-muted)] opacity-60" />
            <p className="text-xs text-[var(--text-secondary)]">
              Completed sessions appear here automatically.
            </p>
          </div>
        )}
      </section>
    </div>
  );
};
