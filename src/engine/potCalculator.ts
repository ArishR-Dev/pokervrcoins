import { ChipDenomination, Pot, TablePlayer } from '../types/poker';
import { ChipInventoryMap, partitionPotInventories } from './chipInventory';

export interface PotCalculationResult {
  pots: Pot[];
  totalPot: number;
  unmatchedExcessByPlayer: Array<{ playerId: string; playerName: string; amount: number }>;
}

export interface PotCalculationOptions {
  /**
   * When true (betting has ended / Showdown reached), any unmatched excess bet
   * above the second-highest contributor is always identified for refund even if
   * another player technically has chips remaining (e.g. host forced Showdown).
   */
  isShowdown?: boolean;
}

/**
 * Calculates Main Pot, Side Pots, and Unmatched Excess Bet Refunds accurately.
 *
 * Rules enforced:
 * 1. Heads-up (2-player) hands NEVER create Side Pots. Only a single Main Pot exists,
 *    and unmatched excess contributions are returned automatically once betting cannot
 *    continue or at Showdown.
 * 2. Folded players' contributions remain in the pot, but folded players are NEVER eligible to win.
 * 3. For 3–8 player hands, Side Pots are created at genuine all-in cap boundaries,
 *    preserving folded dead-money tiers and merging slices with identical eligible sets.
 */
export function calculatePots(
  players: TablePlayer[],
  options: PotCalculationOptions = {}
): PotCalculationResult {
  const contributors = players.filter((p) => p.totalHandContribution > 0);
  if (contributors.length === 0) {
    return { pots: [], totalPot: 0, unmatchedExcessByPlayer: [] };
  }

  // Players participating in this hand (active, all-in, folded, or contributed before sitting out)
  const handParticipants = players.filter(
    (p) => p.status !== 'sitting-out' || p.totalHandContribution > 0
  );
  const isHeadsUpHand = handParticipants.length <= 2;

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
      const otherNonFoldedCanAct = players.some(
        (p) =>
          p.profileId !== highest.profileId &&
          p.status === 'active' &&
          p.balance > 0
      );
      if (options.isShowdown || !otherNonFoldedCanAct) {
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

  // Heads-up rule (2 players): NEVER create a Side Pot — single Main Pot only
  if (isHeadsUpHand) {
    const total = Array.from(effectiveContribs.values()).reduce((s, v) => s + v, 0);
    const maxCap = Math.max(0, ...Array.from(effectiveContribs.values()));
    const eligibleSurvivors =
      nonFolded.length > 0
        ? nonFolded
        : handParticipants.filter((p) => p.status !== 'folded' && p.status !== 'sitting-out');

    return {
      pots:
        total > 0
          ? [
              {
                id: 'pot-main',
                name: 'Main Pot',
                amount: total,
                eligiblePlayerIds: eligibleSurvivors.map((p) => p.profileId),
                capPerPlayer: maxCap,
              },
            ]
          : [],
      totalPot: total,
      unmatchedExcessByPlayer,
    };
  }

  // Edge case: everyone folded or no non-folded contributors with >0
  if (nonFolded.length === 0) {
    const total = Array.from(effectiveContribs.values()).reduce((s, v) => s + v, 0);
    const activeSurvivors = players.filter(
      (p) => p.status !== 'folded' && p.status !== 'sitting-out'
    );
    return {
      pots:
        total > 0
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

  const allLevels = Array.from(
    new Set(nonFolded.map((p) => effectiveContribs.get(p.profileId) ?? 0))
  )
    .filter((v) => v > 0)
    .sort((a, b) => a - b);

  const maxNonFoldedLevel = allLevels[allLevels.length - 1] ?? 0;

  // Only split into a Side Pot boundary at levels where at least one non-folded player is capped (all-in / 0 balance)
  const allInLevels = new Set(
    nonFolded
      .filter((p) => p.status === 'all-in' || p.balance === 0)
      .map((p) => effectiveContribs.get(p.profileId) ?? 0)
  );
  const levels = allLevels.filter(
    (lvl) => lvl === maxNonFoldedLevel || allInLevels.has(lvl)
  );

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
      .filter((p) => (effectiveContribs.get(p.profileId) ?? 0) > prevLevel)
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
  denominations: ChipDenomination[],
  options: PotCalculationOptions = {}
): PotCalculationResult {
  const base = calculatePots(players, options);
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
