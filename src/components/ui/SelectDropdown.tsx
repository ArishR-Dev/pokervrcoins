import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { soundEngine } from '../../utils/sound';

export interface SelectOption<T extends string | number = string> {
  value: T;
  label: string;
  description?: string;
  disabled?: boolean;
}

interface SelectDropdownProps<T extends string | number = string> {
  value: T;
  options: ReadonlyArray<SelectOption<T>>;
  onChange: (value: T) => void;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  triggerClassName?: string;
  size?: 'sm' | 'md';
  align?: 'left' | 'right';
}

interface MenuPosition {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

export function SelectDropdown<T extends string | number = string>({
  value,
  options,
  onChange,
  disabled = false,
  placeholder = 'Select...',
  ariaLabel,
  className = '',
  triggerClassName = '',
  size = 'md',
  align = 'left',
}: SelectDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  const selectedIndex = useMemo(
    () => options.findIndex((opt) => opt.value === value),
    [options, value]
  );
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const computePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const gap = 6;

    const spaceBelow = Math.max(0, vh - rect.bottom - margin - gap);
    const spaceAbove = Math.max(0, rect.top - margin - gap);
    const estimatedHeight = Math.min(260, Math.max(48, options.length * 42 + 12));
    const openAbove = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
    const maxHeight = Math.max(110, Math.min(272, openAbove ? spaceAbove : spaceBelow));

    const minWidth = Math.min(vw - margin * 2, Math.max(rect.width, 168));
    let left = align === 'right' ? rect.right - minWidth : rect.left;
    if (left + minWidth > vw - margin) {
      left = Math.max(margin, vw - margin - minWidth);
    }
    if (left < margin) {
      left = margin;
    }

    setMenuPos({
      left,
      width: minWidth,
      top: openAbove ? undefined : rect.bottom + gap,
      bottom: openAbove ? vh - rect.top + gap : undefined,
      maxHeight,
      placement: openAbove ? 'top' : 'bottom',
    });
  }, [options.length, align]);

  const openMenu = useCallback(() => {
    if (disabled || options.length === 0) return;
    computePosition();
    const initialIdx =
      selectedIndex >= 0 && !options[selectedIndex]?.disabled
        ? selectedIndex
        : options.findIndex((o) => !o.disabled);
    setHighlightedIndex(initialIdx);
    setOpen(true);
  }, [disabled, options, selectedIndex, computePosition]);

  const closeMenu = useCallback(() => {
    setOpen(false);
  }, []);

  const selectOption = useCallback(
    (opt: SelectOption<T>) => {
      if (opt.disabled) return;
      if (opt.value !== value) {
        soundEngine.play('click');
        onChange(opt.value);
      }
      setOpen(false);
      triggerRef.current?.focus();
    },
    [value, onChange]
  );

  // Close on outside click or viewport changes
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !triggerRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        closeMenu();
      }
    };

    const handleScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && menuRef.current?.contains(target)) {
        return;
      }
      computePosition();
    };

    const handleResize = () => {
      computePosition();
    };

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [open, closeMenu, computePosition]);

  // Keep highlighted option visible when navigating via keyboard
  useEffect(() => {
    if (!open || highlightedIndex < 0) return;
    const node = optionRefs.current[highlightedIndex];
    node?.scrollIntoView({ block: 'nearest' });
  }, [open, highlightedIndex]);

  const moveHighlight = (direction: 1 | -1) => {
    if (options.length === 0) return;
    let next = highlightedIndex;
    for (let step = 0; step < options.length; step++) {
      next = (next + direction + options.length) % options.length;
      if (!options[next]?.disabled) {
        setHighlightedIndex(next);
        return;
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        openMenu();
      } else {
        moveHighlight(1);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        openMenu();
      } else {
        moveHighlight(-1);
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!open) {
        openMenu();
      } else if (highlightedIndex >= 0 && options[highlightedIndex]) {
        selectOption(options[highlightedIndex]);
      }
    } else if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        e.stopPropagation();
        closeMenu();
      }
    } else if (e.key === 'Home' && open) {
      e.preventDefault();
      const first = options.findIndex((o) => !o.disabled);
      if (first >= 0) setHighlightedIndex(first);
    } else if (e.key === 'End' && open) {
      e.preventDefault();
      for (let i = options.length - 1; i >= 0; i--) {
        if (!options[i]?.disabled) {
          setHighlightedIndex(i);
          break;
        }
      }
    } else if (e.key === 'Tab' && open) {
      closeMenu();
    }
  };

  const sizeClasses =
    size === 'sm'
      ? 'min-h-[36px] px-2.5 py-1.5 text-xs rounded-lg'
      : 'min-h-[44px] sm:min-h-[40px] px-3 py-2 text-xs sm:text-sm rounded-xl';

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        disabled={disabled}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={handleKeyDown}
        className={`w-full flex items-center justify-between gap-2 border text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold-accent)]/60 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${sizeClasses} ${
          open
            ? 'border-[var(--gold-accent)] bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-[0_0_0_3px_color-mix(in_srgb,var(--gold-accent)_16%,transparent)]'
            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[var(--gold-accent)]/50'
        } ${triggerClassName}`}
      >
        <span
          className={`truncate font-medium ${
            selectedOption ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
          }`}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-[var(--gold-accent)]' : 'text-[var(--text-muted)]'
          }`}
          aria-hidden="true"
        />
      </button>

      {open &&
        menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel ?? placeholder}
            style={{
              position: 'fixed',
              left: `${menuPos.left}px`,
              width: `${menuPos.width}px`,
              top: menuPos.top !== undefined ? `${menuPos.top}px` : undefined,
              bottom: menuPos.bottom !== undefined ? `${menuPos.bottom}px` : undefined,
              maxHeight: `${menuPos.maxHeight}px`,
            }}
            className={`z-[120] overflow-y-auto overscroll-contain rounded-xl border border-[var(--gold-accent)]/35 bg-[var(--bg-elevated)] p-1.5 shadow-[0_18px_48px_-12px_rgba(0,0,0,0.72)] backdrop-blur-xl transition-opacity duration-150 ${
              menuPos.placement === 'top' ? 'origin-bottom' : 'origin-top'
            }`}
          >
            {options.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHighlighted = idx === highlightedIndex;
              return (
                <button
                  key={`${String(opt.value)}-${idx}`}
                  ref={(node) => {
                    optionRefs.current[idx] = node;
                  }}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  onMouseEnter={() => {
                    if (!opt.disabled) setHighlightedIndex(idx);
                  }}
                  onClick={() => selectOption(opt)}
                  className={`w-full min-h-[40px] sm:min-h-[36px] px-3 py-2 rounded-lg text-left flex items-center justify-between gap-2.5 transition-colors duration-100 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    isSelected
                      ? 'bg-[var(--gold-accent)]/16 text-[var(--gold-accent)] font-semibold'
                      : isHighlighted
                      ? 'bg-black/8 dark:bg-white/8 text-[var(--text-primary)]'
                      : 'text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/6'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-xs sm:text-sm leading-snug">
                      {opt.label}
                    </span>
                    {opt.description && (
                      <span className="block truncate text-[11px] text-[var(--text-muted)]">
                        {opt.description}
                      </span>
                    )}
                  </div>
                  {isSelected && (
                    <Check
                      className="w-4 h-4 shrink-0 text-[var(--gold-accent)]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
}
