import {
  CardRank,
  CardSuit,
  OnlineEvaluatedHand,
  PlayingCard,
  Pot,
} from '../types/poker';

const SUITS: CardSuit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const RANKS: CardRank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

const RANK_LABELS: Record<CardRank, string> = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};

const RANK_SINGULAR_NAMES: Record<CardRank, string> = {
  2: 'Deuce',
  3: 'Three',
  4: 'Four',
  5: 'Five',
  6: 'Six',
  7: 'Seven',
  8: 'Eight',
  9: 'Nine',
  10: 'Ten',
  11: 'Jack',
  12: 'Queen',
  13: 'King',
  14: 'Ace',
};

const RANK_PLURAL_NAMES: Record<CardRank, string> = {
  2: 'Deuces',
  3: 'Threes',
  4: 'Fours',
  5: 'Fives',
  6: 'Sixes',
  7: 'Sevens',
  8: 'Eights',
  9: 'Nines',
  10: 'Tens',
  11: 'Jacks',
  12: 'Queens',
  13: 'Kings',
  14: 'Aces',
};

const SUIT_SYMBOLS: Record<CardSuit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

export function formatRankLabel(rank: CardRank): string {
  return RANK_LABELS[rank];
}

export function formatSuitSymbol(suit: CardSuit): string {
  return SUIT_SYMBOLS[suit];
}

export function formatCardShort(card: PlayingCard): string {
  return `${RANK_LABELS[card.rank]}${SUIT_SYMBOLS[card.suit]}`;
}

export function createStandardDeck(): PlayingCard[] {
  const deck: PlayingCard[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ suit, rank });
    }
  }
  return deck;
}

export function shuffleDeck(
  deck: PlayingCard[],
  randomInt: (maxExclusive: number) => number
): PlayingCard[] {
  const copy = deck.map((c) => ({ ...c }));
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export interface EvaluatedHandResult extends OnlineEvaluatedHand {
  scoreTuple: number[];
}

export function compareHandScoreTuples(a: number[], b: number[]): number {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av !== bv) return av > bv ? 1 : -1;
  }
  return 0;
}

function getStraightHighRank(uniqueDescRanks: number[]): number | null {
  if (uniqueDescRanks.length < 5) return null;
  for (let i = 0; i <= uniqueDescRanks.length - 5; i += 1) {
    const start = uniqueDescRanks[i];
    if (
      uniqueDescRanks[i + 1] === start - 1 &&
      uniqueDescRanks[i + 2] === start - 2 &&
      uniqueDescRanks[i + 3] === start - 3 &&
      uniqueDescRanks[i + 4] === start - 4
    ) {
      return start;
    }
  }
  // Ace-low wheel (A-5-4-3-2)
  if (
    uniqueDescRanks.includes(14) &&
    uniqueDescRanks.includes(5) &&
    uniqueDescRanks.includes(4) &&
    uniqueDescRanks.includes(3) &&
    uniqueDescRanks.includes(2)
  ) {
    return 5;
  }
  return null;
}

function evaluateFiveCardHand(fiveCards: PlayingCard[]): EvaluatedHandResult {
  const sorted = [...fiveCards].sort((a, b) => b.rank - a.rank);
  const rankCounts = new Map<CardRank, number>();
  for (const c of sorted) {
    rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
  }

  // Group sorted by frequency desc, then rank desc
  const groups = [...rankCounts.entries()].sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return b[0] - a[0];
  });

  const isFlush = sorted.every((c) => c.suit === sorted[0].suit);
  const uniqueDescRanks = groups.map((g) => g[0]).sort((a, b) => b - a);
  const straightHigh = getStraightHighRank(uniqueDescRanks);

  if (isFlush && straightHigh !== null) {
    if (straightHigh === 14) {
      return {
        categoryRank: 8,
        categoryName: 'Royal Flush',
        detail: 'Royal Flush',
        bestFive: sorted,
        scoreTuple: [8, 14],
      };
    }
    return {
      categoryRank: 8,
      categoryName: 'Straight Flush',
      detail: `Straight Flush, ${RANK_SINGULAR_NAMES[straightHigh as CardRank]} High`,
      bestFive: sorted,
      scoreTuple: [8, straightHigh],
    };
  }

  if (groups[0][1] === 4) {
    const quadRank = groups[0][0];
    const kicker = groups[1][0];
    return {
      categoryRank: 7,
      categoryName: 'Four of a Kind',
      detail: `Four of a Kind, ${RANK_PLURAL_NAMES[quadRank]}`,
      bestFive: sorted,
      scoreTuple: [7, quadRank, kicker],
    };
  }

  if (groups[0][1] === 3 && groups[1][1] === 2) {
    const tripsRank = groups[0][0];
    const pairRank = groups[1][0];
    return {
      categoryRank: 6,
      categoryName: 'Full House',
      detail: `Full House, ${RANK_PLURAL_NAMES[tripsRank]} full of ${RANK_PLURAL_NAMES[pairRank]}`,
      bestFive: sorted,
      scoreTuple: [6, tripsRank, pairRank],
    };
  }

  if (isFlush) {
    const ranks = sorted.map((c) => c.rank);
    return {
      categoryRank: 5,
      categoryName: 'Flush',
      detail: `Flush, ${RANK_SINGULAR_NAMES[ranks[0]]} High`,
      bestFive: sorted,
      scoreTuple: [5, ...ranks],
    };
  }

  if (straightHigh !== null) {
    return {
      categoryRank: 4,
      categoryName: 'Straight',
      detail: `Straight, ${RANK_SINGULAR_NAMES[straightHigh as CardRank]} High`,
      bestFive: sorted,
      scoreTuple: [4, straightHigh],
    };
  }

  if (groups[0][1] === 3) {
    const tripsRank = groups[0][0];
    const kickers = groups.slice(1).map((g) => g[0]);
    return {
      categoryRank: 3,
      categoryName: 'Three of a Kind',
      detail: `Three of a Kind, ${RANK_PLURAL_NAMES[tripsRank]}`,
      bestFive: sorted,
      scoreTuple: [3, tripsRank, ...kickers],
    };
  }

  if (groups[0][1] === 2 && groups[1][1] === 2) {
    const highPair = Math.max(groups[0][0], groups[1][0]) as CardRank;
    const lowPair = Math.min(groups[0][0], groups[1][0]) as CardRank;
    const kicker = groups[2][0];
    return {
      categoryRank: 2,
      categoryName: 'Two Pair',
      detail: `Two Pair, ${RANK_PLURAL_NAMES[highPair]} & ${RANK_PLURAL_NAMES[lowPair]}`,
      bestFive: sorted,
      scoreTuple: [2, highPair, lowPair, kicker],
    };
  }

  if (groups[0][1] === 2) {
    const pairRank = groups[0][0];
    const kickers = groups.slice(1).map((g) => g[0]);
    return {
      categoryRank: 1,
      categoryName: 'One Pair',
      detail: `Pair of ${RANK_PLURAL_NAMES[pairRank]}`,
      bestFive: sorted,
      scoreTuple: [1, pairRank, ...kickers],
    };
  }

  const ranks = sorted.map((c) => c.rank);
  return {
    categoryRank: 0,
    categoryName: 'High Card',
    detail: `${RANK_SINGULAR_NAMES[ranks[0]]} High`,
    bestFive: sorted,
    scoreTuple: [0, ...ranks],
  };
}

/**
 * Evaluates the best Hold'em hand from any set of 2..7+ cards.
 * For <5 cards (e.g., Pre-Flop with 2 hole cards), summarizes pocket pair or high card.
 */
export function evaluateBestHoldemHand(cards: PlayingCard[]): EvaluatedHandResult | null {
  if (!Array.isArray(cards) || cards.length === 0) return null;

  if (cards.length < 5) {
    const sorted = [...cards].sort((a, b) => b.rank - a.rank);
    const counts = new Map<CardRank, number>();
    for (const c of sorted) counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1);
    const groups = [...counts.entries()].sort((a, b) =>
      b[1] !== a[1] ? b[1] - a[1] : b[0] - a[0]
    );
    if (groups[0][1] >= 2) {
      const pairRank = groups[0][0];
      return {
        categoryRank: 1,
        categoryName: 'Pocket Pair',
        detail: `Pocket ${RANK_PLURAL_NAMES[pairRank]}`,
        bestFive: sorted,
        scoreTuple: [1, pairRank, ...groups.slice(1).map((g) => g[0])],
      };
    }
    const ranks = sorted.map((c) => c.rank);
    return {
      categoryRank: 0,
      categoryName: 'High Card',
      detail: `${RANK_SINGULAR_NAMES[ranks[0]]} High`,
      bestFive: sorted,
      scoreTuple: [0, ...ranks],
    };
  }

  let best: EvaluatedHandResult | null = null;
  const n = cards.length;
  for (let a = 0; a < n - 4; a += 1) {
    for (let b = a + 1; b < n - 3; b += 1) {
      for (let c = b + 1; c < n - 2; c += 1) {
        for (let d = c + 1; d < n - 1; d += 1) {
          for (let e = d + 1; e < n; e += 1) {
            const candidate = evaluateFiveCardHand([
              cards[a],
              cards[b],
              cards[c],
              cards[d],
              cards[e],
            ]);
            if (!best || compareHandScoreTuples(candidate.scoreTuple, best.scoreTuple) > 0) {
              best = candidate;
            }
          }
        }
      }
    }
  }
  return best;
}

export function resolveRecommendedPotWinners(
  pots: Array<Pick<Pot, 'id' | 'eligiblePlayerIds'>>,
  holeCardsByPlayerId: Record<string, PlayingCard[]>,
  boardCards: PlayingCard[]
): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const pot of pots) {
    if (pot.eligiblePlayerIds.length === 1) {
      result[pot.id] = [pot.eligiblePlayerIds[0]];
      continue;
    }

    let bestScore: number[] | null = null;
    let winners: string[] = [];

    for (const pid of pot.eligiblePlayerIds) {
      const hole = holeCardsByPlayerId[pid];
      if (!hole || hole.length === 0) continue;
      const evaluated = evaluateBestHoldemHand([...hole, ...boardCards]);
      if (!evaluated) continue;

      if (!bestScore) {
        bestScore = evaluated.scoreTuple;
        winners = [pid];
      } else {
        const cmp = compareHandScoreTuples(evaluated.scoreTuple, bestScore);
        if (cmp > 0) {
          bestScore = evaluated.scoreTuple;
          winners = [pid];
        } else if (cmp === 0) {
          winners.push(pid);
        }
      }
    }

    if (winners.length > 0) {
      result[pot.id] = winners;
    }
  }
  return result;
}
