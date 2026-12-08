import React, { useState } from 'react';
import { Edit2, History, Plus, Search, Trash2, UserPlus } from 'lucide-react';
import { CompletedGameSummary, PlayerProfile } from '../../types/poker';
import {
  formatChips,
  formatShortDate,
  formatSignedChips,
  PLAYER_AVATAR_COLORS,
} from '../../utils/format';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { MobileBottomSheet } from './MobileBottomSheet';

interface MobilePlayersViewProps {
  players: PlayerProfile[];
  history: CompletedGameSummary[];
  activePlayerIds: string[];
  onAddPlayer: (name: string, color: string) => void;
  onEditPlayer: (id: string, name: string, color: string) => void;
  onDeletePlayer: (id: string) => void;
}

export const MobilePlayersView: React.FC<MobilePlayersViewProps> = ({
  players,
  history,
  activePlayerIds,
  onAddPlayer,
  onEditPlayer,
  onDeletePlayer,
}) => {
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(PLAYER_AVATAR_COLORS[0]);
  const [formError, setFormError] = useState('');

  const [editingPlayer, setEditingPlayer] = useState<PlayerProfile | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState(PLAYER_AVATAR_COLORS[0]);
  const [deleteTarget, setDeleteTarget] = useState<PlayerProfile | null>(null);
  const [historyPlayer, setHistoryPlayer] = useState<PlayerProfile | null>(null);

  const filtered = players.filter((p) =>
    p.name.toLowerCase().includes(search.trim().toLowerCase())
  );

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
    setAddOpen(false);
  };

  const openEdit = (p: PlayerProfile) => {
    setFormError('');
    setEditingPlayer(p);
    setEditName(p.name);
    setEditColor(p.avatarColor);
  };

  const saveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlayer) return;
    const trimmed = editName.trim();
    if (!trimmed) {
      setFormError('Enter a player name.');
      return;
    }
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

  const playerGames = historyPlayer
    ? history
        .map((g) => ({
          game: g,
          summary: g.players.find((gp) => gp.profileId === historyPlayer.id),
        }))
        .filter((x) => Boolean(x.summary))
    : [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-xl font-bold text-[var(--text-primary)]">
            Saved Players
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            {players.length} saved · Track stats and reuse rosters
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setFormError('');
            setAddOpen(true);
          }}
          className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-3.5 py-2 text-xs font-bold text-[#0B0D0E] active:scale-[0.98] transition-transform whitespace-nowrap shrink-0 cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>Add Player</span>
        </button>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search players..."
          className="w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-10 pr-3.5 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#D4AF37]"
        />
      </div>

      {filtered.length > 0 ? (
        <div className="space-y-2.5">
          {filtered.map((player) => {
            const isSeatedInActive = activePlayerIds.includes(player.id);
            return (
              <div
                key={player.id}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold text-white shrink-0 border border-white/15"
                      style={{ backgroundColor: player.avatarColor }}
                    >
                      {player.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {player.name}
                      </h2>
                      <p className="text-xs text-[var(--text-muted)]">
                        Added {formatShortDate(player.createdAt)}
                        {isSeatedInActive ? ' · Seated now' : ''}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`font-mono-tabular text-sm font-bold shrink-0 ${
                      player.totalNetWinnings > 0
                        ? 'text-emerald-500'
                        : player.totalNetWinnings < 0
                        ? 'text-red-400'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {formatSignedChips(player.totalNetWinnings)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <span className="text-xs text-[var(--text-secondary)] font-mono-tabular">
                    {player.gamesPlayed} games · {player.handsWon} wins
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setHistoryPlayer(player)}
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1 rounded-xl px-2.5 text-xs font-medium text-[var(--text-secondary)] active:bg-white/10 cursor-pointer"
                    >
                      <History className="w-4 h-4" />
                      <span>Stats</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(player)}
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1 rounded-xl px-2.5 text-xs font-medium text-[var(--text-secondary)] active:bg-white/10 cursor-pointer"
                    >
                      <Edit2 className="w-4 h-4" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      disabled={isSeatedInActive}
                      onClick={() => setDeleteTarget(player)}
                      aria-label={`Delete ${player.name}`}
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-red-400 disabled:opacity-35 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-10 px-4 text-center space-y-2">
          <Plus className="w-8 h-8 mx-auto text-[var(--text-muted)] opacity-60" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            {players.length === 0 ? 'No saved players yet' : 'No players match your search'}
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            Tap Add Player to create your roster for 2–8 player sessions.
          </p>
        </div>
      )}

      {/* Add Player Bottom Sheet */}
      <MobileBottomSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Player"
        subtitle="Create a saved profile for local tables"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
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
              className="w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
              Seat Color
            </label>
            <div className="flex flex-wrap gap-3">
              {PLAYER_AVATAR_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setNewColor(color)}
                  className={`w-10 h-10 rounded-full transition-transform cursor-pointer ${
                    newColor === color ? 'ring-2 ring-[#D4AF37] scale-110' : 'opacity-75'
                  }`}
                  style={{ backgroundColor: color }}
                  aria-label={`Select color ${color}`}
                />
              ))}
            </div>
          </div>

          {formError && <p className="text-xs text-red-400">{formError}</p>}

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-xl bg-[#D4AF37] px-4 py-3 text-sm font-bold text-[#0B0D0E] cursor-pointer"
          >
            Save Player
          </button>
        </form>
      </MobileBottomSheet>

      {/* Edit Player Bottom Sheet */}
      <MobileBottomSheet
        open={Boolean(editingPlayer)}
        onClose={() => setEditingPlayer(null)}
        title="Edit Player"
      >
        <form onSubmit={saveEdit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Player Name
            </label>
            <input
              type="text"
              value={editName}
              onChange={(e) => {
                setEditName(e.target.value);
                if (formError) setFormError('');
              }}
              maxLength={28}
              className="w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
              Seat Color
            </label>
            <div className="flex flex-wrap gap-3">
              {PLAYER_AVATAR_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setEditColor(color)}
                  className={`w-10 h-10 rounded-full cursor-pointer ${
                    editColor === color ? 'ring-2 ring-[#D4AF37] scale-110' : 'opacity-75'
                  }`}
                  style={{ backgroundColor: color }}
                  aria-label={`Select color ${color}`}
                />
              ))}
            </div>
          </div>

          {formError && <p className="text-xs text-red-400">{formError}</p>}

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setEditingPlayer(null)}
              className="min-h-[46px] rounded-xl border border-[var(--border-subtle)] text-sm font-medium text-[var(--text-secondary)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[46px] rounded-xl bg-[#D4AF37] text-sm font-bold text-[#0B0D0E] cursor-pointer"
            >
              Save
            </button>
          </div>
        </form>
      </MobileBottomSheet>

      {/* Player History Bottom Sheet */}
      <MobileBottomSheet
        open={Boolean(historyPlayer)}
        onClose={() => setHistoryPlayer(null)}
        title={historyPlayer ? `${historyPlayer.name} — Stats` : 'Stats'}
        subtitle={
          historyPlayer
            ? `${historyPlayer.gamesPlayed} games · ${historyPlayer.handsWon} wins · Net ${formatSignedChips(historyPlayer.totalNetWinnings)}`
            : undefined
        }
      >
        {playerGames.length > 0 ? (
          <div className="divide-y divide-[var(--border-subtle)]">
            {playerGames.map(({ game, summary }) => (
              <div key={game.id} className="py-3 flex items-center justify-between gap-2 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-[var(--text-primary)] truncate">
                    {formatShortDate(game.endedAt)} ·{' '}
                    <span className="capitalize">{game.bettingFormat.replace('-', ' ')}</span>
                  </p>
                  <p className="text-xs text-[var(--text-muted)] font-mono-tabular">
                    {game.handsPlayed} hands · Won {summary!.handsWon} · Final{' '}
                    {formatChips(summary!.finalBalance)}
                  </p>
                </div>
                <span
                  className={`font-mono-tabular font-semibold shrink-0 ${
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
            ))}
          </div>
        ) : (
          <p className="py-8 text-center text-sm text-[var(--text-secondary)]">
            No completed games recorded for {historyPlayer?.name} yet.
          </p>
        )}
      </MobileBottomSheet>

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
