import {
  ActiveGame,
  CompletedGamePlayerSummary,
  CompletedGameSummary,
  LedgerTransaction,
  SessionClosureReason,
} from '../types/poker';
import { generateId } from '../utils/format';
import {
  addInventory,
  buildBalancedStartingInventory,
  ChipCountItem,
  computeInventoryTotal,
  createEmptyInventory,
  decomposeAmountToInventory,
  ensureGameInventories,
  hasInventory,
  itemsToInventory,
  normalizeInventory,
  subtractInventory,
  transferAmountWithAutoChange,
} from './chipInventory';

export interface SupplyReconciliation {
  bankBalance: number;
  totalPlayerBalances: number;
  totalPotChips: number;
  totalAccountedFor: number;
  expectedTotalSupply: number;
  discrepancy: number;
  isBalanced: boolean;
  inventoryBalanced: boolean;
}

export function reconcileChipSupply(game: ActiveGame): SupplyReconciliation {
  const denoms = game.denominations;
  const totalPlayerBalances = game.players.reduce((s, p) => s + p.balance, 0);
  const totalPotChips = game.players.reduce((s, p) => s + p.totalHandContribution, 0);
  const totalAccountedFor = game.bankBalance + totalPlayerBalances + totalPotChips;
  const discrepancy = totalAccountedFor - game.totalChipSupply;

  const bankInvOk =
    game.bankInventory !== undefined &&
    computeInventoryTotal(game.bankInventory, denoms) === game.bankBalance;
  const potInvOk =
    game.potInventory !== undefined &&
    computeInventoryTotal(game.potInventory, denoms) === totalPotChips;
  const playersInvOk = game.players.every(
    (p) =>
      p.chipInventory !== undefined &&
      computeInventoryTotal(p.chipInventory, denoms) === p.balance
  );

  return {
    bankBalance: game.bankBalance,
    totalPlayerBalances,
    totalPotChips,
    totalAccountedFor,
    expectedTotalSupply: game.totalChipSupply,
    discrepancy,
    isBalanced: discrepancy === 0,
    inventoryBalanced: bankInvOk && potInvOk && playersInvOk,
  };
}

function toLedgerChipItems(
  inv: Record<string, number>,
  denominations: ActiveGame['denominations']
): LedgerTransaction['chipItems'] {
  return denominations
    .filter((d) => (inv[d.id] ?? 0) > 0)
    .map((d) => ({
      denominationId: d.id,
      value: d.value,
      count: inv[d.id] ?? 0,
    }));
}

export function distributeChipsFromBank(
  game: ActiveGame,
  playerId: string,
  amount: number,
  mintIfBankShort = false,
  note?: string,
  explicitItems?: ChipCountItem[]
): ActiveGame {
  const next = ensureGameInventories(game);
  const denoms = next.denominations;
  const player = next.players.find((p) => p.profileId === playerId);
  if (!player) throw new Error('Target player not found.');

  let movedInv: Record<string, number>;

  if (explicitItems && explicitItems.length > 0) {
    movedInv = itemsToInventory(explicitItems, denoms);
    const cleanAmount = computeInventoryTotal(movedInv, denoms);
    if (cleanAmount <= 0) throw new Error('Distribution amount must be greater than zero.');

    if (!hasInventory(next.bankInventory, movedInv, denoms)) {
      if (!mintIfBankShort) {
        throw new Error(
          'Bank does not hold enough of those chip denominations. Enable "Expand Vault supply" to mint them.'
        );
      }
      const mintDelta = createEmptyInventory(denoms);
      for (const d of denoms) {
        const need = Math.max(0, (movedInv[d.id] ?? 0) - (next.bankInventory[d.id] ?? 0));
        if (need > 0) mintDelta[d.id] = need;
      }
      const mintedVal = computeInventoryTotal(mintDelta, denoms);
      if (mintedVal > 0) {
        next.bankInventory = addInventory(next.bankInventory, mintDelta, denoms);
        next.bankBalance += mintedVal;
        next.totalChipSupply += mintedVal;
        next.ledger.push({
          id: generateId('tx'),
          timestamp: Date.now(),
          handNumber: next.handNumber,
          type: 'supply-mint',
          fromEntity: 'VAULT_MINT',
          toEntity: 'BANK',
          amount: mintedVal,
          note: `Minted ${mintedVal} chips into Vault Bank`,
          chipItems: toLedgerChipItems(mintDelta, denoms),
        });
      }
    }

    next.bankInventory = subtractInventory(next.bankInventory, movedInv, denoms);
    player.chipInventory = addInventory(player.chipInventory, movedInv, denoms);
    next.bankBalance = computeInventoryTotal(next.bankInventory, denoms);
    player.balance = computeInventoryTotal(player.chipInventory, denoms);

    if (
      player.status === 'sitting-out' &&
      !player.voluntarySitOut &&
      (next.phase === 'setup-hand' || next.phase === 'hand-complete') &&
      player.balance > 0
    ) {
      player.status = 'active';
    }

    next.ledger.push({
      id: generateId('tx'),
      timestamp: Date.now(),
      handNumber: next.handNumber,
      type: 'bank-distribute',
      fromEntity: 'BANK',
      toEntity: player.profileId,
      amount: cleanAmount,
      note: note?.trim() || `Bank distributed ${cleanAmount} chips to ${player.name}`,
      chipItems: toLedgerChipItems(movedInv, denoms),
    });

    return next;
  }

  if (!Number.isFinite(amount)) {
    throw new Error('Distribution amount must be a valid finite number.');
  }
  const cleanAmount = Math.round(amount);
  if (cleanAmount <= 0) throw new Error('Distribution amount must be greater than zero.');

  if (next.bankBalance < cleanAmount) {
    if (!mintIfBankShort) {
      throw new Error(
        `Bank only holds ${next.bankBalance} chips. Enable "Expand Bank Supply" to add new chips.`
      );
    }
    const shortfall = cleanAmount - next.bankBalance;
    const mintDelta = buildBalancedStartingInventory(shortfall, denoms);
    const mintedActual = computeInventoryTotal(mintDelta, denoms);
    next.bankInventory = addInventory(next.bankInventory, mintDelta, denoms);
    next.bankBalance += mintedActual;
    next.totalChipSupply += mintedActual;
    next.ledger.push({
      id: generateId('tx'),
      timestamp: Date.now(),
      handNumber: next.handNumber,
      type: 'supply-mint',
      fromEntity: 'VAULT_MINT',
      toEntity: 'BANK',
      amount: mintedActual,
      note: `Expanded Vault chip supply by ${mintedActual}`,
      chipItems: toLedgerChipItems(mintDelta, denoms),
    });
  }

  const res = transferAmountWithAutoChange({
    sourceInv: next.bankInventory,
    destInv: player.chipInventory,
    bankInv: createEmptyInventory(denoms),
    amount: cleanAmount,
    denominations: denoms,
    mintOnBankShortfall: mintIfBankShort,
  });

  // Note: If auto-change needed small-chip minting in the temporary change pool, merge into supply cleanly
  const extraMinted = computeInventoryTotal(res.mintedForBank, denoms);
  if (extraMinted > 0) {
    next.totalChipSupply += extraMinted;
    next.ledger.push({
      id: generateId('tx'),
      timestamp: Date.now(),
      handNumber: next.handNumber,
      type: 'supply-mint',
      fromEntity: 'VAULT_MINT',
      toEntity: 'BANK',
      amount: extraMinted,
      note: `Minted ${extraMinted} small-denomination change chips`,
      chipItems: toLedgerChipItems(res.mintedForBank, denoms),
    });
  }

  next.bankInventory = addInventory(res.sourceInv, res.bankInv, denoms);
  player.chipInventory = res.destInv;
  next.bankBalance = computeInventoryTotal(next.bankInventory, denoms);
  player.balance = computeInventoryTotal(player.chipInventory, denoms);
  movedInv = res.movedInv;

  if (
    player.status === 'sitting-out' &&
    !player.voluntarySitOut &&
    (next.phase === 'setup-hand' || next.phase === 'hand-complete') &&
    player.balance > 0
  ) {
    player.status = 'active';
  }

  next.ledger.push({
    id: generateId('tx'),
    timestamp: Date.now(),
    handNumber: next.handNumber,
    type: 'bank-distribute',
    fromEntity: 'BANK',
    toEntity: player.profileId,
    amount: cleanAmount,
    note: note?.trim() || `Bank distributed ${cleanAmount} chips to ${player.name}`,
    chipItems: toLedgerChipItems(movedInv, denoms),
  });

  return next;
}

export function collectChipsToBank(
  game: ActiveGame,
  playerId: string,
  amount: number,
  isFullReturn = false,
  note?: string,
  explicitItems?: ChipCountItem[]
): ActiveGame {
  const next = ensureGameInventories(game);
  const denoms = next.denominations;
  const player = next.players.find((p) => p.profileId === playerId);
  if (!player) throw new Error('Player not found.');

  let movedInv: Record<string, number>;
  let cleanAmount: number;

  if (explicitItems && explicitItems.length > 0) {
    movedInv = itemsToInventory(explicitItems, denoms);
    cleanAmount = computeInventoryTotal(movedInv, denoms);
    if (cleanAmount <= 0) throw new Error('Collection amount must be greater than zero.');
    if (!hasInventory(player.chipInventory, movedInv, denoms)) {
      throw new Error(`${player.name} does not own all of those selected chip denominations.`);
    }
    player.chipInventory = subtractInventory(player.chipInventory, movedInv, denoms);
    next.bankInventory = addInventory(next.bankInventory, movedInv, denoms);
  } else {
    if (!Number.isFinite(amount)) {
      throw new Error('Collection amount must be a valid finite number.');
    }
    cleanAmount = Math.round(amount);
    if (cleanAmount <= 0) throw new Error('Collection amount must be greater than zero.');
    if (player.balance < cleanAmount) {
      throw new Error(`${player.name} only has ${player.balance} available chips.`);
    }

    const res = transferAmountWithAutoChange({
      sourceInv: player.chipInventory,
      destInv: createEmptyInventory(denoms),
      bankInv: next.bankInventory,
      amount: cleanAmount,
      denominations: denoms,
      mintOnBankShortfall: false,
    });

    const extraMinted = computeInventoryTotal(res.mintedForBank, denoms);
    if (extraMinted > 0) {
      next.totalChipSupply += extraMinted;
      next.ledger.push({
        id: generateId('tx'),
        timestamp: Date.now(),
        handNumber: next.handNumber,
        type: 'supply-mint',
        fromEntity: 'VAULT_MINT',
        toEntity: 'BANK',
        amount: extraMinted,
        note: `Minted ${extraMinted} small-denomination change chips`,
        chipItems: toLedgerChipItems(res.mintedForBank, denoms),
      });
    }

    player.chipInventory = res.sourceInv;
    next.bankInventory = addInventory(res.bankInv, res.destInv, denoms);
    movedInv = res.movedInv;
  }

  player.balance = computeInventoryTotal(player.chipInventory, denoms);
  next.bankBalance = computeInventoryTotal(next.bankInventory, denoms);

  if (player.balance === 0 && next.phase === 'setup-hand') {
    player.status = 'sitting-out';
  }

  next.ledger.push({
    id: generateId('tx'),
    timestamp: Date.now(),
    handNumber: next.handNumber,
    type: isFullReturn ? 'bank-return' : 'bank-collect',
    fromEntity: player.profileId,
    toEntity: 'BANK',
    amount: cleanAmount,
    note:
      note?.trim() ||
      (isFullReturn
        ? `${player.name} returned ${cleanAmount} chips to Bank`
        : `Collected ${cleanAmount} chips from ${player.name} to Bank`),
    chipItems: toLedgerChipItems(movedInv, denoms),
  });

  return next;
}

export function transferChipsBetweenPlayers(
  game: ActiveGame,
  fromPlayerId: string,
  toPlayerId: string,
  amount: number,
  note?: string,
  explicitItems?: ChipCountItem[]
): ActiveGame {
  if (fromPlayerId === toPlayerId) {
    throw new Error('Sender and recipient must be different players.');
  }

  const next = ensureGameInventories(game);
  const denoms = next.denominations;
  const sender = next.players.find((p) => p.profileId === fromPlayerId);
  const recipient = next.players.find((p) => p.profileId === toPlayerId);
  if (!sender || !recipient) throw new Error('Both players must be seated at the table.');

  let movedInv: Record<string, number>;
  let cleanAmount: number;

  if (explicitItems && explicitItems.length > 0) {
    movedInv = itemsToInventory(explicitItems, denoms);
    cleanAmount = computeInventoryTotal(movedInv, denoms);
    if (cleanAmount <= 0) throw new Error('Transfer amount must be greater than zero.');
    if (!hasInventory(sender.chipInventory, movedInv, denoms)) {
      throw new Error(`${sender.name} does not own those exact chips to transfer.`);
    }
    sender.chipInventory = subtractInventory(sender.chipInventory, movedInv, denoms);
    recipient.chipInventory = addInventory(recipient.chipInventory, movedInv, denoms);
  } else {
    if (!Number.isFinite(amount)) {
      throw new Error('Transfer amount must be a valid finite number.');
    }
    cleanAmount = Math.round(amount);
    if (cleanAmount <= 0) throw new Error('Transfer amount must be greater than zero.');
    if (sender.balance < cleanAmount) {
      throw new Error(
        `Atomic transfer blocked: ${sender.name} only has ${sender.balance} chips.`
      );
    }

    const res = transferAmountWithAutoChange({
      sourceInv: sender.chipInventory,
      destInv: recipient.chipInventory,
      bankInv: next.bankInventory,
      amount: cleanAmount,
      denominations: denoms,
      mintOnBankShortfall: false,
    });

    const extraMinted = computeInventoryTotal(res.mintedForBank, denoms);
    if (extraMinted > 0) {
      next.totalChipSupply += extraMinted;
      next.ledger.push({
        id: generateId('tx'),
        timestamp: Date.now(),
        handNumber: next.handNumber,
        type: 'supply-mint',
        fromEntity: 'VAULT_MINT',
        toEntity: 'BANK',
        amount: extraMinted,
        note: `Minted ${extraMinted} small-denomination change chips`,
        chipItems: toLedgerChipItems(res.mintedForBank, denoms),
      });
    }

    sender.chipInventory = res.sourceInv;
    recipient.chipInventory = res.destInv;
    next.bankInventory = res.bankInv;
    next.bankBalance = computeInventoryTotal(next.bankInventory, denoms);
    movedInv = res.movedInv;
  }

  sender.balance = computeInventoryTotal(sender.chipInventory, denoms);
  recipient.balance = computeInventoryTotal(recipient.chipInventory, denoms);

  if (recipient.status === 'sitting-out' && next.phase === 'setup-hand' && recipient.balance > 0) {
    recipient.status = 'active';
  }

  next.ledger.push({
    id: generateId('tx'),
    timestamp: Date.now(),
    handNumber: next.handNumber,
    type: 'player-transfer',
    fromEntity: sender.profileId,
    toEntity: recipient.profileId,
    amount: cleanAmount,
    note: note?.trim() || `${sender.name} transferred ${cleanAmount} chips to ${recipient.name}`,
    chipItems: toLedgerChipItems(movedInv, denoms),
  });

  return next;
}

/**
 * Exchanges equal total value of denominations between a Player and the Chip Bank ("Making Change").
 */
export function makeChangeWithBank(
  game: ActiveGame,
  playerId: string,
  giveItems: ChipCountItem[],
  receiveItems: ChipCountItem[]
): ActiveGame {
  const next = ensureGameInventories(game);
  const denoms = next.denominations;
  const player = next.players.find((p) => p.profileId === playerId);
  if (!player) throw new Error('Player not found.');

  const giveInv = itemsToInventory(giveItems, denoms);
  const receiveInv = itemsToInventory(receiveItems, denoms);
  const giveTotal = computeInventoryTotal(giveInv, denoms);
  const receiveTotal = computeInventoryTotal(receiveInv, denoms);

  if (giveTotal <= 0 || receiveTotal <= 0) {
    throw new Error('Select chips to give and receive for change.');
  }
  if (giveTotal !== receiveTotal) {
    throw new Error(
      `Make-change amounts must match (${giveTotal} given vs ${receiveTotal} requested).`
    );
  }
  if (!hasInventory(player.chipInventory, giveInv, denoms)) {
    throw new Error(`${player.name} does not own all the chips offered for change.`);
  }
  if (!hasInventory(next.bankInventory, receiveInv, denoms)) {
    throw new Error('Bank inventory does not hold enough of the requested smaller denominations.');
  }

  player.chipInventory = subtractInventory(player.chipInventory, giveInv, denoms);
  next.bankInventory = addInventory(next.bankInventory, giveInv, denoms);

  next.bankInventory = subtractInventory(next.bankInventory, receiveInv, denoms);
  player.chipInventory = addInventory(player.chipInventory, receiveInv, denoms);

  player.balance = computeInventoryTotal(player.chipInventory, denoms);
  next.bankBalance = computeInventoryTotal(next.bankInventory, denoms);

  next.ledger.push({
    id: generateId('tx'),
    timestamp: Date.now(),
    handNumber: next.handNumber,
    type: 'bank-change',
    fromEntity: player.profileId,
    toEntity: 'BANK',
    amount: giveTotal,
    note: `${player.name} made change (${giveTotal} chips exchanged with Bank)`,
    chipItems: toLedgerChipItems(receiveInv, denoms),
  });

  return next;
}

/**
 * Performs an audited correction for a previous Bank/Transfer transaction without erasing history.
 */
export function createAuditedAdjustment(
  game: ActiveGame,
  targetTxId: string,
  reason: string
): ActiveGame {
  if (!reason.trim()) {
    throw new Error('A clear audit reason is required for ledger adjustments.');
  }
  const next = ensureGameInventories(game);
  const denoms = next.denominations;
  const orig = next.ledger.find((t) => t.id === targetTxId);
  if (!orig) throw new Error('Original transaction not found.');

  const alreadyReversed = next.ledger.some((t) => t.reversedTransactionId === targetTxId);
  if (alreadyReversed) {
    throw new Error('This transaction has already been adjusted.');
  }

  const reversibleTypes: LedgerTransaction['type'][] = [
    'bank-distribute',
    'bank-collect',
    'bank-return',
    'player-transfer',
  ];
  if (!reversibleTypes.includes(orig.type)) {
    throw new Error(
      'Only Bank distributions, collections, returns, or player transfers can be reversed via adjustment.'
    );
  }

  const debitEntity = orig.toEntity;
  const creditEntity = orig.fromEntity;

  const getInv = (entity: string): Record<string, number> => {
    if (entity === 'BANK') return next.bankInventory;
    const pl = next.players.find((p) => p.profileId === entity);
    if (!pl) throw new Error('Entity not found for reversal.');
    return pl.chipInventory;
  };
  const setInv = (entity: string, inv: Record<string, number>) => {
    if (entity === 'BANK') {
      next.bankInventory = inv;
      next.bankBalance = computeInventoryTotal(inv, denoms);
    } else {
      const pl = next.players.find((p) => p.profileId === entity)!;
      pl.chipInventory = inv;
      pl.balance = computeInventoryTotal(inv, denoms);
    }
  };

  let debitInv = getInv(debitEntity);
  let creditInv = getInv(creditEntity);

  if (computeInventoryTotal(debitInv, denoms) < orig.amount) {
    throw new Error(
      debitEntity === 'BANK'
        ? 'Bank does not have enough chips to reverse this transaction.'
        : 'Recipient no longer holds enough chips to reverse this transaction.'
    );
  }

  // Prefer reversing exact chipItems if still held by debitEntity
  let usedExact = false;
  if (orig.chipItems && orig.chipItems.length > 0) {
    const exactInv = normalizeInventory(
      Object.fromEntries(orig.chipItems.map((ci) => [ci.denominationId, ci.count])),
      denoms
    );
    if (
      computeInventoryTotal(exactInv, denoms) === orig.amount &&
      hasInventory(debitInv, exactInv, denoms)
    ) {
      debitInv = subtractInventory(debitInv, exactInv, denoms);
      creditInv = addInventory(creditInv, exactInv, denoms);
      setInv(debitEntity, debitInv);
      setInv(creditEntity, creditInv);
      usedExact = true;
    }
  }

  if (!usedExact) {
    const res = transferAmountWithAutoChange({
      sourceInv: debitInv,
      destInv: creditInv,
      bankInv: debitEntity === 'BANK' || creditEntity === 'BANK' ? createEmptyInventory(denoms) : next.bankInventory,
      amount: orig.amount,
      denominations: denoms,
      mintOnBankShortfall: true,
    });
    const extraMinted = computeInventoryTotal(res.mintedForBank, denoms);
    if (extraMinted > 0) {
      next.totalChipSupply += extraMinted;
    }
    setInv(debitEntity, res.sourceInv);
    setInv(creditEntity, res.destInv);
    if (debitEntity !== 'BANK' && creditEntity !== 'BANK') {
      next.bankInventory = res.bankInv;
      next.bankBalance = computeInventoryTotal(next.bankInventory, denoms);
    } else if (debitEntity === 'BANK') {
      next.bankInventory = addInventory(res.sourceInv, res.bankInv, denoms);
      next.bankBalance = computeInventoryTotal(next.bankInventory, denoms);
    } else {
      next.bankInventory = addInventory(res.destInv, res.bankInv, denoms);
      next.bankBalance = computeInventoryTotal(next.bankInventory, denoms);
    }
  }

  next.ledger.push({
    id: generateId('tx'),
    timestamp: Date.now(),
    handNumber: next.handNumber,
    type: 'audit-adjustment',
    fromEntity: debitEntity,
    toEntity: creditEntity,
    amount: orig.amount,
    reversedTransactionId: orig.id,
    note: `Audit reversal (${orig.id.slice(0, 8)}): ${reason.trim()}`,
  });

  return next;
}

export interface BuildCompletedSummaryOptions {
  closureReason?: SessionClosureReason;
  endedAt?: number;
  unfinishedHandRefunded?: boolean;
  unfinishedHandNumber?: number;
}

export function buildCompletedGameSummary(
  game: ActiveGame,
  options?: BuildCompletedSummaryOptions
): CompletedGameSummary {
  const normalized = ensureGameInventories(game);
  const endedAt = options?.endedAt ?? Date.now();
  const totalPotsAwarded = normalized.completedHands.reduce((s, h) => s + h.totalPot, 0);
  const largestPot = normalized.completedHands.reduce((m, h) => Math.max(m, h.totalPot), 0);

  const playerSummaries: CompletedGamePlayerSummary[] = normalized.players.map((p) => {
    const addedFromBank = normalized.ledger
      .filter((tx) => tx.type === 'bank-distribute' && tx.toEntity === p.profileId)
      .reduce((s, tx) => s + tx.amount, 0);

    const returnedToBank = normalized.ledger
      .filter(
        (tx) =>
          (tx.type === 'bank-collect' || tx.type === 'bank-return') &&
          tx.fromEntity === p.profileId
      )
      .reduce((s, tx) => s + tx.amount, 0);

    const playerHandWins = normalized.completedHands.filter((h) =>
      h.payouts.some((pay) => pay.playerId === p.profileId && pay.amount > 0)
    );
    const biggestPotWon = playerHandWins.reduce((max, h) => {
      const sumInHand = h.payouts
        .filter((pay) => pay.playerId === p.profileId)
        .reduce((s, pay) => s + pay.amount, 0);
      return Math.max(max, sumInHand);
    }, 0);

    const netInvested = p.startingStack + addedFromBank - returnedToBank;
    const netProfit = p.balance - netInvested;

    return {
      profileId: p.profileId,
      name: p.name,
      avatarColor: p.avatarColor,
      startingStack: p.startingStack,
      totalAddedFromBank: addedFromBank,
      totalReturnedToBank: returnedToBank,
      finalBalance: p.balance,
      finalChipInventory: normalizeInventory(p.chipInventory, normalized.denominations),
      netProfit,
      handsWon: playerHandWins.length,
      biggestPotWon,
    };
  });

  const maxProfit =
    playerSummaries.length > 0 ? Math.max(...playerSummaries.map((ps) => ps.netProfit)) : 0;
  const topWinners = playerSummaries.filter((ps) => ps.netProfit === maxProfit);

  return {
    id: normalized.id,
    startedAt: normalized.startedAt,
    endedAt,
    closureReason: options?.closureReason ?? 'manual',
    unfinishedHandRefunded: Boolean(options?.unfinishedHandRefunded),
    ...(options?.unfinishedHandRefunded && options?.unfinishedHandNumber !== undefined
      ? { unfinishedHandNumber: options.unfinishedHandNumber }
      : {}),
    bankFinalBalance: normalized.bankBalance,
    bankFinalInventory: normalizeInventory(normalized.bankInventory, normalized.denominations),
    totalChipSupply: normalized.totalChipSupply,
    denominations: normalized.denominations,
    bettingFormat: normalized.bettingConfig.format,
    smallBlind: normalized.bettingConfig.smallBlind,
    bigBlind: normalized.bettingConfig.bigBlind,
    ante: normalized.bettingConfig.ante,
    handsPlayed: normalized.completedHands.length,
    totalPotsAwarded,
    largestPot,
    topWinnerIds: topWinners.map((w) => w.profileId),
    topWinnerNames: topWinners.map((w) => w.name),
    players: playerSummaries,
    hands: normalized.completedHands,
    ledger: [...normalized.ledger],
  };
}

export { decomposeAmountToInventory };
