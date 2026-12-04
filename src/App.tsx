import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChipBankView } from './components/bank/ChipBankView';
import { ChipDragProvider } from './components/chips/ChipDragProvider';
import { DashboardView } from './components/dashboard/DashboardView';
import { GameHistoryView } from './components/history/GameHistoryView';
import { AppShell } from './components/layout/AppShell';
import { PlayersView } from './components/players/PlayersView';
import { PotManagerView } from './components/pots/PotManagerView';
import { SettingsView } from './components/settings/SettingsView';
import { StartGameWizard } from './components/setup/StartGameWizard';
import { PokerTableView } from './components/table/PokerTableView';
import { ToastContainer, ToastItem } from './components/ui/ConfirmDialog';
import { OfflineIndicator } from './components/ui/PWAInstallButton';
import {
  clearAllVaultData,
  deletePlayerProfile,
  exportVaultBackup,
  importVaultBackup,
  loadAllVaultData,
  saveActiveGame,
  saveAllPlayers,
  saveCompletedGame,
  savePlayerProfile,
  saveSettings,
  validateBackupPayload,
} from './db/indexedDb';
import { buildCompletedGameSummary } from './engine/bankEngine';
import {
  ActiveGame,
  AppSection,
  AppSettings,
  CompletedGameSummary,
  DEFAULT_SETTINGS,
  HandRecord,
  PlayerProfile,
  PokerVaultBackup,
} from './types/poker';
import { generateId } from './utils/format';
import { soundEngine } from './utils/sound';

export default function App() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<AppSection>('dashboard');

  const [players, setPlayers] = useState<PlayerProfile[]>([]);
  const [activeGame, setActiveGame] = useState<ActiveGame | null>(null);
  const [history, setHistory] = useState<CompletedGameSummary[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [selectedHistoryGameId, setSelectedHistoryGameId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback(
    (message: string, type: ToastItem['type'] = 'info') => {
      const id = generateId('toast');
      setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
      if (type === 'error') soundEngine.play('error');
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  // Sync theme and audio preference
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    soundEngine.setEnabled(settings.soundEnabled);
  }, [settings.theme, settings.soundEnabled]);

  // Initial IndexedDB hydration
  useEffect(() => {
    let mounted = true;
    loadAllVaultData()
      .then((data) => {
        if (!mounted) return;
        setPlayers(data.players);
        setActiveGame(data.activeGame);
        setHistory(data.history);
        setSettings(data.settings);
        setLoading(false);
      })
      .catch((err) => {
        if (!mounted) return;
        setLoadError(err instanceof Error ? err.message : 'Unable to open local IndexedDB vault.');
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleNavigate = (section: AppSection) => {
    if ((section === 'table' || section === 'bank' || section === 'pots') && !activeGame) {
      setActiveSection('dashboard');
      return;
    }
    if (section === 'start-game' && activeGame) {
      setActiveSection('table');
      return;
    }
    setActiveSection(section);
  };

  // Players CRUD
  const handleAddPlayer = (name: string, color: string): PlayerProfile => {
    const profile: PlayerProfile = {
      id: generateId('player'),
      name: name.trim(),
      createdAt: Date.now(),
      gamesPlayed: 0,
      handsWon: 0,
      totalNetWinnings: 0,
      avatarColor: color,
    };
    setPlayers((prev) => [...prev, profile]);
    savePlayerProfile(profile).catch(() =>
      notify('Failed saving player to IndexedDB.', 'error')
    );
    soundEngine.play('click');
    notify(`${profile.name} added to saved players.`, 'success');
    return profile;
  };

  const handleEditPlayer = (id: string, name: string, color: string) => {
    setPlayers((prev) => {
      const updatedList = prev.map((p) =>
        p.id === id ? { ...p, name: name.trim(), avatarColor: color } : p
      );
      const changed = updatedList.find((p) => p.id === id);
      if (changed) {
        savePlayerProfile(changed).catch(() =>
          notify('Failed updating player.', 'error')
        );
      }
      return updatedList;
    });
    if (activeGame) {
      const updatedGame: ActiveGame = {
        ...activeGame,
        players: activeGame.players.map((tp) =>
          tp.profileId === id ? { ...tp, name: name.trim(), avatarColor: color } : tp
        ),
      };
      setActiveGame(updatedGame);
      saveActiveGame(updatedGame).catch(() => {});
    }
    notify('Player profile updated.', 'success');
  };

  const handleDeletePlayer = (id: string) => {
    setPlayers((prev) => prev.filter((p) => p.id !== id));
    deletePlayerProfile(id).catch(() =>
      notify('Failed deleting player from IndexedDB.', 'error')
    );
    notify('Player removed.', 'info');
  };

  // Start / Update / End Game
  const handleStartGame = (newGame: ActiveGame) => {
    setActiveGame(newGame);
    saveActiveGame(newGame).catch(() =>
      notify('Failed persisting new game to IndexedDB.', 'error')
    );
    soundEngine.play('chip');
    setActiveSection('table');
    notify(`Session started with ${newGame.players.length} players.`, 'success');
  };

  const handleUpdateActiveGame = (
    updated: ActiveGame,
    sound?: 'chip' | 'check' | 'fold' | 'win' | 'click'
  ) => {
    setActiveGame(updated);
    saveActiveGame(updated).catch(() =>
      notify('Warning: failed saving game state to IndexedDB.', 'error')
    );
    if (sound) soundEngine.play(sound);
  };

  const handleHandCompleted = (updatedGame: ActiveGame, handRecord: HandRecord) => {
    setActiveGame(updatedGame);
    saveActiveGame(updatedGame).catch(() => {});

    // Increment handsWon for winning player profiles
    const winnerIds = new Set(handRecord.payouts.filter((p) => p.amount > 0).map((p) => p.playerId));
    if (winnerIds.size > 0) {
      setPlayers((prev) => {
        const nextPlayers = prev.map((p) =>
          winnerIds.has(p.id) ? { ...p, handsWon: p.handsWon + 1 } : p
        );
        saveAllPlayers(nextPlayers).catch(() => {});
        return nextPlayers;
      });
    }

    soundEngine.play('win');
    notify(`Hand #${handRecord.handNumber} payouts distributed.`, 'success');
  };

  const handleEndSession = async () => {
    if (!activeGame) return;
    const summary = buildCompletedGameSummary(activeGame);

    const updatedPlayers = players.map((p) => {
      const ps = summary.players.find((x) => x.profileId === p.id);
      if (!ps) return p;
      return {
        ...p,
        gamesPlayed: p.gamesPlayed + 1,
        totalNetWinnings: p.totalNetWinnings + ps.netProfit,
      };
    });

    setPlayers(updatedPlayers);
    setHistory((prev) => [summary, ...prev]);
    setActiveGame(null);
    setSelectedHistoryGameId(summary.id);
    setActiveSection('history');

    try {
      await saveCompletedGame(summary);
      await saveAllPlayers(updatedPlayers);
      await saveActiveGame(null);
      soundEngine.play('win');
      notify('Session finished and archived to Game History.', 'success');
    } catch {
      notify('Error saving completed session to IndexedDB.', 'error');
    }
  };

  // Settings & Backup
  const handleUpdateSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next).catch(() => notify('Failed saving settings.', 'error'));
  };

  const handleExportBackup = async () => {
    try {
      const backup = await exportVaultBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `poker-vault-backup-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify('JSON backup exported.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed exporting backup.', 'error');
    }
  };

  const handleImportBackup = async (file: File): Promise<PokerVaultBackup> => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const validated = validateBackupPayload(parsed);
      await importVaultBackup(validated);
      setPlayers(validated.players);
      setActiveGame(validated.activeGame);
      setHistory(validated.history);
      setSettings(validated.settings);
      setActiveSection(validated.activeGame ? 'table' : 'dashboard');
      notify('Backup restored into IndexedDB successfully.', 'success');
      return validated;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid backup JSON file.';
      notify(msg, 'error');
      throw err;
    }
  };

  const handleResetAllData = async () => {
    try {
      await clearAllVaultData();
      setPlayers([]);
      setActiveGame(null);
      setHistory([]);
      setSettings(DEFAULT_SETTINGS);
      setSelectedHistoryGameId(null);
      setActiveSection('dashboard');
      notify('All local PokerVault data cleared.', 'info');
    } catch {
      notify('Failed clearing IndexedDB.', 'error');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0D0E] text-[#F5F2EB] flex flex-col items-center justify-center gap-3 p-6">
        <p className="font-display text-2xl font-bold tracking-widest text-[#D4AF37]">
          POKER VAULT
        </p>
        <p className="text-xs text-[#B8B3A8]">Restoring local vault from IndexedDB...</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-[#0B0D0E] text-[#F5F2EB] flex flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="font-display text-2xl font-bold text-[#D4AF37]">POKER VAULT</h1>
        <p className="text-sm text-red-400 max-w-md">{loadError}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#0B0D0E]"
        >
          Retry
        </button>
      </div>
    );
  }

  const renderSection = () => {
    switch (activeSection) {
      case 'dashboard':
        return (
          <DashboardView
            activeGame={activeGame}
            players={players}
            history={history}
            settings={settings}
            onNavigate={handleNavigate}
            onSelectHistoryGame={(id) => {
              setSelectedHistoryGameId(id);
              setActiveSection('history');
            }}
          />
        );
      case 'players':
        return (
          <PlayersView
            players={players}
            history={history}
            activePlayerIds={activeGame ? activeGame.players.map((p) => p.profileId) : []}
            onAddPlayer={handleAddPlayer}
            onEditPlayer={handleEditPlayer}
            onDeletePlayer={handleDeletePlayer}
          />
        );
      case 'start-game':
        return (
          <StartGameWizard
            players={players}
            settings={settings}
            onAddPlayerInline={handleAddPlayer}
            onStartGame={handleStartGame}
            onCancel={() => handleNavigate('dashboard')}
          />
        );
      case 'table':
        return activeGame ? (
          <PokerTableView
            game={activeGame}
            settings={settings}
            savedPlayers={players}
            onAddPlayerInline={handleAddPlayer}
            onUpdateGame={handleUpdateActiveGame}
            onHandCompleted={handleHandCompleted}
            onEndSession={handleEndSession}
            onNavigate={handleNavigate}
            onError={(msg) => notify(msg, 'error')}
          />
        ) : null;
      case 'pots':
        return activeGame ? (
          <PotManagerView
            game={activeGame}
            settings={settings}
            onNavigate={handleNavigate}
            onHandCompleted={handleHandCompleted}
            onError={(msg) => notify(msg, 'error')}
          />
        ) : null;
      case 'bank':
        return activeGame ? (
          <ChipBankView
            game={activeGame}
            settings={settings}
            onUpdateGame={handleUpdateActiveGame}
            onNavigate={handleNavigate}
            onNotify={notify}
          />
        ) : null;
      case 'history':
        return (
          <GameHistoryView
            history={history}
            selectedGameId={selectedHistoryGameId}
            onSelectGame={setSelectedHistoryGameId}
          />
        );
      case 'settings':
        return (
          <SettingsView
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onResetAllData={handleResetAllData}
          />
        );
      default:
        return null;
    }
  };

  return (
    <ChipDragProvider appearance={settings.chipAppearance}>
      <AppShell
        activeSection={activeSection}
        onNavigate={handleNavigate}
        activeGame={activeGame}
      >
        {settings.animationsEnabled ? (
          <AnimatePresence mode="wait">
            <motion.div
              key={activeSection}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {renderSection()}
            </motion.div>
          </AnimatePresence>
        ) : (
          renderSection()
        )}

        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
        <OfflineIndicator />
      </AppShell>
    </ChipDragProvider>
  );
}
