import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ChipAppearance, ChipDenomination } from '../../types/poker';
import { formatChips } from '../../utils/format';
import { PokerChip } from '../ui/PokerChip';

export type DragSourceKind = 'bank' | 'player' | 'betting-area';

export interface DragChipItem {
  denomination: ChipDenomination;
  count: number;
}

export interface ActiveChipDrag {
  sourceKind: DragSourceKind;
  sourceId: string; // 'BANK', playerId, or 'BETTING_AREA'
  sourceLabel: string;
  items: DragChipItem[];
  totalAmount: number;
  clientX: number;
  clientY: number;
  pointerType?: string;
  isFullStack?: boolean;
}

export interface DropTargetInfo {
  kind: 'betting-area' | 'player' | 'bank';
  id: string; // 'BETTING_AREA', playerId, or 'BANK'
  label: string;
}

interface ChipDragContextValue {
  activeDrag: ActiveChipDrag | null;
  hoveredTarget: DropTargetInfo | null;
  isHoveredValid: boolean;
  hoveredReason: string | null;
  startDrag: (
    e: React.PointerEvent,
    payload: Omit<ActiveChipDrag, 'clientX' | 'clientY'>
  ) => void;
  cancelDrag: () => void;
  registerValidator: (
    fn: (drag: ActiveChipDrag, target: DropTargetInfo) => { valid: boolean; reason?: string }
  ) => () => void;
  registerDropHandler: (
    fn: (drag: ActiveChipDrag, target: DropTargetInfo) => void
  ) => () => void;
}

const ChipDragContext = createContext<ChipDragContextValue | null>(null);

export function useChipDrag() {
  const ctx = useContext(ChipDragContext);
  if (!ctx) {
    throw new Error('useChipDrag must be used inside ChipDragProvider');
  }
  return ctx;
}

function findDropTargetAtPoint(x: number, y: number): DropTargetInfo | null {
  if (typeof document === 'undefined' || typeof document.elementsFromPoint !== 'function') {
    return null;
  }

  const probePoints: Array<[number, number]> = [
    [x, y],
    [x, y - 14],
    [x, y + 14],
    [x - 14, y],
    [x + 14, y],
  ];

  for (const [px, py] of probePoints) {
    const elements = document.elementsFromPoint(px, py);
    for (const el of elements) {
      if (!(el instanceof HTMLElement)) continue;
      const dropKind = el.dataset.chipDropKind as DropTargetInfo['kind'] | undefined;
      const dropId = el.dataset.chipDropId;
      const dropLabel = el.dataset.chipDropLabel;
      if (dropKind && dropId) {
        return {
          kind: dropKind,
          id: dropId,
          label: dropLabel || dropId,
        };
      }
    }
  }
  return null;
}

export const ChipDragProvider: React.FC<{
  appearance: ChipAppearance;
  children: React.ReactNode;
}> = ({ appearance, children }) => {
  const [activeDrag, setActiveDrag] = useState<ActiveChipDrag | null>(null);
  const [hoveredTarget, setHoveredTarget] = useState<DropTargetInfo | null>(null);
  const [isHoveredValid, setIsHoveredValid] = useState(false);
  const [hoveredReason, setHoveredReason] = useState<string | null>(null);

  const dragRef = useRef<ActiveChipDrag | null>(null);
  const validatorRef = useRef<
    ((drag: ActiveChipDrag, target: DropTargetInfo) => { valid: boolean; reason?: string }) | null
  >(null);
  const dropHandlerRef = useRef<((drag: ActiveChipDrag, target: DropTargetInfo) => void) | null>(
    null
  );

  const registerValidator = useCallback(
    (fn: (drag: ActiveChipDrag, target: DropTargetInfo) => { valid: boolean; reason?: string }) => {
      validatorRef.current = fn;
      return () => {
        if (validatorRef.current === fn) validatorRef.current = null;
      };
    },
    []
  );

  const registerDropHandler = useCallback(
    (fn: (drag: ActiveChipDrag, target: DropTargetInfo) => void) => {
      dropHandlerRef.current = fn;
      return () => {
        if (dropHandlerRef.current === fn) dropHandlerRef.current = null;
      };
    },
    []
  );

  const evaluateHover = useCallback((drag: ActiveChipDrag, x: number, y: number) => {
    const target = findDropTargetAtPoint(x, y);
    setHoveredTarget(target);
    if (!target) {
      setIsHoveredValid(false);
      setHoveredReason(null);
      return null;
    }
    const validation = validatorRef.current
      ? validatorRef.current(drag, target)
      : { valid: true };
    setIsHoveredValid(validation.valid);
    setHoveredReason(validation.reason ?? null);
    return { target, validation };
  }, []);

  const startDrag = useCallback(
    (e: React.PointerEvent, payload: Omit<ActiveChipDrag, 'clientX' | 'clientY'>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (payload.totalAmount <= 0 || payload.items.length === 0) return;

      e.preventDefault();
      e.stopPropagation();

      const nextDrag: ActiveChipDrag = {
        ...payload,
        clientX: e.clientX,
        clientY: e.clientY,
        pointerType: e.pointerType || 'mouse',
      };
      dragRef.current = nextDrag;
      setActiveDrag(nextDrag);
      evaluateHover(nextDrag, e.clientX, e.clientY);
    },
    [evaluateHover]
  );

  const cancelDrag = useCallback(() => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setActiveDrag(null);
    setHoveredTarget(null);
    setIsHoveredValid(false);
    setHoveredReason(null);
  }, []);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const curr = dragRef.current;
      if (!curr) return;
      const updated: ActiveChipDrag = {
        ...curr,
        clientX: e.clientX,
        clientY: e.clientY,
        pointerType: e.pointerType || curr.pointerType,
      };
      dragRef.current = updated;
      setActiveDrag(updated);
      evaluateHover(updated, e.clientX, e.clientY);
    };

    const handlePointerUp = (e: PointerEvent) => {
      const curr = dragRef.current;
      if (!curr) return;

      const evalResult = evaluateHover(curr, e.clientX, e.clientY);
      if (
        evalResult &&
        evalResult.target &&
        evalResult.validation.valid &&
        dropHandlerRef.current
      ) {
        dropHandlerRef.current(curr, evalResult.target);
      }

      dragRef.current = null;
      setActiveDrag(null);
      setHoveredTarget(null);
      setIsHoveredValid(false);
      setHoveredReason(null);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        cancelDrag();
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', cancelDrag);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', cancelDrag);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [evaluateHover, cancelDrag]);

  useEffect(() => {
    if (typeof document === 'undefined' || !activeDrag) return;
    const prevDocTouch = document.documentElement.style.touchAction;
    const prevTouchAction = document.body.style.touchAction;
    const prevOverscroll = document.body.style.overscrollBehavior;
    const prevUserSelect = document.body.style.userSelect;

    document.documentElement.style.touchAction = 'none';
    document.body.style.touchAction = 'none';
    document.body.style.overscrollBehavior = 'none';
    document.body.style.userSelect = 'none';

    const preventTouchScroll = (e: TouchEvent) => {
      if (dragRef.current) {
        e.preventDefault();
      }
    };
    window.addEventListener('touchmove', preventTouchScroll, { passive: false });

    return () => {
      document.documentElement.style.touchAction = prevDocTouch;
      document.body.style.touchAction = prevTouchAction;
      document.body.style.overscrollBehavior = prevOverscroll;
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener('touchmove', preventTouchScroll);
    };
  }, [Boolean(activeDrag)]);

  // Flatten up to 6 representative chips for visual stack preview under pointer (highest-value denominations first)
  const previewChips: ChipDenomination[] = [];
  let totalDraggedCount = 0;
  const sortedItemsDesc = activeDrag
    ? [...activeDrag.items].sort((a, b) => b.denomination.value - a.denomination.value)
    : [];
  if (activeDrag) {
    const remaining = sortedItemsDesc.map((item) => {
      totalDraggedCount += item.count;
      return { denomination: item.denomination, left: item.count };
    });
    // Pass 1: take 1 chip of each denomination present, highest value first, so every major denom is visible
    for (const entry of remaining) {
      if (previewChips.length >= 6) break;
      if (entry.left > 0) {
        previewChips.push(entry.denomination);
        entry.left -= 1;
      }
    }
    // Pass 2: fill any remaining slots up to 6 with highest-denomination chips first
    for (const entry of remaining) {
      while (entry.left > 0 && previewChips.length < 6) {
        previewChips.push(entry.denomination);
        entry.left -= 1;
      }
    }
    // Order ascending so the highest-value chip renders on top (rightmost with highest z-index)
    previewChips.sort((a, b) => a.value - b.value);
  }

  const isTouchDrag = activeDrag?.pointerType === 'touch';

  return (
    <ChipDragContext.Provider
      value={{
        activeDrag,
        hoveredTarget,
        isHoveredValid,
        hoveredReason,
        startDrag,
        cancelDrag,
        registerValidator,
        registerDropHandler,
      }}
    >
      {children}

      {/* Floating 3D Drag Preview */}
      {activeDrag && (
        <div
          className="fixed z-[100] pointer-events-none -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1.5"
          style={{
            left: activeDrag.clientX,
            top: activeDrag.clientY - (isTouchDrag ? 56 : 26),
          }}
        >
          {/* Overlapping 3D Chips */}
          <div className="flex items-end -space-x-4 drop-shadow-[0_14px_20px_rgba(0,0,0,0.7)]">
            {previewChips.map((chip, idx) => (
              <div
                key={`${chip.id}-${idx}`}
                style={{
                  transform: `translateY(${-idx * 2}px)`,
                  zIndex: idx + 1,
                }}
              >
                <PokerChip
                  value={chip.value}
                  color={chip.color}
                  accentColor={chip.accentColor}
                  appearance={appearance}
                  size={48}
                  thickness={5}
                />
              </div>
            ))}
          </div>

          {/* Denomination & Total Badge */}
          <div
            className={`max-w-[260px] rounded-lg border px-2.5 py-1.5 text-center shadow-xl backdrop-blur-md ${
              hoveredTarget
                ? isHoveredValid
                  ? 'border-emerald-400 bg-[#0D2117]/95 text-emerald-100'
                  : 'border-red-400 bg-[#261113]/95 text-red-200'
                : 'border-[var(--gold-accent)]/60 bg-[var(--bg-elevated)]/95 text-[var(--text-primary)]'
            }`}
          >
            <div className="font-mono-tabular text-xs font-bold text-[var(--gold-bright)]">
              {activeDrag.isFullStack ? 'Entire Stack · ' : ''}
              {formatChips(activeDrag.totalAmount)} chips{' '}
              <span className="text-[10px] font-normal text-[#B8B3A8]">
                ({totalDraggedCount} {totalDraggedCount === 1 ? 'chip' : 'chips'})
              </span>
            </div>
            <div className="text-[10px] text-[#E2DFD7] flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 mt-0.5">
              {activeDrag.items.map((i) => (
                <span key={i.denomination.id} className="font-mono-tabular">
                  {i.count}×{formatChips(i.denomination.value)}
                </span>
              ))}
            </div>
            <div className="text-[10px] text-[#B8B3A8] mt-0.5 whitespace-nowrap">
              {hoveredTarget
                ? isHoveredValid
                  ? `Drop on ${hoveredTarget.label}`
                  : hoveredReason || `Cannot drop on ${hoveredTarget.label}`
                : isTouchDrag
                ? 'Release outside targets to cancel'
                : 'Release outside or Esc to cancel'}
            </div>
          </div>
        </div>
      )}
    </ChipDragContext.Provider>
  );
};
