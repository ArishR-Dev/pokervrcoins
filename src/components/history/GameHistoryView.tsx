import React, { useMemo, useState } from 'react';
import { Clock, CheckCircle2, Crown, Globe, History, Info, RefreshCw, Trophy, X } from 'lucide-react';
import { getClosureReasonLabel } from '../../engine/sessionEngine';
import { ChipDenomination, CompletedGameSummary, DEFAULT_DENOMINATIONS } from '../../types/poker';
import { formatChips, formatDateTime, formatShortDate, formatSignedChips } from '../../utils/format';

interface GameHistoryViewProps {
  history: CompletedGameSummary[];
  selectedGameId: string | null;
  onSelectGame: (id: string | null) => void;
}

function formatInventoryBreakdown(
  inventory: Record<string, number> | undefined,
  denominations: ChipDenomination[] | undefined
): string {
  if (!inventory) return '';
  const denoms = denominations && denominations.length > 0 ? denominations : DEFAULT_DENOMINATIONS;
  return [...denoms]
    .sort((a, b) => a.value - b.value)
    .filter((d) => (inventory[d.id] ?? 0) > 0)
    .map((d) => `${inventory[d.id]}×${formatChips(d.value)}`)
    .join(' · ');
}

export const GameHistoryView: React.FC<GameHistoryViewProps> = ({
  history,
  selectedGameId,
  onSelectGame,
}) => {
  const [modeFilter, setModeFilter] = useState<'all' | 'local' | 'online'>('all');

  const filteredHistory = useMemo(() => {
    if (modeFilter === 'online') return history.filter((g) => Boolean(g.isOnline));
    if (modeFilter === 'local') return history.filter((g) => !g.isOnline);
    return history;
  }, [history, modeFilter]);

  const localCount = useMemo(() => history.filter((g) => !g.isOnline).length, [history]);
  const onlineCount = useMemo(() => history.filter((g) => Boolean(g.isOnline)).length, [history]);

  const selected = history.find((g) => g.id === selectedGameId) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
            Game History
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Complete archive of local and remote online sessions, closure reasons, chip inventories,
            transaction ledgers, and hand-by-hand logs.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setModeFilter('all')}
            className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              modeFilter === 'all'
                ? 'bg-[var(--gold-accent)] text-[var(--accent-ink)] font-semibold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            All ({history.length})
          </button>
          <button
            type="button"
            onClick={() => setModeFilter('local')}
            className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              modeFilter === 'local'
                ? 'bg-[var(--gold-accent)] text-[var(--accent-ink)] font-semibold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Local ({localCount})
          </button>
          <button
            type="button"
            onClick={() => setModeFilter('online')}
            className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              modeFilter === 'online'
                ? 'bg-[var(--gold-accent)] text-[var(--accent-ink)] font-semibold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Online ({onlineCount})
          </button>
        </div>
      </div>

      {filteredHistory.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredHistory.map((game) => {
            const isAutoClosed = game.closureReason === 'inactivity-2h';
            return (
              <button
                key={game.id}
                type="button"
                onClick={() => onSelectGame(game.id)}
                className="luxury-card celestial-prism-border rounded-xl p-5 text-left hover:border-[var(--gold-accent)]/50 transition-colors cursor-pointer space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {game.isOnline && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                          <Globe className="w-3 h-3" />
                          <span>Online</span>
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                          isAutoClosed
                            ? 'border-amber-500/40 bg-amber-500/10 text-amber-400'
                            : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-400'
                        }`}
                      >
                        {isAutoClosed ? (
                          <Clock className="w-3 h-3" />
                        ) : (
                          <CheckCircle2 className="w-3 h-3" />
                        )}
                        <span>{getClosureReasonLabel(game.closureReason)}</span>
                      </span>
                    </div>
                    <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                      {game.isOnline && game.roomName
                        ? `${game.roomName} · ${formatShortDate(game.endedAt)}`
                        : `${formatShortDate(game.endedAt)} · `}
                      {!game.isOnline && (
                        <span className="capitalize">{game.bettingFormat.replace('-', ' ')}</span>
                      )}
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] font-mono-tabular">
                      {game.isOnline && game.hostName ? `Host: ${game.hostName} · ` : ''}
                      {game.handsPlayed} hands · Blinds {formatChips(game.smallBlind)}/
                      {formatChips(game.bigBlind)}
                      {game.ante > 0 ? ` · Ante ${formatChips(game.ante)}` : ''}
                    </p>
                  </div>
                  <span className="font-mono-tabular text-sm font-bold text-[var(--gold-accent)] shrink-0">
                    {formatChips(game.totalPotsAwarded)} pots
                  </span>
                </div>

                {game.unfinishedHandRefunded && (
                  <p className="text-[11px] text-amber-300/90">
                    Unfinished Hand #{game.unfinishedHandNumber ?? game.handsPlayed + 1} pot bets
                    safely returned on closure.
                  </p>
                )}

                <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">
                    Leader:{' '}
                    <strong className="text-[var(--text-primary)]">
                      {game.topWinnerNames.join(', ')}
                    </strong>
                  </span>
                  <span className="text-[var(--gold-accent)] font-medium">Open Summary →</span>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="luxury-card rounded-xl py-14 px-6 text-center space-y-2">
          <History className="w-8 h-8 mx-auto text-[var(--text-muted)] opacity-60" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            {modeFilter === 'online'
              ? 'No completed online sessions yet'
              : modeFilter === 'local'
              ? 'No completed local sessions yet'
              : 'No completed sessions yet'}
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            When you end an active CHIPORA session (or after 2 hours of inactivity), the
            complete summary is saved here.
          </p>
        </div>
      )}

      {/* Session Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
          <div className="luxury-card celestial-prism-border w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border-[var(--gold-accent)]/35 bg-[var(--bg-elevated)] shadow-2xl overflow-hidden">
            <div className="flex items-start justify-between px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
                    {selected.isOnline && selected.roomName
                      ? `${selected.roomName} — ${formatShortDate(selected.endedAt)}`
                      : `Session Summary — ${formatShortDate(selected.endedAt)}`}
                  </h2>
                  {selected.isOnline && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                      <Globe className="w-3 h-3" />
                      <span>Online</span>
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                      selected.closureReason === 'inactivity-2h'
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-400'
                        : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-400'
                    }`}
                  >
                    {getClosureReasonLabel(selected.closureReason)}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  {selected.isOnline && selected.roomId ? `Room ${selected.roomId} · Host: ${selected.hostName ?? '—'} · ` : ''}
                  Start: {formatDateTime(selected.startedAt)} · End: {formatDateTime(selected.endedAt)}{' '}
                  · {selected.handsPlayed} completed hands · Largest pot{' '}
                  {formatChips(selected.largestPot)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectGame(null)}
                aria-label="Close session summary"
                className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {selected.unfinishedHandRefunded && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
                  <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    Unfinished Hand #{selected.unfinishedHandNumber ?? selected.handsPlayed + 1}{' '}
                    was active when this session closed. All committed pot chips were returned to
                    their contributors without choosing a winner.
                  </span>
                </div>
              )}

              {/* Standings & Final Chip Inventories */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--gold-accent)]">
                    Final Player Balances &amp; Chip Inventories
                  </h3>
                  {typeof selected.bankFinalBalance === 'number' && (
                    <span className="text-xs text-[var(--text-secondary)] font-mono-tabular">
                      Final Bank: {formatChips(selected.bankFinalBalance)}
                      {typeof selected.totalChipSupply === 'number'
                        ? ` · Total Supply: ${formatChips(selected.totalChipSupply)}`
                        : ''}
                    </span>
                  )}
                </div>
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
                        .map((p) => {
                          const breakdown = formatInventoryBreakdown(
                            p.finalChipInventory,
                            selected.denominations
                          );
                          return (
                            <tr key={p.profileId}>
                              <td className="py-2.5 pr-3">
                                <span className="inline-flex items-center gap-2 font-medium text-[var(--text-primary)]">
                                  {selected.topWinnerIds.includes(p.profileId) && (
                                    <Trophy className="w-3.5 h-3.5 text-[var(--gold-accent)]" />
                                  )}
                                  {p.name}
                                </span>
                                {breakdown && (
                                  <span className="block text-[11px] font-mono-tabular text-[var(--text-muted)] mt-0.5">
                                    Chips: {breakdown}
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 text-right font-mono-tabular text-[var(--text-secondary)] align-top">
                                {formatChips(p.startingStack)}
                              </td>
                              <td className="py-2.5 text-right font-mono-tabular font-semibold text-[var(--text-primary)] align-top">
                                {formatChips(p.finalBalance)}
                              </td>
                              <td className="py-2.5 text-right font-mono-tabular text-[var(--text-secondary)] align-top">
                                {p.handsWon}
                              </td>
                              <td className="py-2.5 text-right font-mono-tabular text-[var(--text-secondary)] align-top">
                                {formatChips(p.biggestPotWon)}
                              </td>
                              <td
                                className={`py-2.5 text-right font-mono-tabular font-bold align-top ${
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
                          );
                        })}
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
                            .map(
                              (pay) => `${pay.potName}: ${pay.playerName} (+${formatChips(pay.amount)})`
                            )
                            .join(' · ')}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">
                    No completed hands in this session.
                  </p>
                )}
              </div>

              {/* Preserved Transaction Ledger */}
              {selected.ledger && selected.ledger.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--gold-accent)] mb-3">
                    Transaction Ledger ({selected.ledger.length})
                  </h3>
                  <div className="max-h-56 overflow-y-auto divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-xl">
                    {[...selected.ledger].reverse().map((tx) => (
                      <div
                        key={tx.id}
                        className="px-3.5 py-2.5 text-xs flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] mr-2">
                            Hand #{tx.handNumber} · {tx.type}
                          </span>
                          <p className="text-[var(--text-primary)] truncate">{tx.note}</p>
                        </div>
                        <span className="font-mono-tabular font-semibold text-[var(--gold-accent)] shrink-0">
                          {formatChips(tx.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Online Reconnection & Host Transfer Events */}
              {selected.isOnline &&
                ((selected.reconnectionEvents && selected.reconnectionEvents.length > 0) ||
                  (selected.hostTransferEvents && selected.hostTransferEvents.length > 0)) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {selected.reconnectionEvents && selected.reconnectionEvents.length > 0 && (
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--gold-accent)] flex items-center gap-1.5">
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Reconnection Events ({selected.reconnectionEvents.length})</span>
                        </h3>
                        <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                          {selected.reconnectionEvents.map((ev) => (
                            <li key={ev.id} className="leading-snug">
                              <span className="text-[10px] font-mono-tabular text-[var(--text-muted)] mr-1.5">
                                {formatDateTime(ev.timestamp)}
                              </span>
                              <span>{ev.message}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {selected.hostTransferEvents && selected.hostTransferEvents.length > 0 && (
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--gold-accent)] flex items-center gap-1.5">
                          <Crown className="w-3.5 h-3.5" />
                          <span>Host Transfers ({selected.hostTransferEvents.length})</span>
                        </h3>
                        <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                          {selected.hostTransferEvents.map((ev) => (
                            <li key={ev.id} className="leading-snug">
                              <span className="text-[10px] font-mono-tabular text-[var(--text-muted)] mr-1.5">
                                {formatDateTime(ev.timestamp)}
                              </span>
                              <span>{ev.message}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
