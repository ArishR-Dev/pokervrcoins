import React, { useLayoutEffect, useRef, useState } from 'react';
import { SeatRotationDeg, TableEdge } from '../../utils/seatLayout';

interface RotatedSeatFrameProps {
  rotation: SeatRotationDeg;
  edge: TableEdge;
  className?: string;
  /**
   * Minimum outer visual width (which becomes inner logical height on 90/270 deg seats).
   */
  minVisualWidth?: number;
  /**
   * Minimum outer visual height (which becomes inner logical width on 90/270 deg seats).
   */
  minVisualHeight?: number;
  /**
   * Explicit outer dimensions (useful for absolute-positioned desktop oval seats).
   */
  fixedWidth?: number;
  fixedHeight?: number;
  children: React.ReactNode;
}

/**
 * Rotates a complete player interface toward its seating position (0, 90, 180, 270 deg).
 * For 90 and 270 deg side seats, swaps the inner container's width and height to match
 * the measured outer visual slot dimensions, preventing CSS transform clipping/overflow.
 */
export const RotatedSeatFrame: React.FC<RotatedSeatFrameProps> = ({
  rotation,
  edge,
  className = '',
  minVisualWidth,
  minVisualHeight,
  fixedWidth,
  fixedHeight,
  children,
}) => {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const isQuarterTurn = rotation === 90 || rotation === 270;

  const [slotSize, setSlotSize] = useState<{ width: number; height: number }>({
    width: fixedWidth ?? minVisualWidth ?? 160,
    height: fixedHeight ?? minVisualHeight ?? 220,
  });

  useLayoutEffect(() => {
    if (!isQuarterTurn) return;
    if (fixedWidth && fixedHeight) {
      setSlotSize({ width: fixedWidth, height: fixedHeight });
      return;
    }

    const el = outerRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSlotSize({
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    };

    measure();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [isQuarterTurn, fixedWidth, fixedHeight]);

  if (!isQuarterTurn) {
    return (
      <div
        data-seat-rotation={rotation}
        data-seat-edge={edge}
        className={className}
        style={{
          ...(fixedWidth ? { width: fixedWidth } : {}),
          ...(fixedHeight ? { height: fixedHeight } : {}),
          ...(rotation === 180 ? { transform: 'rotate(180deg)' } : {}),
        }}
      >
        {children}
      </div>
    );
  }

  // For 90° and 270°, inner width = visual height, inner height = visual width
  const innerWidth = Math.max(136, fixedHeight ?? slotSize.height);
  const innerHeight = Math.max(88, fixedWidth ?? slotSize.width);

  return (
    <div
      ref={outerRef}
      data-seat-rotation={rotation}
      data-seat-edge={edge}
      className={`relative ${className}`}
      style={{
        width: fixedWidth ? `${fixedWidth}px` : undefined,
        height: fixedHeight ? `${fixedHeight}px` : undefined,
        minWidth: minVisualWidth ? `${minVisualWidth}px` : undefined,
        minHeight: minVisualHeight ? `${minVisualHeight}px` : undefined,
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: `${innerWidth}px`,
          height: `${innerHeight}px`,
          transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
          transformOrigin: 'center center',
        }}
      >
        {children}
      </div>
    </div>
  );
};
