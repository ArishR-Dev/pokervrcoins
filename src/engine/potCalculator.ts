import { ChipDenomination, Pot, TablePlayer } from '../types/poker';
import { ChipInventoryMap, partitionPotInventories } from './chipInventory';

export interface PotCalculationResult {
  pots: Pot[];
  totalPot: number;
  unmatchedExcessByPlayer: Array<{ playerId: string; playerName: string; amount: number }>;
}

/**
 * Calculates Main Pot, Side Pots, and Unmatched Excess Bet Refunds accurately.
 *
 * Rules enforced:
 * 1. Folded players' contributions remain in the pot, but folded players are NEVER eligible to win.
 * 2. If one player's totalHandContribution exceeds the highest contribution of ALL OTHER players
 *    (when betting has concluded or a single player over-bet an all-in), the unmatched excess
 *    cannot be contested and is identified for refund.
 * 3. Consecutive slices with the identical set of eligible players are merged cleanly.
 */
export function calculatePots(players: TablePlayer[]): PotCalculationResult {
  const contributors = players.filter((p) => p.totalHandContribution > 0);
  if (contributors.length === 0) {
    return { pots: [], totalPot: 0, unmatchedExcessByPlayer: [] };
  }

  // Determine unmatched excess (chips above the second-highest contributor across all players)
  const sortedContribs = [...contributors].sort(
    (a, b) => b.totalHandContribution - a.totalHandContribution
  );
  const unmatchedExcessByPlayer: Array<{ playerId: string; playerName: string; amount: number }> = [];

  const effectiveContribs = new Map<string, number>();
  for (const p of contributors) {
    effectiveContribs.set(p.profileId, p.totalHandContribution);
  }

  if (sortedContribs.length >= 2) {
    const highest = sortedContribs[0];
    const secondHighest = sortedContribs[1];
    if (highest.totalHandContribution > secondHighest.totalHandContribution) {
      // Only treat as unmatched if highest is non-folded and all other non-folded players are all-in or <= secondHighest
      const otherNonFoldedCanAct = players.some(
        (p) =>
          p.profileId !== highest.profileId &&
          p.status === 'active' &&
          p.balance > 0
      );
      if (!otherNonFoldedCanAct) {
        const excess = highest.totalHandContribution - secondHighest.totalHandContribution;
        unmatchedExcessByPlayer.push({
          playerId: highest.profileId,
          playerName: highest.name,
          amount: excess,
        });
        effectiveContribs.set(highest.profileId, secondHighest.totalHandContribution);
      }
    }
  }

  // Distinct contribution levels among NON-FOLDED players
  const nonFolded = players.filter(
    (p) => p.status !== 'folded' && (effectiveContribs.get(p.profileId) ?? 0) > 0
  );

  // Edge case: everyone folded or no non-folded contributors with >0 (shouldn't happen normally)
  if (nonFolded.length === 0) {
    const total = Array.from(effectiveContribs.values()).reduce((s, v) => s + v, 0);
    const activeSurvivors = players.filter((p) => p.status !== 'folded');
    return {
      pots: total > 0
        ? [
            {
              id: 'pot-main',
              name: 'Main Pot',
              amount: total,
              eligiblePlayerIds: activeSurvivors.map((p) => p.profileId),
              capPerPlayer: total,
            },
          ]
        : [],
      totalPot: total,
      unmatchedExcessByPlayer,
    };
  }

  const levels = Array.from(
    new Set(nonFolded.map((p) => effectiveContribs.get(p.profileId) ?? 0))
  )
    .filter((v) => v > 0)
    .sort((a, b) => a - b);

  // Also check if a folded player contributed MORE than max non-folded effective contrib
  const maxNonFoldedLevel = levels[levels.length - 1] ?? 0;
  const rawSlices: Array<{ amount: number; eligiblePlayerIds: string[]; cap: number }> = [];

  let prevLevel = 0;
  for (const level of levels) {
    const sliceHeight = level - prevLevel;
    let sliceAmount = 0;
    for (const p of contributors) {
      const c = effectiveContribs.get(p.profileId) ?? 0;
      if (c > prevLevel) {
        sliceAmount += Math.min(c - prevLevel, sliceHeight);
      }
    }
    const eligibleIds = nonFolded
      .filter((p) => (effectiveContribs.get(p.profileId) ?? 0) >= level)
      .map((p) => p.profileId);

    if (sliceAmount > 0 && eligibleIds.length > 0) {
      rawSlices.push({
        amount: sliceAmount,
        eligiblePlayerIds: eligibleIds,
        cap: level,
      });
    }
    prevLevel = level;
  }

  // Any dead chips from folded players above maxNonFoldedLevel go into the last contested pot
  let extraDeadChips = 0;
  for (const p of contributors) {
    const c = effectiveContribs.get(p.profileId) ?? 0;
    if (c > maxNonFoldedLevel && p.status === 'folded') {
      extraDeadChips += c - maxNonFoldedLevel;
    }
  }
  if (extraDeadChips > 0 && rawSlices.length > 0) {
    rawSlices[rawSlices.length - 1].amount += extraDeadChips;
  }

  // Merge adjacent slices with identical eligible player sets
  const merged: Array<{ amount: number; eligiblePlayerIds: string[]; cap: number }> = [];
  for (const slice of rawSlices) {
    const key = [...slice.eligiblePlayerIds].sort().join('|');
    const prev = merged[merged.length - 1];
    if (prev && [...prev.eligiblePlayerIds].sort().join('|') === key) {
      prev.amount += slice.amount;
      prev.cap = slice.cap;
    } else {
      merged.push({ ...slice });
    }
  }

  const pots: Pot[] = merged.map((slice, idx) => ({
    id: idx === 0 ? 'pot-main' : `pot-side-${idx}`,
    name: idx === 0 ? 'Main Pot' : `Side Pot ${idx}`,
    amount: slice.amount,
    eligiblePlayerIds: slice.eligiblePlayerIds,
    capPerPlayer: slice.cap,
  }));

  const totalPot = pots.reduce((sum, pot) => sum + pot.amount, 0);

  return { pots, totalPot, unmatchedExcessByPlayer };
}

/**
 * Calculates Main Pot and Side Pots and partitions `potInventory` into exact per-pot inventories.
 */
export function calculatePotsWithInventory(
  players: TablePlayer[],
  potInventory: ChipInventoryMap,
  denominations: ChipDenomination[]
): PotCalculationResult {
  const base = calculatePots(players);
  if (base.pots.length === 0) return base;

  const partitioned = partitionPotInventories(potInventory, base.pots, denominations);
  return {
    ...base,
    pots: base.pots.map((pot) => ({
      ...pot,
      chipInventory: partitioned[pot.id],
    })),
  };
}
