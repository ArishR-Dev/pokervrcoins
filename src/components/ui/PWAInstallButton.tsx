import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../../hooks/usePWAInstall';

type PWAInstallVariant = 'button' | 'compact' | 'menu-row';
type PlatformTab = 'ios' | 'android';

interface PWAInstallButtonProps {
  compact?: boolean;
  variant?: PWAInstallVariant;
  alwaysShowInMenu?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  variant,
  alwaysShowInMenu = false,
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isIOSSafari, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [platformTab, setPlatformTab] = useState<PlatformTab>(() => (isIOS ? 'ios' : 'android'));
  const [isEmbeddedFrame, setIsEmbeddedFrame] = useState(false);

  useEffect(() => {
    setPlatformTab(isIOS ? 'ios' : 'android');
  }, [isIOS]);

  useEffect(() => {
    try {
      setIsEmbeddedFrame(window.self !== window.top);
    } catch {
      setIsEmbeddedFrame(true);
    }
  }, []);

  const resolvedVariant: PWAInstallVariant = variant ?? (compact ? 'compact' : 'button');

  // Suppress install prompt when already running in installed standalone mode
  if (isInstalled) return null;

  // For header compact trigger, only show when browser prompt is ready or on mobile iOS/Android
  if (resolvedVariant === 'compact' && !isInstallable && !isIOS && !isAndroid) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        // User dismissed or browser blocked; keep guide accessible if they reopen
        return;
      }
      return;
    }
    setPlatformTab(isIOS ? 'ios' : 'android');
    setShowGuide(true);
  };

  const triggerSubtitle = isInstallable
    ? 'Tap to install directly · Works offline'
    : isIOS
    ? 'Add to Home Screen on iPhone & iPad'
    : isAndroid
    ? 'Install on Android via Chrome · Offline ready'
    : 'Install on iOS & Android · Offline ready';

  const triggerLabel = isInstallable ? 'Install App (PWA)' : 'Download App (PWA)';

  return (
    <>
      {resolvedVariant === 'menu-row' ? (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          data-testid="menu-pwa-install-btn"
          className="w-full min-h-[52px] flex items-center gap-3.5 rounded-xl border border-[var(--gold-accent)]/35 bg-[var(--gold-accent)]/10 hover:bg-[var(--gold-accent)]/16 px-3.5 py-2.5 text-left transition-colors cursor-pointer"
        >
          <div className="w-9 h-9 rounded-lg bg-[var(--gold-accent)]/18 border border-[var(--gold-accent)]/30 flex items-center justify-center shrink-0">
            <Download className="w-4 h-4 text-[var(--gold-accent)]" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-[var(--text-primary)] truncate">
              {triggerLabel}
            </span>
            <span className="block text-xs text-[var(--text-secondary)] truncate">
              {triggerSubtitle}
            </span>
          </div>
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border border-[var(--gold-accent)]/35 bg-black/25 text-[var(--gold-accent)]">
            {isInstallable ? 'Install' : 'iOS / Android'}
          </span>
        </button>
      ) : resolvedVariant === 'compact' ? (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          className="inline-flex items-center gap-2 rounded-lg border border-[var(--gold-accent)]/40 bg-[var(--gold-accent)]/15 px-3 py-2 text-xs font-semibold text-[var(--gold-accent)] hover:bg-[var(--gold-accent)]/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title="Install CHIPORA app for iOS & Android"
          aria-label="Download CHIPORA PWA"
        >
          <Download className="w-3.5 h-3.5" />
        </button>
      ) : (
        (alwaysShowInMenu || isInstallable || isIOS || isAndroid) && (
          <button
            type="button"
            onClick={() => void handleInstallClick()}
            data-testid="pwa-install-btn"
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--gold-accent)]/45 bg-[var(--gold-accent)]/15 px-3.5 py-2 text-xs font-semibold text-[var(--gold-accent)] hover:bg-[var(--gold-accent)]/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Install CHIPORA on iOS or Android"
          >
            {isIOS && !isInstallable ? (
              <Smartphone className="w-3.5 h-3.5" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>{isInstallable ? 'Install App (PWA)' : 'Download App (PWA)'}</span>
          </button>
        )
      )}

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Install CHIPORA App"
          >
            <div className="relative w-full max-w-md rounded-2xl border border-[var(--gold-accent)]/35 bg-[var(--bg-elevated)] p-5 sm:p-6 shadow-2xl celestial-prism-border">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[var(--gold-accent)]/15 border border-[var(--gold-accent)]/35 flex items-center justify-center shrink-0">
                    <Download className="w-5 h-5 text-[var(--gold-accent)]" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)]">
                      Install CHIPORA App
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Full-screen tabletop experience with offline chip vault
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close install guide"
                  className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Platform Switcher: iOS vs Android */}
              <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl bg-black/30 p-1 border border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setPlatformTab('ios')}
                  className={`rounded-lg py-2 px-3 text-xs font-semibold transition-colors cursor-pointer ${
                    platformTab === 'ios'
                      ? 'bg-[var(--gold-accent)]/20 text-[var(--gold-accent)] border border-[var(--gold-accent)]/40'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  iOS (iPhone / iPad)
                </button>
                <button
                  type="button"
                  onClick={() => setPlatformTab('android')}
                  className={`rounded-lg py-2 px-3 text-xs font-semibold transition-colors cursor-pointer ${
                    platformTab === 'android'
                      ? 'bg-[var(--gold-accent)]/20 text-[var(--gold-accent)] border border-[var(--gold-accent)]/40'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Android (Chrome)
                </button>
              </div>

              {isEmbeddedFrame && (
                <div className="mt-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-200 flex items-center justify-between gap-2">
                  <span>
                    Opened inside an embedded preview. Open in your browser tab to install to your
                    Home Screen.
                  </span>
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[var(--gold-accent)] hover:underline shrink-0"
                  >
                    Open <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}

              {platformTab === 'ios' ? (
                <div className="mt-4 space-y-3">
                  {isIOS && !isIOSSafari && (
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-black/25 px-3 py-2 text-xs text-[var(--text-secondary)]">
                      For the best installation on iOS, open this page in <strong>Safari</strong>{' '}
                      (or tap Share inside Chrome on iOS 16.4+).
                    </div>
                  )}
                  <ol className="space-y-2.5 text-sm text-[var(--text-secondary)]">
                    <li className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-black/20 p-3">
                      <Share className="w-4 h-4 text-[var(--gold-accent)] mt-0.5 shrink-0" />
                      <span>
                        <strong className="text-[var(--text-primary)]">1. Tap Share</strong> in the
                        Safari toolbar at the bottom or top of your screen.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-black/20 p-3">
                      <PlusSquare className="w-4 h-4 text-[var(--gold-accent)] mt-0.5 shrink-0" />
                      <span>
                        <strong className="text-[var(--text-primary)]">
                          2. Add to Home Screen
                        </strong>{' '}
                        — scroll down in the share sheet and tap it.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-black/20 p-3">
                      <CheckCircle2 className="w-4 h-4 text-[var(--gold-accent)] mt-0.5 shrink-0" />
                      <span>
                        <strong className="text-[var(--text-primary)]">3. Tap Add</strong> to launch
                        CHIPORA full-screen anytime, even offline.
                      </span>
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {isInstallable ? (
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await install();
                        if (ok) setShowGuide(false);
                      }}
                      className="luxury-gold-btn w-full rounded-xl py-2.5 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Install CHIPORA Now</span>
                    </button>
                  ) : (
                    <ol className="space-y-2.5 text-sm text-[var(--text-secondary)]">
                      <li className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-black/20 p-3">
                        <MoreVertical className="w-4 h-4 text-[var(--gold-accent)] mt-0.5 shrink-0" />
                        <span>
                          <strong className="text-[var(--text-primary)]">
                            1. Open browser menu
                          </strong>{' '}
                          — tap the <strong>⋮</strong> menu in Chrome (or Edge / Samsung Internet).
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-black/20 p-3">
                        <Download className="w-4 h-4 text-[var(--gold-accent)] mt-0.5 shrink-0" />
                        <span>
                          <strong className="text-[var(--text-primary)]">
                            2. Tap &ldquo;Install app&rdquo;
                          </strong>{' '}
                          or <strong>&ldquo;Add to Home screen&rdquo;</strong>.
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-black/20 p-3">
                        <CheckCircle2 className="w-4 h-4 text-[var(--gold-accent)] mt-0.5 shrink-0" />
                        <span>
                          <strong className="text-[var(--text-primary)]">3. Confirm Install</strong>{' '}
                          to add CHIPORA to your Android home screen and app drawer.
                        </span>
                      </li>
                    </ol>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-5 w-full rounded-xl border border-[var(--border-subtle)] bg-black/25 hover:bg-black/40 py-2.5 text-sm font-semibold text-[var(--text-primary)] transition-colors cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-40 flex items-center gap-2 rounded-lg border border-[var(--gold-accent)]/40 bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] shadow-xl"
    >
      <WifiOff className="w-3.5 h-3.5 text-[var(--gold-accent)]" />
      <span>Offline Mode · Saved locally in IndexedDB</span>
    </div>
  );
};
