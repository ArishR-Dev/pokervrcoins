import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowLeftRight,
  CheckCircle2,
  Coins,
  RotateCcw,
  ShieldCheck,
  Undo2,
} from 'lucide-react';
import {
  collectChipsToBank,
  createAuditedAdjustment,
  distributeChipsFromBank,
  makeChangeWithBank,
  reconcileChipSupply,
  transferChipsBetweenPlayers,
} from '../../engine/bankEngine';
import {
  hasInventory,
  inventoryToItems,
  itemsToInventory,
  normalizeInventory,
} from '../../engine/chipInventory';
import { ActiveGame, AppSection, AppSettings } from '../../types/poker';
import { formatChips, formatDateTime } from '../../utils/format';
import { SoundType } from '../../utils/sound';
import { ActiveChipDrag, DropTargetInfo, useChipDrag } from '../chips/ChipDragProvider';
import { ToastPayload, ToastType } from '../ui/ConfirmDialog';
import { ChipStack, PokerChip } from '../ui/PokerChip';
import { SelectDropdown } from '../ui/SelectDropdown';

interface ChipBankViewProps {
  game: ActiveGame;
  settings: AppSettings;
  onUpdateGame: (game: ActiveGame, sound?: SoundType) => void;
  onNavigate: (section: AppSection) => void;
  onNotify: (input: string | ToastPayload, type?: ToastType) => void;
}

type BankMode = 'distribute' | 'collect' | 'transfer' | 'return' | 'change';

export const ChipBankView: React.FC<ChipBankViewProps> = ({
  game,
  settings,
  onUpdateGame,
  onNavigate,
  onNotify,
}) => {
  const { activeDrag, hoveredTarget, isHoveredValid, startDrag, registerValidator, registerDropHandler } =
    useChipDrag();

  const [mode, setMode] = useState<BankMode>('distribute');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>(
    game.players[0]?.profileId ?? ''
  );
  const [toPlayerId, setToPlayerId] = useState<string>(
    game.players[1]?.profileId ?? game.players[0]?.profileId ?? ''
  );
  const [amount, setAmount] = useState<number>(game.startingStack);
  const [mintIfShort, setMintIfShort] = useState<boolean>(true);
  const [note, setNote] = useState<string>('');

  // Multi-chip bundle & multiplier ("all" = entire stack) for Bank Drag-and-Drop
  const [dragMultiplier, setDragMultiplier] = useState<1 | 2 | 5 | 'all'>(1);
  const [bundleMode, setBundleMode] = useState(false);
  const [bankBundle, setBankBundle] = useState<Record<string, number>>({});
  const [lastUndoTxId, setLastUndoTxId] = useState<string | null>(null);

  // Make Change state
  const [changeGiveMap, setChangeGiveMap] = useState<Record<string, number>>({});
  const [changeReceiveMap, setChangeReceiveMap] = useState<Record<string, number>>({});

  const [adjustTxId, setAdjustTxId] = useState<string | null>(null);
  const [adjustReason, setAdjustReason] = useState<string>('');

  const reconciliation = useMemo(() => reconcileChipSupply(game), [game]);
  const bankInv = useMemo(
    () => normalizeInventory(game.bankInventory, game.denominations),
    [game.bankInventory, game.denominations]
  );
  const bankOwnedItems = useMemo(
    () => inventoryToItems(bankInv, game.denominations),
    [bankInv, game.denominations]
  );

  const selectedPlayer = useMemo(
    () => game.players.find((p) => p.profileId === selectedPlayerId) ?? game.players[0],
    [game.players, selectedPlayerId]
  );

  const changeGiveItems = useMemo(
    () =>
      game.denominations
        .map((d) => ({ denomination: d, count: changeGiveMap[d.id] ?? 0 }))
        .filter((i) => i.count > 0),
    [game.denominations, changeGiveMap]
  );
  const changeReceiveItems = useMemo(
    () =>
      game.denominations
        .map((d) => ({ denomination: d, count: changeReceiveMap[d.id] ?? 0 }))
        .filter((i) => i.count > 0),
    [game.denominations, changeReceiveMap]
  );
  const changeGiveTotal = useMemo(
    () => changeGiveItems.reduce((s, i) => s + i.denomination.value * i.count, 0),
    [changeGiveItems]
  );
  const changeReceiveTotal = useMemo(
    () => changeReceiveItems.reduce((s, i) => s + i.denomination.value * i.count, 0),
    [changeReceiveItems]
  );

  const bundleItems = useMemo(
    () =>
      game.denominations
        .map((d) => ({ denomination: d, count: bankBundle[d.id] ?? 0 }))
        .filter((i) => i.count > 0),
    [game.denominations, bankBundle]
  );

  const bundleTotal = useMemo(
    () => bundleItems.reduce((s, i) => s + i.denomination.value * i.count, 0),
    [bundleItems]
  );

  // Register pointer drop validation and atomic transaction execution
  useEffect(() => {
    const unregVal = registerValidator((drag: ActiveChipDrag, target: DropTargetInfo) => {
      const dragInv = itemsToInventory(drag.items, game.denominations);

      if (target.kind === 'player') {
        if (drag.sourceKind === 'bank') {
          if (!mintIfShort && !hasInventory(bankInv, dragInv, game.denominations)) {
            return { valid: false, reason: 'Bank lacks those exact chips (enable Mint or Make Change)' };
          }
          return { valid: true };
        }
        if (drag.sourceKind === 'player') {
          if (drag.sourceId === target.id) {
            return { valid: false, reason: 'Same player' };
          }
          const sender = game.players.find((p) => p.profileId === drag.sourceId);
          if (
            !sender ||
            sender.balance < drag.totalAmount ||
            !hasInventory(normalizeInventory(sender.chipInventory, game.denominations), dragInv, game.denominations)
          ) {
            return { valid: false, reason: 'Exceeds player chip inventory' };
          }
          return { valid: true };
        }
      }

      if (target.kind === 'bank') {
        if (drag.sourceKind !== 'player') {
          return { valid: false, reason: 'Drop player chips here to return to Bank' };
        }
        const sender = game.players.find((p) => p.profileId === drag.sourceId);
        if (
          !sender ||
          sender.balance < drag.totalAmount ||
          !hasInventory(normalizeInventory(sender.chipInventory, game.denominations), dragInv, game.denominations)
        ) {
          return { valid: false, reason: 'Exceeds player chip inventory' };
        }
        return { valid: true };
      }

      return { valid: false };
    });

    const unregDrop = registerDropHandler((drag: ActiveChipDrag, target: DropTargetInfo) => {
      try {
        if (drag.sourceKind === 'bank' && target.kind === 'player') {
          const updated = distributeChipsFromBank(
            game,
            target.id,
            drag.totalAmount,
            mintIfShort,
            `Drag-issued ${formatChips(drag.totalAmount)} from Bank`,
            drag.items
          );
          setLastUndoTxId(updated.ledger[updated.ledger.length - 1]?.id ?? null);
          setBankBundle({});
          const bankDragCount = drag.items.reduce((s, i) => s + i.count, 0);
          onUpdateGame(updated, bankDragCount > 1 ? 'chip-stack' : 'chip');
          onNotify({
            type: 'success',
            title: 'Chips distributed successfully',
            description: `Issued ${formatChips(drag.totalAmount)} to ${target.label}.`,
          });
          return;
        }

        if (drag.sourceKind === 'player' && target.kind === 'player' && drag.sourceId !== target.id) {
          const updated = transferChipsBetweenPlayers(
            game,
            drag.sourceId,
            target.id,
            drag.totalAmount,
            `Drag transfer (${formatChips(drag.totalAmount)})`,
            drag.items
          );
          setLastUndoTxId(updated.ledger[updated.ledger.length - 1]?.id ?? null);
          const pDragCount = drag.items.reduce((s, i) => s + i.count, 0);
          onUpdateGame(updated, pDragCount > 1 ? 'chip-stack' : 'chip');
          onNotify({
            type: 'success',
            title: 'Chips distributed successfully',
            description: `Transferred ${formatChips(drag.totalAmount)} from ${drag.sourceLabel} to ${target.label}.`,
          });
          return;
        }

        if (drag.sourceKind === 'player' && target.kind === 'bank') {
          const player = game.players.find((p) => p.profileId === drag.sourceId);
          if (!player) return;
          const updated = collectChipsToBank(
            game,
            drag.sourceId,
            drag.totalAmount,
            drag.totalAmount === player.balance,
            `Drag returned ${formatChips(drag.totalAmount)} to Bank`,
            drag.items
          );
          setLastUndoTxId(updated.ledger[updated.ledger.length - 1]?.id ?? null);
          const bReturnCount = drag.items.reduce((s, i) => s + i.count, 0);
          onUpdateGame(updated, bReturnCount > 1 ? 'chip-stack' : 'chip');
          onNotify({
            type: 'info',
            title: 'Chips returned to Bank',
            description: `Returned ${formatChips(drag.totalAmount)} from ${drag.sourceLabel}.`,
          });
        }
      } catch (err) {
        onNotify({
          type: 'error',
          title: 'Invalid chip transfer',
          description: err instanceof Error ? err.message : 'Chip movement rejected.',
        });
      }
    });

    return () => {
      unregVal();
      unregDrop();
    };
  }, [registerValidator, registerDropHandler, game, bankInv, mintIfShort, onUpdateGame, onNotify]);

  const handleExecute = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      let updated: ActiveGame;
      if (mode === 'change') {
        updated = makeChangeWithBank(game, selectedPlayerId, changeGiveItems, changeReceiveItems);
        setChangeGiveMap({});
        setChangeReceiveMap({});
        onNotify({
          type: 'success',
          title: 'Chips distributed successfully',
          description: `Exchanged ${formatChips(changeGiveTotal)} chips for change with Bank.`,
        });
        onUpdateGame(updated, 'chip-stack');
        return;
      } else if (mode === 'distribute') {
        updated = distributeChipsFromBank(game, selectedPlayerId, amount, mintIfShort, note);
        onNotify({
          type: 'success',
          title: 'Chips distributed successfully',
          description: `Distributed ${formatChips(amount)} chips from Bank.`,
        });
      } else if (mode === 'collect') {
        updated = collectChipsToBank(game, selectedPlayerId, amount, false, note);
        onNotify({
          type: 'info',
          title: 'Chips returned to Bank',
          description: `Collected ${formatChips(amount)} chips to Bank.`,
        });
      } else if (mode === 'return') {
        const target = game.players.find((p) => p.profileId === selectedPlayerId);
        if (!target) throw new Error('Select a player.');
        const returnAmt = amount > 0 ? amount : target.balance;
        updated = collectChipsToBank(game, selectedPlayerId, returnAmt, true, note);
        onNotify({
          type: 'info',
          title: 'Chips returned to Bank',
          description: `Returned ${formatChips(returnAmt)} chips to Bank.`,
        });
      } else {
        updated = transferChipsBetweenPlayers(game, selectedPlayerId, toPlayerId, amount, note);
        onNotify({
          type: 'success',
          title: 'Chips distributed successfully',
          description: `Transferred ${formatChips(amount)} chips between players.`,
        });
      }
      setLastUndoTxId(updated.ledger[updated.ledger.length - 1]?.id ?? null);
      setNote('');
      onUpdateGame(updated, 'chip-stack');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bank operation failed.';
      const lower = msg.toLowerCase();
      if (lower.includes('denomination') || lower.includes('short') || lower.includes('change')) {
        onNotify({
          type: 'warning',
          title: 'Insufficient chip denominations',
          description: msg,
        });
      } else {
        onNotify({
          type: 'error',
          title: mode === 'transfer' ? 'Invalid chip transfer' : 'Chip transaction failed',
          description: msg,
        });
      }
    }
  };

  const handleUndoLastMovement = () => {
    if (!lastUndoTxId) return;
    try {
      const updated = createAuditedAdjustment(
        game,
        lastUndoTxId,
        'Undo accidental chip bank movement'
      );
      setLastUndoTxId(null);
      onUpdateGame(updated, 'click');
      onNotify({
        type: 'info',
        title: 'Transaction reversed',
        description: 'Reverted last chip movement with audited adjustment.',
      });
    } catch (err) {
      onNotify({
        type: 'error',
        title: 'Chip transaction failed',
        description: err instanceof Error ? err.message : 'Unable to undo movement.',
      });
    }
  };

  const handleAuditAdjust = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTxId) return;
    try {
      const updated = createAuditedAdjustment(game, adjustTxId, adjustReason);
      setAdjustTxId(null);
      setAdjustReason('');
      onUpdateGame(updated, 'click');
      onNotify({
        type: 'success',
        title: 'Session saved',
        description: 'Audited ledger adjustment recorded.',
      });
    } catch (err) {
      onNotify({
        type: 'error',
        title: 'Chip transaction failed',
        description: err instanceof Error ? err.message : 'Adjustment failed.',
      });
    }
  };

  const reversibleTypes = new Set([
    'bank-distribute',
    'bank-collect',
    'bank-return',
    'player-transfer',
  ]);
  const reversedIds = new Set(
    game.ledger.map((t) => t.reversedTransactionId).filter(Boolean) as string[]
  );

  const isBankDropTargeted = hoveredTarget?.kind === 'bank';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
            Chip Bank &amp; Vault Ledger
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Drag single or bundled chips between the Bank and Players on mouse or touchscreens, with atomic ledger verification.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {lastUndoTxId && !reversedIds.has(lastUndoTxId) && (
            <button
              type="button"
              onClick={handleUndoLastMovement}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-amber-400 hover:bg-amber-500/20 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Undo Last Movement</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('table')}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--gold-accent)] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Table</span>
          </button>
        </div>
      </div>

      {/* Supply Reconciliation Strip (Bank card is a live Pointer Drop Target!) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          data-chip-drop-target="true"
          data-chip-drop-kind="bank"
          data-chip-drop-id="BANK"
          data-chip-drop-label="Chip Bank"
          className={`luxury-card celestial-prism-border rounded-xl border p-5 transition-all ${
            isBankDropTargeted
              ? isHoveredValid
                ? 'border-emerald-400 bg-emerald-500/15 ring-2 ring-emerald-400/50 scale-[1.02]'
                : 'border-red-400 bg-red-500/15'
              : activeDrag?.sourceKind === 'player'
              ? 'border-[var(--gold-accent)] bg-[var(--gold-accent)]/12 ring-2 ring-[var(--gold-accent)]/30'
              : 'border-[var(--border-subtle)]'
          }`}
        >
          <span className="text-xs text-[var(--text-muted)]">
            Bank Inventory{' '}
            {activeDrag?.sourceKind === 'player' ? '(Drop here to Return)' : ''}
          </span>
          <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-[var(--gold-accent)]">
            {formatChips(reconciliation.bankBalance)}
          </p>
        </div>
        <div className="luxury-card celestial-prism-border rounded-xl p-5">
          <span className="text-xs text-[var(--text-muted)]">Total Player Balances</span>
          <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-[var(--text-primary)]">
            {formatChips(reconciliation.totalPlayerBalances)}
          </p>
        </div>
        <div className="luxury-card celestial-prism-border rounded-xl p-5">
          <span className="text-xs text-[var(--text-muted)]">In Active Pot</span>
          <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-[var(--text-primary)]">
            {formatChips(reconciliation.totalPotChips)}
          </p>
        </div>
        <div className="luxury-card celestial-prism-border rounded-xl p-5">
          <span className="text-xs text-[var(--text-muted)]">Supply Reconciliation</span>
          <div className="mt-1.5 flex items-center gap-2">
            <ShieldCheck
              className={`w-5 h-5 ${
                reconciliation.isBalanced ? 'text-emerald-500' : 'text-red-400'
              }`}
            />
            <span className="font-mono-tabular text-lg font-bold text-[var(--text-primary)]">
              {reconciliation.isBalanced
                ? `${formatChips(reconciliation.expectedTotalSupply)} Balanced`
                : `Drift ${reconciliation.discrepancy}`}
            </span>
          </div>
        </div>
      </section>

      {/* Drag-and-Drop Vault Tray + Player Drop Cards */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-5">
          <div className="luxury-card celestial-prism-border rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                Bank Chip Tray (Drag to Any Player)
              </h2>
              <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-[11px]">
                {([1, 2, 5, 'all'] as const).map((mult) => (
                  <button
                    key={String(mult)}
                    type="button"
                    onClick={() => {
                      setBundleMode(false);
                      setDragMultiplier(mult);
                    }}
                    className={`px-2 py-1 rounded font-mono-tabular cursor-pointer ${
                      !bundleMode && dragMultiplier === mult
                        ? 'bg-[var(--gold-accent)] text-[var(--accent-ink)] font-bold'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {mult === 'all' ? 'All' : `${mult}×`}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setBundleMode((b) => !b)}
                  className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                    bundleMode
                      ? 'bg-[var(--gold-accent)] text-[var(--accent-ink)] font-bold'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Bundle
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
              {game.denominations.map((chip) => {
                const ownedInBank = bankInv[chip.id] ?? 0;
                const count = bundleMode
                  ? 1
                  : dragMultiplier === 'all'
                  ? Math.max(1, ownedInBank)
                  : dragMultiplier;
                const total = chip.value * count;
                const disabled = !mintIfShort && ownedInBank < (bundleMode ? 1 : count);

                return (
                  <div
                    key={chip.id}
                    className={`flex flex-col items-center gap-1 ${disabled ? 'opacity-35' : ''}`}
                  >
                    <PokerChip
                      value={chip.value}
                      color={chip.color}
                      accentColor={chip.accentColor}
                      appearance={settings.chipAppearance}
                      size={50}
                      thickness={4}
                      onPointerDown={
                        bundleMode || disabled
                          ? undefined
                          : (e) =>
                              startDrag(e, {
                                sourceKind: 'bank',
                                sourceId: 'BANK',
                                sourceLabel: 'Chip Bank',
                                items: [{ denomination: chip, count }],
                                totalAmount: total,
                              })
                      }
                      onClick={() => {
                        if (disabled) return;
                        if (bundleMode) {
                          const nextCount = (bankBundle[chip.id] ?? 0) + 1;
                          if (!mintIfShort && nextCount > ownedInBank) {
                            onNotify({
                              type: 'warning',
                              title: 'Insufficient chip denominations',
                              description: `Bank only holds ${ownedInBank}×${formatChips(chip.value)}.`,
                            });
                            return;
                          }
                          setBankBundle((prev) => ({
                            ...prev,
                            [chip.id]: nextCount,
                          }));
                        } else {
                          setAmount(total);
                        }
                      }}
                      title={
                        bundleMode
                          ? `Tap to add ${formatChips(chip.value)} to Bank bundle (${ownedInBank} in Bank)`
                          : `Drag ${count}×${formatChips(chip.value)} to player (${ownedInBank} in Bank)`
                      }
                    />
                    <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                      {bundleMode ? '+Add' : `${count}×`} {formatChips(chip.value)}
                    </span>
                    <span className="font-mono-tabular text-[9px] text-[var(--gold-accent)]">
                      ({ownedInBank} left)
                    </span>
                  </div>
                );
              })}
            </div>

            {bundleMode && (
              <div className="rounded-xl border border-[var(--gold-accent)]/40 bg-[var(--gold-accent)]/10 p-3 flex flex-wrap items-center justify-between gap-3">
                {bundleItems.length > 0 ? (
                  <div
                    onPointerDown={(e) =>
                      startDrag(e, {
                        sourceKind: 'bank',
                        sourceId: 'BANK',
                        sourceLabel: 'Chip Bank',
                        items: bundleItems,
                        totalAmount: bundleTotal,
                      })
                    }
                    className="touch-none cursor-grab active:cursor-grabbing flex items-center gap-2.5 rounded-lg bg-black/40 border border-[var(--gold-accent)] px-3 py-1.5"
                  >
                    <div className="flex -space-x-3">
                      {bundleItems.slice(0, 4).map((b) => (
                        <PokerChip
                          key={b.denomination.id}
                          value={b.denomination.value}
                          color={b.denomination.color}
                          accentColor={b.denomination.accentColor}
                          appearance={settings.chipAppearance}
                          size={30}
                          thickness={3}
                        />
                      ))}
                    </div>
                    <div className="text-xs">
                      <span className="font-mono-tabular font-bold text-[var(--gold-bright)]">
                        Drag {formatChips(bundleTotal)} Bundle
                      </span>
                      <span className="block text-[10px] text-[var(--text-secondary)]">
                        {bundleItems
                          .map((i) => `${i.count}×${formatChips(i.denomination.value)}`)
                          .join(' + ')}
                      </span>
                    </div>
                  </div>
                ) : (
                  <span className="text-xs text-[var(--text-secondary)]">
                    Tap denominations above to build a mixed-chip Bank bundle to drag onto a player.
                  </span>
                )}
                {bundleItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setBankBundle({})}
                    className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Clear Bundle
                  </button>
                )}
              </div>
            )}

            {/* Exact Bank Denomination Breakdown */}
            <div className="pt-1">
              <p className="text-xs font-medium text-[var(--text-secondary)] mb-2">
                Exact Bank Chip Inventory ({formatChips(game.bankBalance)} chips)
              </p>
              {bankOwnedItems.length > 0 ? (
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs font-mono-tabular text-[var(--text-primary)]">
                  {bankOwnedItems.map((item) => (
                    <span key={item.denomination.id}>
                      {item.count} × {formatChips(item.denomination.value)}{' '}
                      <span className="text-[var(--text-muted)]">
                        ({item.denomination.label})
                      </span>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">Bank inventory is currently 0.</p>
              )}
            </div>
          </div>

          {/* Player Balances & Touch-Ready Drop Targets */}
          <div className="luxury-card celestial-prism-border rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                Player Chip Stacks (Drag Between Players or to Bank)
              </h2>
              <span className="text-[11px] text-[var(--text-muted)]">
                {dragMultiplier === 'all'
                  ? 'Drags entire player chip stack'
                  : `Grabs ${dragMultiplier}× owned chip from stack`}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {game.players.map((p) => {
                const isTargeted =
                  hoveredTarget?.kind === 'player' && hoveredTarget.id === p.profileId;
                const canAcceptDrop =
                  Boolean(activeDrag) &&
                  (activeDrag?.sourceKind === 'bank' ||
                    (activeDrag?.sourceKind === 'player' && activeDrag.sourceId !== p.profileId));
                const pInv = normalizeInventory(p.chipInventory, game.denominations);
                const ownedItems = inventoryToItems(pInv, game.denominations);

                return (
                  <div
                    key={p.profileId}
                    data-chip-drop-target="true"
                    data-chip-drop-kind="player"
                    data-chip-drop-id={p.profileId}
                    data-chip-drop-label={p.name}
                    className={`rounded-xl border p-3.5 flex flex-col gap-2 transition-all ${
                      isTargeted
                        ? isHoveredValid
                          ? 'border-emerald-400 bg-emerald-500/15 ring-2 ring-emerald-400/50 scale-[1.02]'
                          : 'border-red-400 bg-red-500/15'
                        : canAcceptDrop
                        ? 'border-[var(--gold-accent)]/70 bg-[var(--gold-accent)]/10'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: p.avatarColor }}
                          />
                          <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                            {p.name}
                          </span>
                        </div>
                        <p className="mt-1 font-mono-tabular text-base font-bold text-[var(--gold-accent)]">
                          {formatChips(p.balance)}
                        </p>
                      </div>

                      <motion.div
                        key={`${p.profileId}-${p.balance}`}
                        initial={settings.animationsEnabled ? { scale: 0.9 } : false}
                        animate={{ scale: 1 }}
                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                        onPointerDown={(e) => {
                          if (p.balance <= 0 || ownedItems.length === 0) return;
                          if (dragMultiplier === 'all') {
                            startDrag(e, {
                              sourceKind: 'player',
                              sourceId: p.profileId,
                              sourceLabel: p.name,
                              items: ownedItems,
                              totalAmount: p.balance,
                              isFullStack: true,
                            });
                            return;
                          }
                          const highestOwned = ownedItems[ownedItems.length - 1];
                          const count = Math.min(dragMultiplier, highestOwned.count);
                          if (count <= 0) return;
                          startDrag(e, {
                            sourceKind: 'player',
                            sourceId: p.profileId,
                            sourceLabel: p.name,
                            items: [{ denomination: highestOwned.denomination, count }],
                            totalAmount: highestOwned.denomination.value * count,
                          });
                        }}
                        title={
                          p.balance > 0
                            ? dragMultiplier === 'all'
                              ? `Drag ${p.name}'s entire ${formatChips(p.balance)} stack`
                              : `Drag chips from ${p.name} to another player or Bank`
                            : `${p.name} has 0 chips`
                        }
                        className={
                          p.balance > 0
                            ? 'touch-none cursor-grab active:cursor-grabbing p-1 rounded hover:bg-black/10 dark:hover:bg-white/5'
                            : 'opacity-40'
                        }
                      >
                        {p.balance > 0 ? (
                          <ChipStack
                            amount={p.balance}
                            denominations={game.denominations}
                            inventory={pInv}
                            appearance={settings.chipAppearance}
                            chipSize={28}
                            maxChips={5}
                            showTotal={false}
                            animate={settings.animationsEnabled}
                          />
                        ) : (
                          <span className="text-xs text-[var(--text-muted)]">Empty</span>
                        )}
                      </motion.div>
                    </div>

                    {ownedItems.length > 0 && (
                      <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10px] font-mono-tabular text-[var(--text-muted)] border-t border-[var(--border-subtle)] pt-1.5">
                        {ownedItems.map((it) => (
                          <span key={it.denomination.id}>
                            {it.count}×{formatChips(it.denomination.value)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Precision Bank Transfer Form */}
        <div className="lg:col-span-5">
          <form
            onSubmit={handleExecute}
            className="luxury-card celestial-prism-border rounded-xl p-5 space-y-4"
          >
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              Chip Movement Console
            </h2>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 p-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
              {(
                [
                  { id: 'distribute', label: 'Distribute' },
                  { id: 'collect', label: 'Collect' },
                  { id: 'transfer', label: 'Transfer' },
                  { id: 'return', label: 'Return Chips' },
                  { id: 'change', label: 'Make Change' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMode(tab.id)}
                  className={`rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    mode === tab.id
                      ? 'bg-[var(--gold-accent)] text-[var(--accent-ink)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                {mode === 'distribute'
                  ? 'Recipient Player'
                  : mode === 'transfer'
                  ? 'From Player'
                  : 'Player'}
              </label>
              <SelectDropdown
                ariaLabel={
                  mode === 'distribute'
                    ? 'Recipient Player'
                    : mode === 'transfer'
                    ? 'From Player'
                    : 'Player'
                }
                value={selectedPlayerId}
                onChange={(val) => {
                  setSelectedPlayerId(val);
                  setChangeGiveMap({});
                }}
                options={game.players.map((p) => ({
                  value: p.profileId,
                  label: `${p.name} (${formatChips(p.balance)} chips)`,
                }))}
                triggerClassName="rounded-lg"
              />
            </div>

            {mode === 'change' && selectedPlayer ? (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--text-secondary)]">
                      {selectedPlayer.name} Gives to Bank
                    </span>
                    <span className="font-mono-tabular font-bold text-[var(--gold-bright)]">
                      {formatChips(changeGiveTotal)}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                    {game.denominations.map((d) => {
                      const owned = selectedPlayer.chipInventory?.[d.id] ?? 0;
                      const picked = changeGiveMap[d.id] ?? 0;
                      return (
                        <div key={`give-${d.id}`} className="flex flex-col items-center gap-1">
                          <button
                            type="button"
                            disabled={picked >= owned}
                            onClick={() =>
                              setChangeGiveMap((prev) => ({
                                ...prev,
                                [d.id]: Math.min(owned, (prev[d.id] ?? 0) + 1),
                              }))
                            }
                            className="disabled:opacity-30 cursor-pointer"
                          >
                            <PokerChip
                              value={d.value}
                              color={d.color}
                              accentColor={d.accentColor}
                              appearance={settings.chipAppearance}
                              size={36}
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
                      Bank Gives Back (Change)
                    </span>
                    <span className="font-mono-tabular font-bold text-emerald-400">
                      {formatChips(changeReceiveTotal)}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                    {game.denominations.map((d) => {
                      const owned = bankInv[d.id] ?? 0;
                      const picked = changeReceiveMap[d.id] ?? 0;
                      return (
                        <div key={`rec-${d.id}`} className="flex flex-col items-center gap-1">
                          <button
                            type="button"
                            disabled={picked >= owned}
                            onClick={() =>
                              setChangeReceiveMap((prev) => ({
                                ...prev,
                                [d.id]: Math.min(owned, (prev[d.id] ?? 0) + 1),
                              }))
                            }
                            className="disabled:opacity-30 cursor-pointer"
                          >
                            <PokerChip
                              value={d.value}
                              color={d.color}
                              accentColor={d.accentColor}
                              appearance={settings.chipAppearance}
                              size={36}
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

                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setChangeGiveMap({});
                      setChangeReceiveMap({});
                    }}
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Reset Selection
                  </button>
                  <span
                    className={`font-mono-tabular font-semibold ${
                      changeGiveTotal > 0 && changeGiveTotal === changeReceiveTotal
                        ? 'text-emerald-400'
                        : 'text-amber-400'
                    }`}
                  >
                    {changeGiveTotal === changeReceiveTotal
                      ? changeGiveTotal > 0
                        ? `Balanced (${formatChips(changeGiveTotal)})`
                        : 'Select chips to swap'
                      : `Difference: ${formatChips(Math.abs(changeGiveTotal - changeReceiveTotal))}`}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={changeGiveTotal <= 0 || changeGiveTotal !== changeReceiveTotal}
                  className="luxury-gold-btn w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <ArrowLeftRight className="w-4 h-4" />
                  <span>Exchange Equal Value Change</span>
                </button>
              </div>
            ) : (
              <>
                {mode === 'transfer' && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                      To Player
                    </label>
                    <SelectDropdown
                      ariaLabel="To Player"
                      value={toPlayerId}
                      onChange={setToPlayerId}
                      options={game.players.map((p) => ({
                        value: p.profileId,
                        label: `${p.name} (${formatChips(p.balance)} chips)`,
                      }))}
                      triggerClassName="rounded-lg"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    Chip Amount
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={amount}
                    onChange={(e) => {
                      const raw = Number(e.target.value);
                      setAmount(Number.isFinite(raw) ? Math.max(1, Math.round(raw)) : 1);
                    }}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 font-mono-tabular text-sm font-bold text-[var(--text-primary)]"
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {Array.from(new Set([100, 500, 1000, game.startingStack])).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAmount(preset)}
                        className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono-tabular text-xs text-[var(--text-secondary)] hover:border-[var(--gold-accent)] cursor-pointer"
                      >
                        {formatChips(preset)}
                      </button>
                    ))}
                    {mode === 'return' && (
                      <button
                        type="button"
                        onClick={() => {
                          const pl = game.players.find((x) => x.profileId === selectedPlayerId);
                          if (pl) setAmount(pl.balance);
                        }}
                        className="rounded border border-[var(--gold-accent)]/40 px-2.5 py-1 text-xs font-medium text-[var(--gold-accent)] cursor-pointer"
                      >
                        Full Stack
                      </button>
                    )}
                  </div>
                </div>

                {mode === 'distribute' && (
                  <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mintIfShort}
                      onChange={(e) => setMintIfShort(e.target.checked)}
                      className="w-4 h-4 accent-[var(--gold-accent)]"
                    />
                    <span>Expand Vault total supply automatically if Bank reserve is short</span>
                  </label>
                )}

                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    Ledger Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g. Rebuy #1, Cash-out correction"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
                  />
                </div>

                <button
                  type="submit"
                  className="luxury-gold-btn w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer"
                >
                  {mode === 'transfer' ? (
                    <ArrowLeftRight className="w-4 h-4" />
                  ) : (
                    <Coins className="w-4 h-4" />
                  )}
                  <span>
                    {mode === 'distribute'
                      ? 'Distribute Chips'
                      : mode === 'collect'
                      ? 'Collect to Bank'
                      : mode === 'transfer'
                      ? 'Execute Atomic Transfer'
                      : 'Return Chips to Bank'}
                  </span>
                </button>
              </>
            )}
          </form>
        </div>
      </section>

      {/* Immutable Ledger Audit Log */}
      <section className="luxury-card celestial-prism-border rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Immutable Chip Ledger
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Every chip movement is permanently logged. Corrections use audited reversal entries.
            </p>
          </div>
          <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
            {game.ledger.length} entries
          </span>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-[var(--border-subtle)]">
          {[...game.ledger].reverse().map((tx) => {
            const isReversible = reversibleTypes.has(tx.type) && !reversedIds.has(tx.id);
            const isReversed = reversedIds.has(tx.id);

            return (
              <div
                key={tx.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular text-[var(--text-muted)]">
                      H{tx.handNumber}
                    </span>
                    <span className="font-semibold text-[var(--text-primary)]">{tx.note}</span>
                    {isReversed && (
                      <span className="text-amber-400 font-medium">(Reversed by Audit)</span>
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {formatDateTime(tx.timestamp)} · {tx.type}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono-tabular font-bold text-[var(--gold-accent)]">
                    {tx.amount > 0 ? formatChips(tx.amount) : '—'}
                  </span>
                  {isReversible && (
                    <button
                      type="button"
                      onClick={() => {
                        setAdjustTxId(tx.id);
                        setAdjustReason('');
                      }}
                      className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:border-[var(--gold-accent)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Adjust</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Audited Adjustment Modal */}
      {adjustTxId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleAuditAdjust}
            className="luxury-card celestial-prism-border w-full max-w-md rounded-xl border-[var(--gold-accent)]/35 bg-[var(--bg-elevated)] p-6 shadow-2xl space-y-4"
          >
            <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Create Audited Adjustment
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Original records are never deleted. This appends a reversing audit entry to restore the prior balances.
            </p>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Audit Reason (Required)
              </label>
              <input
                type="text"
                required
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                placeholder="e.g. Accidental double rebuy to Alex"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setAdjustTxId(null)}
                className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs text-[var(--text-secondary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="luxury-gold-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Post Audit Reversal</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
