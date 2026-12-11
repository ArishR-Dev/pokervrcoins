import {
  ActiveGame,
  HandRecord,
  Pot,
  PotPayoutRecord,
  TablePlayer,
} from '../types/poker';
import { generateId } from '../utils/format';
import { finalizeHandToShowdown, findNextSeat, getSortedSeatedPlayers } from './bettingEngine';
import {
  computeInventoryTotal,
  createEmptyInventory,
  ensureGameInventories,
  transferAmountWithAutoChange,
} from './chipInventory';
import { calculatePotsWithInventory } from './potCalculator';

export interface PotWinnerSelection {
  potId: string;
  mode: 'equal' | 'custom';
  winnerIds: string[];
  customAmounts: Record<string, number>;
  oddChipOrderIds?: string[]; // Optional custom order for odd chips
}

/**
 * Distributes `pot.amount` equally across `winnerIds`, assigning odd chips
 * clockwise starting left of the dealer button (or custom oddChipOrderIds).
 */
export function computeEqualSplitAmounts(
  pot: Pot,
  winnerIds: string[],
  players: TablePlayer[],
  dealerSeatIndex: number,
  oddChipOrderIds?: string[]
): Record<string, number> {
  const result: Record<string, number> = {};
  if (winnerIds.length === 0) return result;

  const baseShare = Math.floor(pot.amount / winnerIds.length);
  const remainder = pot.amount % winnerIds.length;

  for (const id of winnerIds) {
    result[id] = baseShare;
  }

  if (remainder > 0) {
    let clockwiseWinners: string[];
    if (oddChipOrderIds && oddChipOrderIds.length > 0) {
      clockwiseWinners = oddChipOrderIds.filter((id) => winnerIds.includes(id));
      for (const id of winnerIds) {
        if (!clockwiseWinners.includes(id)) clockwiseWinners.push(id);
      }
    } else {
      const sorted = getSortedSeatedPlayers(players);
      const after = sorted.filter((p) => p.seatIndex > dealerSeatIndex);
      const beforeOrEqual = sorted.filter((p) => p.seatIndex <= dealerSeatIndex);
      clockwiseWinners = [...after, ...beforeOrEqual]
        .filter((p) => winnerIds.includes(p.profileId))
        .map((p) => p.profileId);
    }

    for (let i = 0; i < remainder; i++) {
      const targetId = clockwiseWinners[i % clockwiseWinners.length];
      result[targetId] = (result[targetId] ?? 0) + 1;
    }
  }

  return result;
}

/**
 * Validates and applies payouts for all pots, closes the hand, records history, and prepares the next hand.
 */
export function confirmShowdownPayouts(
  game: ActiveGame,
  selections: PotWinnerSelection[]
): { updatedGame: ActiveGame; handRecord: HandRecord } {
  if (game.phase === 'hand-complete') {
    throw new Error('Payouts for this hand have already been distributed.');
  }

  let next = ensureGameInventories(game);
  if (next.phase !== 'showdown') {
    next = finalizeHandToShowdown(next);
  }
  const denoms = next.denominations;
  const { pots, totalPot } = calculatePotsWithInventory(
    next.players,
    next.potInventory,
    denoms,
    { isShowdown: true }
  );

  if (pots.length === 0) {
    throw new Error('There are no chips in the pot to distribute.');
  }

  const allPayouts: PotPayoutRecord[] = [];
  let totalDistributed = 0;

  for (const pot of pots) {
    const sel = selections.find((s) => s.potId === pot.id);
    if (!sel || sel.winnerIds.length === 0) {
      throw new Error(`Select at least one winner for ${pot.name}.`);
    }

    const uniqueWinnerIds = Array.from(new Set(sel.winnerIds));

    // Validate eligibility: folded or non-contributing players cannot win!
    for (const wId of uniqueWinnerIds) {
      if (!pot.eligiblePlayerIds.includes(wId)) {
        const pName = next.players.find((p) => p.profileId === wId)?.name ?? wId;
        throw new Error(`${pName} is not eligible to win ${pot.name}.`);
      }
    }

    const amountsByPlayer =
      sel.mode === 'equal'
        ? computeEqualSplitAmounts(
            pot,
            uniqueWinnerIds,
            next.players,
            next.dealerSeatIndex,
            sel.oddChipOrderIds
          )
        : sel.customAmounts;

    let potSum = 0;
    for (const wId of uniqueWinnerIds) {
      const rawAmt = amountsByPlayer[wId] ?? 0;
      if (typeof rawAmt !== 'number' || !Number.isFinite(rawAmt)) {
        throw new Error(`Payout amounts must be valid finite numbers (${pot.name}).`);
      }
      const amt = Math.round(rawAmt);
      if (amt < 0) {
        throw new Error(`Payout amounts cannot be negative (${pot.name}).`);
      }
      potSum += amt;
    }

    if (potSum !== pot.amount) {
      throw new Error(
        `${pot.name} payouts total ${potSum}, which must equal the pot amount (${pot.amount}).`
      );
    }

    for (const wId of uniqueWinnerIds) {
      const amt = Math.round(amountsByPlayer[wId] ?? 0);
      if (amt <= 0) continue;
      const winner = next.players.find((p) => p.profileId === wId);
      if (!winner) throw new Error('Winner not found at table.');

      const res = transferAmountWithAutoChange({
        sourceInv: next.potInventory,
        destInv: winner.chipInventory,
        bankInv: next.bankInventory,
        amount: amt,
        denominations: denoms,
        mintOnBankShortfall: false,
      });

      next.potInventory = res.sourceInv;
      winner.chipInventory = res.destInv;
      next.bankInventory = res.bankInv;
      next.bankBalance = computeInventoryTotal(next.bankInventory, denoms);
      winner.balance = computeInventoryTotal(winner.chipInventory, denoms);

      totalDistributed += amt;

      const payoutChipItems = denoms
        .filter((d) => (res.movedInv[d.id] ?? 0) > 0)
        .map((d) => ({
          denominationId: d.id,
          value: d.value,
          count: res.movedInv[d.id] ?? 0,
        }));

      allPayouts.push({
        potId: pot.id,
        potName: pot.name,
        playerId: winner.profileId,
        playerName: winner.name,
        amount: amt,
        chipItems: payoutChipItems,
      });

      next.ledger.push({
        id: generateId('tx'),
        timestamp: Date.now(),
        handNumber: next.handNumber,
        type: 'payout',
        fromEntity: 'POT',
        toEntity: winner.profileId,
        amount: amt,
        note: `${winner.name} won ${amt} from ${pot.name}`,
        chipItems: payoutChipItems,
      });
    }
  }

  if (totalDistributed > totalPot) {
    throw new Error('Payout safety check failed: distributed amount exceeds total pot.');
  }

  next.potInventory = createEmptyInventory(denoms);

  const handRecord: HandRecord = {
    handNumber: next.handNumber,
    startedAt: next.handStartedAt,
    endedAt: Date.now(),
    dealerSeatIndex: next.dealerSeatIndex,
    pots,
    totalPot,
    payouts: allPayouts,
    actions: next.handActions,
  };

  next.completedHands.push(handRecord);
  next.phase = 'hand-complete';
  next.activeSeatIndex = null;

  for (const p of next.players) {
    p.currentRoundBet = 0;
    p.totalHandContribution = 0;
    p.hasActedThisRound = false;
    p.postedAnte = false;
    p.postedBlind = false;
  }

  return { updatedGame: next, handRecord };
}

/**
 * Prepares the table for the next hand, rotating the dealer button clockwise
 * to the next player with chips.
 */
export function prepareNextHand(game: ActiveGame): ActiveGame {
  const next = ensureGameInventories(game);

  for (const p of next.players) {
    p.currentRoundBet = 0;
    p.totalHandContribution = 0;
    p.hasActedThisRound = false;
    p.postedAnte = false;
    p.postedBlind = false;
    p.status = p.balance > 0 && !p.voluntarySitOut ? 'active' : 'sitting-out';
  }

  next.potInventory = createEmptyInventory(next.denominations);

  const playersWithChips = next.players.filter((p) => p.balance > 0);
  if (playersWithChips.length >= 1) {
    const nextDealer = findNextSeat(
      next.players,
      next.dealerSeatIndex,
      (p) => p.balance > 0
    );
    if (nextDealer) {
      next.dealerSeatIndex = nextDealer.seatIndex;
    }
  }

  next.handNumber += 1;
  next.handStartedAt = Date.now();
  next.currentRoundIndex = 0;
  next.activeSeatIndex = null;
  next.currentHighestBet = 0;
  next.lastFullRaiseBet = 0;
  next.lastRaiseIncrement = Math.max(
    1,
    next.bettingConfig.bigBlind || next.bettingConfig.minRaiseIncrement || 1
  );
  next.raisesThisRound = 0;
  next.phase = 'setup-hand';
  next.handActions = [];
  next.pendingExcessRefunds = [];

  return next;
}
