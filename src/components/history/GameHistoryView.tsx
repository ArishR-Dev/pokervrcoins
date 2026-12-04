import React from 'react';
import { History, Trophy, X } from 'lucide-react';
import { CompletedGameSummary } from '../../types/poker';
import { formatChips, formatDateTime, formatShortDate, formatSignedChips } from '../../utils/format';

interface GameHistoryViewProps {
  history: CompletedGameSummary[];
  selectedGameId: string | null;
  onSelectGame: (id: string | null) => void;
}

export const GameHistoryView: React.FC<GameHistoryViewProps> = ({
  history,
  selectedGameId,
  onSelectGame,
}) => {
  const selected = history.find((g) => g.id === selectedGameId) ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
          Game History
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Complete archive of local sessions, final chip counts, net profit/loss, and hand-by-hand logs.
        </p>
      </div>

      {history.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {history.map((game) => (
            <button
              key={game.id}
              type="button"
              onClick={() => onSelectGame(game.id)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-left hover:border-[#D4AF37]/50 transition-colors cursor-pointer space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                    {formatShortDate(game.endedAt)} ·{' '}
                    <span className="capitalize">{game.bettingFormat.replace('-', ' ')}</span>
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] font-mono-tabular">
                    {game.handsPlayed} hands · Blinds {formatChips(game.smallBlind)}/
                    {formatChips(game.bigBlind)}
                    {game.ante > 0 ? ` · Ante ${formatChips(game.ante)}` : ''}
                  </p>
                </div>
                <span className="font-mono-tabular text-sm font-bold text-[var(--gold-accent)]">
                  {formatChips(game.totalPotsAwarded)} pots
                </span>
              </div>

              <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs">
                <span className="text-[var(--text-secondary)]">
                  Winner:{' '}
                  <strong className="text-[var(--text-primary)]">
                    {game.topWinnerNames.join(', ')}
                  </strong>
                </span>
                <span className="text-[var(--gold-accent)] font-medium">Open Summary →</span>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-14 px-6 text-center space-y-2">
          <History className="w-8 h-8 mx-auto text-[var(--text-muted)] opacity-60" />
          <p className="text-sm font-medium text-[var(--text-primary)]">No completed sessions yet</p>
          <p className="text-xs text-[var(--text-secondary)]">
            When you end an active PokerVault session, the complete summary is saved here in IndexedDB.
          </p>
        </div>
      )}

      {/* Session Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
          <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-[#D4AF37]/35 bg-[var(--bg-elevated)] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <div>
                <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
                  Session Summary — {formatShortDate(selected.endedAt)}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {formatDateTime(selected.startedAt)} to {formatDateTime(selected.endedAt)} ·{' '}
                  {selected.handsPlayed} hands · Largest pot {formatChips(selected.largestPot)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectGame(null)}
                className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Standings */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--gold-accent)] mb-3">
                  Final Player Performance
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                        <th className="py-2">Player</th>
                        <th className="py-2 text-right">Start Stack</th>
                        <th className="py-2 text-right">Final Balance</th>
                        <th className="py-2 text-right">Hands Won</th>
                        <th className="py-2 text-right">Biggest Pot</th>
                        <th className="py-2 text-right">Net P&amp;L</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {[...selected.players]
                        .sort((a, b) => b.netProfit - a.netProfit)
                        .map((p) => (
                          <tr key={p.profileId}>
                            <td className="py-2.5 font-medium text-[var(--text-primary)]">
                              <span className="inline-flex items-center gap-2">
                                {selected.topWinnerIds.includes(p.profileId) && (
                                  <Trophy className="w-3.5 h-3.5 text-[#D4AF37]" />
                                )}
                                {p.name}
                              </span>
                            </td>
                            <td className="py-2.5 text-right font-mono-tabular text-[var(--text-secondary)]">
                              {formatChips(p.startingStack)}
                            </td>
                            <td className="py-2.5 text-right font-mono-tabular font-semibold text-[var(--text-primary)]">
                              {formatChips(p.finalBalance)}
                            </td>
                            <td className="py-2.5 text-right font-mono-tabular text-[var(--text-secondary)]">
                              {p.handsWon}
                            </td>
                            <td className="py-2.5 text-right font-mono-tabular text-[var(--text-secondary)]">
                              {formatChips(p.biggestPotWon)}
                            </td>
                            <td
                              className={`py-2.5 text-right font-mono-tabular font-bold ${
                                p.netProfit > 0
                                  ? 'text-emerald-500'
                                  : p.netProfit < 0
                                  ? 'text-red-400'
                                  : 'text-[var(--text-secondary)]'
                              }`}
                            >
                              {formatSignedChips(p.netProfit)}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Hand-by-Hand Log */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--gold-accent)] mb-3">
                  Hand-by-Hand Payouts ({selected.hands.length})
                </h3>
                {selected.hands.length > 0 ? (
                  <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-xl">
                    {selected.hands.map((hand) => (
                      <div key={hand.handNumber} className="p-3.5 text-xs space-y-1">
                        <div className="flex items-center justify-between font-semibold text-[var(--text-primary)]">
                          <span>Hand #{hand.handNumber}</span>
                          <span className="font-mono-tabular text-[var(--gold-accent)]">
                            Total {formatChips(hand.totalPot)}
                          </span>
                        </div>
                        <p className="text-[var(--text-secondary)]">
                          {hand.payouts
                            .map((pay) => `${pay.potName}: ${pay.playerName} (+${formatChips(pay.amount)})`)
                            .join(' · ')}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">No completed hands in this session.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
