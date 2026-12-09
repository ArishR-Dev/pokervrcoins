import React from 'react';
import { AlertTriangle } from 'lucide-react';
export { ToastContainer } from './ToastSystem';
export type { ToastItem, ToastPayload, ToastType } from './ToastSystem';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  warningBanner?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  warningBanner,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-xl border border-[var(--gold-accent)]/30 bg-[var(--bg-elevated)] p-6 shadow-2xl celestial-prism-border"
      >
        <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">{title}</h3>
        {warningBanner && (
          <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-amber-500/45 bg-amber-500/12 px-3.5 py-2.5 text-xs leading-relaxed text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>{warningBanner}</span>
          </div>
        )}
        <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-secondary)]">{message}</p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
              destructive
                ? 'bg-red-600 text-white hover:bg-red-700'
                : 'luxury-gold-btn'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
