import {
  ActiveGame,
  ChipDenomination,
  CURRENT_GAME_SCHEMA_VERSION,
  Pot,
} from '../types/poker';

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
    const rawVal = raw[d.id] ?? 0;
    const val = Number.isFinite(rawVal) ? Math.floor(rawVal) : 0;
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
    if (Number.isFinite(item.count) && item.count > 0) {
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
 */
export function decomposeAmountToInventory(
  amount: number,
  denominations: ChipDenomination[]
): ChipInventoryMap {
  const inv = createEmptyInventory(denominations);
  const sortedDesc = [...denominations]
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value);

  if (!Number.isFinite(amount) || amount <= 0) return inv;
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
 * Builds a Chip Bank reserve inventory stocked with ample small/medium denominations
 * so the Bank can naturally serve Make-Change requests without minting chips.
 */
export function buildBankReserveInventory(
  amount: number,
  denominations: ChipDenomination[]
): ChipInventoryMap {
  const inv = createEmptyInventory(denominations);
  const sortedAsc = [...denominations]
    .filter((d) => d.value > 0)
    .sort((a, b) => a.value - b.value);

  if (sortedAsc.length === 0 || amount <= 0) return inv;

  let remaining = Math.floor(amount);
  const changeBudget = Math.floor(remaining * 0.45);
  let spent = 0;

  // Stock generous change denominations proportionally to bank size
  for (const d of sortedAsc) {
    if (d.value > remaining) break;
    if (sortedAsc.length >= 3 && d.value > sortedAsc[sortedAsc.length - 2].value) {
      continue;
    }
    const scaleFactor = Math.max(1, Math.min(4, Math.floor(amount / 4000)));
    const baseDesired =
      d.value <= 1 ? 20 : d.value <= 5 ? 16 : d.value <= 25 ? 12 : d.value <= 100 ? 10 : 6;
    const desiredCount = baseDesired * scaleFactor;
    const maxBudgetCount = Math.floor((changeBudget - spent) / d.value);
    const maxAvailCount = Math.floor(remaining / d.value);
    const count = Math.max(0, Math.min(desiredCount, maxBudgetCount, maxAvailCount));
    if (count > 0) {
      inv[d.id] += count;
      const cost = count * d.value;
      remaining -= cost;
      spent += cost;
    }
  }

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
 * Attempts to form an exact subset of `sourceInv` summing to `amount` using greedy + bounded DFS.
 */
export function findExactSubset(
  sourceInv: ChipInventoryMap,
  amount: number,
  denominations: ChipDenomination[]
): ChipInventoryMap | null {
  if (!Number.isFinite(amount) || amount < 0) return null;
  if (amount === 0) return createEmptyInventory(denominations);
  const sortedDesc = [...denominations]
    .filter((d) => d.value > 0 && (sourceInv[d.id] ?? 0) > 0)
    .sort((a, b) => b.value - a.value);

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
 * Selects exact owned denominations from `sourceInv` matching `targetAmount` if possible,
 * or the closest greedy subset <= `targetAmount` using ONLY chips the player actually owns.
 */
export function selectExactOrClosestFromInventory(
  sourceInv: ChipInventoryMap,
  targetAmount: number,
  denominations: ChipDenomination[]
): { items: ChipCountItem[]; total: number; exact: boolean } {
  if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
    return { items: [], total: 0, exact: true };
  }
  const cleanTarget = Math.max(0, Math.round(targetAmount));

  const exactSubset = findExactSubset(sourceInv, cleanTarget, denominations);
  if (exactSubset) {
    return {
      items: inventoryToItems(exactSubset, denominations),
      total: cleanTarget,
      exact: true,
    };
  }

  // Greedy fallback strictly bounded by owned counts <= cleanTarget
  const sortedDesc = [...denominations]
    .filter((d) => d.value > 0 && (sourceInv[d.id] ?? 0) > 0)
    .sort((a, b) => b.value - a.value);

  let rem = cleanTarget;
  const inv = createEmptyInventory(denominations);
  for (const d of sortedDesc) {
    const take = Math.min(sourceInv[d.id] ?? 0, Math.floor(rem / d.value));
    if (take > 0) {
      inv[d.id] = take;
      rem -= take * d.value;
    }
  }
  const items = inventoryToItems(inv, denominations);
  const total = computeInventoryTotal(inv, denominations);
  return { items, total, exact: total === cleanTarget };
}

/**
 * Partitions combined `potInventory` into per-pot inventories (Main Pot + Side Pots)
 * so every pot tracks exact denominations without altering total chip supply.
 */
export function partitionPotInventories(
  potInventory: ChipInventoryMap,
  pots: Pot[],
  denominations: ChipDenomination[]
): Record<string, ChipInventoryMap> {
  const result: Record<string, ChipInventoryMap> = {};
  if (pots.length === 0) return result;

  if (pots.length === 1) {
    const p = pots[0];
    const norm = normalizeInventory(potInventory, denominations);
    result[p.id] =
      computeInventoryTotal(norm, denominations) === p.amount
        ? norm
        : decomposeAmountToInventory(p.amount, denominations);
    return result;
  }

  let remaining = normalizeInventory(potInventory, denominations);
  for (let i = 0; i < pots.length; i++) {
    const pot = pots[i];
    if (i === pots.length - 1 && computeInventoryTotal(remaining, denominations) === pot.amount) {
      result[pot.id] = { ...remaining };
      remaining = createEmptyInventory(denominations);
      continue;
    }
    const exact = findExactSubset(remaining, pot.amount, denominations);
    if (exact) {
      result[pot.id] = exact;
      remaining = subtractInventory(remaining, exact, denominations);
    } else {
      // If a single large chip spans pots cleanly without change in potInventory yet,
      // display greedy breakdown for UI while keeping game.potInventory untouched.
      result[pot.id] = decomposeAmountToInventory(pot.amount, denominations);
    }
  }

  return result;
}

/**
 * Transfers `amount` from `sourceInv` to `destInv` using exact owned chips where possible.
 * If `sourceInv` holds enough total balance but lacks small denominations to match `amount` exactly,
 * exchanges one larger chip against `bankInv` ONLY when `bankInv` can supply exact change
 * (unless `mintOnBankShortfall` is explicitly enabled). Never silently destroys or mints chips.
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
  const { denominations, amount, mintOnBankShortfall = false } = params;
  if (!Number.isFinite(amount)) {
    throw new Error('Chip transfer amount must be a finite number.');
  }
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

  // 2. Make change using existing Bank denominations (strict conservation unless mintOnBankShortfall=true)
  const sortedAsc = [...denominations]
    .filter((d) => d.value > 0)
    .sort((a, b) => a.value - b.value);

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

  source = subtractInventory(source, tendered, denominations);
  bank = addInventory(bank, tendered, denominations);

  const bankNeededTotal = tenderedValue;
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
    throw new Error(
      `Needs Make Change: cannot form exact ${cleanAmount} chips because Bank lacks smaller denominations.`
    );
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
    if (
      !toSourceChange ||
      computeInventoryTotal(toSourceChange, denominations) !== bankNeededTotal - cleanAmount
    ) {
      throw new Error(
        `Needs Make Change: Bank lacks ${changeNeeded} in small change chips to break larger denominations.`
      );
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
 * Versioned schema migration for legacy saved ActiveGame records (v1 numeric balances -> v2 inventories).
 * Preserves all player IDs, balances, hand history, ledger logs, and active hand state.
 */
export function migrateGameToCurrentSchema(game: ActiveGame): ActiveGame {
  const next: ActiveGame = structuredClone(game);
  const denoms = next.denominations;
  const fromVersion = next.schemaVersion ?? 1;

  next.players = next.players.map((p) => {
    const rawBal = Math.max(0, Math.round(p.balance ?? 0));
    const inv = normalizeInventory(p.chipInventory, denoms);
    const invTotal = computeInventoryTotal(inv, denoms);

    if (fromVersion < CURRENT_GAME_SCHEMA_VERSION || !p.chipInventory || invTotal !== rawBal) {
      const rebuilt = buildBalancedStartingInventory(rawBal, denoms);
      const rebuiltTotal = computeInventoryTotal(rebuilt, denoms);
      // Guarantee exact equality if remainder exists on custom denominations
      return {
        ...p,
        balance: rebuiltTotal === rawBal ? rawBal : rawBal,
        chipInventory: rebuiltTotal === rawBal ? rebuilt : decomposeAmountToInventory(rawBal, denoms),
      };
    }
    return { ...p, chipInventory: inv };
  });

  const rawBank = Math.max(0, Math.round(next.bankBalance ?? 0));
  const bankInv = normalizeInventory(next.bankInventory, denoms);
  if (
    fromVersion < CURRENT_GAME_SCHEMA_VERSION ||
    !next.bankInventory ||
    computeInventoryTotal(bankInv, denoms) !== rawBank
  ) {
    const builtBank = buildBankReserveInventory(rawBank, denoms);
    next.bankInventory =
      computeInventoryTotal(builtBank, denoms) === rawBank
        ? builtBank
        : decomposeAmountToInventory(rawBank, denoms);
  } else {
    next.bankInventory = bankInv;
  }

  const totalPot = next.players.reduce((s, p) => s + (p.totalHandContribution ?? 0), 0);
  const potInv = normalizeInventory(next.potInventory, denoms);
  if (
    fromVersion < CURRENT_GAME_SCHEMA_VERSION ||
    !next.potInventory ||
    computeInventoryTotal(potInv, denoms) !== totalPot
  ) {
    next.potInventory = decomposeAmountToInventory(totalPot, denoms);
  } else {
    next.potInventory = potInv;
  }

  next.lastActivityAt = next.lastActivityAt ?? next.handStartedAt ?? next.startedAt;
  next.schemaVersion = CURRENT_GAME_SCHEMA_VERSION;
  return next;
}

/**
 * Ensures an ActiveGame has valid denomination inventories matching numeric balances cleanly.
 */
export function ensureGameInventories(game: ActiveGame): ActiveGame {
  return migrateGameToCurrentSchema(game);
}

