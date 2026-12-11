import React, { useRef, useState } from 'react';
import {
  Check,
  Download,
  Moon,
  RotateCcw,
  Sparkles,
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
import { NumberStepperInput } from '../ui/NumberStepperInput';
import { PokerChip } from '../ui/PokerChip';
import { PWAInstallButton } from '../ui/PWAInstallButton';
import { SelectDropdown } from '../ui/SelectDropdown';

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

  const isExistingTheme = settings.theme === 'dark' || settings.theme === 'light';
  const isCelestialTheme = settings.theme === 'celestial';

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
        <PWAInstallButton alwaysShowInMenu />
      </div>

      {/* Audio, Animations & Theme */}
      <section className="luxury-card celestial-prism-border rounded-2xl p-4 sm:p-6 space-y-5">
        <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
          Experience &amp; Appearance
        </h2>

        {/* Theme Selection: Existing Theme vs Celestial */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Interface Theme
            </label>
            <span className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
              {isCelestialTheme
                ? 'Celestial · Liquid Chrome'
                : settings.theme === 'dark'
                ? 'Existing · Casino Obsidian'
                : 'Existing · Ivory Club'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Option 1: Existing Theme */}
            <div
              role="button"
              tabIndex={0}
              data-testid="theme-option-existing"
              onClick={() => {
                if (!isExistingTheme) {
                  update({ theme: 'dark' });
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (!isExistingTheme) update({ theme: 'dark' });
                }
              }}
              className={`rounded-2xl border p-4 text-left transition-all cursor-pointer space-y-3 ${
                isExistingTheme
                  ? 'border-[var(--gold-accent)] bg-[var(--gold-accent)]/10 shadow-[0_0_24px_-12px_rgba(212,175,55,0.45)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 hover:border-[var(--gold-accent)]/40'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  {/* Original emerald & gold mini emblem */}
                  <div
                    aria-hidden="true"
                    className="w-11 h-11 rounded-xl border border-[#D4AF37]/60 bg-gradient-to-br from-[#0F3F2B] via-[#0A261A] to-[#05120C] flex items-center justify-center shrink-0 shadow-inner"
                  >
                    <span className="font-display text-sm font-bold text-[#F0D57B]">C</span>
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-[var(--text-primary)]">
                        Existing Theme
                      </p>
                      {isExistingTheme && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--gold-bright)]">
                          <Check className="w-3 h-3" />
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Original emerald felt, obsidian &amp; brushed gold aesthetic
                    </p>
                  </div>
                </div>
              </div>

              {/* Sub-mode switcher inside Existing Theme (Dark / Light) */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  data-testid="theme-sub-dark"
                  onClick={(e) => {
                    e.stopPropagation();
                    update({ theme: 'dark' });
                  }}
                  className={`min-h-[36px] rounded-lg border px-2.5 py-1.5 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    settings.theme === 'dark'
                      ? 'border-[#D4AF37] bg-[#D4AF37]/20 text-[#F0D57B]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>Obsidian Dark</span>
                </button>
                <button
                  type="button"
                  data-testid="theme-sub-light"
                  onClick={(e) => {
                    e.stopPropagation();
                    update({ theme: 'light' });
                  }}
                  className={`min-h-[36px] rounded-lg border px-2.5 py-1.5 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    settings.theme === 'light'
                      ? 'border-[#B68A20] bg-[#D4AF37]/20 text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>Ivory Light</span>
                </button>
              </div>
            </div>

            {/* Option 2: Celestial Theme */}
            <button
              type="button"
              data-testid="theme-option-celestial"
              onClick={() => update({ theme: 'celestial' })}
              className={`rounded-2xl border p-4 text-left transition-all cursor-pointer flex flex-col justify-between gap-3 relative overflow-hidden ${
                isCelestialTheme
                  ? 'border-[#F1F5F9]/75 bg-gradient-to-br from-[#1C2333]/90 via-[#0E131E]/95 to-[#06080E] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_0_28px_-10px_rgba(186,230,253,0.45)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 hover:border-slate-300/45'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  {/* Pure CSS/SVG Liquid Chrome & Prism Mini Emblem */}
                  <div
                    aria-hidden="true"
                    className="w-11 h-11 rounded-xl border border-slate-200/55 bg-gradient-to-br from-[#2B3548] via-[#0B0E17] to-[#1A2130] flex items-center justify-center shrink-0 relative overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]"
                  >
                    <div
                      className="absolute inset-0 opacity-45"
                      style={{
                        background:
                          'linear-gradient(125deg, transparent 20%, rgba(186,230,253,0.45) 48%, rgba(221,214,254,0.4) 58%, transparent 80%)',
                      }}
                    />
                    <Sparkles className="w-4 h-4 text-slate-100 relative z-10" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-[var(--text-primary)]">
                        Celestial
                      </p>
                      {isCelestialTheme && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-100">
                          <Check className="w-3 h-3 text-sky-200" />
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Liquid silver chrome, deep cosmic obsidian &amp; prismatic reflections
                    </p>
                  </div>
                </div>
              </div>

              {/* Miniature metallic spectrum bar preview */}
              <div className="space-y-1.5 pt-1">
                <div className="h-1.5 w-full rounded-full overflow-hidden bg-black/50 border border-white/10 flex">
                  <span className="h-full flex-1 bg-gradient-to-r from-slate-700 via-slate-200 to-sky-200" />
                  <span className="h-full w-1/3 bg-gradient-to-r from-sky-200 via-white to-violet-200" />
                </div>
                <p className="text-[10px] font-mono-tabular tracking-wider uppercase text-[var(--text-muted)]">
                  Polished Chrome · Starlight Void · Iridescent Rim
                </p>
              </div>
            </button>
          </div>
        </div>

        {/* Sound & Motion Preferences */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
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
              <Volume2 className="w-5 h-5 text-[var(--gold-accent)]" />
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
                settings.animationsEnabled ? 'text-emerald-400' : 'text-[var(--text-muted)]'
              }`}
            >
              {settings.animationsEnabled ? 'ON' : 'OFF'}
            </span>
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
                { id: 'monte-carlo', name: 'Monte Carlo', desc: 'Trapezoid metallic-trimmed inlay' },
                { id: 'royal-crown', name: 'Royal Crown', desc: 'Heavy machined medallions' },
              ] as Array<{ id: ChipAppearance; name: string; desc: string }>
            ).map((style) => (
              <button
                key={style.id}
                type="button"
                onClick={() => update({ chipAppearance: style.id })}
                className={`rounded-xl border p-4 flex items-center gap-3.5 text-left transition-colors cursor-pointer ${
                  settings.chipAppearance === style.id
                    ? 'border-[var(--gold-accent)] bg-[var(--gold-accent)]/12'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                }`}
              >
                <PokerChip
                  value={100}
                  color="#18181B"
                  accentColor={isCelestialTheme ? '#E2E8F0' : '#D4AF37'}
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
      <section className="luxury-card rounded-2xl p-4 sm:p-6 space-y-5">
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
            <NumberStepperInput
              min={1}
              step={100}
              ariaLabel="Starting Stack"
              value={settings.defaultStartingStack}
              onChange={(val) => update({ defaultStartingStack: Math.max(1, val) })}
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Small Blind
            </label>
            <NumberStepperInput
              min={0}
              step={5}
              ariaLabel="Small Blind"
              value={settings.defaultSmallBlind}
              onChange={(val) => update({ defaultSmallBlind: Math.max(0, val) })}
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Big Blind
            </label>
            <NumberStepperInput
              min={0}
              step={10}
              ariaLabel="Big Blind"
              value={settings.defaultBigBlind}
              onChange={(val) => update({ defaultBigBlind: Math.max(0, val) })}
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Default Format
            </label>
            <SelectDropdown<AppSettings['defaultBettingConfig']['format']>
              ariaLabel="Default Format"
              value={settings.defaultBettingConfig.format}
              onChange={(val) =>
                update({
                  defaultBettingConfig: {
                    ...settings.defaultBettingConfig,
                    format: val,
                  },
                })
              }
              options={[
                { value: 'no-limit', label: 'No-Limit' },
                { value: 'pot-limit', label: 'Pot-Limit' },
                { value: 'fixed-limit', label: 'Fixed-Limit' },
                { value: 'custom', label: 'Custom' },
              ]}
              triggerClassName="rounded-lg"
            />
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
      <section className="luxury-card celestial-prism-border rounded-2xl p-4 sm:p-6 space-y-4">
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
            className="luxury-gold-btn inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold cursor-pointer"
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
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--gold-accent)] cursor-pointer"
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
