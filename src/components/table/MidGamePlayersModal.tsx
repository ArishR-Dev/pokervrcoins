import React, { useMemo, useState } from 'react';
import {
  Coins,
  PauseCircle,
  PlayCircle,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  addPlayerToTable,
  rebuyPlayerFromBank,
  removePlayerFromTable,
  setPlayerSittingOut,
} from '../../engine/playerManagementEngine';
import { ActiveGame, PlayerProfile } from '../../types/poker';
import { formatChips, PLAYER_AVATAR_COLORS } from '../../utils/format';
import { SelectDropdown } from '../ui/SelectDropdown';

interface MidGamePlayersModalProps {
  open: boolean;
  game: ActiveGame;
  savedPlayers: PlayerProfile[];
  onAddPlayerInline: (name: string, color: string) => PlayerProfile;
  onApplyGameUpdate: (
    updated: ActiveGame,
    message: string,
    flight?: { from: 'bank'; toPlayerId: string; amount: number }
  ) => void;
  onError: (msg: string) => void;
  onClose: () => void;
}

export const MidGamePlayersModal: React.FC<MidGamePlayersModalProps> = ({
  open,
  game,
  savedPlayers,
  onAddPlayerInline,
  onApplyGameUpdate,
  onError,
  onClose,
}) => {
  const [selectedProfileId, setSelectedProfileId] = useState<string>('');
  const [newPlayerName, setNewPlayerName] = useState('');
  const [buyInAmount, setBuyInAmount] = useState<number>(game.startingStack);
  const [rebuyTargetId, setRebuyTargetId] = useState<string | null>(null);
  const [rebuyAmount, setRebuyAmount] = useState<number>(game.startingStack);

  const seatedIds = useMemo(
    () => new Set(game.players.map((p) => p.profileId)),
    [game.players]
  );

  const availableSavedPlayers = useMemo(
    () => savedPlayers.filter((p) => !seatedIds.has(p.id)),
    [savedPlayers, seatedIds]
  );

  if (!open) return null;

  const sortedSeats = [...game.players].sort((a, b) => a.seatIndex - b.seatIndex);
  const openSeatsCount = Math.max(0, 8 - sortedSeats.length);

  const handleToggleSitOut = (playerId: string, currentlySittingOut: boolean) => {
    try {
      const updated = setPlayerSittingOut(game, playerId, !currentlySittingOut);
      const targetName =
        game.players.find((p) => p.profileId === playerId)?.name ?? 'Player';
      onApplyGameUpdate(
        updated,
        !currentlySittingOut
          ? `${targetName} marked Sitting Out.`
          : `${targetName} reactivated.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update seat status.');
    }
  };

  const handleRemove = (playerId: string) => {
    try {
      const targetName =
        game.players.find((p) => p.profileId === playerId)?.name ?? 'Player';
      const updated = removePlayerFromTable(game, playerId);
      onApplyGameUpdate(
        updated,
        `${targetName} left the table and remaining chips returned to Bank.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to remove player.');
    }
  };

  const handleRebuy = (e: React.FormEvent, playerId: string) => {
    e.preventDefault();
    try {
      const updated = rebuyPlayerFromBank(game, playerId, rebuyAmount, true);
      const targetName =
        game.players.find((p) => p.profileId === playerId)?.name ?? 'Player';
      setRebuyTargetId(null);
      onApplyGameUpdate(
        updated,
        `${targetName} rebought ${formatChips(rebuyAmount)} chips from Bank.`,
        { from: 'bank', toPlayerId: playerId, amount: rebuyAmount }
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Rebuy failed.');
    }
  };

  const handleAddSeat = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      let profile: PlayerProfile | undefined;
      if (newPlayerName.trim()) {
        const trimmed = newPlayerName.trim();
        const existing = savedPlayers.find(
          (p) => p.name.toLowerCase() === trimmed.toLowerCase()
        );
        if (existing) {
          profile = existing;
        } else {
          profile = onAddPlayerInline(
            trimmed,
            PLAYER_AVATAR_COLORS[
              (savedPlayers.length + game.players.length) % PLAYER_AVATAR_COLORS.length
            ]
          );
        }
      } else {
        const fallbackId = selectedProfileId || availableSavedPlayers[0]?.id;
        profile = availableSavedPlayers.find((p) => p.id === fallbackId);
      }

      if (!profile) {
        onError('Select a saved player or enter a new player name.');
        return;
      }

      const updated = addPlayerToTable(game, profile, buyInAmount, true);
      setNewPlayerName('');
      setSelectedProfileId('');
      onApplyGameUpdate(
        updated,
        `${profile.name} seated with ${formatChips(buyInAmount)} chips.`,
        { from: 'bank', toPlayerId: profile.id, amount: buyInAmount }
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to add player.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 backdrop-blur-xs">
      <div className="luxury-card celestial-prism-border w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-2xl border-[var(--gold-accent)]/35 bg-[var(--bg-elevated)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-[var(--gold-accent)]" />
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                Table Seats &amp; Mid-Game Players
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {sortedSeats.length} / 8 seats occupied · {openSeatsCount} open
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            aria-label="Close seat manager"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Current Seated Players */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--gold-accent)]">
              Seated Players
            </h3>

            <div className="space-y-2">
              {sortedSeats.map((p) => {
                const isBusted = p.balance === 0 && p.totalHandContribution === 0;
                const isSittingOut = p.status === 'sitting-out';
                const hasChipsInPot = p.totalHandContribution > 0;
                const canRemove = sortedSeats.length > 2 && !hasChipsInPot;

                return (
                  <div
                    key={p.profileId}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] w-8 shrink-0">
                          S{p.seatIndex + 1}
                        </span>
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: p.avatarColor }}
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                            {p.name}{' '}
                            {isBusted && (
                              <span className="text-[11px] font-medium text-amber-400">
                                (Busted · 0 chips)
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] font-mono-tabular">
                            Stack: {formatChips(p.balance)} · Status:{' '}
                            <span className="capitalize">{p.status.replace('-', ' ')}</span>
                            {hasChipsInPot
                              ? ` · In Pot: ${formatChips(p.totalHandContribution)}`
                              : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(isBusted || p.balance < game.bettingConfig.bigBlind * 5) && (
                          <button
                            type="button"
                            onClick={() => {
                              setRebuyTargetId(
                                rebuyTargetId === p.profileId ? null : p.profileId
                              );
                              setRebuyAmount(game.startingStack);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--gold-accent)]/45 bg-[var(--gold-accent)]/15 px-2.5 py-1.5 text-xs font-semibold text-[var(--gold-bright)] hover:bg-[var(--gold-accent)]/25 cursor-pointer"
                          >
                            <Coins className="w-3.5 h-3.5" />
                            <span>Rebuy</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isSittingOut && p.balance <= 0}
                          onClick={() => handleToggleSitOut(p.profileId, isSittingOut)}
                          title={
                            isSittingOut && p.balance <= 0
                              ? 'Rebuy chips first before reactivating'
                              : isSittingOut
                              ? 'Reactivate player'
                              : 'Mark player sitting out'
                          }
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                            isSittingOut
                              ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-400 hover:bg-emerald-500/20'
                              : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-amber-400 hover:text-amber-300'
                          }`}
                        >
                          {isSittingOut ? (
                            <>
                              <PlayCircle className="w-3.5 h-3.5" />
                              <span>Reactivate</span>
                            </>
                          ) : (
                            <>
                              <PauseCircle className="w-3.5 h-3.5" />
                              <span>Sit Out</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={!canRemove}
                          onClick={() => handleRemove(p.profileId)}
                          title={
                            sortedSeats.length <= 2
                              ? 'Minimum 2 players required'
                              : hasChipsInPot
                              ? 'Finish current hand pot before removing'
                              : 'Cash out to Bank and remove from table'
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/20 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>

                    {rebuyTargetId === p.profileId && (
                      <form
                        onSubmit={(e) => handleRebuy(e, p.profileId)}
                        className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-subtle)]"
                      >
                        <label className="text-xs text-[var(--text-secondary)]">
                          Rebuy Chips:
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={rebuyAmount}
                          onChange={(e) => {
                            const raw = Number(e.target.value);
                            setRebuyAmount(Number.isFinite(raw) ? Math.max(1, Math.round(raw)) : 1);
                          }}
                          className="w-28 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono-tabular text-xs font-bold text-[var(--text-primary)]"
                        />
                        <button
                          type="submit"
                          className="luxury-gold-btn rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
                        >
                          Confirm Rebuy
                        </button>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Add Player to Open Seat */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--gold-accent)]">
              Add Player to Available Seat
            </h3>

            {openSeatsCount <= 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                All 8 seats are currently occupied. Remove a departed player to open a seat.
              </p>
            ) : (
              <form onSubmit={handleAddSeat} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                      Select Saved Player
                    </label>
                    <SelectDropdown
                      ariaLabel="Select Saved Player"
                      value={selectedProfileId}
                      onChange={(val) => {
                        setSelectedProfileId(val);
                        if (val) setNewPlayerName('');
                      }}
                      disabled={availableSavedPlayers.length === 0 || newPlayerName.trim().length > 0}
                      placeholder={
                        availableSavedPlayers.length === 0
                          ? 'No unseated saved players'
                          : 'Choose saved player...'
                      }
                      options={
                        availableSavedPlayers.length === 0
                          ? [{ value: '', label: 'No unseated saved players' }]
                          : [
                              { value: '', label: 'Choose saved player...' },
                              ...availableSavedPlayers.map((sp) => ({
                                value: sp.id,
                                label: sp.name,
                              })),
                            ]
                      }
                      size="sm"
                      triggerClassName="rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                      Or Create New Player
                    </label>
                    <input
                      type="text"
                      value={newPlayerName}
                      onChange={(e) => {
                        setNewPlayerName(e.target.value);
                        if (e.target.value) setSelectedProfileId('');
                      }}
                      maxLength={28}
                      placeholder="New player name..."
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                      Buy-In From Vault Bank
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={buyInAmount}
                      onChange={(e) => {
                        const raw = Number(e.target.value);
                        setBuyInAmount(Number.isFinite(raw) ? Math.max(1, Math.round(raw)) : 1);
                      }}
                      className="w-36 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-tabular text-xs font-bold text-[var(--text-primary)]"
                    />
                  </div>

                  <button
                    type="submit"
                    className="luxury-gold-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Seat Player</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
