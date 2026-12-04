import { ActiveGame, ChipDenomination } from '../types/poker';

export type ChipInventoryMap = Record<string, number>;

export interface ChipCountItem {
  denomination: ChipDenomination;
  count: number;
}

export function createEmptyInventory(denominations: ChipDenomination[]): ChipInventoryMap {
  const inv: ChipInventoryMap = {};
  for (const d of denominations) {
    inv[d.id] = 0;
  }
  return inv;
}

export function normalizeInventory(
  raw: ChipInventoryMap | undefined,
  denominations: ChipDenomination[]
): ChipInventoryMap {
  const inv = createEmptyInventory(denominations);
  if (!raw) return inv;
  for (const d of denominations) {
    const val = Math.floor(raw[d.id] ?? 0);
    inv[d.id] = val > 0 ? val : 0;
  }
  return inv;
}

export function computeInventoryTotal(
  inventory: ChipInventoryMap,
  denominations: ChipDenomination[]
): number {
  let total = 0;
  for (const d of denominations) {
    total += (inventory[d.id] ?? 0) * d.value;
  }
  return total;
}

export function inventoryToItems(
  inventory: ChipInventoryMap,
  denominations: ChipDenomination[]
): ChipCountItem[] {
  return [...denominations]
    .sort((a, b) => a.value - b.value)
    .map((d) => ({ denomination: d, count: inventory[d.id] ?? 0 }))
    .filter((item) => item.count > 0);
}

export function itemsToInventory(
  items: ChipCountItem[],
  denominations: ChipDenomination[]
): ChipInventoryMap {
  const inv = createEmptyInventory(denominations);
  for (const item of items) {
    if (item.count > 0) {
      inv[item.denomination.id] = (inv[item.denomination.id] ?? 0) + Math.floor(item.count);
    }
  }
  return inv;
}

export function hasInventory(
  source: ChipInventoryMap,
  required: ChipInventoryMap,
  denominations: ChipDenomination[]
): boolean {
  for (const d of denominations) {
    if ((source[d.id] ?? 0) < (required[d.id] ?? 0)) {
      return false;
    }
  }
  return true;
}

export function addInventory(
  target: ChipInventoryMap,
  delta: ChipInventoryMap,
  denominations: ChipDenomination[]
): ChipInventoryMap {
  const next = normalizeInventory(target, denominations);
  for (const d of denominations) {
    next[d.id] = (next[d.id] ?? 0) + Math.max(0, Math.floor(delta[d.id] ?? 0));
  }
  return next;
}

export function subtractInventory(
  source: ChipInventoryMap,
  delta: ChipInventoryMap,
  denominations: ChipDenomination[]
): ChipInventoryMap {
  if (!hasInventory(source, delta, denominations)) {
    throw new Error('Insufficient denomination chips in source inventory.');
  }
  const next = normalizeInventory(source, denominations);
  for (const d of denominations) {
    next[d.id] = (next[d.id] ?? 0) - Math.max(0, Math.floor(delta[d.id] ?? 0));
  }
  return next;
}

/**
 * Greedily converts an integer chip total into an exact denomination inventory.
 * Guarantees exact total when smallest denomination is 1 (or divides amount).
 */
export function decomposeAmountToInventory(
  amount: number,
  denominations: ChipDenomination[]
): ChipInventoryMap {
  const inv = createEmptyInventory(denominations);
  const sortedDesc = [...denominations]
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value);

  let remaining = Math.max(0, Math.floor(amount));
  for (const d of sortedDesc) {
    const count = Math.floor(remaining / d.value);
    if (count > 0) {
      inv[d.id] = count;
      remaining -= count * d.value;
    }
  }
  return inv;
}

/**
 * Builds a realistic starting poker stack with playable small, medium, and large chips
 * whose exact sum equals `amount`.
 */
export function buildBalancedStartingInventory(
  amount: number,
  denominations: ChipDenomination[]
): ChipInventoryMap {
  const inv = createEmptyInventory(denominations);
  const sortedAsc = [...denominations]
    .filter((d) => d.value > 0)
    .sort((a, b) => a.value - b.value);

  if (sortedAsc.length === 0 || amount <= 0) return inv;

  let remaining = Math.floor(amount);

  // Allocate playable lower-to-mid denominations first (up to ~35% of stack)
  const smallTargetBudget = Math.floor(remaining * 0.35);
  let spentOnSmall = 0;

  for (const d of sortedAsc) {
    if (d.value > remaining) break;
    // Skip very top denominations during small allocation
    if (sortedAsc.length >= 4 && d.value > sortedAsc[sortedAsc.length - 3].value) {
      continue;
    }
    const desiredCount =
      d.value <= 5 ? 5 : d.value <= 25 ? 4 : d.value <= 100 ? 4 : 2;
    const maxBudgetCount = Math.floor((smallTargetBudget - spentOnSmall) / d.value);
    const maxAvailCount = Math.floor(remaining / d.value);
    const count = Math.max(0, Math.min(desiredCount, maxBudgetCount, maxAvailCount));
    if (count > 0) {
      inv[d.id] += count;
      const cost = count * d.value;
      remaining -= cost;
      spentOnSmall += cost;
    }
  }

  // Fill remainder cleanly with largest fitting denominations
  const sortedDesc = [...sortedAsc].reverse();
  for (const d of sortedDesc) {
    const count = Math.floor(remaining / d.value);
    if (count > 0) {
      inv[d.id] += count;
      remaining -= count * d.value;
    }
  }

  return inv;
}

/**
 * Attempts to form an exact subset of `sourceInv` summing to `amount` using bounded DP / greedy fallback.
 */
function findExactSubset(
  sourceInv: ChipInventoryMap,
  amount: number,
  denominations: ChipDenomination[]
): ChipInventoryMap | null {
  if (amount === 0) return createEmptyInventory(denominations);
  const sortedDesc = [...denominations]
    .filter((d) => d.value > 0 && (sourceInv[d.id] ?? 0) > 0)
    .sort((a, b) => b.value - a.value);

  // Fast greedy check first
  let rem = amount;
  const greedy = createEmptyInventory(denominations);
  for (const d of sortedDesc) {
    const take = Math.min(sourceInv[d.id] ?? 0, Math.floor(rem / d.value));
    if (take > 0) {
      greedy[d.id] = take;
      rem -= take * d.value;
    }
  }
  if (rem === 0) return greedy;

  // Bounded DFS with pruning (safe because poker games have <= 10 denominations)
  const chosen = createEmptyInventory(denominations);
  const suffixMax: number[] = new Array(sortedDesc.length + 1).fill(0);
  for (let i = sortedDesc.length - 1; i >= 0; i--) {
    suffixMax[i] = suffixMax[i + 1] + (sourceInv[sortedDesc[i].id] ?? 0) * sortedDesc[i].value;
  }

  let found: ChipInventoryMap | null = null;
  let steps = 0;

  function dfs(idx: number, target: number) {
    if (found || steps++ > 8000) return;
    if (target === 0) {
      found = { ...chosen };
      return;
    }
    if (idx >= sortedDesc.length || target < 0 || suffixMax[idx] < target) return;

    const d = sortedDesc[idx];
    const maxTake = Math.min(sourceInv[d.id] ?? 0, Math.floor(target / d.value));
    for (let c = maxTake; c >= 0; c--) {
      chosen[d.id] = c;
      dfs(idx + 1, target - c * d.value);
      if (found) return;
    }
    chosen[d.id] = 0;
  }

  dfs(0, amount);
  return found;
}

/**
 * Transfers `amount` from `sourceInv` to `destInv` using exact owned chips where possible.
 * If `sourceInv` holds enough total balance but lacks small denominations to match `amount` exactly,
 * automatically exchanges one larger chip against `bankInv` (or decomposes change while keeping
 * total supply across `sourceInv + destInv + bankInv` 100% conserved!).
 */
export function transferAmountWithAutoChange(params: {
  sourceInv: ChipInventoryMap;
  destInv: ChipInventoryMap;
  bankInv: ChipInventoryMap;
  amount: number;
  denominations: ChipDenomination[];
  mintOnBankShortfall?: boolean;
}): {
  sourceInv: ChipInventoryMap;
  destInv: ChipInventoryMap;
  bankInv: ChipInventoryMap;
  movedInv: ChipInventoryMap;
  mintedForBank: ChipInventoryMap;
} {
  const { denominations, amount, mintOnBankShortfall = true } = params;
  const cleanAmount = Math.round(amount);
  let source = normalizeInventory(params.sourceInv, denominations);
  let dest = normalizeInventory(params.destInv, denominations);
  let bank = normalizeInventory(params.bankInv, denominations);
  const minted = createEmptyInventory(denominations);

  if (cleanAmount <= 0) {
    return {
      sourceInv: source,
      destInv: dest,
      bankInv: bank,
      movedInv: createEmptyInventory(denominations),
      mintedForBank: minted,
    };
  }

  const sourceTotal = computeInventoryTotal(source, denominations);
  if (sourceTotal < cleanAmount) {
    throw new Error(`Insufficient chips (${sourceTotal} available, ${cleanAmount} needed).`);
  }

  // 1. Direct exact subset from source without needing change
  const exact = findExactSubset(source, cleanAmount, denominations);
  if (exact) {
    source = subtractInventory(source, exact, denominations);
    dest = addInventory(dest, exact, denominations);
    return {
      sourceInv: source,
      destInv: dest,
      bankInv: bank,
      movedInv: exact,
      mintedForBank: minted,
    };
  }

  // 2. Make change: find smallest subset in source >= cleanAmount, move exact `cleanAmount` to dest,
  //    and return `overage` in smaller denominations using bankInv (or auto-breaking chip if bank short)
  const sortedAsc = [...denominations]
    .filter((d) => d.value > 0)
    .sort((a, b) => a.value - b.value);

  // Pick smallest single chip in source >= cleanAmount if possible, otherwise accumulate lowest chips >= cleanAmount
  let tendered = createEmptyInventory(denominations);
  const singleLarger = sortedAsc.find(
    (d) => (source[d.id] ?? 0) > 0 && d.value >= cleanAmount
  );

  if (singleLarger) {
    tendered[singleLarger.id] = 1;
  } else {
    let acc = 0;
    for (const d of sortedAsc) {
      const avail = source[d.id] ?? 0;
      for (let i = 0; i < avail && acc < cleanAmount; i++) {
        tendered[d.id] = (tendered[d.id] ?? 0) + 1;
        acc += d.value;
      }
      if (acc >= cleanAmount) break;
    }
  }

  const tenderedValue = computeInventoryTotal(tendered, denominations);
  const changeNeeded = tenderedValue - cleanAmount;

  // Remove tendered from source, put tendered into bank
  source = subtractInventory(source, tendered, denominations);
  bank = addInventory(bank, tendered, denominations);

  // Give exact `cleanAmount` from bank to dest, and `changeNeeded` from bank back to source
  const bankNeededTotal = tenderedValue; // cleanAmount + changeNeeded
  let toDest = findExactSubset(bank, cleanAmount, denominations);
  if (!toDest && mintOnBankShortfall) {
    const decomposed = decomposeAmountToInventory(cleanAmount, denominations);
    for (const d of denominations) {
      const short = Math.max(0, (decomposed[d.id] ?? 0) - (bank[d.id] ?? 0));
      if (short > 0) {
        bank[d.id] = (bank[d.id] ?? 0) + short;
        minted[d.id] = (minted[d.id] ?? 0) + short;
      }
    }
    toDest = decomposed;
  }
  if (!toDest) {
    throw new Error('Bank does not hold enough small denominations to make change.');
  }
  bank = subtractInventory(bank, toDest, denominations);
  dest = addInventory(dest, toDest, denominations);

  if (changeNeeded > 0) {
    let toSourceChange = findExactSubset(bank, changeNeeded, denominations);
    if (!toSourceChange && mintOnBankShortfall) {
      const decomposedChange = decomposeAmountToInventory(changeNeeded, denominations);
      for (const d of denominations) {
        const short = Math.max(0, (decomposedChange[d.id] ?? 0) - (bank[d.id] ?? 0));
        if (short > 0) {
          bank[d.id] = (bank[d.id] ?? 0) + short;
          minted[d.id] = (minted[d.id] ?? 0) + short;
        }
      }
      toSourceChange = decomposedChange;
    }
    if (!toSourceChange || computeInventoryTotal(toSourceChange, denominations) !== bankNeededTotal - cleanAmount) {
      throw new Error('Unable to complete exact chip change.');
    }
    bank = subtractInventory(bank, toSourceChange, denominations);
    source = addInventory(source, toSourceChange, denominations);
  }

  return {
    sourceInv: source,
    destInv: dest,
    bankInv: bank,
    movedInv: toDest,
    mintedForBank: minted,
  };
}

/**
 * Ensures an ActiveGame (including legacy IndexedDB saves) has valid denomination inventories
 * that match numeric balances cleanly.
 */
export function ensureGameInventories(game: ActiveGame): ActiveGame {
  const next: ActiveGame = structuredClone(game);
  const denoms = next.denominations;

  next.players = next.players.map((p) => {
    const inv = normalizeInventory(p.chipInventory, denoms);
    const invTotal = computeInventoryTotal(inv, denoms);
    if (invTotal !== p.balance) {
      const rebuilt = buildBalancedStartingInventory(p.balance, denoms);
      return { ...p, chipInventory: rebuilt };
    }
    return { ...p, chipInventory: inv };
  });

  const bankInv = normalizeInventory(next.bankInventory, denoms);
  if (computeInventoryTotal(bankInv, denoms) !== next.bankBalance) {
    next.bankInventory = decomposeAmountToInventory(next.bankBalance, denoms);
  } else {
    next.bankInventory = bankInv;
  }

  const totalPot = next.players.reduce((s, p) => s + p.totalHandContribution, 0);
  const potInv = normalizeInventory(next.potInventory, denoms);
  if (computeInventoryTotal(potInv, denoms) !== totalPot) {
    next.potInventory = decomposeAmountToInventory(totalPot, denoms);
  } else {
    next.potInventory = potInv;
  }

  return next;
}
