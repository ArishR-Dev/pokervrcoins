import { ActiveGame, PlayerProfile, TablePlayer } from '../types/poker';
import { generateId } from '../utils/format';
import { distributeChipsFromBank } from './bankEngine';
import {
  advanceAfterAction,
  finalizeHandToShowdown,
  findNextSeat,
} from './bettingEngine';
import {
  addInventory,
  buildBalancedStartingInventory,
  computeInventoryTotal,
  createEmptyInventory,
  ensureGameInventories,
  transferAmountWithAutoChange,
} from './chipInventory';

function toLedgerChipItems(
  inv: Record<string, number>,
  denominations: ActiveGame['denominations']
) {
  return denominations
    .filter((d) => (inv[d.id] ?? 0) > 0)
    .map((d) => ({
      denominationId: d.id,
      value: d.value,
      count: inv[d.id] ?? 0,
    }));
}

/**
 * Marks a player Sitting Out or Reactivates them without corrupting current-hand
 * pot contributions or eligibility.
 */
export function setPlayerSittingOut(
  game: ActiveGame,
  playerId: string,
  sittingOut: boolean
): ActiveGame {
  const next = ensureGameInventories(game);
  const player = next.players.find((p) => p.profileId === playerId);
  if (!player) throw new Error('Player not found at the table.');

  if (sittingOut) {
    const activeNonOut = next.players.filter(
      (p) => p.profileId !== playerId && p.status !== 'sitting-out'
    );
    if (activeNonOut.length === 0) {
      throw new Error('At least one other player must remain active at the table.');
    }

    player.voluntarySitOut = true;

    if (next.phase === 'betting') {
      const wasActive = player.status === 'active';
      const wasCurrentActor = next.activeSeatIndex === player.seatIndex;
      if (wasActive || wasCurrentActor) {
        player.status = 'sitting-out';
        player.hasActedThisRound = true;
        next.handActions.push({
          id: generateId('act'),
          playerId: player.profileId,
          playerName: player.name,
          action: 'Sit Out',
          amount: 0,
          round:
            next.bettingConfig.rounds[next.currentRoundIndex] ??
            `Round ${next.currentRoundIndex + 1}`,
          timestamp: Date.now(),
        });
        next.ledger.push({
          id: generateId('tx'),
          timestamp: Date.now(),
          handNumber: next.handNumber,
          type: 'fold',
          fromEntity: player.profileId,
          toEntity: 'POT',
          amount: 0,
          note: `${player.name} sat out mid-hand`,
        });

        if (wasCurrentActor) {
          return advanceAfterAction(next, player.seatIndex);
        }

        const remainingInHand = next.players.filter(
          (p) => p.status !== 'folded' && p.status !== 'sitting-out'
        );
        if (remainingInHand.length <= 1) {
          return finalizeHandToShowdown(next);
        }
      } else {
        player.status = 'sitting-out';
      }
      return next;
    }

    player.status = 'sitting-out';
    return next;
  }

  // Reactivate player
  if (player.balance <= 0) {
    throw new Error(`${player.name} has 0 chips. Rebuy chips from Bank before reactivating.`);
  }

  player.voluntarySitOut = false;
  if (next.phase === 'setup-hand' || next.phase === 'hand-complete') {
    player.status = 'active';
  } else {
    // Mid-hand reactivation: keep safely folded for the current hand, auto-active on next hand
    player.status = 'folded';
    player.hasActedThisRound = true;
  }

  return next;
}

/**
 * Adds a player to the lowest open seat (max 8) with a Bank buy-in.
 * If added mid-hand, starts Sitting Out until next hand so current pot eligibility is untouched.
 */
export function addPlayerToTable(
  game: ActiveGame,
  profile: PlayerProfile,
  buyInAmount: number,
  mintIfBankShort = true
): ActiveGame {
  const next = ensureGameInventories(game);
  const denoms = next.denominations;

  if (next.players.length >= 8) {
    throw new Error('Table is full (maximum 8 seats).');
  }
  if (next.players.some((p) => p.profileId === profile.id)) {
    throw new Error(`${profile.name} is already seated at the table.`);
  }
  if (
    next.players.some(
      (p) => p.name.trim().toLowerCase() === profile.name.trim().toLowerCase()
    )
  ) {
    throw new Error(`A player named "${profile.name}" is already at the table.`);
  }

  if (!Number.isFinite(buyInAmount)) {
    throw new Error('Buy-in amount must be a valid finite number.');
  }
  const cleanBuyIn = Math.round(buyInAmount);
  if (cleanBuyIn <= 0) {
    throw new Error('Buy-in amount must be greater than zero.');
  }

  const usedSeats = new Set(next.players.map((p) => p.seatIndex));
  let seatIndex = 0;
  while (usedSeats.has(seatIndex) && seatIndex < 8) {
    seatIndex += 1;
  }
  if (seatIndex >= 8) {
    throw new Error('No open seat available.');
  }

  if (next.bankBalance < cleanBuyIn) {
    if (!mintIfBankShort) {
      throw new Error(
        `Bank only holds ${next.bankBalance} chips. Enable auto-mint or reduce buy-in.`
      );
    }
    const shortfall = cleanBuyIn - next.bankBalance;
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
      note: `Minted ${mintedActual} chips for ${profile.name}'s mid-game buy-in`,
      chipItems: toLedgerChipItems(mintDelta, denoms),
    });
  }

  const res = transferAmountWithAutoChange({
    sourceInv: next.bankInventory,
    destInv: createEmptyInventory(denoms),
    bankInv: createEmptyInventory(denoms),
    amount: cleanBuyIn,
    denominations: denoms,
    mintOnBankShortfall: mintIfBankShort,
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
      note: `Minted ${extraMinted} change chips for ${profile.name}'s buy-in`,
      chipItems: toLedgerChipItems(res.mintedForBank, denoms),
    });
  }

  next.bankInventory = addInventory(res.sourceInv, res.bankInv, denoms);
  next.bankBalance = computeInventoryTotal(next.bankInventory, denoms);

  const joinedMidHand = next.phase === 'betting' || next.phase === 'showdown';

  const newSeat: TablePlayer = {
    profileId: profile.id,
    name: profile.name,
    avatarColor: profile.avatarColor,
    seatIndex,
    startingStack: cleanBuyIn,
    balance: computeInventoryTotal(res.destInv, denoms),
    chipInventory: res.destInv,
    currentRoundBet: 0,
    totalHandContribution: 0,
    status: joinedMidHand ? 'sitting-out' : 'active',
    hasActedThisRound: joinedMidHand,
    postedBlind: false,
    postedAnte: false,
    voluntarySitOut: false,
  };

  next.players.push(newSeat);
  next.players.sort((a, b) => a.seatIndex - b.seatIndex);

  next.ledger.push({
    id: generateId('tx'),
    timestamp: Date.now(),
    handNumber: next.handNumber,
    type: 'initial-buyin',
    fromEntity: 'BANK',
    toEntity: profile.id,
    amount: newSeat.balance,
    note: `${profile.name} joined Seat ${seatIndex + 1} with ${newSeat.balance} chips${
      joinedMidHand ? ' (plays next hand)' : ''
    }`,
    chipItems: toLedgerChipItems(res.destInv, denoms),
  });

  return next;
}

/**
 * Safely removes a departed player from the table, cashing their remaining chips
 * back to the Vault Bank. Blocks removal if the player currently has chips in the live hand pot.
 */
export function removePlayerFromTable(game: ActiveGame, playerId: string): ActiveGame {
  const next = ensureGameInventories(game);
  const denoms = next.denominations;

  if (next.players.length <= 2) {
    throw new Error('At least 2 players must remain seated. Use End Session to finish the game.');
  }

  const player = next.players.find((p) => p.profileId === playerId);
  if (!player) throw new Error('Player not found at the table.');

  if (player.totalHandContribution > 0) {
    throw new Error(
      `${player.name} has ${player.totalHandContribution} chips committed in Hand #${next.handNumber}. Mark them Sitting Out now and remove them after Showdown settles.`
    );
  }

  // If betting is active and it is currently this player's turn, advance turn cleanly before removal
  if (next.phase === 'betting' && next.activeSeatIndex === player.seatIndex) {
    player.status = 'sitting-out';
    player.hasActedThisRound = true;
    advanceAfterAction(next, player.seatIndex);
  }

  // Cash out remaining chipInventory back to Bank
  if (player.balance > 0) {
    const returnedInv = { ...player.chipInventory };
    const returnedAmt = computeInventoryTotal(returnedInv, denoms);
    next.bankInventory = addInventory(next.bankInventory, returnedInv, denoms);
    next.bankBalance = computeInventoryTotal(next.bankInventory, denoms);
    player.chipInventory = createEmptyInventory(denoms);
    player.balance = 0;

    next.ledger.push({
      id: generateId('tx'),
      timestamp: Date.now(),
      handNumber: next.handNumber,
      type: 'bank-return',
      fromEntity: player.profileId,
      toEntity: 'BANK',
      amount: returnedAmt,
      note: `${player.name} cashed out ${returnedAmt} chips to Bank upon leaving table`,
      chipItems: toLedgerChipItems(returnedInv, denoms),
    });
  }

  const removedSeat = player.seatIndex;
  next.players = next.players.filter((p) => p.profileId !== playerId);

  if (next.dealerSeatIndex === removedSeat && next.players.length > 0) {
    const fallbackDealer =
      findNextSeat(next.players, removedSeat, () => true) ?? next.players[0];
    next.dealerSeatIndex = fallbackDealer.seatIndex;
  }

  if (next.phase === 'betting') {
    const remainingInHand = next.players.filter(
      (p) => p.status !== 'folded' && p.status !== 'sitting-out'
    );
    if (remainingInHand.length <= 1) {
      return finalizeHandToShowdown(next);
    }
  }

  return next;
}

/**
 * Rebuys chips from the Vault Bank for a busted (or low-stack) player.
 * Automatically clears voluntarySitOut and sets them active when between hands.
 */
export function rebuyPlayerFromBank(
  game: ActiveGame,
  playerId: string,
  amount: number,
  mintIfBankShort = true
): ActiveGame {
  const updated = distributeChipsFromBank(
    game,
    playerId,
    amount,
    mintIfBankShort,
    `Mid-game rebuy (${amount} chips)`
  );
  const pl = updated.players.find((p) => p.profileId === playerId);
  if (pl) {
    pl.voluntarySitOut = false;
    if (
      (updated.phase === 'setup-hand' || updated.phase === 'hand-complete') &&
      pl.balance > 0
    ) {
      pl.status = 'active';
    }
  }
  return updated;
}
