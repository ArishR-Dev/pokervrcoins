import React, { useState } from 'react';
import { Edit2, History, Plus, Search, Trash2, UserPlus, X } from 'lucide-react';
import { CompletedGameSummary, PlayerProfile } from '../../types/poker';
import {
  formatChips,
  formatShortDate,
  formatSignedChips,
  PLAYER_AVATAR_COLORS,
} from '../../utils/format';
import { ConfirmDialog } from '../ui/ConfirmDialog';

interface PlayersViewProps {
  players: PlayerProfile[];
  history: CompletedGameSummary[];
  activePlayerIds: string[];
  onAddPlayer: (name: string, color: string) => void;
  onEditPlayer: (id: string, name: string, color: string) => void;
  onDeletePlayer: (id: string) => void;
}

export const PlayersView: React.FC<PlayersViewProps> = ({
  players,
  history,
  activePlayerIds,
  onAddPlayer,
  onEditPlayer,
  onDeletePlayer,
}) => {
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(PLAYER_AVATAR_COLORS[0]);
  const [search, setSearch] = useState('');
  const [editingPlayer, setEditingPlayer] = useState<PlayerProfile | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState(PLAYER_AVATAR_COLORS[0]);
  const [deleteTarget, setDeleteTarget] = useState<PlayerProfile | null>(null);
  const [historyPlayer, setHistoryPlayer] = useState<PlayerProfile | null>(null);
  const [formError, setFormError] = useState('');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setFormError('Enter a player name.');
      return;
    }
    if (players.some((p) => p.name.toLowerCase() === trimmed.toLowerCase())) {
      setFormError('A saved player with this name already exists.');
      return;
    }
    setFormError('');
    onAddPlayer(trimmed, newColor);
    setNewName('');
    setNewColor(PLAYER_AVATAR_COLORS[(players.length + 1) % PLAYER_AVATAR_COLORS.length]);
  };

  const openEdit = (p: PlayerProfile) => {
    setEditingPlayer(p);
    setEditName(p.name);
    setEditColor(p.avatarColor);
  };

  const saveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlayer) return;
    const trimmed = editName.trim();
    if (!trimmed) return;
    if (
      players.some(
        (p) => p.id !== editingPlayer.id && p.name.toLowerCase() === trimmed.toLowerCase()
      )
    ) {
      setFormError('Another player already uses that name.');
      return;
    }
    onEditPlayer(editingPlayer.id, trimmed, editColor);
    setEditingPlayer(null);
    setFormError('');
  };

  const filtered = players.filter((p) =>
    p.name.toLowerCase().includes(search.trim().toLowerCase())
  );

  const playerGames = historyPlayer
    ? history
        .map((g) => ({
          game: g,
          summary: g.players.find((gp) => gp.profileId === historyPlayer.id),
        }))
        .filter((x) => Boolean(x.summary))
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
            Saved Players
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Manage local player profiles, track session performance, and build rosters for 2–8 players.
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter players..."
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-9 pr-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#D4AF37]"
          />
        </div>
      </div>

      {/* Add Player Form */}
      <form
        onSubmit={handleCreate}
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
      >
        <div className="flex flex-col md:flex-row md:items-end gap-4">
          <div className="flex-1">
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Player Name
            </label>
            <input
              type="text"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                if (formError) setFormError('');
              }}
              maxLength={28}
              placeholder="e.g. Alex, Jordan, Priya"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Seat Marker Color
            </label>
            <div className="flex items-center gap-2 h-[42px]">
              {PLAYER_AVATAR_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setNewColor(color)}
                  className={`w-6 h-6 rounded-full transition-transform cursor-pointer ${
                    newColor === color ? 'ring-2 ring-[#D4AF37] scale-110' : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: color }}
                  aria-label={`Select color ${color}`}
                />
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#0B0D0E] hover:bg-[#E6C665] transition-colors cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add Player</span>
          </button>
        </div>
        {formError && <p className="mt-2 text-xs text-red-400">{formError}</p>}
      </form>

      {/* Player Roster Grid */}
      {filtered.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((player) => {
            const isSeatedInActive = activePlayerIds.includes(player.id);
            return (
              <div
                key={player.id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold text-white shrink-0 border border-white/15"
                      style={{ backgroundColor: player.avatarColor }}
                    >
                      {player.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-semibold text-[var(--text-primary)] truncate">
                        {player.name}
                      </h3>
                      <p className="text-xs text-[var(--text-muted)]">
                        Added {formatShortDate(player.createdAt)}
                        {isSeatedInActive ? ' · At active table' : ''}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[var(--border-subtle)] text-xs">
                  <div>
                    <span className="block text-[var(--text-muted)]">Games</span>
                    <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                      {player.gamesPlayed}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[var(--text-muted)]">Hands Won</span>
                    <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                      {player.handsWon}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[var(--text-muted)]">Net Chips</span>
                    <span
                      className={`font-mono-tabular font-semibold ${
                        player.totalNetWinnings > 0
                          ? 'text-emerald-500'
                          : player.totalNetWinnings < 0
                          ? 'text-red-400'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {formatSignedChips(player.totalNetWinnings)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={() => setHistoryPlayer(player)}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>History</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(player)}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSeatedInActive}
                    onClick={() => setDeleteTarget(player)}
                    title={isSeatedInActive ? 'Cannot delete while seated in an active game' : 'Delete player'}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/10 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-12 px-6 text-center space-y-2">
          <Plus className="w-8 h-8 mx-auto text-[var(--text-muted)] opacity-60" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            {players.length === 0 ? 'No saved players yet' : 'No players match your filter'}
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            Add at least 2 players above to configure your first PokerVault session.
          </p>
        </div>
      )}

      {/* Edit Player Modal */}
      {editingPlayer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <form
            onSubmit={saveEdit}
            className="w-full max-w-md rounded-xl border border-[#D4AF37]/30 bg-[var(--bg-elevated)] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
                Edit Player
              </h3>
              <button
                type="button"
                onClick={() => setEditingPlayer(null)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Player Name
              </label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                maxLength={28}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Seat Marker Color
              </label>
              <div className="flex items-center gap-2">
                {PLAYER_AVATAR_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setEditColor(color)}
                    className={`w-6 h-6 rounded-full cursor-pointer ${
                      editColor === color ? 'ring-2 ring-[#D4AF37] scale-110' : 'opacity-75'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditingPlayer(null)}
                className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-sm text-[var(--text-secondary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#D4AF37] px-4 py-2 text-sm font-semibold text-[#0B0D0E] hover:bg-[#E6C665] cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Player History Modal */}
      {historyPlayer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl border border-[#D4AF37]/30 bg-[var(--bg-elevated)] p-6 shadow-2xl space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  {historyPlayer.name} — Session History
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {historyPlayer.gamesPlayed} games · {historyPlayer.handsWon} hands won · Net{' '}
                  {formatSignedChips(historyPlayer.totalNetWinnings)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryPlayer(null)}
                className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
              {playerGames.length > 0 ? (
                playerGames.map(({ game, summary }) => (
                  <div key={game.id} className="py-3 flex items-center justify-between text-sm">
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">
                        {formatShortDate(game.endedAt)} ·{' '}
                        <span className="capitalize">{game.bettingFormat.replace('-', ' ')}</span>
                      </p>
                      <p className="text-xs text-[var(--text-muted)] font-mono-tabular">
                        {game.handsPlayed} hands · Won {summary!.handsWon} · Final{' '}
                        {formatChips(summary!.finalBalance)}
                      </p>
                    </div>
                    <span
                      className={`font-mono-tabular font-semibold ${
                        summary!.netProfit > 0
                          ? 'text-emerald-500'
                          : summary!.netProfit < 0
                          ? 'text-red-400'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {formatSignedChips(summary!.netProfit)}
                    </span>
                  </div>
                ))
              ) : (
                <p className="py-8 text-center text-sm text-[var(--text-secondary)]">
                  No completed games recorded for {historyPlayer.name} yet.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Saved Player"
        message={`Remove ${deleteTarget?.name ?? ''} from your saved players list? Past game history records remain intact.`}
        confirmLabel="Delete Player"
        destructive
        onConfirm={() => {
          if (deleteTarget) onDeletePlayer(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
