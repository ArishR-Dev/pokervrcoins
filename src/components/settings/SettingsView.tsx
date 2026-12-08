import React, { useRef, useState } from 'react';
import {
  Download,
  Moon,
  RotateCcw,
  Sun,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AppSettings,
  ChipAppearance,
  DEFAULT_SETTINGS,
  PokerVaultBackup,
} from '../../types/poker';
import { formatChips } from '../../utils/format';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { PokerChip } from '../ui/PokerChip';
import { PWAInstallButton } from '../ui/PWAInstallButton';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  onExportBackup: () => Promise<void>;
  onImportBackup: (file: File) => Promise<PokerVaultBackup>;
  onResetAllData: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  onExportBackup,
  onImportBackup,
  onResetAllData,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const update = (patch: Partial<AppSettings>) => {
    onUpdateSettings({ ...settings, ...patch });
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await onImportBackup(file);
    e.target.value = '';
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
            Settings &amp; Vault Backup
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Customize table audio, animations, theme, chip designs, default blinds, and local JSON backups.
          </p>
        </div>
        <PWAInstallButton />
      </div>

      {/* Audio, Animations & Theme */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6 space-y-5">
        <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
          Experience &amp; Appearance
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => update({ soundEnabled: !settings.soundEnabled })}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 flex items-center justify-between cursor-pointer"
          >
            <div className="text-left">
              <p className="text-sm font-semibold text-[var(--text-primary)]">Sound Effects</p>
              <p className="text-xs text-[var(--text-muted)]">
                {settings.soundEnabled ? 'Enabled' : 'Muted'}
              </p>
            </div>
            {settings.soundEnabled ? (
              <Volume2 className="w-5 h-5 text-[#D4AF37]" />
            ) : (
              <VolumeX className="w-5 h-5 text-[var(--text-muted)]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => update({ animationsEnabled: !settings.animationsEnabled })}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 flex items-center justify-between cursor-pointer"
          >
            <div className="text-left">
              <p className="text-sm font-semibold text-[var(--text-primary)]">Animations</p>
              <p className="text-xs text-[var(--text-muted)]">
                {settings.animationsEnabled ? 'Smooth motion on' : 'Reduced motion'}
              </p>
            </div>
            <span
              className={`text-xs font-semibold ${
                settings.animationsEnabled ? 'text-emerald-500' : 'text-[var(--text-muted)]'
              }`}
            >
              {settings.animationsEnabled ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => update({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 flex items-center justify-between cursor-pointer"
          >
            <div className="text-left">
              <p className="text-sm font-semibold text-[var(--text-primary)]">Table Theme</p>
              <p className="text-xs text-[var(--text-muted)]">
                {settings.theme === 'dark' ? 'Casino Obsidian' : 'Ivory Club'}
              </p>
            </div>
            {settings.theme === 'dark' ? (
              <Moon className="w-5 h-5 text-[#D4AF37]" />
            ) : (
              <Sun className="w-5 h-5 text-[#D4AF37]" />
            )}
          </button>
        </div>

        {/* Chip Appearance */}
        <div className="pt-2 space-y-3">
          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            Chip Appearance Style
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                { id: 'classic-clay', name: 'Classic Clay', desc: 'Traditional casino edge spots' },
                { id: 'monte-carlo', name: 'Monte Carlo', desc: 'Trapezoid gold-trimmed inlay' },
                { id: 'royal-crown', name: 'Royal Crown', desc: 'Heavy brass-edged medallions' },
              ] as Array<{ id: ChipAppearance; name: string; desc: string }>
            ).map((style) => (
              <button
                key={style.id}
                type="button"
                onClick={() => update({ chipAppearance: style.id })}
                className={`rounded-xl border p-4 flex items-center gap-3.5 text-left transition-colors cursor-pointer ${
                  settings.chipAppearance === style.id
                    ? 'border-[#D4AF37] bg-[#D4AF37]/12'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                }`}
              >
                <PokerChip
                  value={100}
                  color="#18181B"
                  accentColor="#D4AF37"
                  appearance={style.id}
                  size={44}
                />
                <div>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{style.name}</p>
                  <p className="text-xs text-[var(--text-muted)]">{style.desc}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Default Table & Blinds Configuration */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
            Default Game Presets
          </h2>
          <button
            type="button"
            onClick={() =>
              onUpdateSettings({
                ...settings,
                defaultDenominations: DEFAULT_SETTINGS.defaultDenominations,
                defaultSmallBlind: DEFAULT_SETTINGS.defaultSmallBlind,
                defaultBigBlind: DEFAULT_SETTINGS.defaultBigBlind,
                defaultAnte: DEFAULT_SETTINGS.defaultAnte,
                defaultStartingStack: DEFAULT_SETTINGS.defaultStartingStack,
                defaultBettingConfig: DEFAULT_SETTINGS.defaultBettingConfig,
              })
            }
            className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restore defaults</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Starting Stack
            </label>
            <input
              type="number"
              min={1}
              value={settings.defaultStartingStack}
              onChange={(e) =>
                update({ defaultStartingStack: Math.max(1, Number(e.target.value)) })
              }
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-tabular text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Small Blind
            </label>
            <input
              type="number"
              min={0}
              value={settings.defaultSmallBlind}
              onChange={(e) =>
                update({ defaultSmallBlind: Math.max(0, Number(e.target.value)) })
              }
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-tabular text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Big Blind
            </label>
            <input
              type="number"
              min={0}
              value={settings.defaultBigBlind}
              onChange={(e) =>
                update({ defaultBigBlind: Math.max(0, Number(e.target.value)) })
              }
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-tabular text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Default Format
            </label>
            <select
              value={settings.defaultBettingConfig.format}
              onChange={(e) =>
                update({
                  defaultBettingConfig: {
                    ...settings.defaultBettingConfig,
                    format: e.target.value as AppSettings['defaultBettingConfig']['format'],
                  },
                })
              }
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            >
              <option value="no-limit">No-Limit</option>
              <option value="pot-limit">Pot-Limit</option>
              <option value="fixed-limit">Fixed-Limit</option>
              <option value="custom">Custom</option>
            </select>
          </div>
        </div>

        <div className="pt-2 flex flex-wrap items-center gap-3">
          {settings.defaultDenominations.map((c) => (
            <div key={c.id} className="flex flex-col items-center gap-1">
              <PokerChip
                value={c.value}
                color={c.color}
                accentColor={c.accentColor}
                appearance={settings.chipAppearance}
                size={38}
              />
              <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                {formatChips(c.value)}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Backup, Restore & Reset */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
          Local Storage, Backup &amp; Reset
        </h2>
        <p className="text-xs text-[var(--text-secondary)]">
          All players, active sessions, chip ledgers, and completed games are stored locally in your browser&apos;s IndexedDB. Export a JSON backup anytime to transfer or safeguard your records.
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={onExportBackup}
            className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2.5 text-xs font-semibold text-[#0B0D0E] hover:bg-[#E6C665] cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export JSON Backup</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileImport}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#D4AF37] cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Import JSON Backup</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs font-semibold text-red-400 hover:bg-red-500/20 cursor-pointer sm:ml-auto"
          >
            <Trash2 className="w-4 h-4" />
            <span>Clear All Data</span>
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={confirmResetOpen}
        title="Clear All CHIPORA Data?"
        message="This permanently deletes all saved players, any active poker session, chip ledgers, game history, and preferences from IndexedDB. Export a backup first if you want to keep a copy."
        confirmLabel="Clear Everything"
        destructive
        onConfirm={async () => {
          setConfirmResetOpen(false);
          await onResetAllData();
        }}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
};
