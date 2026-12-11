import {
  ActiveGame,
  HandActionRecord,
  LedgerTransaction,
  TablePlayer,
} from '../types/poker';
import { generateId } from '../utils/format';
import {
  addInventory,
  ChipCountItem,
  computeInventoryTotal,
  createEmptyInventory,
  ensureGameInventories,
  hasInventory,
  itemsToInventory,
  subtractInventory,
  transferAmountWithAutoChange,
} from './chipInventory';
import { calculatePots } from './potCalculator';

export type BettingActionType =
  | 'check'
  | 'bet'
  | 'call'
  | 'raise'
  | 'fold'
  | 'all-in';

export interface ValidActionLimits {
  canCheck: boolean;
  canCall: boolean;
  callAmount: number;
  isAllInCall: boolean;
  canBet: boolean;
  minBet: number;
  maxBet: number;
  canRaise: boolean;
  minRaiseTo: number;
  maxRaiseTo: number;
  canFold: boolean;
  canAllIn: boolean;
  allInTotalRoundBet: number;
  fixedStepAmount: number | null;
}

export function getSortedSeatedPlayers(players: TablePlayer[]): TablePlayer[] {
  return [...players].sort((a, b) => a.seatIndex - b.seatIndex);
}

/**
 * Finds the next player clockwise from `fromSeatIndex` matching `predicate`.
 */
export function findNextSeat(
  players: TablePlayer[],
  fromSeatIndex: number,
  predicate: (p: TablePlayer) => boolean
): TablePlayer | null {
  const sorted = getSortedSeatedPlayers(players);
  if (sorted.length === 0) return null;

  const after = sorted.filter((p) => p.seatIndex > fromSeatIndex);
  const beforeOrEqual = sorted.filter((p) => p.seatIndex <= fromSeatIndex);
  const ordered = [...after, ...beforeOrEqual];

  return ordered.find(predicate) ?? null;
}

export function getBlindPositions(game: ActiveGame): {
  smallBlindPlayer: TablePlayer | null;
  bigBlindPlayer: TablePlayer | null;
} {
  const activeInHand = getSortedSeatedPlayers(game.players).filter(
    (p) => p.status !== 'sitting-out'
  );
  if (activeInHand.length < 2) {
    return { smallBlindPlayer: null, bigBlindPlayer: null };
  }

  // Heads-up rule: Dealer is Small Blind, non-dealer is Big Blind
  if (activeInHand.length === 2) {
    const dealer =
      activeInHand.find((p) => p.seatIndex === game.dealerSeatIndex) ?? activeInHand[0];
    const other = activeInHand.find((p) => p.profileId !== dealer.profileId) ?? activeInHand[1];
    return { smallBlindPlayer: dealer, bigBlindPlayer: other };
  }

  const sb = findNextSeat(
    activeInHand,
    game.dealerSeatIndex,
    (p) => p.status !== 'sitting-out'
  );
  if (!sb) return { smallBlindPlayer: null, bigBlindPlayer: null };
  const bb = findNextSeat(
    activeInHand,
    sb.seatIndex,
    (p) => p.profileId !== sb.profileId && p.status !== 'sitting-out'
  );
  return { smallBlindPlayer: sb, bigBlindPlayer: bb };
}

export function getFirstToActSeat(game: ActiveGame, isOpeningRound: boolean): number | null {
  const eligible = (p: TablePlayer) => p.status === 'active' && p.balance > 0;
  const activeCount = game.players.filter(eligible).length;
  if (activeCount === 0) return null;

  if (isOpeningRound && (game.bettingConfig.smallBlind > 0 || game.bettingConfig.bigBlind > 0)) {
    const { smallBlindPlayer, bigBlindPlayer } = getBlindPositions(game);
    const activeInHand = game.players.filter((p) => p.status !== 'sitting-out');
    if (activeInHand.length === 2 && smallBlindPlayer) {
      // Heads-up pre-flop: Dealer/SB acts first
      return eligible(smallBlindPlayer)
        ? smallBlindPlayer.seatIndex
        : findNextSeat(game.players, smallBlindPlayer.seatIndex, eligible)?.seatIndex ?? null;
    }
    if (bigBlindPlayer) {
      return findNextSeat(game.players, bigBlindPlayer.seatIndex, eligible)?.seatIndex ?? null;
    }
  }

  return findNextSeat(game.players, game.dealerSeatIndex, eligible)?.seatIndex ?? null;
}

export function getTotalPotAmount(game: ActiveGame): number {
  return game.players.reduce((sum, p) => sum + p.totalHandContribution, 0);
}

export function getValidActions(game: ActiveGame, player: TablePlayer): ValidActionLimits {
  const { bettingConfig, currentHighestBet, lastRaiseIncrement, raisesThisRound, currentRoundIndex } =
    game;

  const isPlayerTurn =
    game.phase === 'betting' &&
    game.activeSeatIndex === player.seatIndex &&
    player.status === 'active';

  if (!isPlayerTurn) {
    return {
      canCheck: false,
      canCall: false,
      callAmount: 0,
      isAllInCall: false,
      canBet: false,
      minBet: 0,
      maxBet: 0,
      canRaise: false,
      minRaiseTo: 0,
      maxRaiseTo: 0,
      canFold: false,
      canAllIn: false,
      allInTotalRoundBet: player.currentRoundBet + player.balance,
      fixedStepAmount: null,
    };
  }

  const rawCallNeeded = Math.max(0, currentHighestBet - player.currentRoundBet);
  const actualCallAmount = Math.min(rawCallNeeded, player.balance);
  const isAllInCall = rawCallNeeded > 0 && player.balance <= rawCallNeeded;

  const canCheck = rawCallNeeded === 0;
  const canCall = rawCallNeeded > 0 && player.balance > 0;

  const isLateFixedRound = currentRoundIndex >= Math.floor(bettingConfig.rounds.length / 2);
  const fixedIncrement = isLateFixedRound
    ? bettingConfig.fixedBetBig
    : bettingConfig.fixedBetSmall;

  const raiseCapReached =
    bettingConfig.maxRaisesPerRound !== null &&
    raisesThisRound >= bettingConfig.maxRaisesPerRound;

  const totalPotSoFar = getTotalPotAmount(game);
  const potLimitMaxAdd = totalPotSoFar + actualCallAmount;

  let canBet = false;
  let minBet = 0;
  let maxBet = 0;

  if (currentHighestBet === 0 && player.balance > 0) {
    canBet = true;
    if (bettingConfig.format === 'fixed-limit') {
      const step = Math.min(player.balance, Math.max(1, fixedIncrement));
      minBet = step;
      maxBet = step;
    } else if (bettingConfig.format === 'pot-limit') {
      const baseMin = Math.max(1, bettingConfig.bigBlind || bettingConfig.minRaiseIncrement || 1);
      minBet = Math.min(player.balance, baseMin);
      maxBet = Math.min(player.balance, Math.max(minBet, totalPotSoFar || baseMin));
    } else {
      const baseMin = Math.max(1, bettingConfig.bigBlind || bettingConfig.minRaiseIncrement || 1);
      minBet = Math.min(player.balance, baseMin);
      maxBet = player.balance;
    }
  }

  let canRaise = false;
  let minRaiseTo = 0;
  let maxRaiseTo = 0;

  const maxPossibleRoundBet = player.currentRoundBet + player.balance;
  if (currentHighestBet > 0 && player.balance > rawCallNeeded && !raiseCapReached) {
    canRaise = true;
    if (bettingConfig.format === 'fixed-limit') {
      const target = Math.min(maxPossibleRoundBet, currentHighestBet + Math.max(1, fixedIncrement));
      minRaiseTo = target;
      maxRaiseTo = target;
    } else if (bettingConfig.format === 'pot-limit') {
      const minInc = Math.max(
        1,
        lastRaiseIncrement,
        bettingConfig.bigBlind,
        bettingConfig.minRaiseIncrement
      );
      minRaiseTo = Math.min(maxPossibleRoundBet, currentHighestBet + minInc);
      maxRaiseTo = Math.min(maxPossibleRoundBet, currentHighestBet + Math.max(minInc, potLimitMaxAdd));
    } else {
      const minInc = Math.max(
        1,
        lastRaiseIncrement,
        bettingConfig.bigBlind,
        bettingConfig.minRaiseIncrement
      );
      minRaiseTo = Math.min(maxPossibleRoundBet, currentHighestBet + minInc);
      maxRaiseTo = maxPossibleRoundBet;
    }
  }

  const canAllIn = player.balance > 0 && (bettingConfig.format !== 'fixed-limit' || player.balance <= rawCallNeeded || player.balance <= fixedIncrement);

  return {
    canCheck,
    canCall,
    callAmount: actualCallAmount,
    isAllInCall,
    canBet,
    minBet,
    maxBet,
    canRaise,
    minRaiseTo,
    maxRaiseTo,
    canFold: true,
    canAllIn,
    allInTotalRoundBet: maxPossibleRoundBet,
    fixedStepAmount: bettingConfig.format === 'fixed-limit' ? fixedIncrement : null,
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

function recordTx(
  game: ActiveGame,
  type: LedgerTransaction['type'],
  fromEntity: string,
  toEntity: string,
  amount: number,
  note: string,
  chipItems?: LedgerTransaction['chipItems']
): LedgerTransaction {
  return {
    id: generateId('tx'),
    timestamp: Date.now(),
    handNumber: game.handNumber,
    type,
    fromEntity,
    toEntity,
    amount,
    note,
    ...(chipItems && chipItems.length > 0 ? { chipItems } : {}),
  };
}

function recordAction(
  game: ActiveGame,
  player: TablePlayer,
  action: string,
  amount: number
): HandActionRecord {
  const roundName = game.bettingConfig.rounds[game.currentRoundIndex] ?? `Round ${game.currentRoundIndex + 1}`;
  return {
    id: generateId('act'),
    playerId: player.profileId,
    playerName: player.name,
    action,
    amount,
    round: roundName,
    timestamp: Date.now(),
  };
}

function movePlayerChipsToPot(
  next: ActiveGame,
  player: TablePlayer,
  amount: number,
  explicitItems?: ChipCountItem[]
): LedgerTransaction['chipItems'] {
  const denoms = next.denominations;
  if (!Number.isFinite(amount)) {
    throw new Error('Bet amount must be a finite number.');
  }
  const cleanAmount = Math.round(amount);
  if (cleanAmount <= 0) return undefined;

  if (explicitItems && explicitItems.length > 0) {
    const explicitInv = itemsToInventory(explicitItems, denoms);
    if (
      computeInventoryTotal(explicitInv, denoms) === cleanAmount &&
      hasInventory(player.chipInventory, explicitInv, denoms)
    ) {
      player.chipInventory = subtractInventory(player.chipInventory, explicitInv, denoms);
      next.potInventory = addInventory(next.potInventory, explicitInv, denoms);
      player.balance = computeInventoryTotal(player.chipInventory, denoms);
      return toLedgerChipItems(explicitInv, denoms);
    }
  }

  const res = transferAmountWithAutoChange({
    sourceInv: player.chipInventory,
    destInv: next.potInventory,
    bankInv: next.bankInventory,
    amount: cleanAmount,
    denominations: denoms,
    mintOnBankShortfall: false,
  });

  const mintedVal = computeInventoryTotal(res.mintedForBank, denoms);
  if (mintedVal > 0) {
    next.totalChipSupply += mintedVal;
    next.ledger.push(
      recordTx(
        next,
        'supply-mint',
        'VAULT_MINT',
        'BANK',
        mintedVal,
        `Minted ${mintedVal} change chips into Vault Bank`,
        toLedgerChipItems(res.mintedForBank, denoms)
      )
    );
  }

  player.chipInventory = res.sourceInv;
  next.potInventory = res.destInv;
  next.bankInventory = res.bankInv;
  next.bankBalance = computeInventoryTotal(next.bankInventory, denoms);
  player.balance = computeInventoryTotal(player.chipInventory, denoms);
  return toLedgerChipItems(res.movedInv, denoms);
}

function refundPotChipsToPlayer(
  next: ActiveGame,
  player: TablePlayer,
  amount: number
): LedgerTransaction['chipItems'] {
  const denoms = next.denominations;
  if (!Number.isFinite(amount)) {
    throw new Error('Refund amount must be a finite number.');
  }
  const cleanAmount = Math.round(amount);
  if (cleanAmount <= 0) return undefined;

  const res = transferAmountWithAutoChange({
    sourceInv: next.potInventory,
    destInv: player.chipInventory,
    bankInv: next.bankInventory,
    amount: cleanAmount,
    denominations: denoms,
    mintOnBankShortfall: false,
  });

  const mintedVal = computeInventoryTotal(res.mintedForBank, denoms);
  if (mintedVal > 0) {
    next.totalChipSupply += mintedVal;
    next.ledger.push(
      recordTx(
        next,
        'supply-mint',
        'VAULT_MINT',
        'BANK',
        mintedVal,
        `Minted ${mintedVal} change chips for pot refund`,
        toLedgerChipItems(res.mintedForBank, denoms)
      )
    );
  }

  next.potInventory = res.sourceInv;
  player.chipInventory = res.destInv;
  next.bankInventory = res.bankInv;
  next.bankBalance = computeInventoryTotal(next.bankInventory, denoms);
  player.balance = computeInventoryTotal(player.chipInventory, denoms);
  return toLedgerChipItems(res.movedInv, denoms);
}

/**
 * Posts configured Antes and Blinds to begin a hand's betting action.
 */
export function postBlindsAndAntes(game: ActiveGame): ActiveGame {
  if (game.phase !== 'setup-hand') {
    throw new Error('Blinds and antes can only be posted before betting starts.');
  }

  const next = ensureGameInventories(game);
  const { ante, smallBlind, bigBlind } = next.bettingConfig;
  const { smallBlindPlayer, bigBlindPlayer } = getBlindPositions(next);

  // 1. Antes
  if (ante > 0) {
    for (const p of next.players) {
      if (p.status !== 'active' || p.balance <= 0 || p.postedAnte) continue;
      const post = Math.min(p.balance, ante);
      const chipItems = movePlayerChipsToPot(next, p, post);
      p.totalHandContribution += post;
      p.postedAnte = true;
      if (p.balance === 0) {
        p.status = 'all-in';
      }
      next.ledger.push(
        recordTx(next, 'post-ante', p.profileId, 'POT', post, `${p.name} posted ante (${post})`, chipItems)
      );
      next.handActions.push(recordAction(next, p, 'Post Ante', post));
    }
  }

  // 2. Small Blind
  let highestBet = next.currentHighestBet;
  if (smallBlind > 0 && smallBlindPlayer) {
    const sb = next.players.find((p) => p.profileId === smallBlindPlayer.profileId)!;
    if (!sb.postedBlind && sb.balance > 0) {
      const post = Math.min(sb.balance, smallBlind);
      const chipItems = movePlayerChipsToPot(next, sb, post);
      sb.currentRoundBet += post;
      sb.totalHandContribution += post;
      sb.postedBlind = true;
      if (sb.balance === 0) {
        sb.status = 'all-in';
      }
      next.ledger.push(
        recordTx(next, 'post-blind', sb.profileId, 'POT', post, `${sb.name} posted Small Blind (${post})`, chipItems)
      );
      next.handActions.push(recordAction(next, sb, 'Small Blind', post));
    }
    highestBet = Math.max(highestBet, sb.currentRoundBet);
  }

  // 3. Big Blind
  if (bigBlind > 0 && bigBlindPlayer) {
    const bb = next.players.find((p) => p.profileId === bigBlindPlayer.profileId)!;
    if (!bb.postedBlind && bb.balance > 0) {
      const post = Math.min(bb.balance, bigBlind);
      const chipItems = movePlayerChipsToPot(next, bb, post);
      bb.currentRoundBet += post;
      bb.totalHandContribution += post;
      bb.postedBlind = true;
      if (bb.balance === 0) {
        bb.status = 'all-in';
      }
      next.ledger.push(
        recordTx(next, 'post-blind', bb.profileId, 'POT', post, `${bb.name} posted Big Blind (${post})`, chipItems)
      );
      next.handActions.push(recordAction(next, bb, 'Big Blind', post));
    }
    highestBet = Math.max(highestBet, bb.currentRoundBet);
  }

  next.currentHighestBet = highestBet;
  next.lastFullRaiseBet = highestBet;
  next.lastRaiseIncrement = Math.max(1, bigBlind || smallBlind || next.bettingConfig.minRaiseIncrement || 1);
  next.phase = 'betting';

  // Check if everyone is already all-in from blinds/antes
  const canActCount = next.players.filter((p) => p.status === 'active' && p.balance > 0).length;
  if (canActCount <= 1) {
    return finalizeHandToShowdown(next);
  }

  next.activeSeatIndex = getFirstToActSeat(next, true);
  return next;
}

/**
 * Starts betting directly without posting blinds/antes (e.g., host wants manual blinds/antes).
 */
export function startBettingDirectly(game: ActiveGame): ActiveGame {
  const next = ensureGameInventories(game);
  const canActCount = next.players.filter((p) => p.status === 'active' && p.balance > 0).length;
  if (canActCount === 0) {
    return finalizeHandToShowdown(next);
  }
  next.phase = 'betting';
  next.activeSeatIndex = getFirstToActSeat(next, true);
  return next;
}

/**
 * Post an individual Ante or Blind manually during setup-hand or current round.
 */
export function postManualForcedBet(
  game: ActiveGame,
  playerId: string,
  kind: 'ante' | 'small-blind' | 'big-blind'
): ActiveGame {
  const next = ensureGameInventories(game);
  const player = next.players.find((p) => p.profileId === playerId);
  if (!player) throw new Error('Player not found.');
  if (player.status === 'folded' || player.status === 'sitting-out') {
    throw new Error('Player is not active in this hand.');
  }

  const targetAmount =
    kind === 'ante'
      ? next.bettingConfig.ante
      : kind === 'small-blind'
      ? next.bettingConfig.smallBlind
      : next.bettingConfig.bigBlind;

  if (targetAmount <= 0) throw new Error(`Configured ${kind} amount is 0.`);
  if (player.balance <= 0) throw new Error(`${player.name} has no chips left.`);

  const actual = Math.min(player.balance, targetAmount);
  const chipItems = movePlayerChipsToPot(next, player, actual);
  player.totalHandContribution += actual;

  if (kind === 'ante') {
    player.postedAnte = true;
    next.ledger.push(
      recordTx(next, 'post-ante', player.profileId, 'POT', actual, `${player.name} posted ante (${actual})`, chipItems)
    );
    next.handActions.push(recordAction(next, player, 'Post Ante', actual));
  } else {
    player.currentRoundBet += actual;
    player.postedBlind = true;
    next.currentHighestBet = Math.max(next.currentHighestBet, player.currentRoundBet);
    next.lastFullRaiseBet = Math.max(next.lastFullRaiseBet, next.currentHighestBet);
    next.ledger.push(
      recordTx(
        next,
        'post-blind',
        player.profileId,
        'POT',
        actual,
        `${player.name} posted ${kind === 'small-blind' ? 'Small Blind' : 'Big Blind'} (${actual})`,
        chipItems
      )
    );
    next.handActions.push(
      recordAction(next, player, kind === 'small-blind' ? 'Small Blind' : 'Big Blind', actual)
    );
  }

  if (player.balance === 0) {
    player.status = 'all-in';
  }

  return next;
}

export function finalizeHandToShowdown(game: ActiveGame): ActiveGame {
  const next = ensureGameInventories(game);
  if (next.phase === 'showdown' || next.phase === 'hand-complete') {
    return next;
  }

  const potResult = calculatePots(next.players, { isShowdown: true });
  if (potResult.unmatchedExcessByPlayer.length > 0) {
    for (const refund of potResult.unmatchedExcessByPlayer) {
      const p = next.players.find((pl) => pl.profileId === refund.playerId);
      if (p && refund.amount > 0) {
        const chipItems = refundPotChipsToPlayer(next, p, refund.amount);
        p.totalHandContribution = Math.max(0, p.totalHandContribution - refund.amount);
        p.currentRoundBet = Math.max(0, p.currentRoundBet - refund.amount);
        if (p.status === 'all-in' && p.balance > 0) {
          p.status = 'active';
        }
        next.ledger.push(
          recordTx(
            next,
            'excess-refund',
            'POT',
            p.profileId,
            refund.amount,
            `Unmatched excess bet refunded to ${p.name} (${refund.amount})`,
            chipItems
          )
        );
      }
    }
    next.pendingExcessRefunds = potResult.unmatchedExcessByPlayer;
  } else {
    next.pendingExcessRefunds = [];
  }
  next.phase = 'showdown';
  next.activeSeatIndex = null;
  return next;
}

function isBettingRoundComplete(game: ActiveGame): boolean {
  const nonFolded = game.players.filter(
    (p) => p.status !== 'folded' && p.status !== 'sitting-out'
  );
  if (nonFolded.length <= 1) return true;

  const activeAbleToAct = nonFolded.filter((p) => p.status === 'active' && p.balance > 0);
  if (activeAbleToAct.length === 0) return true;

  const everyoneActedAndMatched = activeAbleToAct.every(
    (p) => p.hasActedThisRound && p.currentRoundBet === game.currentHighestBet
  );

  return everyoneActedAndMatched;
}

export function advanceAfterAction(game: ActiveGame, actingSeatIndex: number): ActiveGame {
  const nonFolded = game.players.filter(
    (p) => p.status !== 'folded' && p.status !== 'sitting-out'
  );

  // Only 1 player remaining -> immediate showdown / single-winner award
  if (nonFolded.length <= 1) {
    return finalizeHandToShowdown(game);
  }

  if (isBettingRoundComplete(game)) {
    const activeAbleToAct = nonFolded.filter((p) => p.status === 'active' && p.balance > 0);
    const isLastRound = game.currentRoundIndex >= game.bettingConfig.rounds.length - 1;

    // If fewer than 2 players have chips left to bet or we finished final round, move to showdown
    if (isLastRound || activeAbleToAct.length <= 1) {
      return finalizeHandToShowdown(game);
    }

    // Advance to next betting round
    game.currentRoundIndex += 1;
    game.currentHighestBet = 0;
    game.lastFullRaiseBet = 0;
    game.lastRaiseIncrement = Math.max(
      1,
      game.bettingConfig.bigBlind || game.bettingConfig.minRaiseIncrement || 1
    );
    game.raisesThisRound = 0;
    for (const p of game.players) {
      p.currentRoundBet = 0;
      p.hasActedThisRound = false;
    }
    game.activeSeatIndex = getFirstToActSeat(game, false);
    return game;
  }

  // Otherwise move clockwise to next active player who still needs to act or match
  const nextActor = findNextSeat(
    game.players,
    actingSeatIndex,
    (p) =>
      p.status === 'active' &&
      p.balance > 0 &&
      (!p.hasActedThisRound || p.currentRoundBet < game.currentHighestBet)
  );

  if (!nextActor) {
    return finalizeHandToShowdown(game);
  }

  game.activeSeatIndex = nextActor.seatIndex;
  return game;
}

/**
 * Executes and validates a player's betting action atomically.
 */
export function applyBettingAction(
  game: ActiveGame,
  playerId: string,
  action: BettingActionType,
  amountInput?: number,
  explicitItems?: ChipCountItem[]
): ActiveGame {
  if (game.phase !== 'betting') {
    throw new Error('Betting is not active in the current phase.');
  }

  const next = ensureGameInventories(game);
  const player = next.players.find((p) => p.profileId === playerId);
  if (!player) throw new Error('Player not found at table.');
  if (next.activeSeatIndex !== player.seatIndex) {
    throw new Error(`It is not ${player.name}'s turn.`);
  }

  const limits = getValidActions(next, player);

  if (action === 'check') {
    if (!limits.canCheck) {
      throw new Error(`Cannot check — must call ${limits.callAmount} or fold.`);
    }
    player.hasActedThisRound = true;
    next.ledger.push(recordTx(next, 'check', player.profileId, 'POT', 0, `${player.name} checked`));
    next.handActions.push(recordAction(next, player, 'Check', 0));
    return advanceAfterAction(next, player.seatIndex);
  }

  if (action === 'fold') {
    if (!limits.canFold) throw new Error('Cannot fold right now.');
    player.status = 'folded';
    player.hasActedThisRound = true;
    next.ledger.push(recordTx(next, 'fold', player.profileId, 'POT', 0, `${player.name} folded`));
    next.handActions.push(recordAction(next, player, 'Fold', 0));
    return advanceAfterAction(next, player.seatIndex);
  }

  if (action === 'call') {
    if (!limits.canCall) throw new Error('Nothing to call.');
    const added = limits.callAmount;
    const chipItems = movePlayerChipsToPot(next, player, added, explicitItems);
    player.currentRoundBet += added;
    player.totalHandContribution += added;
    player.hasActedThisRound = true;
    if (player.balance === 0) {
      player.status = 'all-in';
    }
    next.ledger.push(
      recordTx(
        next,
        player.status === 'all-in' ? 'all-in' : 'call',
        player.profileId,
        'POT',
        added,
        `${player.name} called ${added}${player.status === 'all-in' ? ' (All-In)' : ''}`,
        chipItems
      )
    );
    next.handActions.push(
      recordAction(next, player, player.status === 'all-in' ? 'Call (All-In)' : 'Call', added)
    );
    return advanceAfterAction(next, player.seatIndex);
  }

  if (action === 'bet') {
    if (!limits.canBet) throw new Error('Cannot open betting — a bet already exists this round.');
    if (amountInput !== undefined && !Number.isFinite(amountInput)) {
      throw new Error('Bet amount must be a valid finite number.');
    }
    const betAmount = Math.round(amountInput ?? limits.minBet);
    if (betAmount < limits.minBet || betAmount > limits.maxBet) {
      throw new Error(`Bet must be between ${limits.minBet} and ${limits.maxBet}.`);
    }
    if (betAmount > player.balance) {
      throw new Error('Insufficient chip balance.');
    }

    const chipItems = movePlayerChipsToPot(next, player, betAmount, explicitItems);
    player.currentRoundBet += betAmount;
    player.totalHandContribution += betAmount;
    player.hasActedThisRound = true;

    next.currentHighestBet = player.currentRoundBet;
    next.lastFullRaiseBet = player.currentRoundBet;
    next.lastRaiseIncrement = betAmount;
    next.raisesThisRound += 1;

    // Other active players must act again
    for (const p of next.players) {
      if (p.profileId !== player.profileId && p.status === 'active') {
        p.hasActedThisRound = false;
      }
    }

    if (player.balance === 0) {
      player.status = 'all-in';
    }

    next.ledger.push(
      recordTx(
        next,
        player.status === 'all-in' ? 'all-in' : 'bet',
        player.profileId,
        'POT',
        betAmount,
        `${player.name} bet ${betAmount}${player.status === 'all-in' ? ' (All-In)' : ''}`,
        chipItems
      )
    );
    next.handActions.push(
      recordAction(next, player, player.status === 'all-in' ? 'Bet (All-In)' : 'Bet', betAmount)
    );
    return advanceAfterAction(next, player.seatIndex);
  }

  if (action === 'raise') {
    if (!limits.canRaise) throw new Error('Raising is not available right now.');
    if (amountInput !== undefined && !Number.isFinite(amountInput)) {
      throw new Error('Raise total must be a valid finite number.');
    }
    const raiseTo = Math.round(amountInput ?? limits.minRaiseTo);
    if (raiseTo < limits.minRaiseTo || raiseTo > limits.maxRaiseTo) {
      throw new Error(`Raise total must be between ${limits.minRaiseTo} and ${limits.maxRaiseTo}.`);
    }
    const added = raiseTo - player.currentRoundBet;
    if (added <= 0 || added > player.balance) {
      throw new Error('Invalid raise chip amount.');
    }

    const raiseDelta = raiseTo - next.currentHighestBet;
    const isFullRaise = raiseDelta >= next.lastRaiseIncrement;

    const chipItems = movePlayerChipsToPot(next, player, added, explicitItems);
    player.currentRoundBet = raiseTo;
    player.totalHandContribution += added;
    player.hasActedThisRound = true;

    next.currentHighestBet = raiseTo;
    if (isFullRaise) {
      next.lastRaiseIncrement = raiseDelta;
      next.lastFullRaiseBet = raiseTo;
      next.raisesThisRound += 1;
      for (const p of next.players) {
        if (p.profileId !== player.profileId && p.status === 'active') {
          p.hasActedThisRound = false;
        }
      }
    }

    if (player.balance === 0) {
      player.status = 'all-in';
    }

    next.ledger.push(
      recordTx(
        next,
        player.status === 'all-in' ? 'all-in' : 'raise',
        player.profileId,
        'POT',
        added,
        `${player.name} raised to ${raiseTo} (+${added})${player.status === 'all-in' ? ' (All-In)' : ''}`,
        chipItems
      )
    );
    next.handActions.push(
      recordAction(next, player, player.status === 'all-in' ? 'Raise (All-In)' : 'Raise To', raiseTo)
    );
    return advanceAfterAction(next, player.seatIndex);
  }

  if (action === 'all-in') {
    if (!limits.canAllIn || player.balance <= 0) {
      throw new Error('Player has no chips to go all-in.');
    }
    const added = player.balance;
    const newRoundBet = player.currentRoundBet + added;
    const movedInv = { ...player.chipInventory };
    const chipItems = toLedgerChipItems(movedInv, next.denominations);

    next.potInventory = addInventory(next.potInventory, movedInv, next.denominations);
    player.chipInventory = createEmptyInventory(next.denominations);
    player.balance = 0;
    player.currentRoundBet = newRoundBet;
    player.totalHandContribution += added;
    player.status = 'all-in';
    player.hasActedThisRound = true;

    if (newRoundBet > next.currentHighestBet) {
      const raiseDelta = newRoundBet - next.currentHighestBet;
      const isFullRaise = raiseDelta >= next.lastRaiseIncrement;
      next.currentHighestBet = newRoundBet;
      if (isFullRaise) {
        next.lastRaiseIncrement = raiseDelta;
        next.lastFullRaiseBet = newRoundBet;
        next.raisesThisRound += 1;
      }
      // Even a short all-in over the previous bet requires un-matched players to call the new high bet
      for (const p of next.players) {
        if (p.profileId !== player.profileId && p.status === 'active') {
          if (isFullRaise || p.currentRoundBet < newRoundBet) {
            p.hasActedThisRound = false;
          }
        }
      }
    }

    next.ledger.push(
      recordTx(
        next,
        'all-in',
        player.profileId,
        'POT',
        added,
        `${player.name} went All-In (+${added}, total ${newRoundBet})`,
        chipItems
      )
    );
    next.handActions.push(recordAction(next, player, 'All-In', newRoundBet));
    return advanceAfterAction(next, player.seatIndex);
  }

  throw new Error('Unsupported action.');
}

/**
 * Allows the host to manually advance to the next betting round or jump to Showdown.
 */
export function hostAdvanceRoundOrShowdown(game: ActiveGame, forceShowdown = false): ActiveGame {
  const next: ActiveGame = structuredClone(game);
  const isLastRound = next.currentRoundIndex >= next.bettingConfig.rounds.length - 1;
  if (forceShowdown || isLastRound) {
    return finalizeHandToShowdown(next);
  }
  next.currentRoundIndex += 1;
  next.currentHighestBet = 0;
  next.lastFullRaiseBet = 0;
  next.lastRaiseIncrement = Math.max(
    1,
    next.bettingConfig.bigBlind || next.bettingConfig.minRaiseIncrement || 1
  );
  next.raisesThisRound = 0;
  for (const p of next.players) {
    p.currentRoundBet = 0;
    p.hasActedThisRound = false;
  }
  next.phase = 'betting';
  next.activeSeatIndex = getFirstToActSeat(next, false);
  return next;
}
