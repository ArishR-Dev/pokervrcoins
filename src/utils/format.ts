import { ChipDenomination } from '../types/poker';

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function formatChips(amount: number): string {
  const safe = Math.round(amount);
  return safe.toLocaleString('en-US');
}

export function formatSignedChips(amount: number): string {
  const safe = Math.round(amount);
  if (safe > 0) return `+${safe.toLocaleString('en-US')}`;
  if (safe < 0) return `-${Math.abs(safe).toLocaleString('en-US')}`;
  return '0';
}

export function formatDateTime(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ts));
}

export function formatShortDate(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(ts));
}

export const PLAYER_AVATAR_COLORS = [
  '#B45309', // Amber Gold
  '#15803D', // Emerald
  '#1D4ED8', // Royal Blue
  '#991B1B', // Crimson
  '#6D28D9', // Royal Violet
  '#0F766E', // Deep Teal
  '#BE185D', // Ruby Rose
  '#374151', // Charcoal Slate
];

export interface DenominationBreakdownItem {
  denomination: ChipDenomination;
  count: number;
  subtotal: number;
}

/**
 * Greedily breaks down an integer chip total into physical chip denominations.
 */
export function breakDownIntoChips(
  amount: number,
  denominations: ChipDenomination[],
  maxChipsInVisualStack = 6
): { items: DenominationBreakdownItem[]; remainder: number; visualChips: ChipDenomination[] } {
  const sorted = [...denominations]
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value);

  let remaining = Math.max(0, Math.floor(amount));
  const items: DenominationBreakdownItem[] = [];
  const visualChips: ChipDenomination[] = [];

  for (const denom of sorted) {
    const count = Math.floor(remaining / denom.value);
    if (count > 0) {
      items.push({
        denomination: denom,
        count,
        subtotal: count * denom.value,
      });
      remaining -= count * denom.value;
      for (let i = 0; i < count && visualChips.length < maxChipsInVisualStack; i++) {
        visualChips.push(denom);
      }
    }
  }

  if (visualChips.length === 0 && amount > 0 && sorted.length > 0) {
    visualChips.push(sorted[sorted.length - 1]);
  }

  return { items, remainder: remaining, visualChips };
}
