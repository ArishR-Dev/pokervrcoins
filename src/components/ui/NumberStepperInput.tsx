import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

interface NumberStepperInputProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  ariaLabel?: string;
  disabled?: boolean;
}

export const NumberStepperInput: React.FC<NumberStepperInputProps> = ({
  value,
  onChange,
  min = 0,
  max,
  step = 1,
  placeholder,
  className = '',
  inputClassName = '',
  ariaLabel,
  disabled = false,
}) => {
  const [draft, setDraft] = useState(String(value));
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isFocused) {
      setDraft(String(value));
    }
  }, [value, isFocused]);

  const clamp = (n: number): number => {
    let next = Number.isFinite(n) ? n : min;
    if (next < min) next = min;
    if (typeof max === 'number' && next > max) next = max;
    return next;
  };

  const adjustBy = (delta: number) => {
    if (disabled) return;
    const base = Number.isFinite(Number(draft)) && draft !== '' ? Number(draft) : value;
    const next = clamp(base + delta);
    setDraft(String(next));
    onChange(next);
  };

  // Allow mouse-wheel scrolling to adjust the number when the input is focused
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (document.activeElement !== el || disabled) return;
      e.preventDefault();
      const dir = e.deltaY < 0 ? 1 : -1;
      const base = Number.isFinite(Number(el.value)) && el.value !== '' ? Number(el.value) : value;
      const next = clamp(base + dir * step);
      setDraft(String(next));
      onChange(next);
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, [disabled, step, min, max, value, onChange]);

  const canDecrement = !disabled && value > min;
  const canIncrement = !disabled && (typeof max !== 'number' || value < max);

  return (
    <div
      className={`group flex items-stretch overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] transition-colors focus-within:border-[var(--gold-accent)] ${
        disabled ? 'opacity-50 pointer-events-none' : ''
      } ${className}`}
    >
      <input
        ref={inputRef}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        disabled={disabled}
        aria-label={ariaLabel}
        placeholder={placeholder}
        value={isFocused ? draft : String(value)}
        onFocus={() => {
          setIsFocused(true);
          setDraft(String(value));
        }}
        onBlur={() => {
          setIsFocused(false);
          const parsed = draft.trim() === '' ? min : Number(draft);
          const next = clamp(parsed);
          setDraft(String(next));
          if (next !== value) {
            onChange(next);
          }
        }}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          if (raw.trim() === '') return;
          const parsed = Number(raw);
          if (Number.isFinite(parsed)) {
            onChange(clamp(parsed));
          }
        }}
        className={`w-full min-w-0 bg-transparent px-3 py-2 font-mono-tabular text-sm text-[var(--text-primary)] focus:outline-none ${inputClassName}`}
      />
      <div className="flex flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 w-7 shrink-0 select-none">
        <button
          type="button"
          tabIndex={-1}
          disabled={!canIncrement}
          onClick={() => adjustBy(step)}
          aria-label={`Increase ${ariaLabel ?? 'value'}`}
          className="flex-1 flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--gold-accent)]/15 hover:text-[var(--gold-bright)] active:bg-[var(--gold-accent)]/25 disabled:opacity-30 cursor-pointer border-b border-[var(--border-subtle)] transition-colors"
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          disabled={!canDecrement}
          onClick={() => adjustBy(-step)}
          aria-label={`Decrease ${ariaLabel ?? 'value'}`}
          className="flex-1 flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--gold-accent)]/15 hover:text-[var(--gold-bright)] active:bg-[var(--gold-accent)]/25 disabled:opacity-30 cursor-pointer transition-colors"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
