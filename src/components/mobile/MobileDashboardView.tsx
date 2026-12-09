import React, { useState } from 'react';
import {
  ArrowRight,
  ChevronRight,
  Clock,
  Coins,
  Flag,
  Globe,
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
  onRequestEndSession,
  autoClosedNotice,
  onDismissAutoClosedNotice,
}) => {
  const [heroArtFailed, setHeroArtFailed] = useState(false);
  const isCelestial = settings.theme === 'celestial';

  const latestGame = history[0] ?? null;
  const recentHistory = history.slice(0, 4);
  const totalHandsRecorded = history.reduce((sum, g) => sum + g.handsPlayed, 0);
  const activePotTotal = activeGame
    ? activeGame.players.reduce((s, p) => s + p.totalHandContribution, 0)
    : 0;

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
            className="luxury-gold-btn w-full min-h-[40px] rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer"
          >
            View Session Summary
          </button>
        </div>
      )}

      {/* Hero Companion Card */}
      <section
        className={`relative overflow-hidden rounded-3xl border poker-felt-surface p-4.5 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.85)] space-y-4 ${
          isCelestial ? 'celestial-prism-border border-slate-200/25' : 'border-[#D4AF37]/30'
        }`}
      >
        {isCelestial ? (
          <>
            <svg
              aria-hidden="true"
              viewBox="0 0 420 260"
              preserveAspectRatio="xMidYMid slice"
              className="pointer-events-none select-none absolute inset-0 w-full h-full opacity-55"
            >
              <defs>
                <linearGradient id="celestialMobPrism" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
                  <stop offset="45%" stopColor="#BAE6FD" stopOpacity="0.5" />
                  <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0.85" />
                  <stop offset="75%" stopColor="#DDD6FE" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                </linearGradient>
              </defs>
              <ellipse
                cx="310"
                cy="92"
                rx="165"
                ry="76"
                transform="rotate(-18 310 92)"
                fill="none"
                stroke="url(#celestialMobPrism)"
                strokeWidth="1.1"
              />
              <circle
                cx="310"
                cy="92"
                r="92"
                fill="none"
                stroke="rgba(226,232,240,0.2)"
                strokeWidth="0.8"
                strokeDasharray="3 5"
              />
            </svg>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#040509]/70 via-[#080C16]/62 to-[#040509]/92"
            />
          </>
        ) : (
          <>
            {!heroArtFailed && (
              <img
                src="/assets/aistudio/image_ed6879a6.png"
                alt="Crowned sovereign crest"
                referrerPolicy="no-referrer"
                onError={() => setHeroArtFailed(true)}
                aria-hidden="true"
                className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover object-center opacity-28 mix-blend-screen"
              />
            )}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#04140B]/75 via-[#071D12]/65 to-[#04140B]/92"
            />
          </>
        )}

        <div className="relative z-10 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold tracking-[0.24em] uppercase text-[var(--gold-bright)]">
              YOUR GAME. YOUR TABLE.
            </p>
            <h1 className="font-display text-[26px] leading-tight font-bold tracking-[0.07em] text-[#F7F4EC] mt-1 drop-shadow-[0_2px_10px_rgba(0,0,0,0.55)]">
              {activeGame ? 'Table in Session' : 'CHIPORA'}
            </h1>
          </div>

          <div className="flex items-center -space-x-2.5 shrink-0 pt-0.5 drop-shadow-[0_8px_14px_rgba(0,0,0,0.7)]">
            {settings.defaultDenominations.slice(0, 3).map((chip) => (
              <PokerChip
                key={chip.id}
                value={chip.value}
                color={chip.color}
                accentColor={chip.accentColor}
                appearance={settings.chipAppearance}
                size={36}
                thickness={3}
              />
            ))}
          </div>
        </div>

        <p className="relative z-10 text-xs leading-relaxed text-[#E8E5DC]/88">
          {activeGame
            ? `Hand #${activeGame.handNumber} · ${activeGame.players.length} seated · Blinds ${formatChips(activeGame.bettingConfig.smallBlind)}/${formatChips(activeGame.bettingConfig.bigBlind)} · Pot ${formatChips(activePotTotal)}`
            : 'Deal real cards at your table while CHIPORA tracks stacks, blinds, side pots, and multiplayer chip synchronization.'}
        </p>

        {/* Primary Play Actions */}
        <div className="relative z-10 space-y-2.5">
          {activeGame ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => onNavigate('table')}
                className="luxury-gold-btn w-full min-h-[48px] flex items-center justify-between rounded-2xl px-4 py-3 text-sm font-bold cursor-pointer"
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
                  className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-[#F5F2EB]/20 bg-black/45 backdrop-blur-sm px-3 py-2 text-xs font-medium text-[#F5F2EB] cursor-pointer"
                >
                  <Coins className="w-4 h-4 text-[var(--gold-accent)]" />
                  <span>Chip Bank</span>
                </button>
                {onRequestEndSession && (
                  <button
                    type="button"
                    onClick={onRequestEndSession}
                    className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-red-400/35 bg-red-950/45 backdrop-blur-sm px-3 py-2 text-xs font-medium text-red-200 cursor-pointer"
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
              className="luxury-gold-btn w-full min-h-[48px] flex items-center justify-between rounded-2xl px-4 py-3 text-sm font-bold cursor-pointer"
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
            className="luxury-obsidian-btn w-full min-h-[48px] flex items-center justify-between rounded-2xl px-4 py-3 text-sm font-semibold cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <Globe
                className={`w-5 h-5 shrink-0 ${isCelestial ? 'text-sky-200' : 'text-emerald-400'}`}
              />
              <span className="truncate">
                {onlineRoom
                  ? onlineRoom.status === 'lobby'
                    ? `Online Lobby (${onlineRoom.presences.length})`
                    : `Continue: ${onlineRoom.roomName}`
                  : 'Online Table (Remote)'}
              </span>
            </span>
            <ChevronRight
              className={`w-4 h-4 shrink-0 ${isCelestial ? 'text-sky-200' : 'text-emerald-400'}`}
            />
          </button>
        </div>
      </section>

      {/* Quick Utilities: Players & Settings */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onNavigate('players')}
          className="luxury-card min-h-[56px] rounded-2xl px-3.5 py-3 flex items-center justify-between text-left active:scale-[0.99] transition-transform cursor-pointer"
        >
          <div className="min-w-0">
            <span className="block text-xs text-[var(--text-muted)]">Saved Roster</span>
            <span className="font-mono-tabular text-lg font-bold text-[var(--text-primary)]">
              {players.length} Players
            </span>
          </div>
          <Users className="w-5 h-5 text-[var(--gold-accent)] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className="luxury-card min-h-[56px] rounded-2xl px-3.5 py-3 flex items-center justify-between text-left active:scale-[0.99] transition-transform cursor-pointer"
        >
          <div className="min-w-0">
            <span className="block text-xs text-[var(--text-muted)]">Preferences</span>
            <span className="block text-sm font-bold text-[var(--text-primary)] truncate">
              Settings &amp; Backup
            </span>
          </div>
          <Settings className="w-5 h-5 text-[var(--gold-accent)] shrink-0" />
        </button>
      </div>

      {/* Compact 2x2 Metrics */}
      <section className="grid grid-cols-2 gap-2.5">
        <div className="luxury-card rounded-2xl p-3.5">
          <span className="text-[11px] text-[var(--text-muted)] block">Sessions Played</span>
          <span className="font-mono-tabular text-xl font-bold text-[var(--text-primary)] mt-1 block">
            {history.length}
          </span>
          <span className="font-mono-tabular text-[11px] text-[var(--text-secondary)]">
            {totalHandsRecorded} total hands
          </span>
        </div>

        <div className="luxury-card rounded-2xl p-3.5">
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
        <section className="luxury-card rounded-2xl p-4 space-y-3">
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
      <section className="luxury-card rounded-2xl p-4 space-y-3">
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
