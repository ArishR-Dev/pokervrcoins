import React, { useId, useRef } from 'react';
import { motion } from 'motion/react';
import { computeInventoryTotal, inventoryToItems } from '../../engine/chipInventory';
import { ChipAppearance, ChipDenomination } from '../../types/poker';
import { breakDownIntoChips, formatChips } from '../../utils/format';

interface PokerChipProps {
  value: number;
  color: string;
  accentColor?: string;
  appearance?: ChipAppearance;
  size?: number;
  thickness?: number;
  className?: string;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onPointerDown?: (e: React.PointerEvent) => void;
  onClick?: () => void;
  title?: string;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return { r: 24, g: 24, b: 27 };
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function shadeHex(hex: string, factor: number): string {
  const { r, g, b } = hexToRgb(hex);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${clamp(r * factor)}, ${clamp(g * factor)}, ${clamp(b * factor)})`;
}

function isLightHex(hex: string): boolean {
  const { r, g, b } = hexToRgb(hex);
  return (r * 299 + g * 587 + b * 114) / 1000 > 165;
}

function formatChipCompact(val: number): string {
  if (val >= 1000000) return `${(val / 1000000).toFixed(val % 1000000 === 0 ? 0 : 1)}M`;
  if (val >= 10000) return `${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}K`;
  return String(val);
}

export const PokerChip: React.FC<PokerChipProps> = ({
  value,
  color,
  accentColor = '#F5F2EB',
  appearance = 'classic-clay',
  size = 48,
  thickness = 4,
  className = '',
  draggable = false,
  onDragStart,
  onPointerDown,
  onClick,
  title,
}) => {
  const uid = useId().replace(/:/g, '');
  const pointerStartRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const lightBody = isLightHex(color);
  const centerFill = lightBody ? '#14171A' : '#FAF6EC';
  const centerText = lightBody ? '#F5F2EB' : '#14171A';
  const sideWallColor = shadeHex(color, 0.56);
  const sideSpotColor = shadeHex(accentColor, 0.72);
  const rimHighlight = lightBody ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.28)';

  const edgeSpotAngles = [0, 45, 90, 135, 180, 225, 270, 315];
  const crownAngles = [0, 60, 120, 180, 240, 300];

  const displayStr = formatChipCompact(value);
  const fontSize = displayStr.length >= 4 ? 17 : displayStr.length === 3 ? 20 : 23;
  const totalHeight = size + thickness;

  const chipFace = (
    <svg
      width={size}
      height={totalHeight}
      viewBox={`0 0 100 ${100 + (thickness / size) * 100}`}
      className={`select-none shrink-0 drop-shadow-[0_4px_6px_rgba(0,0,0,0.65)] ${
        onClick || draggable || onPointerDown ? 'cursor-grab active:cursor-grabbing' : ''
      } ${className}`}
      aria-label={`Poker chip ${value}`}
    >
      <defs>
        <radialGradient id={`chipTopGrad-${uid}`} cx="34%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.34" />
          <stop offset="42%" stopColor={color} stopOpacity="0" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.42" />
        </radialGradient>
        <linearGradient id={`goldBevel-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--chip-bevel-light, #FCE9A6)" />
          <stop offset="50%" stopColor="var(--chip-bevel-mid, #D4AF37)" />
          <stop offset="100%" stopColor="var(--chip-bevel-dark, #7C5C10)" />
        </linearGradient>
        <linearGradient id={`inlayBevel-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#000000" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.14" />
        </linearGradient>
      </defs>

      {/* 3D Clay Cylinder Base / Thickness Wall */}
      <circle
        cx="50"
        cy={50 + (thickness / size) * 100}
        r="47"
        fill={sideWallColor}
        stroke="#050607"
        strokeWidth="1.2"
      />
      {/* 3D Edge Spot Side Ridges */}
      {[135, 180, 225].map((deg) => (
        <g
          key={`side-${deg}`}
          transform={`rotate(${deg} 50 ${50 + (thickness / size) * 100})`}
        >
          <rect
            x="44"
            y={3 + (thickness / size) * 100}
            width="12"
            height="8"
            rx="1.5"
            fill={sideSpotColor}
            opacity="0.7"
          />
        </g>
      ))}

      {/* Top Clay Body */}
      <circle cx="50" cy="50" r="47" fill={color} stroke={rimHighlight} strokeWidth="1.6" />

      {/* Detailed Edge Spots */}
      {appearance === 'classic-clay' &&
        edgeSpotAngles.map((deg) => (
          <g key={deg} transform={`rotate(${deg} 50 50)`}>
            <rect x="43.5" y="3" width="13" height="10.5" rx="1.8" fill={accentColor} />
            <rect x="47.5" y="3" width="5" height="10.5" fill={color} opacity="0.48" />
          </g>
        ))}

      {appearance === 'monte-carlo' &&
        edgeSpotAngles.map((deg, idx) => (
          <g key={deg} transform={`rotate(${deg} 50 50)`}>
            <path
              d="M41.5 3.2 L58.5 3.2 L55 14 L45 14 Z"
              fill={idx % 2 === 0 ? accentColor : 'var(--chip-rim-accent, #D4AF37)'}
            />
          </g>
        ))}

      {appearance === 'royal-crown' &&
        crownAngles.map((deg) => (
          <g key={deg} transform={`rotate(${deg} 50 50)`}>
            <rect x="41" y="3" width="18" height="9.5" rx="2" fill={`url(#goldBevel-${uid})`} />
            <circle cx="50" cy="15.8" r="2.2" fill={accentColor} />
          </g>
        ))}

      {/* 3D Specular Sheen & Rim Depth */}
      <circle cx="50" cy="50" r="47" fill={`url(#chipTopGrad-${uid})`} />

      {/* Outer Recessed Groove */}
      <circle
        cx="50"
        cy="50"
        r="37.5"
        fill="none"
        stroke="rgba(0,0,0,0.28)"
        strokeWidth="1.2"
      />

      {/* Knurled Dashed Clay Ring */}
      <circle
        cx="50"
        cy="50"
        r="33.5"
        fill="none"
        stroke={appearance === 'royal-crown' ? `url(#goldBevel-${uid})` : accentColor}
        strokeWidth="2.4"
        strokeDasharray={appearance === 'monte-carlo' ? '4 4' : '7 4'}
        opacity="0.88"
      />

      {/* Center Medallion Inlay */}
      <circle
        cx="50"
        cy="50"
        r="26"
        fill={centerFill}
        stroke={appearance === 'royal-crown' ? `url(#goldBevel-${uid})` : 'var(--chip-rim-accent, #D4AF37)'}
        strokeWidth="2.5"
      />
      <circle cx="50" cy="50" r="25" fill={`url(#inlayBevel-${uid})`} />
      <circle
        cx="50"
        cy="50"
        r="21.8"
        fill="none"
        stroke={centerText}
        strokeWidth="0.7"
        opacity="0.28"
      />

      {/* Geometric Micro Bars (pure chip pattern, no card suits) */}
      <rect x="45" y="31" width="10" height="1.8" rx="0.9" fill="var(--chip-rim-accent, #D4AF37)" />
      <rect x="45" y="67.2" width="10" height="1.8" rx="0.9" fill="var(--chip-rim-accent, #D4AF37)" />

      {/* Crisp Denomination Value */}
      <text
        x="50"
        y="50.5"
        dy="0.35em"
        textAnchor="middle"
        fill={centerText}
        fontFamily="JetBrains Mono, monospace"
        fontWeight="700"
        fontSize={fontSize}
      >
        {displayStr}
      </text>
    </svg>
  );

  if (draggable || onClick || onPointerDown) {
    return (
      <div
        draggable={draggable}
        onDragStart={onDragStart}
        onPointerDown={(e) => {
          pointerStartRef.current = { x: e.clientX, y: e.clientY, moved: false };
          onPointerDown?.(e);
        }}
        onPointerMove={(e) => {
          if (pointerStartRef.current) {
            const dist = Math.hypot(
              e.clientX - pointerStartRef.current.x,
              e.clientY - pointerStartRef.current.y
            );
            if (dist > 5) pointerStartRef.current.moved = true;
          }
        }}
        onClick={() => {
          if (pointerStartRef.current?.moved) {
            pointerStartRef.current = null;
            return;
          }
          onClick?.();
        }}
        title={title ?? `Chip ${formatChips(value)}`}
        className={`inline-flex items-center justify-center transition-transform duration-150 hover:-translate-y-1 active:scale-95 ${
          onPointerDown ? 'touch-none' : ''
        }`}
      >
        {chipFace}
      </div>
    );
  }

  return chipFace;
};

interface ChipStackProps {
  amount: number;
  denominations: ChipDenomination[];
  inventory?: Record<string, number>;
  appearance?: ChipAppearance;
  chipSize?: number;
  maxChips?: number;
  showTotal?: boolean;
  compact?: boolean;
  animate?: boolean;
  multiColumn?: boolean;
}

export const ChipStack: React.FC<ChipStackProps> = ({
  amount,
  denominations,
  inventory,
  appearance = 'classic-clay',
  chipSize = 32,
  maxChips = 6,
  showTotal = true,
  compact = false,
  animate = false,
  multiColumn = false,
}) => {
  if (amount <= 0) return null;

  const invTotal = inventory ? computeInventoryTotal(inventory, denominations) : 0;
  let items: Array<{ denomination: ChipDenomination; count: number }>;
  let visualChips: ChipDenomination[];

  if (inventory && invTotal > 0) {
    const ownedAsc = inventoryToItems(inventory, denominations);
    items = [...ownedAsc].sort((a, b) => b.denomination.value - a.denomination.value);
    visualChips = [];
    for (const item of items) {
      for (let i = 0; i < item.count && visualChips.length < maxChips; i++) {
        visualChips.push(item.denomination);
      }
    }
  } else {
    const fallback = breakDownIntoChips(amount, denominations, maxChips);
    items = fallback.items;
    visualChips = fallback.visualChips;
  }

  // Split into up to 2 side-by-side 3D columns when multiColumn is true and multiple denoms exist
  const columns: ChipDenomination[][] = [];
  if (multiColumn && items.length >= 2) {
    const col1: ChipDenomination[] = [];
    const col2: ChipDenomination[] = [];
    items.slice(0, 2).forEach((item, colIdx) => {
      const cap = Math.min(5, item.count);
      for (let i = 0; i < cap; i++) {
        (colIdx === 0 ? col1 : col2).push(item.denomination);
      }
    });
    if (col1.length > 0) columns.push(col1);
    if (col2.length > 0) columns.push(col2);
  } else {
    columns.push(visualChips);
  }

  const stepY = compact ? 3.5 : 4.5;

  return (
    <div className="inline-flex items-end gap-2">
      <div className="inline-flex items-end -space-x-2">
        {columns.map((col, colIdx) => {
          const stackHeight = chipSize + 4 + (col.length - 1) * stepY;
          return (
            <div
              key={colIdx}
              className="relative flex flex-col-reverse items-center"
              style={{ width: chipSize, height: stackHeight }}
            >
              {col.map((chip, idx) => (
                <motion.div
                  key={`${chip.id}-${colIdx}-${idx}`}
                  initial={animate ? { opacity: 0, y: -10, scale: 0.9 } : false}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.18, delay: idx * 0.03 }}
                  className="absolute left-0"
                  style={{ bottom: idx * stepY, zIndex: idx + 1 }}
                >
                  <PokerChip
                    value={chip.value}
                    color={chip.color}
                    accentColor={chip.accentColor}
                    appearance={appearance}
                    size={chipSize}
                    thickness={compact ? 3 : 4}
                  />
                </motion.div>
              ))}
            </div>
          );
        })}
      </div>
      {showTotal && (
        <span className="font-mono-tabular text-xs font-semibold text-[#F5F2EB] bg-black/60 border border-[var(--gold-accent)]/35 px-2 py-0.5 rounded shadow">
          {formatChips(amount)}
        </span>
      )}
    </div>
  );
};
