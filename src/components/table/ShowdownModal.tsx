import React, { useEffect, useMemo, useState } from 'react';
import { Award, Check, X } from 'lucide-react';
import {
  computeEqualSplitAmounts,
  PotWinnerSelection,
} from '../../engine/payoutEngine';
import { inventoryToItems } from '../../engine/chipInventory';
import { calculatePotsWithInventory } from '../../engine/potCalculator';
import { ActiveGame } from '../../types/poker';
import { formatChips } from '../../utils/format';

interface ShowdownModalProps {
  open: boolean;
  game: ActiveGame;
  onConfirmPayouts: (selections: PotWinnerSelection[]) => void;
  onClose: () => void;
}

export const ShowdownModal: React.FC<ShowdownModalProps> = ({
  open,
  game,
  onConfirmPayouts,
  onClose,
}) => {
  const { pots, totalPot } = useMemo(
    () =>
      calculatePotsWithInventory(game.players, game.potInventory, game.denominations, {
        isShowdown: true,
      }),
    [game.players, game.potInventory, game.denominations]
  );

  const [selections, setSelections] = useState<PotWinnerSelection[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setSelections(
      pots.map((pot) => ({
        potId: pot.id,
        mode: 'equal',
        winnerIds: pot.eligiblePlayerIds.length === 1 ? [pot.eligiblePlayerIds[0]] : [],
        customAmounts: {},
      }))
    );
  }, [open, pots]);

  if (!open) return null;

  const updateSelection = (potId: string, updater: (prev: PotWinnerSelection) => PotWinnerSelection) => {
    setError('');
    setSelections((prev) => prev.map((s) => (s.potId === potId ? updater(s) : s)));
  };

  const toggleWinner = (potId: string, playerId: string) => {
    updateSelection(potId, (prev) => {
      const exists = prev.winnerIds.includes(playerId);
      const nextWinners = exists
        ? prev.winnerIds.filter((id) => id !== playerId)
        : [...prev.winnerIds, playerId];

      const pot = pots.find((p) => p.id === potId);
      const nextCustom: Record<string, number> = { ...prev.customAmounts };
      if (pot && prev.mode === 'custom' && nextWinners.length > 0) {
        const eq = computeEqualSplitAmounts(pot, nextWinners, game.players, game.dealerSeatIndex);
        for (const id of nextWinners) {
          if (nextCustom[id] === undefined) nextCustom[id] = eq[id] ?? 0;
        }
      }
      return { ...prev, winnerIds: nextWinners, customAmounts: nextCustom };
    });
  };

  const handleConfirm = () => {
    try {
      for (const pot of pots) {
        const sel = selections.find((s) => s.potId === pot.id);
        if (!sel || sel.winnerIds.length === 0) {
          throw new Error(`Select at least one winner for ${pot.name}.`);
        }
        if (sel.mode === 'custom') {
          const sum = sel.winnerIds.reduce(
            (s, id) => s + Math.round(sel.customAmounts[id] ?? 0),
            0
          );
          if (sum !== pot.amount) {
            throw new Error(
              `${pot.name} custom split totals ${formatChips(sum)}, must equal ${formatChips(pot.amount)}.`
            );
          }
        }
      }
      onConfirmPayouts(selections);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid payout selection.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2.5 sm:p-4 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-2xl border border-[#D4AF37]/40 bg-[var(--bg-elevated)] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-xl font-bold text-[var(--text-primary)] truncate">
              Showdown &amp; Pot Payouts — Hand #{game.handNumber}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Total pot to award:{' '}
              <span className="font-mono-tabular font-bold text-[var(--gold-accent)]">
                {formatChips(totalPot)} chips
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 sm:space-y-6">
          {game.pendingExcessRefunds.length > 0 && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
              Unmatched excess bet refunded automatically:{' '}
              {game.pendingExcessRefunds
                .map((r) => `${r.playerName} (+${formatChips(r.amount)})`)
                .join(', ')}
            </div>
          )}

          {pots.map((pot) => {
            const sel = selections.find((s) => s.potId === pot.id) ?? {
              potId: pot.id,
              mode: 'equal' as const,
              winnerIds: [],
              customAmounts: {},
            };

            const equalBreakdown =
              sel.winnerIds.length > 0
                ? computeEqualSplitAmounts(
                    pot,
                    sel.winnerIds,
                    game.players,
                    game.dealerSeatIndex,
                    sel.oddChipOrderIds
                  )
                : {};

            const remainder =
              sel.winnerIds.length > 1 ? pot.amount % sel.winnerIds.length : 0;

            const customTotal = sel.winnerIds.reduce(
              (s, id) => s + Math.round(sel.customAmounts[id] ?? 0),
              0
            );

            return (
              <div
                key={pot.id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
                  <div>
                    <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                      {pot.name}
                    </h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      {pot.eligiblePlayerIds.length} eligible non-folded player
                      {pot.eligiblePlayerIds.length === 1 ? '' : 's'}
                    </p>
                    {pot.chipInventory && (
                      <p className="text-[11px] font-mono-tabular text-[var(--text-secondary)] mt-0.5">
                        Chips:{' '}
                        {inventoryToItems(pot.chipInventory, game.denominations)
                          .map((i) => `${i.count}×${formatChips(i.denomination.value)}`)
                          .join(' · ')}
                      </p>
                    )}
                  </div>
                  <div className="text-right">
                    <span className="font-mono-tabular text-lg font-bold text-[var(--gold-accent)]">
                      {formatChips(pot.amount)}
                    </span>
                    <span className="block text-[11px] text-[var(--text-muted)]">chips</span>
                  </div>
                </div>

                {/* Split Mode Selector when multiple winners possible */}
                {pot.eligiblePlayerIds.length > 1 && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      Select winner(s) for {pot.name}:
                    </span>
                    <div className="inline-flex rounded-lg border border-[var(--border-subtle)] p-0.5 bg-[var(--bg-canvas)]">
                      <button
                        type="button"
                        onClick={() =>
                          updateSelection(pot.id, (prev) => ({ ...prev, mode: 'equal' }))
                        }
                        className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                          sel.mode === 'equal'
                            ? 'bg-[#D4AF37] text-[#0B0D0E] font-semibold'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        Equal Split
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateSelection(pot.id, (prev) => ({
                            ...prev,
                            mode: 'custom',
                            customAmounts:
                              Object.keys(prev.customAmounts).length > 0
                                ? prev.customAmounts
                                : equalBreakdown,
                          }))
                        }
                        className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                          sel.mode === 'custom'
                            ? 'bg-[#D4AF37] text-[#0B0D0E] font-semibold'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        Custom Split
                      </button>
                    </div>
                  </div>
                )}

                {/* Eligible Player Selection */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {pot.eligiblePlayerIds.map((pid) => {
                    const player = game.players.find((p) => p.profileId === pid);
                    if (!player) return null;
                    const isWinner = sel.winnerIds.includes(pid);
                    const awarded =
                      sel.mode === 'equal'
                        ? equalBreakdown[pid] ?? 0
                        : Math.round(sel.customAmounts[pid] ?? 0);

                    return (
                      <div
                        key={pid}
                        className={`rounded-lg border p-3 transition-colors ${
                          isWinner
                            ? 'border-[#D4AF37] bg-[#D4AF37]/12'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => toggleWinner(pot.id, pid)}
                            className="flex items-center gap-2.5 flex-1 text-left cursor-pointer"
                          >
                            <div
                              className={`w-5 h-5 rounded flex items-center justify-center border shrink-0 ${
                                isWinner
                                  ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0B0D0E]'
                                  : 'border-[var(--border-subtle)]'
                              }`}
                            >
                              {isWinner && <Check className="w-3.5 h-3.5" />}
                            </div>
                            <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                              {player.name}
                            </span>
                          </button>

                          {isWinner && sel.mode === 'equal' && (
                            <span className="font-mono-tabular text-sm font-bold text-emerald-500">
                              +{formatChips(awarded)}
                            </span>
                          )}
                        </div>

                        {isWinner && sel.mode === 'custom' && (
                          <div className="mt-2.5 flex items-center justify-between gap-2">
                            <span className="text-xs text-[var(--text-muted)]">Share:</span>
                            <input
                              type="number"
                              min={0}
                              max={pot.amount}
                              value={sel.customAmounts[pid] ?? 0}
                              onChange={(e) => {
                                const v = Math.max(0, Math.round(Number(e.target.value)));
                                updateSelection(pot.id, (prev) => ({
                                  ...prev,
                                  customAmounts: { ...prev.customAmounts, [pid]: v },
                                }));
                              }}
                              className="w-28 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-right font-mono-tabular text-sm text-[var(--text-primary)]"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Odd-Chip Rule Info / Override */}
                {sel.mode === 'equal' && remainder > 0 && (
                  <div className="rounded-lg bg-black/20 dark:bg-white/5 p-3 text-xs text-[var(--text-secondary)] flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Odd chip ({remainder}): assigned clockwise from left of Dealer.
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[var(--text-muted)]">Odd chip to:</span>
                      <select
                        value={sel.oddChipOrderIds?.[0] ?? ''}
                        onChange={(e) => {
                          const chosen = e.target.value;
                          updateSelection(pot.id, (prev) => ({
                            ...prev,
                            oddChipOrderIds: chosen ? [chosen] : undefined,
                          }));
                        }}
                        className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-primary)]"
                      >
                        <option value="">Default (Clockwise)</option>
                        {sel.winnerIds.map((wid) => {
                          const wp = game.players.find((p) => p.profileId === wid);
                          return (
                            <option key={wid} value={wid}>
                              {wp?.name}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>
                )}

                {sel.mode === 'custom' && sel.winnerIds.length > 0 && (
                  <div className="flex items-center justify-between text-xs pt-1">
                    <span className="text-[var(--text-secondary)]">Custom Split Sum:</span>
                    <span
                      className={`font-mono-tabular font-bold ${
                        customTotal === pot.amount ? 'text-emerald-500' : 'text-amber-400'
                      }`}
                    >
                      {formatChips(customTotal)} / {formatChips(pot.amount)}
                    </span>
                  </div>
                )}
              </div>
            );
          })}

          {error && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
              {error}
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#0B0D0E] hover:bg-[#E6C665] cursor-pointer"
          >
            <Award className="w-4 h-4" />
            <span>Confirm &amp; Distribute Payouts</span>
          </button>
        </div>
      </div>
    </div>
  );
};
