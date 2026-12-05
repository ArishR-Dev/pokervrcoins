import React, { useMemo } from 'react';
import { ArrowLeft, Award, CheckCircle2, Layers, ShieldAlert } from 'lucide-react';
import { getSortedSeatedPlayers } from '../../engine/bettingEngine';
import { confirmShowdownPayouts, PotWinnerSelection } from '../../engine/payoutEngine';
import { inventoryToItems } from '../../engine/chipInventory';
import { calculatePotsWithInventory } from '../../engine/potCalculator';
import { ActiveGame, AppSection, AppSettings, HandRecord } from '../../types/poker';
import { formatChips } from '../../utils/format';
import { ChipStack } from '../ui/PokerChip';
import { ShowdownModal } from '../table/ShowdownModal';

interface PotManagerViewProps {
  game: ActiveGame;
  settings: AppSettings;
  onNavigate: (section: AppSection) => void;
  onHandCompleted: (updatedGame: ActiveGame, handRecord: HandRecord) => void;
  onError: (msg: string) => void;
}

export const PotManagerView: React.FC<PotManagerViewProps> = ({
  game,
  settings,
  onNavigate,
  onHandCompleted,
  onError,
}) => {
  const [showdownOpen, setShowdownOpen] = React.useState(false);

  const sortedPlayers = useMemo(() => getSortedSeatedPlayers(game.players), [game.players]);
  const potResult = useMemo(
    () =>
      calculatePotsWithInventory(game.players, game.potInventory, game.denominations, {
        isShowdown: game.phase === 'showdown',
      }),
    [game.players, game.potInventory, game.denominations, game.phase]
  );

  const handleConfirm = (selections: PotWinnerSelection[]) => {
    try {
      const { updatedGame, handRecord } = confirmShowdownPayouts(game, selections);
      setShowdownOpen(false);
      onHandCompleted(updatedGame, handRecord);
      onNavigate('table');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to complete payout.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
            Pot Manager · Hand #{game.handNumber}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Live breakdown of Main Pot, Side Pots, folded dead money, all-in eligibility, and excess refunds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('table')}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[#D4AF37] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Table</span>
          </button>
          {potResult.totalPot > 0 && game.phase === 'showdown' && (
            <button
              type="button"
              onClick={() => setShowdownOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#0B0D0E] hover:bg-[#E6C665] cursor-pointer"
            >
              <Award className="w-3.5 h-3.5" />
              <span>Award Pots</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <span className="text-xs text-[var(--text-muted)]">Total Active Pot</span>
          <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-[var(--gold-accent)]">
            {formatChips(potResult.totalPot)}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <span className="text-xs text-[var(--text-muted)]">Active Pots Created</span>
          <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-[var(--text-primary)]">
            {potResult.pots.length}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <span className="text-xs text-[var(--text-muted)]">Unmatched Excess Pending</span>
          <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-emerald-500">
            {formatChips(
              potResult.unmatchedExcessByPlayer.reduce((s, x) => s + x.amount, 0)
            )}
          </p>
        </div>
      </div>

      {potResult.unmatchedExcessByPlayer.length > 0 && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-300 flex items-center gap-2.5">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>
            Unmatched excess bet detected:{' '}
            {potResult.unmatchedExcessByPlayer
              .map((u) => `${u.playerName} (${formatChips(u.amount)} chips)`)
              .join(', ')}{' '}
            — will be refunded automatically at Showdown.
          </span>
        </div>
      )}

      {/* Main & Side Pots Breakdown */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
          Pot Structure &amp; Winner Eligibility
        </h2>

        {potResult.pots.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {potResult.pots.map((pot) => (
              <div
                key={pot.id}
                className="rounded-xl border border-[#D4AF37]/30 bg-[var(--bg-surface)] p-5 space-y-4"
              >
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
                      {pot.name}
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] font-mono-tabular">
                      Contribution cap: up to {formatChips(pot.capPerPlayer)} per player
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <ChipStack
                      amount={pot.amount}
                      denominations={game.denominations}
                      inventory={pot.chipInventory}
                      appearance={settings.chipAppearance}
                      chipSize={28}
                      maxChips={4}
                      showTotal={false}
                    />
                    <div className="text-right">
                      <span className="font-mono-tabular text-xl font-bold text-[var(--gold-accent)]">
                        {formatChips(pot.amount)}
                      </span>
                      {pot.chipInventory && (
                        <span className="block font-mono-tabular text-[10px] text-[var(--text-muted)]">
                          {inventoryToItems(pot.chipInventory, game.denominations)
                            .map((i) => `${i.count}×${formatChips(i.denomination.value)}`)
                            .join(' · ')}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-medium text-[var(--text-secondary)] mb-2">
                    Eligible Winners ({pot.eligiblePlayerIds.length})
                  </p>
                  <div className="space-y-1.5">
                    {sortedPlayers.map((p) => {
                      const eligible = pot.eligiblePlayerIds.includes(p.profileId);
                      return (
                        <div
                          key={p.profileId}
                          className="flex items-center justify-between text-xs py-1"
                        >
                          <span
                            className={
                              eligible
                                ? 'text-[var(--text-primary)] font-medium'
                                : 'text-[var(--text-muted)] line-through'
                            }
                          >
                            {p.name}
                          </span>
                          <span
                            className={
                              eligible
                                ? 'inline-flex items-center gap-1 text-emerald-500 font-medium'
                                : 'text-[var(--text-muted)]'
                            }
                          >
                            {eligible && <CheckCircle2 className="w-3.5 h-3.5" />}
                            {eligible
                              ? 'Eligible'
                              : p.status === 'folded'
                              ? 'Folded (Ineligible)'
                              : 'Below cap'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-10 px-6 text-center space-y-2">
            <Layers className="w-8 h-8 mx-auto text-[var(--text-muted)] opacity-60" />
            <p className="text-sm text-[var(--text-secondary)]">
              No chips have been wagered into Hand #{game.handNumber} yet.
            </p>
          </div>
        )}
      </section>

      {/* Player Contributions Ledger Table */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <h2 className="font-display text-lg font-bold text-[var(--text-primary)] mb-3">
          Player Hand Contributions
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                <th className="py-2.5 font-medium">Player</th>
                <th className="py-2.5 font-medium">Status</th>
                <th className="py-2.5 font-medium text-right">Available Stack</th>
                <th className="py-2.5 font-medium text-right">Current Round Bet</th>
                <th className="py-2.5 font-medium text-right">Total Hand Contribution</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {sortedPlayers.map((p) => (
                <tr key={p.profileId}>
                  <td className="py-3 font-medium text-[var(--text-primary)]">{p.name}</td>
                  <td className="py-3 text-xs capitalize text-[var(--text-secondary)]">
                    {p.status.replace('-', ' ')}
                  </td>
                  <td className="py-3 text-right font-mono-tabular text-[var(--text-primary)]">
                    {formatChips(p.balance)}
                  </td>
                  <td className="py-3 text-right font-mono-tabular text-[var(--text-secondary)]">
                    {formatChips(p.currentRoundBet)}
                  </td>
                  <td className="py-3 text-right font-mono-tabular font-semibold text-[var(--gold-accent)]">
                    {formatChips(p.totalHandContribution)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <ShowdownModal
        open={showdownOpen}
        game={game}
        onConfirmPayouts={handleConfirm}
        onClose={() => setShowdownOpen(false)}
      />
    </div>
  );
};
