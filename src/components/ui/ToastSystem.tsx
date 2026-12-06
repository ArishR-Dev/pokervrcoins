import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  PlayCircle,
  Power,
  X,
  XCircle,
} from 'lucide-react';
import { formatCountdownMs } from '../../engine/sessionEngine';
import { formatChips } from '../../utils/format';

export type ToastType = 'success' | 'warning' | 'error' | 'info';

export interface ToastPayload {
  title: string;
  description?: string;
  type?: ToastType;
  durationMs?: number | null;
  dedupeKey?: string;
  persistent?: boolean;
}

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  type: ToastType;
  createdAt: number;
  durationMs: number | null;
  dedupeKey: string;
  persistent?: boolean;
}

export interface InactivityToastData {
  active: boolean;
  remainingMs: number;
  hasActiveHand: boolean;
  activePotTotal: number;
  handNumber: number;
  onContinue: () => void;
  onEndNow: () => void;
}

interface ToastStyleSpec {
  borderClass: string;
  iconBgClass: string;
  iconColorClass: string;
  progressClass: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const TOAST_STYLES: Record<ToastType, ToastStyleSpec> = {
  success: {
    borderClass: 'border-emerald-500/40',
    iconBgClass: 'bg-emerald-500/12 border-emerald-500/30',
    iconColorClass: 'text-emerald-600 dark:text-emerald-400',
    progressClass: 'bg-emerald-500',
    Icon: CheckCircle2,
  },
  warning: {
    borderClass: 'border-amber-500/45',
    iconBgClass: 'bg-amber-500/12 border-amber-500/30',
    iconColorClass: 'text-amber-600 dark:text-amber-400',
    progressClass: 'bg-amber-500',
    Icon: AlertTriangle,
  },
  error: {
    borderClass: 'border-red-500/45',
    iconBgClass: 'bg-red-500/12 border-red-500/30',
    iconColorClass: 'text-red-600 dark:text-red-400',
    progressClass: 'bg-red-500',
    Icon: XCircle,
  },
  info: {
    borderClass: 'border-sky-500/40',
    iconBgClass: 'bg-sky-500/12 border-sky-500/30',
    iconColorClass: 'text-sky-600 dark:text-sky-400',
    progressClass: 'bg-sky-500',
    Icon: Info,
  },
};

const TimedToastCard: React.FC<{
  toast: ToastItem;
  onDismiss: (id: string) => void;
}> = ({ toast, onDismiss }) => {
  const spec = TOAST_STYLES[toast.type];
  const Icon = spec.Icon;
  const [paused, setPaused] = useState(false);
  const [progressPct, setProgressPct] = useState(100);
  const remainingRef = useRef<number>(toast.durationMs ?? 0);
  const lastTickRef = useRef<number>(Date.now());

  useEffect(() => {
    if (toast.persistent || toast.durationMs === null || toast.durationMs <= 0) return;

    const total = toast.durationMs;
    lastTickRef.current = Date.now();

    const intervalId = window.setInterval(() => {
      const now = Date.now();
      const delta = now - lastTickRef.current;
      lastTickRef.current = now;

      if (paused) return;

      remainingRef.current = Math.max(0, remainingRef.current - delta);
      const pct = Math.max(0, Math.min(100, (remainingRef.current / total) * 100));
      setProgressPct(pct);

      if (remainingRef.current <= 0) {
        window.clearInterval(intervalId);
        onDismiss(toast.id);
      }
    }, 80);

    return () => window.clearInterval(intervalId);
  }, [toast.id, toast.durationMs, toast.persistent, paused, onDismiss]);

  const isCritical = toast.type === 'error' || toast.type === 'warning';

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -12, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -8, scale: 0.97 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      role={isCritical ? 'alert' : 'status'}
      aria-live={isCritical ? 'assertive' : 'polite'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`pointer-events-auto relative overflow-hidden rounded-xl border ${spec.borderClass} bg-[var(--bg-elevated)]/95 backdrop-blur-md shadow-[0_14px_34px_rgba(0,0,0,0.2)] dark:shadow-[0_18px_42px_rgba(0,0,0,0.62)]`}
    >
      <div className="flex items-start gap-3 px-3.5 py-3">
        <div
          className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${spec.iconBgClass}`}
        >
          <Icon className={`w-4 h-4 ${spec.iconColorClass}`} />
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-[var(--text-primary)] leading-snug">
            {toast.title}
          </p>
          {toast.description && (
            <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              {toast.description}
            </p>
          )}
        </div>

        {!toast.persistent && (
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label={`Dismiss ${toast.title}`}
            className="p-1 -mr-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {!toast.persistent && toast.durationMs !== null && toast.durationMs > 0 && (
        <div className="h-0.5 w-full bg-black/10 dark:bg-white/10">
          <div
            className={`h-full transition-[width] duration-75 ease-linear ${spec.progressClass}`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}
    </motion.div>
  );
};

const InactivityWarningToastCard: React.FC<{
  data: InactivityToastData;
}> = ({ data }) => {
  const [expanded, setExpanded] = useState(false);
  const FIVE_MIN_MS = 5 * 60 * 1000;
  const pct = Math.max(0, Math.min(100, (data.remainingMs / FIVE_MIN_MS) * 100));

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -14, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -10, scale: 0.97 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      role="alert"
      aria-live="assertive"
      data-testid="inactivity-warning-toast"
      className="pointer-events-auto relative overflow-hidden rounded-xl border border-amber-500/55 bg-[var(--bg-elevated)]/95 backdrop-blur-md shadow-[0_18px_42px_rgba(0,0,0,0.28)] dark:shadow-[0_20px_48px_rgba(0,0,0,0.72)]"
    >
      <div className="p-3.5 space-y-2.5">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg border border-amber-500/40 bg-amber-500/15 flex items-center justify-center shrink-0 mt-0.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[var(--text-primary)] leading-snug">
                Your session is about to expire
              </p>
              <span
                data-testid="inactivity-countdown"
                className="inline-flex items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 font-mono-tabular text-xs font-bold text-amber-700 dark:text-amber-300 shrink-0"
              >
                <Clock className="w-3 h-3" />
                {formatCountdownMs(data.remainingMs)}
              </span>
            </div>

            <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              CHIPORA will automatically close this session in 5 minutes due to inactivity.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pl-11">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <span>{expanded ? 'Hide details' : 'Details'}</span>
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={data.onContinue}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3.5 py-1.5 text-xs font-bold text-[#0B0D0E] hover:bg-[#E6C665] transition-colors cursor-pointer shadow-xs"
          >
            <PlayCircle className="w-3.5 h-3.5" />
            <span>Continue Session</span>
          </button>
        </div>

        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18 }}
              className="overflow-hidden pl-11"
            >
              <div className="pt-2 mt-1 border-t border-[var(--border-subtle)] space-y-2.5">
                <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  All player balances, exact chip denominations, and ledger history are preserved
                  when closing.
                  {data.hasActiveHand
                    ? data.activePotTotal > 0
                      ? ` Unfinished Hand #${data.handNumber} (${formatChips(
                          data.activePotTotal
                        )} chips in pot) will be safely refunded to contributors without picking a winner.`
                      : ` Unfinished Hand #${data.handNumber} will close safely without picking a winner.`
                    : ''}
                </p>
                <button
                  type="button"
                  onClick={data.onEndNow}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 px-2.5 py-1 text-[11px] font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                >
                  <Power className="w-3 h-3" />
                  <span>End Session Now</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="h-1 w-full bg-amber-500/15">
        <div
          className="h-full bg-amber-500 transition-[width] duration-300 ease-linear"
          style={{ width: `${pct}%` }}
        />
      </div>
    </motion.div>
  );
};

export const ToastContainer: React.FC<{
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
  inactivityWarning?: InactivityToastData | null;
}> = ({ toasts, onDismiss, inactivityWarning }) => {
  const showWarning = Boolean(inactivityWarning?.active);
  if (!showWarning && toasts.length === 0) return null;

  return (
    <div
      data-toast-ui="true"
      aria-label="Notifications"
      className="fixed top-14 sm:top-16 left-3 right-3 sm:left-4 sm:right-auto sm:w-[372px] z-[65] flex flex-col gap-2.5 pointer-events-none"
    >
      <AnimatePresence initial={false}>
        {showWarning && inactivityWarning && (
          <InactivityWarningToastCard key="inactivity-warning" data={inactivityWarning} />
        )}
        {toasts.map((t) => (
          <TimedToastCard key={t.id} toast={t} onDismiss={onDismiss} />
        ))}
      </AnimatePresence>
    </div>
  );
};
