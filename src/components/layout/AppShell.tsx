import React, { useState } from 'react';
import {
  Coins,
  Flag,
  Globe,
  History,
  LayoutDashboard,
  Menu,
  PlayCircle,
  Settings,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { ActiveGame, AppSection, OnlineRoomPublicView } from '../../types/poker';
import { formatChips } from '../../utils/format';
import { PWAInstallButton } from '../ui/PWAInstallButton';

interface AppShellProps {
  activeSection: AppSection;
  onNavigate: (section: AppSection) => void;
  activeGame: ActiveGame | null;
  onlineRoom?: OnlineRoomPublicView | null;
  onRequestEndSession?: () => void;
  children: React.ReactNode;
}

interface NavItem {
  id: AppSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  requiresActiveGame?: boolean;
  hideWhenActiveGame?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'start-game', label: 'Start New Game', icon: PlayCircle, hideWhenActiveGame: true },
  { id: 'table', label: 'Poker Table', icon: Trophy, requiresActiveGame: true },
  { id: 'pots', label: 'Pot Manager', icon: Trophy, requiresActiveGame: true },
  { id: 'bank', label: 'Chip Bank', icon: Coins, requiresActiveGame: true },
  { id: 'online-lobby', label: 'Online Table', icon: Globe },
  { id: 'players', label: 'Players', icon: Users },
  { id: 'history', label: 'Game History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const AppShell: React.FC<AppShellProps> = ({
  activeSection,
  onNavigate,
  activeGame,
  onlineRoom,
  onRequestEndSession,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const visibleItems = NAV_ITEMS.filter((item) => {
    if (item.requiresActiveGame && !activeGame) return false;
    if (item.hideWhenActiveGame && activeGame) return false;
    return true;
  });

  const handleNav = (id: AppSection) => {
    if (
      id === 'online-lobby' &&
      onlineRoom &&
      (onlineRoom.status === 'playing' || onlineRoom.status === 'paused')
    ) {
      onNavigate('online-table');
      setMobileMenuOpen(false);
      return;
    }
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  const primaryCta = activeGame
    ? activeSection !== 'table'
      ? { label: 'Go to Table', action: () => handleNav('table') }
      : { label: 'Chip Bank', action: () => handleNav('bank') }
    : { label: 'Start New Game', action: () => handleNav('start-game') };

  const isTableView = activeSection === 'table' || activeSection === 'online-table';

  return (
    <div className="relative z-10 min-h-[100dvh] flex flex-col app-shell-canvas text-[var(--text-primary)] overflow-x-hidden">
      {/* Top Bar: strict 3-zone contract */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 backdrop-blur-xl shadow-[0_1px_0_rgba(255,255,255,0.03)] safe-area-top">
        <div
          className={`mx-auto max-w-[1440px] flex items-center justify-between gap-4 sm:gap-8 safe-area-x ${
            isTableView ? 'h-12 sm:h-14' : 'h-14 sm:h-16'
          }`}
        >
          {/* Zone 1: Brand Wordmark */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => handleNav('dashboard')}
              className="inline-flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer group"
            >
              <span
                aria-hidden="true"
                className="brand-crest w-6 h-6 rounded-full border flex items-center justify-center font-display text-[11px] font-bold group-hover:border-[var(--gold-bright)] transition-colors"
              >
                C
              </span>
              <span className="font-display text-lg sm:text-xl font-bold tracking-[0.22em] text-[var(--gold-accent)]">
                CHIPORA
              </span>
            </button>
          </div>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav
            aria-label="Primary Navigation"
            className="hidden lg:flex items-center gap-4 xl:gap-6 text-sm font-medium"
          >
            {visibleItems.map((item) => {
              const isActive =
                activeSection === item.id ||
                (item.id === 'online-lobby' && activeSection === 'online-table');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'border-[var(--gold-accent)] text-[var(--text-primary)] font-semibold'
                      : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary Action + Session End Control */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <PWAInstallButton compact />
            {activeGame && onRequestEndSession && (
              <button
                type="button"
                onClick={onRequestEndSession}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 px-3 py-2 text-xs font-medium text-red-400 hover:bg-red-500/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="End Active Poker Session"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>End Session</span>
              </button>
            )}
            <button
              type="button"
              onClick={primaryCta.action}
              className="luxury-gold-btn rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {primaryCta.label}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] flex flex-col p-5">
            <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
              <div>
                <span className="block font-display text-lg font-bold tracking-[0.2em] text-[var(--gold-accent)]">
                  CHIPORA
                </span>
                <span className="block text-[9px] font-semibold tracking-[0.2em] uppercase text-[var(--text-muted)] mt-0.5">
                  YOUR GAME. YOUR TABLE.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {activeGame && (
              <div className="mt-4 py-2.5 px-3 rounded-lg bg-black/20 dark:bg-white/5 text-xs text-[var(--text-secondary)] flex items-center justify-between">
                <span>Hand #{activeGame.handNumber}</span>
                <span className="font-mono-tabular font-semibold text-[var(--gold-accent)]">
                  Bank {formatChips(activeGame.bankBalance)}
                </span>
              </div>
            )}

            <nav className="mt-4 flex flex-col gap-1 flex-1">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    className={`flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors text-left cursor-pointer ${
                      isActive
                        ? 'bg-[var(--gold-accent)]/15 text-[var(--gold-accent)] font-semibold'
                        : 'text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/5 hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {activeGame && onRequestEndSession && (
              <div className="pb-3">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onRequestEndSession();
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-lg border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-sm font-semibold text-red-400 hover:bg-red-500/20 cursor-pointer"
                >
                  <Flag className="w-4 h-4 shrink-0" />
                  <span>End Session</span>
                </button>
              </div>
            )}

            <div className="pt-4 border-t border-[var(--border-subtle)]">
              <PWAInstallButton variant="menu-row" />
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main
        className={`flex-1 w-full mx-auto max-w-[1440px] safe-area-x safe-area-bottom ${
          isTableView ? 'py-2 sm:py-4' : 'py-5 sm:py-6'
        }`}
      >
        {children}
      </main>
    </div>
  );
};
