import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Sparkles, X } from 'lucide-react';
import { makeChangeWithBank } from '../../engine/bankEngine';
import {
  ChipCountItem,
  findExactSubset,
  normalizeInventory,
  subtractInventory,
} from '../../engine/chipInventory';
import { ActiveGame, AppSettings } from '../../types/poker';
import { formatChips } from '../../utils/format';
import { PokerChip } from '../ui/PokerChip';

interface MakeChangeModalProps {
  open: boolean;
  game: ActiveGame;
  settings: AppSettings;
  defaultPlayerId?: string;
  lockedPlayerId?: string;
  onApplyGame: (
    updated: ActiveGame,
    flight?: { from: string; toPlayerId: string; amount: number }
  ) => void;
  onSubmitRemote?: (
    playerId: string,
    giveItems: ChipCountItem[],
    receiveItems: ChipCountItem[]
  ) => void;
  onError: (msg: string) => void;
  onClose: () => void;
}

export const MakeChangeModal: React.FC<MakeChangeModalProps> = ({
  open,
  game,
  settings,
  defaultPlayerId,
  lockedPlayerId,
  onApplyGame,
  onSubmitRemote,
  onError,
  onClose,
}) => {
  const [playerId, setPlayerId] = useState(
    lockedPlayerId || defaultPlayerId || game.players[0]?.profileId || ''
  );
  const [giveMap, setGiveMap] = useState<Record<string, number>>({});
  const [receiveMap, setReceiveMap] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!open) return;
    setPlayerId(lockedPlayerId || defaultPlayerId || game.players[0]?.profileId || '');
    setGiveMap({});
    setReceiveMap({});
  }, [open, lockedPlayerId, defaultPlayerId, game.players]);

  const player = useMemo(
    () => game.players.find((p) => p.profileId === playerId) ?? game.players[0],
    [game.players, playerId]
  );

  const playerInv = useMemo(
    () =>
      player
        ? normalizeInventory(player.chipInventory, game.denominations)
        : {},
    [player, game.denominations]
  );

  const bankInv = useMemo(
    () => normalizeInventory(game.bankInventory, game.denominations),
    [game.bankInventory, game.denominations]
  );

  const giveItems = useMemo(
    () =>
      game.denominations
        .map((d) => ({ denomination: d, count: giveMap[d.id] ?? 0 }))
        .filter((i) => i.count > 0),
    [game.denominations, giveMap]
  );

  const receiveItems = useMemo(
    () =>
      game.denominations
        .map((d) => ({ denomination: d, count: receiveMap[d.id] ?? 0 }))
        .filter((i) => i.count > 0),
    [game.denominations, receiveMap]
  );

  const giveTotal = useMemo(
    () => giveItems.reduce((s, i) => s + i.denomination.value * i.count, 0),
    [giveItems]
  );
  const receiveTotal = useMemo(
    () => receiveItems.reduce((s, i) => s + i.denomination.value * i.count, 0),
    [receiveItems]
  );

  if (!open || !player) return null;

  const handleAutoBreak = () => {
    if (giveTotal <= 0) {
      onError('Tap at least one chip from the player stack first to auto-select change.');
      return;
    }
    // Exclude any single denomination equal to giveTotal so Bank breaks into smaller chips when available
    const maxGiveVal = Math.max(...giveItems.map((i) => i.denomination.value));
    const smallerOnlyInv = { ...bankInv };
    for (const d of game.denominations) {
      if (d.value >= maxGiveVal) {
        smallerOnlyInv[d.id] = 0;
      }
    }
    const subset =
      findExactSubset(smallerOnlyInv, giveTotal, game.denominations) ??
      findExactSubset(
        subtractInventory(
          bankInv,
          Object.fromEntries(
            game.denominations.map((d) => [d.id, 0])
          ),
          game.denominations
        ),
        giveTotal,
        game.denominations
      );

    if (!subset) {
      onError('Insufficient chip denominations in Bank to auto-break that amount.');
      return;
    }
    setReceiveMap(subset);
  };

  const handleExchange = () => {
    try {
      const updated = makeChangeWithBank(game, player.profileId, giveItems, receiveItems);
      if (onSubmitRemote) {
        onSubmitRemote(player.profileId, giveItems, receiveItems);
      } else {
        onApplyGame(updated, {
          from: 'bank',
          toPlayerId: player.profileId,
          amount: giveTotal,
        });
      }
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to make change.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2.5 sm:p-4 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-lg max-h-[92dvh] flex flex-col rounded-2xl border border-[#D4AF37]/45 bg-[var(--bg-elevated)] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Make Change with Chip Bank
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Swap equal chip value without altering total table supply.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Player Exchanging Chips
            </label>
            <select
              value={player.profileId}
              disabled={Boolean(lockedPlayerId)}
              onChange={(e) => {
                setPlayerId(e.target.value);
                setGiveMap({});
              }}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] disabled:opacity-75"
            >
              {game.players.map((p) => (
                <option key={p.profileId} value={p.profileId}>
                  {p.name} ({formatChips(p.balance)} chips)
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                1. {player.name} Gives to Bank
              </span>
              <span className="font-mono-tabular font-bold text-[#E6C665]">
                {formatChips(giveTotal)}
              </span>
            </div>
            <div className="flex flex-wrap gap-2 p-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
              {game.denominations.map((d) => {
                const owned = playerInv[d.id] ?? 0;
                const picked = giveMap[d.id] ?? 0;
                return (
                  <div key={`mc-give-${d.id}`} className="flex flex-col items-center gap-1">
                    <button
                      type="button"
                      disabled={picked >= owned}
                      onClick={() =>
                        setGiveMap((prev) => ({
                          ...prev,
                          [d.id]: Math.min(owned, (prev[d.id] ?? 0) + 1),
                        }))
                      }
                      className="disabled:opacity-25 cursor-pointer"
                    >
                      <PokerChip
                        value={d.value}
                        color={d.color}
                        accentColor={d.accentColor}
                        appearance={settings.chipAppearance}
                        size={38}
                        thickness={3}
                      />
                    </button>
                    <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                      {picked}/{owned}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                2. Bank Gives Back ({formatChips(game.bankBalance)} in Bank)
              </span>
              <div className="flex items-center gap-2">
                {giveTotal > 0 && (
                  <button
                    type="button"
                    onClick={handleAutoBreak}
                    className="inline-flex items-center gap-1 rounded border border-[#D4AF37]/40 px-2 py-0.5 text-[11px] font-medium text-[#E6C665] hover:bg-[#D4AF37]/15 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Auto-Fill Change</span>
                  </button>
                )}
                <span className="font-mono-tabular font-bold text-emerald-400">
                  {formatChips(receiveTotal)}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 p-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
              {game.denominations.map((d) => {
                const owned = bankInv[d.id] ?? 0;
                const picked = receiveMap[d.id] ?? 0;
                return (
                  <div key={`mc-rec-${d.id}`} className="flex flex-col items-center gap-1">
                    <button
                      type="button"
                      disabled={picked >= owned}
                      onClick={() =>
                        setReceiveMap((prev) => ({
                          ...prev,
                          [d.id]: Math.min(owned, (prev[d.id] ?? 0) + 1),
                        }))
                      }
                      className="disabled:opacity-25 cursor-pointer"
                    >
                      <PokerChip
                        value={d.value}
                        color={d.color}
                        accentColor={d.accentColor}
                        appearance={settings.chipAppearance}
                        size={38}
                        thickness={3}
                      />
                    </button>
                    <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                      {picked}/{owned}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between text-xs pt-1">
            <button
              type="button"
              onClick={() => {
                setGiveMap({});
                setReceiveMap({});
              }}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Reset Selection
            </button>
            <span
              className={`font-mono-tabular font-semibold ${
                giveTotal > 0 && giveTotal === receiveTotal
                  ? 'text-emerald-400'
                  : 'text-amber-400'
              }`}
            >
              {giveTotal === receiveTotal
                ? giveTotal > 0
                  ? `Balanced (${formatChips(giveTotal)})`
                  : 'Pick equal chip totals'
                : `Difference: ${formatChips(Math.abs(giveTotal - receiveTotal))}`}
            </span>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={giveTotal <= 0 || giveTotal !== receiveTotal}
            onClick={handleExchange}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#0B0D0E] hover:bg-[#E6C665] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>Confirm Exchange</span>
          </button>
        </div>
      </div>
    </div>
  );
};
