import React, { useMemo, useState } from 'react';
import { ChevronRight, Crown, History, Info, RefreshCw, Trophy } from 'lucide-react';
import { getClosureReasonLabel } from '../../engine/sessionEngine';
import { ChipDenomination, CompletedGameSummary, DEFAULT_DENOMINATIONS } from '../../types/poker';
import { formatChips, formatDateTime, formatShortDate, formatSignedChips } from '../../utils/format';
import { MobileBottomSheet } from './MobileBottomSheet';

interface MobileGameHistoryViewProps {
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

export const MobileGameHistoryView: React.FC<MobileGameHistoryViewProps> = ({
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
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-xl font-bold text-[var(--text-primary)]">
          Game History
        </h1>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
          Local and online session summaries, payouts &amp; ledgers
        </p>
      </div>

      {/* Segmented Filter */}
      <div className="grid grid-cols-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 text-xs font-medium">
        <button
          type="button"
          onClick={() => setModeFilter('all')}
          className={`min-h-[40px] rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            modeFilter === 'all'
              ? 'bg-[var(--gold-accent)] text-[var(--accent-ink)] font-bold'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          All ({history.length})
        </button>
        <button
          type="button"
          onClick={() => setModeFilter('local')}
          className={`min-h-[40px] rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            modeFilter === 'local'
              ? 'bg-[var(--gold-accent)] text-[var(--accent-ink)] font-bold'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          Local ({localCount})
        </button>
        <button
          type="button"
          onClick={() => setModeFilter('online')}
          className={`min-h-[40px] rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            modeFilter === 'online'
              ? 'bg-[var(--gold-accent)] text-[var(--accent-ink)] font-bold'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          Online ({onlineCount})
        </button>
      </div>

      {filteredHistory.length > 0 ? (
        <div className="space-y-2.5">
          {filteredHistory.map((game) => (
            <button
              key={game.id}
              type="button"
              onClick={() => onSelectGame(game.id)}
              className="luxury-card celestial-prism-border w-full rounded-2xl p-3.5 text-left space-y-2 cursor-pointer"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-[var(--text-muted)]">
                    {game.isOnline ? 'Online' : 'Local'} · {getClosureReasonLabel(game.closureReason)}
                  </p>
                  <h2 className="font-display text-sm font-bold text-[var(--text-primary)] truncate mt-0.5">
                    {game.isOnline && game.roomName
                      ? `${game.roomName} · ${formatShortDate(game.endedAt)}`
                      : `${formatShortDate(game.endedAt)} · ${game.bettingFormat.replace('-', ' ')}`}
                  </h2>
                </div>
                <span className="font-mono-tabular text-xs font-bold text-[var(--gold-accent)] shrink-0">
                  {formatChips(game.totalPotsAwarded)} pots
                </span>
              </div>

              <p className="text-xs text-[var(--text-secondary)] font-mono-tabular">
                {game.handsPlayed} hands · Blinds {formatChips(game.smallBlind)}/
                {formatChips(game.bigBlind)} · {game.players.length} players
              </p>

              <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs">
                <span className="text-[var(--text-secondary)] truncate">
                  Leader:{' '}
                  <strong className="text-[var(--text-primary)]">
                    {game.topWinnerNames.join(', ')}
                  </strong>
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--gold-accent)] shrink-0" />
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="luxury-card rounded-2xl py-12 px-4 text-center space-y-2">
          <History className="w-8 h-8 mx-auto text-[var(--text-muted)] opacity-60" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No completed sessions yet
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            Finished local or online tables are saved here automatically.
          </p>
        </div>
      )}

      {/* Session Detail Bottom Sheet */}
      <MobileBottomSheet
        open={Boolean(selected)}
        onClose={() => onSelectGame(null)}
        maxHeightClass="max-h-[92dvh]"
        title={
          selected
            ? selected.isOnline && selected.roomName
              ? selected.roomName
              : `Session · ${formatShortDate(selected.endedAt)}`
            : 'Session Summary'
        }
        subtitle={
          selected
            ? `${selected.handsPlayed} hands · Largest pot ${formatChips(selected.largestPot)} · ${getClosureReasonLabel(selected.closureReason)}`
            : undefined
        }
      >
        {selected && (
          <div className="space-y-5">
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {selected.isOnline && selected.roomId
                ? `Room ${selected.roomId} · Host: ${selected.hostName ?? '—'} · `
                : ''}
              {formatDateTime(selected.startedAt)} → {formatDateTime(selected.endedAt)}
            </p>

            {selected.unfinishedHandRefunded && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
                <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Unfinished Hand #{selected.unfinishedHandNumber ?? selected.handsPlayed + 1} pot
                  chips were safely returned to contributors.
                </span>
              </div>
            )}

            {/* Mobile-Friendly Player Standings Cards (no cramped wide table!) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--gold-accent)]">
                  Final Standings
                </h3>
                {typeof selected.bankFinalBalance === 'number' && (
                  <span className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                    Bank {formatChips(selected.bankFinalBalance)}
                  </span>
                )}
              </div>

              <div className="space-y-2">
                {[...selected.players]
                  .sort((a, b) => b.netProfit - a.netProfit)
                  .map((p) => {
                    const breakdown = formatInventoryBreakdown(
                      p.finalChipInventory,
                      selected.denominations
                    );
                    return (
                      <div
                        key={p.profileId}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)] truncate">
                            {selected.topWinnerIds.includes(p.profileId) && (
                              <Trophy className="w-3.5 h-3.5 text-[var(--gold-accent)] shrink-0" />
                            )}
                            <span className="truncate">{p.name}</span>
                          </span>
                          <span
                            className={`font-mono-tabular text-sm font-bold shrink-0 ${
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
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-tabular text-[var(--text-secondary)]">
                          <span>Start {formatChips(p.startingStack)}</span>
                          <span aria-hidden="true">·</span>
                          <span>Final {formatChips(p.finalBalance)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{p.handsWon}W</span>
                          <span aria-hidden="true">·</span>
                          <span>Max pot {formatChips(p.biggestPotWon)}</span>
                        </div>
                        {breakdown && (
                          <p className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                            Chips: {breakdown}
                          </p>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>

            {/* Hand-by-Hand Log */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--gold-accent)]">
                Hand-by-Hand Payouts ({selected.hands.length})
              </h3>
              {selected.hands.length > 0 ? (
                <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                  {selected.hands.map((hand) => (
                    <div key={hand.handNumber} className="p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between font-semibold text-[var(--text-primary)]">
                        <span>Hand #{hand.handNumber}</span>
                        <span className="font-mono-tabular text-[var(--gold-accent)]">
                          {formatChips(hand.totalPot)}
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

            {/* Transaction Ledger */}
            {selected.ledger && selected.ledger.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--gold-accent)]">
                  Transaction Ledger ({selected.ledger.length})
                </h3>
                <div className="max-h-52 overflow-y-auto divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                  {[...selected.ledger].reverse().map((tx) => (
                    <div
                      key={tx.id}
                      className="px-3 py-2 text-xs flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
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

            {/* Online Events */}
            {selected.isOnline &&
              ((selected.reconnectionEvents && selected.reconnectionEvents.length > 0) ||
                (selected.hostTransferEvents && selected.hostTransferEvents.length > 0)) && (
                <div className="space-y-3">
                  {selected.reconnectionEvents && selected.reconnectionEvents.length > 0 && (
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-1.5">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--gold-accent)] flex items-center gap-1.5">
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Reconnections ({selected.reconnectionEvents.length})</span>
                      </h4>
                      <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                        {selected.reconnectionEvents.map((ev) => (
                          <li key={ev.id}>{ev.message}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {selected.hostTransferEvents && selected.hostTransferEvents.length > 0 && (
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-1.5">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--gold-accent)] flex items-center gap-1.5">
                        <Crown className="w-3.5 h-3.5" />
                        <span>Host Transfers ({selected.hostTransferEvents.length})</span>
                      </h4>
                      <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                        {selected.hostTransferEvents.map((ev) => (
                          <li key={ev.id}>{ev.message}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
          </div>
        )}
      </MobileBottomSheet>
    </div>
  );
};
