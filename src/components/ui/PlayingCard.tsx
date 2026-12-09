import React from 'react';
import { motion } from 'framer-motion';
import { formatRankLabel } from '../../engine/cardEngine';
import { CardSuit, PlayingCard as PlayingCardType } from '../../types/poker';

export type PlayingCardSize = 'xs' | 'sm' | 'md' | 'lg';

interface PlayingCardProps {
  card?: PlayingCardType;
  faceDown?: boolean;
  size?: PlayingCardSize;
  highlight?: boolean;
  dimmed?: boolean;
  animate?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<PlayingCardSize, string> = {
  xs: 'w-6 h-8 rounded-[4px]',
  sm: 'w-8 h-11 rounded-[6px]',
  md: 'w-10 h-[56px] sm:w-11 sm:h-[62px] rounded-lg',
  lg: 'w-12 h-[68px] sm:w-14 sm:h-[78px] rounded-xl',
};

const SuitGlyph: React.FC<{ suit: CardSuit; className?: string }> = ({ suit, className = '' }) => {
  switch (suit) {
    case 'spades':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 2C9 6.2 4 9.6 4 14a4.5 4.5 0 0 0 4.5 4.5c1.3 0 2.4-.5 3.1-1.4-.2 1.6-.9 3.1-2.2 4.4h5.2c-1.3-1.3-2-2.8-2.2-4.4.7.9 1.8 1.4 3.1 1.4A4.5 4.5 0 0 0 20 14c0-4.4-5-7.8-8-12Z" />
        </svg>
      );
    case 'hearts':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 21.2 4.6 13.7A4.9 4.9 0 0 1 11.5 6.8l.5.5.5-.5a4.9 4.9 0 0 1 6.9 6.9L12 21.2Z" />
        </svg>
      );
    case 'diamonds':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 2.5 19.5 12 12 21.5 4.5 12 12 2.5Z" />
        </svg>
      );
    case 'clubs':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 3a3.7 3.7 0 0 0-3.7 3.7c0 .9.3 1.7.9 2.4a3.8 3.8 0 0 0-5.2 3.5A3.8 3.8 0 0 0 7.8 16.4c1.3 0 2.4-.6 3.1-1.5-.1 1.8-.8 3.6-2 5.1h6.2c-1.2-1.5-1.9-3.3-2-5.1.7.9 1.8 1.5 3.1 1.5a3.8 3.8 0 0 0 3.8-3.8 3.8 3.8 0 0 0-5.2-3.5c.6-.7.9-1.5.9-2.4A3.7 3.7 0 0 0 12 3Z" />
        </svg>
      );
  }
};

export const PlayingCard: React.FC<PlayingCardProps> = ({
  card,
  faceDown = false,
  size = 'md',
  highlight = false,
  dimmed = false,
  animate = true,
  className = '',
}) => {
  const sizeCls = SIZE_CLASSES[size];

  if (faceDown || !card) {
    return (
      <div
        aria-label="Face-down card"
        className={`${sizeCls} relative overflow-hidden select-none border border-[var(--gold-accent)]/45 bg-[#FAF8F2] p-[2px] shadow-[0_2px_6px_rgba(0,0,0,0.5)] ${
          dimmed ? 'opacity-45' : ''
        } ${className}`}
      >
        <div className="card-back-surface w-full h-full rounded-[3px] border flex items-center justify-center relative overflow-hidden">
          <svg
            viewBox="0 0 32 44"
            className="card-back-inner w-[75%] h-[75%]"
            fill="none"
            aria-hidden="true"
          >
            <rect
              x="2"
              y="2"
              width="28"
              height="40"
              rx="3"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeDasharray="2 2"
            />
            <path d="M16 12L22 22L16 32L10 22Z" stroke="currentColor" strokeWidth="1.3" />
            <circle cx="16" cy="22" r="2.2" fill="currentColor" />
          </svg>
        </div>
      </div>
    );
  }

  const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
  const colorCls = isRed ? 'text-[#B91C1C]' : 'text-[#14171A]';
  const rankLabel = formatRankLabel(card.rank);

  const rankFontCls =
    size === 'xs'
      ? 'text-[10px] leading-none'
      : size === 'sm'
      ? 'text-[12px] leading-none'
      : size === 'md'
      ? 'text-[13px] sm:text-sm leading-none'
      : 'text-base sm:text-lg leading-none';

  const cornerSuitCls =
    size === 'xs'
      ? 'w-2 h-2'
      : size === 'sm'
      ? 'w-2.5 h-2.5'
      : size === 'md'
      ? 'w-2.5 h-2.5 sm:w-3 sm:h-3'
      : 'w-3.5 h-3.5';

  const centerSuitCls =
    size === 'xs'
      ? 'w-3 h-3'
      : size === 'sm'
      ? 'w-4 h-4'
      : size === 'md'
      ? 'w-5 h-5 sm:w-6 sm:h-6'
      : 'w-7 h-7 sm:w-8 sm:h-8';

  const content = (
    <div
      aria-label={`${rankLabel} of ${card.suit}`}
      className={`${sizeCls} relative select-none bg-[#FAF8F2] ${colorCls} border ${
        highlight
          ? 'border-[var(--gold-accent)] ring-2 ring-[var(--gold-accent)]/60 shadow-[0_0_12px_color-mix(in_srgb,var(--gold-accent)_45%,transparent)]'
          : 'border-[#CFC9BA] shadow-[0_2px_7px_rgba(0,0,0,0.5)]'
      } ${dimmed ? 'opacity-45' : ''} ${className}`}
    >
      {/* Top-Left Rank + Suit */}
      <div
        className={`absolute flex flex-col items-center font-bold font-mono-tabular ${
          size === 'xs' ? 'top-0.5 left-0.5' : 'top-1 left-1'
        }`}
      >
        <span className={rankFontCls}>{rankLabel}</span>
        <SuitGlyph suit={card.suit} className={cornerSuitCls} />
      </div>

      {/* Center Suit Watermark/Emblem */}
      <div className="w-full h-full flex items-center justify-center">
        <SuitGlyph
          suit={card.suit}
          className={`${centerSuitCls} ${size === 'xs' ? 'translate-y-1 translate-x-0.5 opacity-90' : 'opacity-95'}`}
        />
      </div>

      {/* Bottom-Right Mirrored Index on md/lg */}
      {(size === 'md' || size === 'lg') && (
        <div className="absolute bottom-1 right-1 flex flex-col items-center font-bold font-mono-tabular rotate-180">
          <span className={rankFontCls}>{rankLabel}</span>
          <SuitGlyph suit={card.suit} className={cornerSuitCls} />
        </div>
      )}
    </div>
  );

  if (!animate) return content;

  return (
    <motion.div
      initial={{ opacity: 0, y: -6, scale: 0.92 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="inline-flex"
    >
      {content}
    </motion.div>
  );
};

interface CommunityBoardProps {
  boardCards: PlayingCardType[];
  compact?: boolean;
  ultraCompact?: boolean;
  animate?: boolean;
  highlightCards?: PlayingCardType[];
}

export const CommunityBoard: React.FC<CommunityBoardProps> = ({
  boardCards,
  compact = false,
  ultraCompact = false,
  animate = true,
  highlightCards = [],
}) => {
  const cardSize: PlayingCardSize = ultraCompact ? 'sm' : compact ? 'sm' : 'md';
  const isHighlighted = (c: PlayingCardType) =>
    highlightCards.some((h) => h.suit === c.suit && h.rank === c.rank);

  return (
    <div
      data-testid="community-board"
      className="inline-flex items-center justify-center gap-1 sm:gap-1.5 rounded-xl border border-[var(--gold-accent)]/25 bg-black/30 px-2 sm:px-3 py-1.5"
    >
      {[0, 1, 2, 3, 4].map((slotIdx) => {
        const card = boardCards[slotIdx];
        const streetSpacer = slotIdx === 3 || slotIdx === 4;
        return (
          <div key={slotIdx} className={streetSpacer ? 'ml-0.5 sm:ml-1' : ''}>
            {card ? (
              <PlayingCard
                card={card}
                size={cardSize}
                highlight={isHighlighted(card)}
                animate={animate}
              />
            ) : (
              <div
                className={`${SIZE_CLASSES[cardSize]} border border-dashed border-[var(--gold-accent)]/25 bg-black/25 flex items-center justify-center`}
                aria-hidden="true"
              >
                <span className="text-[8px] sm:text-[9px] font-mono-tabular uppercase text-[#E2DFD7]/30">
                  {slotIdx < 3 ? 'F' : slotIdx === 3 ? 'T' : 'R'}
                </span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
