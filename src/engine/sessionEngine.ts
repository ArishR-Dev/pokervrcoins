import {
  ActiveGame,
  CompletedGameSummary,
  HandPhase,
  LedgerTransaction,
  PlayerProfile,
  SessionClosureReason,
} from '../types/poker';
import { generateId } from '../utils/format';
import { buildCompletedGameSummary, reconcileChipSupply, SupplyReconciliation } from './bankEngine';
import {
  addInventory,
  computeInventoryTotal,
  createEmptyInventory,
  ensureGameInventories,
  normalizeInventory,
  transferAmountWithAutoChange,
} from './chipInventory';

export const INACTIVITY_WARNING_MS = 115 * 60 * 1000; // 1 hour 55 minutes
export const INACTIVITY_TIMEOUT_MS = 120 * 60 * 1000; // 2 hours

export type InactivityStatusKind = 'active' | 'warning' | 'expired';

export interface InactivityEvaluation {
  status: InactivityStatusKind;
  elapsedMs: number;
  remainingMs: number;
  anchorTimestamp: number;
}

export interface UnfinishedHandInspection {
  isActive: boolean;
  activePotTotal: number;
  phase: HandPhase;
  handNumber: number;
}

export interface UnfinishedHandSettlementResult {
  settledGame: ActiveGame;
  unfinishedHandRefunded: boolean;
  unfinishedHandNumber: number;
  refundedPlayersCount: number;
  refundedTotal: number;
  reconciliation: SupplyReconciliation;
}

export interface SessionClosureResult {
  summary: CompletedGameSummary;
  updatedPlayers: PlayerProfile[];
  ledger: LedgerTransaction[];
  unfinishedHandRefunded: boolean;
  refundedPlayersCount: number;
  refundedTotal: number;
  reconciliation: SupplyReconciliation;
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

export function getSessionActivityAnchor(game: ActiveGame): number {
  return game.lastActivityAt ?? game.handStartedAt ?? game.startedAt;
}

export function evaluateInactivityStatus(
  game: ActiveGame,
  now = Date.now()
): InactivityEvaluation {
  const anchorTimestamp = getSessionActivityAnchor(game);
  const elapsedMs = Math.max(0, now - anchorTimestamp);
  const remainingMs = Math.max(0, INACTIVITY_TIMEOUT_MS - elapsedMs);

  let status: InactivityStatusKind = 'active';
  if (elapsedMs >= INACTIVITY_TIMEOUT_MS) {
    status = 'expired';
  } else if (elapsedMs >= INACTIVITY_WARNING_MS) {
    status = 'warning';
  }

  return {
    status,
    elapsedMs,
    remainingMs,
    anchorTimestamp,
  };
}

export function touchGameActivity(game: ActiveGame, now = Date.now()): ActiveGame {
  return {
    ...game,
    lastActivityAt: now,
  };
}

export function formatCountdownMs(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getClosureReasonLabel(reason?: SessionClosureReason): string {
  return reason === 'inactivity-2h'
    ? 'Auto-Closed (2-Hour Inactivity)'
    : 'Manually Completed';
}

export function hasUnfinishedActiveHand(game: ActiveGame): UnfinishedHandInspection {
  const contributedPot = game.players.reduce(
    (sum, p) => sum + Math.max(0, Math.round(p.totalHandContribution ?? 0)),
    0
  );
  const potInvTotal = computeInventoryTotal(
    normalizeInventory(game.potInventory, game.denominations),
    game.denominations
  );
  const activePotTotal = Math.max(contributedPot, potInvTotal);
  const isActive =
    activePotTotal > 0 || game.phase === 'betting' || game.phase === 'showdown';

  return {
    isActive,
    activePotTotal,
    phase: game.phase,
    handNumber: game.handNumber,
  };
}

/**
 * Safely returns any un-awarded pot / betting contributions to each player's stack and exact
 * chip inventory without ever declaring a winner for an unfinished hand.
 */
export function settleUnfinishedHandForClosure(
  game: ActiveGame,
  closureReason: SessionClosureReason,
  now = Date.now()
): UnfinishedHandSettlementResult {
  const next = ensureGameInventories(game);
  const denoms = next.denominations;
  const inspection = hasUnfinishedActiveHand(next);

  const contributors = next.players.filter((p) => (p.totalHandContribution ?? 0) > 0);
  let refundedPlayersCount = 0;
  let refundedTotal = 0;

  if (contributors.length > 0) {
    contributors.forEach((player, idx) => {
      const refundAmount = Math.round(player.totalHandContribution);
      if (refundAmount <= 0) return;

      const potTotalRemaining = computeInventoryTotal(next.potInventory, denoms);
      let movedInv: Record<string, number>;

      if (idx === contributors.length - 1 && potTotalRemaining === refundAmount) {
        // Exact remaining pot chips belong to the final contributor
        movedInv = normalizeInventory(next.potInventory, denoms);
        player.chipInventory = addInventory(player.chipInventory, movedInv, denoms);
        next.potInventory = createEmptyInventory(denoms);
      } else {
        let res;
        try {
          res = transferAmountWithAutoChange({
            sourceInv: next.potInventory,
            destInv: player.chipInventory,
            bankInv: next.bankInventory,
            amount: refundAmount,
            denominations: denoms,
            mintOnBankShortfall: false,
          });
        } catch {
          res = transferAmountWithAutoChange({
            sourceInv: next.potInventory,
            destInv: player.chipInventory,
            bankInv: next.bankInventory,
            amount: refundAmount,
            denominations: denoms,
            mintOnBankShortfall: true,
          });
        }

        const mintedVal = computeInventoryTotal(res.mintedForBank, denoms);
        if (mintedVal > 0) {
          next.totalChipSupply += mintedVal;
          next.ledger.push({
            id: generateId('tx'),
            timestamp: now,
            handNumber: next.handNumber,
            type: 'supply-mint',
            fromEntity: 'VAULT_MINT',
            toEntity: 'BANK',
            amount: mintedVal,
            note: `Minted ${mintedVal} change chips during session-end pot refund`,
            chipItems: toLedgerChipItems(res.mintedForBank, denoms),
          });
        }

        next.potInventory = res.sourceInv;
        player.chipInventory = res.destInv;
        next.bankInventory = res.bankInv;
        movedInv = res.movedInv;
      }

      player.balance = computeInventoryTotal(player.chipInventory, denoms);
      next.bankBalance = computeInventoryTotal(next.bankInventory, denoms);
      player.totalHandContribution = 0;
      player.currentRoundBet = 0;
      player.hasActedThisRound = false;
      player.postedBlind = false;
      player.postedAnte = false;
      if (player.status === 'all-in' || player.status === 'folded') {
        player.status =
          player.balance > 0 && !player.voluntarySitOut ? 'active' : 'sitting-out';
      }

      refundedPlayersCount += 1;
      refundedTotal += refundAmount;

      next.ledger.push({
        id: generateId('tx'),
        timestamp: now,
        handNumber: next.handNumber,
        type: 'session-end-refund',
        fromEntity: 'POT',
        toEntity: player.profileId,
        amount: refundAmount,
        note:
          closureReason === 'inactivity-2h'
            ? `Auto-closed after 2h inactivity: returned ${refundAmount} unfinished pot chips to ${player.name}`
            : `Session ended manually: returned ${refundAmount} unfinished pot chips to ${player.name}`,
        chipItems: toLedgerChipItems(movedInv, denoms),
      });
    });
  }

  for (const p of next.players) {
    p.currentRoundBet = 0;
    p.totalHandContribution = 0;
    p.hasActedThisRound = false;
    p.postedBlind = false;
    p.postedAnte = false;
  }

  next.potInventory = createEmptyInventory(denoms);
  next.pendingExcessRefunds = [];
  next.currentHighestBet = 0;
  next.activeSeatIndex = null;
  next.phase = 'hand-complete';

  const reconciliation = reconcileChipSupply(next);
  if (!reconciliation.isBalanced || !reconciliation.inventoryBalanced) {
    throw new Error(
      `Session closure chip conservation check failed (discrepancy: ${reconciliation.discrepancy}).`
    );
  }

  return {
    settledGame: next,
    unfinishedHandRefunded: inspection.isActive && refundedTotal > 0,
    unfinishedHandNumber: next.handNumber,
    refundedPlayersCount,
    refundedTotal,
    reconciliation,
  };
}

/**
 * Atomically settles any unfinished hand without picking a winner, produces the final
 * CompletedGameSummary (including inventories, ledger, and closureReason), and returns
 * updated PlayerProfile statistics.
 */
export function closeGameSession(
  game: ActiveGame,
  players: PlayerProfile[],
  closureReason: SessionClosureReason,
  now = Date.now()
): SessionClosureResult {
  const settled = settleUnfinishedHandForClosure(game, closureReason, now);

  const summary = buildCompletedGameSummary(settled.settledGame, {
    closureReason,
    endedAt: now,
    unfinishedHandRefunded: settled.unfinishedHandRefunded,
    unfinishedHandNumber: settled.unfinishedHandNumber,
  });

  const updatedPlayers = players.map((p) => {
    const ps = summary.players.find((x) => x.profileId === p.id);
    if (!ps) return p;
    return {
      ...p,
      gamesPlayed: p.gamesPlayed + 1,
      totalNetWinnings: p.totalNetWinnings + ps.netProfit,
    };
  });

  return {
    summary,
    updatedPlayers,
    ledger: settled.settledGame.ledger,
    unfinishedHandRefunded: settled.unfinishedHandRefunded,
    refundedPlayersCount: settled.refundedPlayersCount,
    refundedTotal: settled.refundedTotal,
    reconciliation: settled.reconciliation,
  };
}
