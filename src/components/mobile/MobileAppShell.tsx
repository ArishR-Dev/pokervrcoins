import React, { useState } from 'react';
import {
  Coins,
  Flag,
  Globe,
  History,
  Home,
  Layers,
  Menu,
  PlayCircle,
  Settings,
  Trophy,
  Users,
} from 'lucide-react';
import { ActiveGame, AppSection, OnlineRoomPublicView } from '../../types/poker';
import { formatChips } from '../../utils/format';
import { PWAInstallButton } from '../ui/PWAInstallButton';
import { MobileBottomSheet } from './MobileBottomSheet';

interface MobileAppShellProps {
  activeSection: AppSection;
  onNavigate: (section: AppSection) => void;
  activeGame: ActiveGame | null;
  onlineRoom?: OnlineRoomPublicView | null;
  onRequestEndSession?: () => void;
  isLandscapeShort: boolean;
  children: React.ReactNode;
}

export const MobileAppShell: React.FC<MobileAppShellProps> = ({
  activeSection,
  onNavigate,
  activeGame,
  onlineRoom,
  onRequestEndSession,
  isLandscapeShort,
  children,
}) => {
  const [moreOpen, setMoreOpen] = useState(false);

  const isTableView = activeSection === 'table' || activeSection === 'online-table';
  const showBottomTabBar = !isTableView && !isLandscapeShort;

  const go = (section: AppSection) => {
    if (
      section === 'online-lobby' &&
      onlineRoom &&
      (onlineRoom.status === 'playing' || onlineRoom.status === 'paused')
    ) {
      onNavigate('online-table');
      setMoreOpen(false);
      return;
    }
    onNavigate(section);
    setMoreOpen(false);
  };

  const primaryAction =
    activeSection === 'table' && activeGame
      ? { label: 'Bank', action: () => go('bank') }
      : activeGame && activeSection !== 'table'
      ? { label: 'Resume Table', action: () => go('table') }
      : onlineRoom &&
        (onlineRoom.status === 'playing' || onlineRoom.status === 'paused') &&
        activeSection !== 'online-table'
      ? { label: 'Online Table', action: () => go('online-table') }
      : activeSection === 'online-table'
      ? { label: 'Lobby', action: () => go('online-lobby') }
      : { label: 'New Game', action: () => go('start-game') };

  const moreSections: Array<{
    id: AppSection;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }> = [
    {
      id: 'start-game',
      label: 'Start Local Table',
      subtitle: 'Configure players, stacks & blinds',
      icon: PlayCircle,
      visible: !activeGame,
    },
    {
      id: 'table',
      label: 'Active Poker Table',
      subtitle: activeGame ? `Hand #${activeGame.handNumber}` : '',
      icon: Trophy,
      visible: Boolean(activeGame),
    },
    {
      id: 'pots',
      label: 'Pot Manager',
      subtitle: 'Side pots & all-in breakdowns',
      icon: Layers,
      visible: Boolean(activeGame),
    },
    {
      id: 'bank',
      label: 'Chip Bank',
      subtitle: activeGame ? `Reserve ${formatChips(activeGame.bankBalance)}` : '',
      icon: Coins,
      visible: Boolean(activeGame),
    },
    {
      id: 'online-lobby',
      label: 'Online Multiplayer',
      subtitle: onlineRoom ? onlineRoom.roomName : 'Create or join private rooms',
      icon: Globe,
      visible: true,
    },
    {
      id: 'players',
      label: 'Saved Players',
      subtitle: 'Profiles, colors & stats',
      icon: Users,
      visible: true,
    },
    {
      id: 'history',
      label: 'Game History',
      subtitle: 'Past local & online sessions',
      icon: History,
      visible: true,
    },
    {
      id: 'settings',
      label: 'Settings & Backup',
      subtitle: 'Theme, audio, chips & JSON vault',
      icon: Settings,
      visible: true,
    },
  ];

  const tabItems: Array<{
    id: AppSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    activeMatch: AppSection[];
  }> = [
    {
      id: 'dashboard',
      label: 'Home',
      icon: Home,
      activeMatch: ['dashboard'],
    },
    {
      id: activeGame ? 'table' : 'start-game',
      label: activeGame ? 'Table' : 'Play',
      icon: Trophy,
      activeMatch: ['table', 'start-game', 'pots', 'bank'],
    },
    {
      id:
        onlineRoom && (onlineRoom.status === 'playing' || onlineRoom.status === 'paused')
          ? 'online-table'
          : 'online-lobby',
      label: 'Online',
      icon: Globe,
      activeMatch: ['online-lobby', 'online-table'],
    },
    {
      id: 'players',
      label: 'Players',
      icon: Users,
      activeMatch: ['players'],
    },
  ];

  const isMoreSectionActive = ['history', 'settings', 'pots', 'bank'].includes(activeSection);

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-x-hidden">
      {/* Compact Sticky Top Bar (44px portrait, 40px landscape/table -> strictly <= 15% cap) */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md safe-area-top">
        <div
          className={`flex items-center justify-between gap-2 px-3 ${
            isTableView || isLandscapeShort ? 'h-10' : 'h-11'
          }`}
        >
          <div className="flex items-center gap-1 min-w-0">
            {(isTableView || isLandscapeShort) && (
              <button
                type="button"
                onClick={() => setMoreOpen(true)}
                aria-label="Open navigation menu"
                className="min-h-[40px] min-w-[40px] -ml-1.5 flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => go('dashboard')}
              className="inline-flex items-center gap-2 text-left whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
            >
              <span
                aria-hidden="true"
                className="w-6 h-6 rounded-full border border-[#D4AF37]/75 bg-[#0E3F29] flex items-center justify-center font-display text-[11px] font-bold text-[#E6C665]"
              >
                C
              </span>
              <span className="font-display text-base font-bold tracking-[0.18em] text-[var(--gold-accent)]">
                CHIPORA
              </span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {activeSection !== 'settings' && !isTableView && (
              <button
                type="button"
                onClick={() => go('settings')}
                aria-label="Open settings"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Settings className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={primaryAction.action}
              className="min-h-[34px] rounded-lg bg-[#D4AF37] px-3 py-1.5 text-xs font-semibold text-[#0B0D0E] active:scale-[0.98] transition-transform whitespace-nowrap shrink-0 cursor-pointer"
            >
              {primaryAction.label}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`flex-1 w-full min-w-0 px-3 ${
          isTableView ? 'py-1.5' : 'py-3.5'
        } ${showBottomTabBar ? 'pb-20' : 'safe-area-bottom'}`}
      >
        {children}
      </main>

      {/* Fixed Bottom Tab Bar for Portrait Smartphone Screens */}
      {showBottomTabBar && (
        <nav
          aria-label="Mobile Navigation"
          className="fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid grid-cols-5 h-[52px] items-center">
            {tabItems.map((tab) => {
              const Icon = tab.icon;
              const isActive = tab.activeMatch.includes(activeSection);
              return (
                <button
                  key={tab.label}
                  type="button"
                  onClick={() => go(tab.id)}
                  className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                    isActive
                      ? 'text-[var(--gold-accent)]'
                      : 'text-[var(--text-muted)] active:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-[10px] font-medium tracking-tight leading-none whitespace-nowrap">
                    {tab.label}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                isMoreSectionActive || moreOpen
                  ? 'text-[var(--gold-accent)]'
                  : 'text-[var(--text-muted)] active:text-[var(--text-primary)]'
              }`}
            >
              <Menu className="w-5 h-5" />
              <span className="text-[10px] font-medium tracking-tight leading-none whitespace-nowrap">
                More
              </span>
            </button>
          </div>
        </nav>
      )}

      {/* Navigation & Session Menu Sheet */}
      <MobileBottomSheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="CHIPORA Menu"
        subtitle={
          activeGame
            ? `Active Table · Hand #${activeGame.handNumber}`
            : onlineRoom
            ? `Online Room · ${onlineRoom.roomName}`
            : 'YOUR GAME. YOUR TABLE.'
        }
      >
        <div className="space-y-2">
          {moreSections
            .filter((s) => s.visible)
            .map((item) => {
              const Icon = item.icon;
              const isActive =
                activeSection === item.id ||
                (item.id === 'online-lobby' && activeSection === 'online-table');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => go(item.id)}
                  className={`w-full min-h-[52px] flex items-center gap-3.5 rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                    isActive
                      ? 'border-[#D4AF37]/60 bg-[#D4AF37]/12 text-[var(--gold-accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                  }`}
                >
                  <div className="w-9 h-9 rounded-lg bg-black/25 flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4 text-[var(--gold-accent)]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold truncate">{item.label}</span>
                    {item.subtitle && (
                      <span className="block text-xs text-[var(--text-muted)] truncate">
                        {item.subtitle}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}

          {activeGame && onRequestEndSession && (
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onRequestEndSession();
              }}
              className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-2.5 text-sm font-semibold text-red-400 cursor-pointer mt-3"
            >
              <Flag className="w-4 h-4" />
              <span>End Local Session</span>
            </button>
          )}

          <div className="pt-2">
            <PWAInstallButton />
          </div>
        </div>
      </MobileBottomSheet>
    </div>
  );
};
