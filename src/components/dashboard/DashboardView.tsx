import React from 'react';
import { ArrowRight, Coins, History, PlayCircle, Trophy, Users } from 'lucide-react';
import {
  ActiveGame,
  AppSection,
  AppSettings,
  CompletedGameSummary,
  PlayerProfile,
} from '../../types/poker';
import { formatChips, formatShortDate, formatSignedChips } from '../../utils/format';
import { PokerChip } from '../ui/PokerChip';

interface DashboardViewProps {
  activeGame: ActiveGame | null;
  players: PlayerProfile[];
  history: CompletedGameSummary[];
  settings: AppSettings;
  onNavigate: (section: AppSection) => void;
  onSelectHistoryGame: (gameId: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  activeGame,
  players,
  history,
  settings,
  onNavigate,
  onSelectHistoryGame,
}) => {
  const latestGame = history[0] ?? null;
  const totalHandsRecorded = history.reduce((sum, g) => sum + g.handsPlayed, 0);
  const recentHistory = history.slice(0, 5);

  const activePotTotal = activeGame
    ? activeGame.players.reduce((s, p) => s + p.totalHandContribution, 0)
    : 0;

  return (
    <div className="space-y-8">
      {/* Hero / Welcome Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-[#D4AF37]/25 poker-felt-surface p-6 sm:p-10 shadow-2xl">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-4">
            <p className="text-xs font-semibold tracking-widest uppercase text-[#E6C665]">
              Private Local Tabletop Ledger
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#F5F2EB] text-balance">
              {activeGame ? 'Table in Session' : 'Welcome to POKER VAULT'}
            </h1>
            <p className="max-w-2xl text-sm sm:text-base leading-relaxed text-[#E2DFD7]/85">
              {activeGame
                ? `Hand #${activeGame.handNumber} · ${activeGame.players.length} seated players · ${activeGame.bettingConfig.format.replace('-', ' ')} (${formatChips(activeGame.bettingConfig.smallBlind)}/${formatChips(activeGame.bettingConfig.bigBlind)}) · Active pot ${formatChips(activePotTotal)} chips.`
                : 'Deal real physical cards at your table while PokerVault handles chip stacks, blind structures, side-pot math, payouts, and local IndexedDB persistence on one shared device.'}
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              {activeGame ? (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigate('table')}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#0B0D0E] hover:bg-[#E6C665] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <PlayCircle className="w-4 h-4" />
                    <span>Continue Game</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('bank')}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#F5F2EB]/25 bg-black/30 px-5 py-3 text-sm font-medium text-[#F5F2EB] hover:bg-black/45 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Coins className="w-4 h-4 text-[#D4AF37]" />
                    <span>Open Chip Bank</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigate('start-game')}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#0B0D0E] hover:bg-[#E6C665] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <PlayCircle className="w-4 h-4" />
                    <span>Start New Game</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('players')}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#F5F2EB]/25 bg-black/30 px-5 py-3 text-sm font-medium text-[#F5F2EB] hover:bg-black/45 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Users className="w-4 h-4 text-[#D4AF37]" />
                    <span>Manage Players ({players.length})</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Authentic Chip Showcase */}
          <div className="lg:col-span-4 flex items-center justify-center lg:justify-end">
            <div className="flex items-center -space-x-4 py-2">
              {settings.defaultDenominations.slice(0, 5).map((chip, i) => (
                <div
                  key={chip.id}
                  style={{ transform: `translateY(${i % 2 === 0 ? -4 : 6}px)` }}
                >
                  <PokerChip
                    value={chip.value}
                    color={chip.color}
                    accentColor={chip.accentColor}
                    appearance={settings.chipAppearance}
                    size={62}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Primary KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">Saved Players</p>
          <div className="mt-2 flex items-baseline justify-between">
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

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">Total Sessions Played</p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono-tabular text-2xl font-bold text-[var(--text-primary)]">
              {history.length}
            </span>
            <span className="text-xs text-[var(--text-secondary)] font-mono-tabular">
              {totalHandsRecorded} hands
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">Active Session</p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono-tabular text-2xl font-bold text-[var(--text-primary)]">
              {activeGame ? `Hand #${activeGame.handNumber}` : 'None'}
            </span>
            <span className="text-xs text-[var(--text-secondary)]">
              {activeGame ? `${activeGame.players.length} players` : 'Ready to deal'}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">Last Session Winner</p>
          <div className="mt-2 flex items-baseline justify-between gap-2">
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
        <div className="lg:col-span-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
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

        <div className="lg:col-span-7 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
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
                  className="rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#0B0D0E] hover:bg-[#E6C665] transition-colors cursor-pointer"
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
