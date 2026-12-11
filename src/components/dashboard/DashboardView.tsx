import React, { useState } from 'react';
import { ArrowRight, Clock, Coins, Flag, Globe, History, PlayCircle, Trophy, Users, X } from 'lucide-react';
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
import { PokerChip } from '../ui/PokerChip';

export interface AutoClosedSessionNotice {
  gameId: string;
  endedAt: number;
  handsPlayed: number;
  unfinishedHandRefunded: boolean;
  refundedTotal: number;
}

interface DashboardViewProps {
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

export const DashboardView: React.FC<DashboardViewProps> = ({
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
  const latestGame = history[0] ?? null;
  const totalHandsRecorded = history.reduce((sum, g) => sum + g.handsPlayed, 0);
  const recentHistory = history.slice(0, 5);

  const [heroArtFailed, setHeroArtFailed] = useState(false);
  const isCelestial = settings.theme === 'celestial';

  const activePotTotal = activeGame
    ? activeGame.players.reduce((s, p) => s + p.totalHandContribution, 0)
    : 0;

  return (
    <div className="space-y-8">
      {autoClosedNotice && (
        <div
          role="status"
          data-testid="auto-closed-banner"
          className="rounded-xl border border-amber-500/45 bg-amber-500/12 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <Clock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Session Auto-Closed Due to 2 Hours of Inactivity
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Ended {formatDateTime(autoClosedNotice.endedAt)} · {autoClosedNotice.handsPlayed}{' '}
                completed {autoClosedNotice.handsPlayed === 1 ? 'hand' : 'hands'} saved.{' '}
                {autoClosedNotice.unfinishedHandRefunded
                  ? `Safely returned ${formatChips(
                      autoClosedNotice.refundedTotal
                    )} unfinished pot chips to players.`
                  : 'All final player balances, chip inventories, and ledger records were preserved.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onSelectHistoryGame(autoClosedNotice.gameId)}
              className="luxury-gold-btn rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              View Summary
            </button>
            {onDismissAutoClosedNotice && (
              <button
                type="button"
                onClick={onDismissAutoClosedNotice}
                aria-label="Dismiss notice"
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Hero / Welcome Banner */}
      <section
        className={`relative overflow-hidden rounded-2xl border p-6 sm:p-10 shadow-[0_24px_64px_-24px_rgba(0,0,0,0.85)] ${
          isCelestial
            ? 'celestial-prism-border border-slate-200/25 poker-felt-surface'
            : 'border-[#D4AF37]/30 poker-felt-surface'
        }`}
      >
        {isCelestial ? (
          <>
            {/* Pure CSS/SVG Celestial Prismatic Halo & Orbital Horizon */}
            <svg
              aria-hidden="true"
              viewBox="0 0 900 360"
              preserveAspectRatio="xMidYMid slice"
              className="pointer-events-none select-none absolute inset-0 w-full h-full opacity-55"
            >
              <defs>
                <linearGradient id="celestialHeroPrism" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
                  <stop offset="30%" stopColor="#BAE6FD" stopOpacity="0.45" />
                  <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.85" />
                  <stop offset="70%" stopColor="#DDD6FE" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                </linearGradient>
                <radialGradient id="celestialHeroCore" cx="72%" cy="42%" r="48%">
                  <stop offset="0%" stopColor="#F8FAFC" stopOpacity="0.22" />
                  <stop offset="40%" stopColor="#BAE6FD" stopOpacity="0.09" />
                  <stop offset="100%" stopColor="#05070B" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect width="900" height="360" fill="url(#celestialHeroCore)" />
              <ellipse
                cx="660"
                cy="165"
                rx="240"
                ry="110"
                transform="rotate(-14 660 165)"
                fill="none"
                stroke="url(#celestialHeroPrism)"
                strokeWidth="1.2"
              />
              <circle
                cx="660"
                cy="165"
                r="142"
                fill="none"
                stroke="rgba(226,232,240,0.18)"
                strokeWidth="0.9"
                strokeDasharray="4 6"
              />
            </svg>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#040509]/92 via-[#090D16]/72 to-[#040509]/35"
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
                className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover object-center opacity-30 mix-blend-screen"
              />
            )}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#04140B]/92 via-[#071D12]/72 to-[#04140B]/48"
            />
          </>
        )}
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-4">
            <p className="text-[11px] font-semibold tracking-[0.28em] uppercase text-[var(--gold-bright)]">
              YOUR GAME. YOUR TABLE.
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-[0.09em] text-[#F7F4EC] text-balance drop-shadow-[0_2px_12px_rgba(0,0,0,0.55)]">
              {activeGame ? 'Table in Session' : 'CHIPORA'}
            </h1>
            <p className="max-w-2xl text-sm sm:text-base leading-relaxed text-[#E8E5DC]/88">
              {activeGame
                ? `Hand #${activeGame.handNumber} · ${activeGame.players.length} seated players · ${activeGame.bettingConfig.format.replace('-', ' ')} (${formatChips(activeGame.bettingConfig.smallBlind)}/${formatChips(activeGame.bettingConfig.bigBlind)}) · Active pot ${formatChips(activePotTotal)} chips.`
                : 'Deal real physical cards at your table while CHIPORA handles chip stacks, blind structures, side-pot math, payouts, and local or remote multiplayer sessions.'}
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              {activeGame ? (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigate('table')}
                    className="luxury-gold-btn inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <PlayCircle className="w-4 h-4" />
                    <span>Continue Game</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('bank')}
                    className="inline-flex items-center gap-2 rounded-xl border border-[#F5F2EB]/20 bg-black/45 backdrop-blur-sm px-5 py-3 text-sm font-medium text-[#F5F2EB] hover:bg-black/60 hover:border-[var(--gold-accent)]/45 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Coins className="w-4 h-4 text-[var(--gold-accent)]" />
                    <span>Open Chip Bank</span>
                  </button>
                  {onRequestEndSession && (
                    <button
                      type="button"
                      onClick={onRequestEndSession}
                      className="inline-flex items-center gap-2 rounded-xl border border-red-400/35 bg-red-950/40 backdrop-blur-sm px-5 py-3 text-sm font-medium text-red-200 hover:bg-red-900/50 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Flag className="w-4 h-4 text-red-400" />
                      <span>End Session</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigate('start-game')}
                    className="luxury-gold-btn inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <PlayCircle className="w-4 h-4" />
                    <span>Start New Game</span>
                  </button>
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
                    className="luxury-obsidian-btn inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Globe
                      className={`w-4 h-4 ${isCelestial ? 'text-sky-200' : 'text-emerald-400'}`}
                    />
                    <span>
                      {onlineRoom
                        ? onlineRoom.status === 'lobby'
                          ? `Online Lobby (${onlineRoom.presences.length})`
                          : `Continue Online (${onlineRoom.roomName})`
                        : 'Online Table (Remote)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('players')}
                    className="inline-flex items-center gap-2 rounded-xl border border-[#F5F2EB]/20 bg-black/45 backdrop-blur-sm px-5 py-3 text-sm font-medium text-[#F5F2EB] hover:bg-black/60 hover:border-[var(--gold-accent)]/45 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Users className="w-4 h-4 text-[var(--gold-accent)]" />
                    <span>Manage Players ({players.length})</span>
                  </button>
                </>
              )}
              {activeGame && (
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
                  className="luxury-obsidian-btn inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Globe
                    className={`w-4 h-4 ${isCelestial ? 'text-sky-200' : 'text-emerald-400'}`}
                  />
                  <span>{onlineRoom ? `Online: ${onlineRoom.roomName}` : 'Online Table'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Authentic Chip Showcase */}
          <div className="lg:col-span-4 flex items-center justify-center lg:justify-end">
            <div className="flex items-center -space-x-4 py-2 drop-shadow-[0_14px_24px_rgba(0,0,0,0.75)]">
              {settings.defaultDenominations.slice(0, 5).map((chip, i) => (
                <div
                  key={chip.id}
                  style={{ transform: `translateY(${i % 2 === 0 ? -5 : 6}px)` }}
                >
                  <PokerChip
                    value={chip.value}
                    color={chip.color}
                    accentColor={chip.accentColor}
                    appearance={settings.chipAppearance}
                    size={64}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Primary KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="luxury-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">Saved Players</p>
          <div className="mt-2.5 flex items-baseline justify-between">
            <span className="font-mono-tabular text-2xl font-bold text-[var(--text-primary)]">
              {players.length}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('players')}
              className="text-xs font-medium text-[var(--gold-accent)] hover:underline cursor-pointer"
            >
              View roster
            </button>
          </div>
        </div>

        <div className="luxury-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">Total Sessions Played</p>
          <div className="mt-2.5 flex items-baseline justify-between">
            <span className="font-mono-tabular text-2xl font-bold text-[var(--text-primary)]">
              {history.length}
            </span>
            <span className="text-xs text-[var(--text-secondary)] font-mono-tabular">
              {totalHandsRecorded} hands
            </span>
          </div>
        </div>

        <div className="luxury-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">Active Session</p>
          <div className="mt-2.5 flex items-baseline justify-between">
            <span className="font-mono-tabular text-2xl font-bold text-[var(--text-primary)]">
              {activeGame ? `Hand #${activeGame.handNumber}` : 'None'}
            </span>
            <span className="text-xs text-[var(--text-secondary)]">
              {activeGame ? `${activeGame.players.length} players` : 'Ready to deal'}
            </span>
          </div>
        </div>

        <div className="luxury-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">Last Session Winner</p>
          <div className="mt-2.5 flex items-baseline justify-between gap-2">
            <span className="text-lg font-bold text-[var(--text-primary)] truncate">
              {latestGame ? latestGame.topWinnerNames.join(', ') : '—'}
            </span>
            {latestGame && (
              <span className="font-mono-tabular text-xs font-semibold text-emerald-500 shrink-0">
                {formatChips(latestGame.totalPotsAwarded)} pot vol.
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Previous Game Summary & Recent History */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 luxury-card rounded-2xl p-6">
          <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Previous Game Summary
            </h2>
            {latestGame && (
              <button
                type="button"
                onClick={() => onSelectHistoryGame(latestGame.id)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--gold-accent)] hover:underline cursor-pointer"
              >
                <span>Full report</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {latestGame ? (
            <div className="mt-4 space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span
                  className={`font-semibold ${
                    latestGame.closureReason === 'inactivity-2h'
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {getClosureReasonLabel(latestGame.closureReason)}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatShortDate(latestGame.endedAt)}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{latestGame.bettingFormat.replace('-', ' ')}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{latestGame.handsPlayed} hands</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">
                  Blinds {formatChips(latestGame.smallBlind)}/{formatChips(latestGame.bigBlind)}
                </span>
              </div>

              <div className="divide-y divide-[var(--border-subtle)]">
                {[...latestGame.players]
                  .sort((a, b) => b.netProfit - a.netProfit)
                  .map((p) => (
                    <div
                      key={p.profileId}
                      className="py-2.5 flex items-center justify-between text-sm"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: p.avatarColor }}
                        />
                        <span className="font-medium text-[var(--text-primary)] truncate">
                          {p.name}
                        </span>
                        <span className="text-xs text-[var(--text-muted)] font-mono-tabular">
                          {p.handsWon}W
                        </span>
                      </div>
                      <div className="text-right font-mono-tabular">
                        <span
                          className={`text-sm font-semibold ${
                            p.netProfit > 0
                              ? 'text-emerald-500'
                              : p.netProfit < 0
                              ? 'text-red-400'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {formatSignedChips(p.netProfit)}
                        </span>
                        <span className="ml-2 text-xs text-[var(--text-muted)]">
                          ({formatChips(p.finalBalance)})
                        </span>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          ) : (
            <div className="py-10 text-center space-y-3">
              <Trophy className="w-8 h-8 mx-auto text-[var(--text-muted)] opacity-60" />
              <p className="text-sm text-[var(--text-secondary)]">
                No completed games yet. Finish a session to see final standings and profit/loss here.
              </p>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 luxury-card rounded-2xl p-6">
          <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Recent Game History
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--gold-accent)] hover:underline cursor-pointer"
            >
              <span>All sessions</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentHistory.length > 0 ? (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                    <th className="py-2.5 font-medium">Date</th>
                    <th className="py-2.5 font-medium">Status</th>
                    <th className="py-2.5 font-medium">Players</th>
                    <th className="py-2.5 font-medium">Top Winner</th>
                    <th className="py-2.5 font-medium text-right">Hands</th>
                    <th className="py-2.5 font-medium text-right">Total Pots</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {recentHistory.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => onSelectHistoryGame(item.id)}
                      className="hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      <td className="py-3 pr-3 text-xs text-[var(--text-secondary)] whitespace-nowrap">
                        {formatShortDate(item.endedAt)}
                      </td>
                      <td className="py-3 pr-3 text-xs whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {item.isOnline && (
                            <>
                              <span className="font-semibold text-sky-400">Online</span>
                              <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                            </>
                          )}
                          <span
                            className={`font-medium ${
                              item.closureReason === 'inactivity-2h'
                                ? 'text-amber-400'
                                : 'text-emerald-400'
                            }`}
                          >
                            {item.closureReason === 'inactivity-2h' ? 'Auto-Closed' : 'Manual'}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 pr-3 font-mono-tabular text-xs text-[var(--text-primary)]">
                        {item.players.length}
                      </td>
                      <td className="py-3 pr-3 font-medium text-[var(--text-primary)] truncate max-w-[160px]">
                        {item.topWinnerNames.join(', ')}
                      </td>
                      <td className="py-3 pl-3 text-right font-mono-tabular text-xs text-[var(--text-secondary)]">
                        {item.handsPlayed}
                      </td>
                      <td className="py-3 pl-3 text-right font-mono-tabular font-semibold text-[var(--gold-accent)]">
                        {formatChips(item.totalPotsAwarded)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-10 text-center space-y-3">
              <History className="w-8 h-8 mx-auto text-[var(--text-muted)] opacity-60" />
              <p className="text-sm text-[var(--text-secondary)]">
                Completed poker sessions will appear in your local archive automatically.
              </p>
              {!activeGame && (
                <button
                  type="button"
                  onClick={() => onNavigate('start-game')}
                  className="luxury-gold-btn rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer"
                >
                  Start First Session
                </button>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
