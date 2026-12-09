import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChipBankView } from './components/bank/ChipBankView';
import { ChipDragProvider } from './components/chips/ChipDragProvider';
import { AutoClosedSessionNotice, DashboardView } from './components/dashboard/DashboardView';
import { GameHistoryView } from './components/history/GameHistoryView';
import { AppShell } from './components/layout/AppShell';
import { OnlineLobbyView } from './components/online/OnlineLobbyView';
import { OnlineTableView } from './components/online/OnlineTableView';
import { PlayersView } from './components/players/PlayersView';
import { PotManagerView } from './components/pots/PotManagerView';
import { SettingsView } from './components/settings/SettingsView';
import { StartGameWizard } from './components/setup/StartGameWizard';
import { PokerTableView } from './components/table/PokerTableView';
import { ConfirmDialog, ToastContainer, ToastItem, ToastPayload, ToastType } from './components/ui/ConfirmDialog';
import { CelestialBackdrop } from './components/ui/CelestialBackdrop';
import { OfflineIndicator } from './components/ui/PWAInstallButton';
import { useViewportOrientation } from './hooks/useViewportOrientation';
import { MobileAppShell } from './components/mobile/MobileAppShell';
import { MobileDashboardView } from './components/mobile/MobileDashboardView';
import { MobilePlayersView } from './components/mobile/MobilePlayersView';
import { MobileGameHistoryView } from './components/mobile/MobileGameHistoryView';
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
import {
  listOnlineCompletedGames,
  listOnlineCredentials,
  removeOnlineCredential,
  saveOnlineCompletedGame,
  saveOnlineCredential,
} from './db/onlineIdentityDb';
import {
  closeGameSession,
  evaluateInactivityStatus,
  getSessionActivityAnchor,
  hasUnfinishedActiveHand,
  touchGameActivity,
} from './engine/sessionEngine';
import {
  apiCreateOnlineRoom,
  apiJoinOnlineRoom,
  apiJoinOnlineRoomByCode,
  apiLookupOnlineHistory,
  apiReconnectOnlineRoom,
  clearInviteUrlFromAddressBar,
  extractInviteFromLocation,
  OnlineActionPayload,
  OnlineRoomSocket,
  SocketConnectionStatus,
} from './services/onlineClient';
import {
  ActiveGame,
  AppSection,
  AppSettings,
  ChipFlightBroadcast,
  CompletedGameSummary,
  DEFAULT_SETTINGS,
  HandRecord,
  OnlineCreateRoomPayload,
  OnlinePlayerCredentials,
  OnlineRoomPublicView,
  PlayerProfile,
  PokerVaultBackup,
  SessionClosureReason,
} from './types/poker';
import { formatChips, generateId } from './utils/format';
import { soundEngine, SoundType } from './utils/sound';

const INTERACTION_TOUCH_THROTTLE_MS = 15_000;
const MAX_VISIBLE_TOASTS = 3;
const TOAST_DEDUPE_WINDOW_MS = 2_400;

interface ToastQueueState {
  visible: ToastItem[];
  queued: ToastItem[];
}

export default function App() {
  const viewport = useViewportOrientation();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<AppSection>('dashboard');

  const [players, setPlayers] = useState<PlayerProfile[]>([]);
  const [activeGame, setActiveGame] = useState<ActiveGame | null>(null);
  const [history, setHistory] = useState<CompletedGameSummary[]>([]);
  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const cached = localStorage.getItem('chipora_theme');
      if (cached === 'dark' || cached === 'light' || cached === 'celestial') {
        return { ...DEFAULT_SETTINGS, theme: cached };
      }
    } catch {
      // Ignore storage access issues
    }
    return DEFAULT_SETTINGS;
  });
  const [selectedHistoryGameId, setSelectedHistoryGameId] = useState<string | null>(null);
  const [toastState, setToastState] = useState<ToastQueueState>({ visible: [], queued: [] });

  const [endSessionConfirmOpen, setEndSessionConfirmOpen] = useState(false);
  const [autoClosedNotice, setAutoClosedNotice] = useState<AutoClosedSessionNotice | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  // Phase 2: Remote Online Multiplayer state (completely isolated from Local Table)
  const [onlineCredentials, setOnlineCredentials] = useState<OnlinePlayerCredentials | null>(null);
  const [onlineRoom, setOnlineRoom] = useState<OnlineRoomPublicView | null>(null);
  const [socketStatus, setSocketStatus] = useState<SocketConnectionStatus>('disconnected');
  const [savedOnlineCreds, setSavedOnlineCreds] = useState<OnlinePlayerCredentials[]>([]);
  const [onlineHistory, setOnlineHistory] = useState<CompletedGameSummary[]>([]);
  const [pendingInvite, setPendingInvite] = useState<{ roomId: string; inviteToken: string } | null>(null);
  const [incomingFlights, setIncomingFlights] = useState<ChipFlightBroadcast[]>([]);
  const [onlineInactivityWarning, setOnlineInactivityWarning] = useState<{
    roomId: string;
    remainingMs: number;
    hasActiveHand: boolean;
    activePotTotal: number;
  } | null>(null);
  const [endOnlineRoomConfirmOpen, setEndOnlineRoomConfirmOpen] = useState(false);
  const [quickJoinCode, setQuickJoinCode] = useState<string | null>(null);

  const playersRef = useRef<PlayerProfile[]>(players);
  playersRef.current = players;

  const activeGameRef = useRef<ActiveGame | null>(activeGame);
  activeGameRef.current = activeGame;

  const activeSectionRef = useRef<AppSection>(activeSection);
  activeSectionRef.current = activeSection;

  const onlineCredentialsRef = useRef<OnlinePlayerCredentials | null>(onlineCredentials);
  onlineCredentialsRef.current = onlineCredentials;

  const onlineSocketRef = useRef<OnlineRoomSocket | null>(null);
  const closingSessionIdsRef = useRef<Set<string>>(new Set());
  const recentToastKeysRef = useRef<Map<string, number>>(new Map());
  const lastOnlineActionSoundRef = useRef<string | null>(null);
  const prevOnlineCompletedHandsRef = useRef<number>(0);
  const prevThemeRef = useRef<AppSettings['theme'] | null>(null);

  const notify = useCallback(
    (input: string | ToastPayload, fallbackType: ToastType = 'info') => {
      const payload: ToastPayload =
        typeof input === 'string'
          ? { title: input, type: fallbackType }
          : input;

      const resolvedType: ToastType = payload.type ?? fallbackType;
      const dedupeKey =
        payload.dedupeKey ??
        `${resolvedType}:${payload.title}:${payload.description ?? ''}`;
      const now = Date.now();

      const lastSeen = recentToastKeysRef.current.get(dedupeKey);
      if (lastSeen && now - lastSeen < TOAST_DEDUPE_WINDOW_MS) {
        return;
      }
      recentToastKeysRef.current.set(dedupeKey, now);

      // Prune stale dedupe keys
      if (recentToastKeysRef.current.size > 40) {
        for (const [k, ts] of recentToastKeysRef.current.entries()) {
          if (now - ts > TOAST_DEDUPE_WINDOW_MS * 2) {
            recentToastKeysRef.current.delete(k);
          }
        }
      }

      const durationMs = payload.persistent
        ? null
        : payload.durationMs !== undefined
        ? payload.durationMs
        : resolvedType === 'error'
        ? 5500
        : resolvedType === 'warning'
        ? 5200
        : 4200;

      const item: ToastItem = {
        id: generateId('toast'),
        title: payload.title,
        description: payload.description,
        type: resolvedType,
        createdAt: now,
        durationMs,
        dedupeKey,
        persistent: payload.persistent,
      };

      if (resolvedType === 'error') {
        soundEngine.play('error');
      }

      setToastState((prev) => {
        const exists =
          prev.visible.some((t) => t.dedupeKey === dedupeKey) ||
          prev.queued.some((t) => t.dedupeKey === dedupeKey);
        if (exists) return prev;

        if (prev.visible.length < MAX_VISIBLE_TOASTS) {
          return { ...prev, visible: [...prev.visible, item] };
        }
        return { ...prev, queued: [...prev.queued, item] };
      });
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToastState((prev) => {
      const nextVisible = prev.visible.filter((t) => t.id !== id);
      if (nextVisible.length < MAX_VISIBLE_TOASTS && prev.queued.length > 0) {
        const [promoted, ...restQueued] = prev.queued;
        return {
          visible: [...nextVisible, promoted],
          queued: restQueued,
        };
      }
      return { ...prev, visible: nextVisible };
    });
  }, []);

  // Sync theme, persistent first-paint cache, smooth transition, and audio preference
  useEffect(() => {
    const root = document.documentElement;
    const themeChanged = prevThemeRef.current !== null && prevThemeRef.current !== settings.theme;
    prevThemeRef.current = settings.theme;

    let transitionTimer: number | undefined;
    if (themeChanged && settings.animationsEnabled) {
      root.classList.add('theme-transitioning');
      transitionTimer = window.setTimeout(() => {
        root.classList.remove('theme-transitioning');
      }, 380);
    }

    if (settings.theme === 'celestial') {
      root.classList.add('dark', 'theme-celestial');
    } else if (settings.theme === 'dark') {
      root.classList.add('dark');
      root.classList.remove('theme-celestial');
    } else {
      root.classList.remove('dark', 'theme-celestial');
    }

    try {
      localStorage.setItem('chipora_theme', settings.theme);
    } catch {
      // Ignore storage write errors
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        settings.theme === 'celestial'
          ? '#040509'
          : settings.theme === 'dark'
          ? '#0B0D0E'
          : '#F3F0E8'
      );
    }

    soundEngine.setEnabled(settings.soundEnabled);

    return () => {
      if (transitionTimer !== undefined) {
        window.clearTimeout(transitionTimer);
      }
    };
  }, [settings.theme, settings.soundEnabled, settings.animationsEnabled]);

  const executeCloseSession = useCallback(
    async (targetGame: ActiveGame, reason: SessionClosureReason) => {
      if (closingSessionIdsRef.current.has(targetGame.id)) {
        return;
      }
      closingSessionIdsRef.current.add(targetGame.id);

      try {
        const result = closeGameSession(targetGame, playersRef.current, reason, Date.now());

        setPlayers(result.updatedPlayers);
        setHistory((prev) =>
          prev.some((h) => h.id === result.summary.id) ? prev : [result.summary, ...prev]
        );
        setActiveGame(null);
        setEndSessionConfirmOpen(false);
        setSelectedHistoryGameId(null);
        setActiveSection('dashboard');

        if (reason === 'inactivity-2h') {
          setAutoClosedNotice({
            gameId: result.summary.id,
            endedAt: result.summary.endedAt,
            handsPlayed: result.summary.handsPlayed,
            unfinishedHandRefunded: result.unfinishedHandRefunded,
            refundedTotal: result.refundedTotal,
          });
        } else {
          setAutoClosedNotice(null);
        }

        await saveCompletedGame(result.summary);
        await saveAllPlayers(result.updatedPlayers);
        await saveActiveGame(null);

        if (reason === 'inactivity-2h') {
          notify({
            type: 'info',
            title: 'Session automatically closed',
            description:
              'Your session was closed after 2 hours of inactivity. Your game history and chip records have been saved.',
            dedupeKey: `auto-closed:${result.summary.id}`,
          });
        } else {
          soundEngine.play('win');
          notify({
            type: 'success',
            title: 'Session completed',
            description:
              'Your poker session has ended successfully. Final results are available in Game History.',
            dedupeKey: `manual-closed:${result.summary.id}`,
          });
        }

        if (result.unfinishedHandRefunded) {
          notify({
            type: 'info',
            title: 'Hand marked as abandoned',
            description: `Unfinished hand chips (${formatChips(
              result.refundedTotal
            )}) were returned to contributors without declaring a winner.`,
            dedupeKey: `hand-abandoned:${result.summary.id}`,
          });
        }
      } catch (err) {
        closingSessionIdsRef.current.delete(targetGame.id);
        notify({
          type: 'error',
          title: 'Session closure failed',
          description:
            err instanceof Error
              ? err.message
              : 'Unable to save final session records to IndexedDB.',
        });
      }
    },
    [notify]
  );

  const connectToOnlineRoom = useCallback(
    (cred: OnlinePlayerCredentials, initialRoom?: OnlineRoomPublicView) => {
      setOnlineCredentials(cred);
      try {
        window.sessionStorage.setItem('chipora_active_online_room', cred.roomId);
      } catch {
        // ignore storage restrictions
      }
      if (initialRoom) {
        setOnlineRoom(initialRoom);
        if (initialRoom.status === 'playing' || initialRoom.status === 'paused') {
          setActiveSection('online-table');
        } else {
          setActiveSection('online-lobby');
        }
      }
      if (!onlineSocketRef.current) {
        onlineSocketRef.current = new OnlineRoomSocket({
          onStatusChange: (status) => {
            setSocketStatus(status);
          },
          onAuthOk: (room) => {
            setOnlineRoom(room);
            setOnlineInactivityWarning(null);
            const actions = room.game?.handActions ?? [];
            lastOnlineActionSoundRef.current =
              actions.length > 0 ? actions[actions.length - 1].id : null;
            prevOnlineCompletedHandsRef.current = room.game?.completedHands.length ?? 0;
            if (room.status === 'playing' || room.status === 'paused') {
              setActiveSection('online-table');
            } else if (room.status === 'lobby') {
              setActiveSection('online-lobby');
            }
          },
          onRoomState: (room, flights, toast) => {
            setOnlineRoom(room);
            if (onlineCredentialsRef.current) {
              const nowHost = room.hostPlayerId === onlineCredentialsRef.current.playerId;
              if (nowHost !== onlineCredentialsRef.current.isHost) {
                const updatedCred = { ...onlineCredentialsRef.current, isHost: nowHost };
                setOnlineCredentials(updatedCred);
                void saveOnlineCredential(updatedCred).catch(() => {});
                setSavedOnlineCreds((prev) =>
                  prev.map((c) => (c.roomId === updatedCred.roomId ? updatedCred : c))
                );
              }
            }
            const nextCompletedCount = room.game?.completedHands.length ?? 0;
            const wonHand = nextCompletedCount > prevOnlineCompletedHandsRef.current;
            prevOnlineCompletedHandsRef.current = nextCompletedCount;

            const actions = room.game?.handActions ?? [];
            const latestAction = actions.length > 0 ? actions[actions.length - 1] : null;
            const isNewAction =
              Boolean(latestAction) && latestAction?.id !== lastOnlineActionSoundRef.current;
            if (latestAction) {
              lastOnlineActionSoundRef.current = latestAction.id;
            }

            if (wonHand) {
              soundEngine.play('win');
            } else if (isNewAction && latestAction) {
              const actLower = latestAction.action.toLowerCase();
              if (actLower.includes('all-in')) {
                soundEngine.play('all-in');
              } else if (actLower.includes('raise') || actLower === 'bet') {
                soundEngine.play('raise');
              } else if (actLower === 'check') {
                soundEngine.play('check');
              } else if (actLower === 'fold') {
                soundEngine.play('fold');
              } else if (flights && flights.length > 0) {
                const totalFlightDenoms = flights.reduce(
                  (sum, fl) => sum + (fl.denominationIds?.length ?? 1),
                  0
                );
                soundEngine.play(totalFlightDenoms > 1 || flights.length > 1 ? 'chip-stack' : 'chip');
              } else {
                soundEngine.play('chip');
              }
            } else if (flights && flights.length > 0) {
              const totalFlightDenoms = flights.reduce(
                (sum, fl) => sum + (fl.denominationIds?.length ?? 1),
                0
              );
              soundEngine.play(totalFlightDenoms > 1 || flights.length > 1 ? 'chip-stack' : 'chip');
            }

            if (flights && flights.length > 0) {
              setIncomingFlights(flights);
            }
            if (
              (room.status === 'playing' || room.status === 'paused') &&
              activeSectionRef.current === 'online-lobby'
            ) {
              setActiveSection('online-table');
            }
            if (room.lastActivityAt && Date.now() - room.lastActivityAt < 115 * 60 * 1000) {
              setOnlineInactivityWarning(null);
            }
            if (toast) {
              notify({
                type: toast.level,
                title: toast.title,
                description: toast.description,
                dedupeKey: toast.dedupeKey,
              });
            }
          },
          onInactivityWarning: (data) => {
            setOnlineInactivityWarning(data);
          },
          onRoomClosed: ({ roomId, summary, closureReason, unfinishedHandRefunded, refundedTotal }) => {
            try {
              window.sessionStorage.removeItem('chipora_active_online_room');
            } catch {
              // ignore
            }
            setOnlineRoom(null);
            setOnlineCredentials(null);
            setOnlineInactivityWarning(null);
            setEndOnlineRoomConfirmOpen(false);
            setSavedOnlineCreds((prev) => prev.filter((c) => c.roomId !== roomId));
            setOnlineHistory((prev) => [
              summary,
              ...prev.filter((h) => h.id !== summary.id),
            ]);
            void saveOnlineCompletedGame(summary).catch(() => {});
            void removeOnlineCredential(roomId).catch(() => {});
            setActiveSection('dashboard');

            if (closureReason === 'inactivity-2h') {
              notify({
                type: 'info',
                title: 'Online session closed due to inactivity',
                description: 'All chip balances, hand logs, and room ledger were preserved in Game History.',
                dedupeKey: `online-closed:${summary.id}`,
              });
            } else {
              soundEngine.play('win');
            }
            if (unfinishedHandRefunded) {
              notify({
                type: 'info',
                title: 'Hand marked as abandoned',
                description: `Unfinished pot chips (${formatChips(
                  refundedTotal
                )}) were returned to contributors.`,
                dedupeKey: `online-abandoned:${summary.id}`,
              });
            }
          },
          onError: (code, message) => {
            if (code === 'ROOM_CLOSED') {
              try {
                window.sessionStorage.removeItem('chipora_active_online_room');
              } catch {
                // ignore
              }
              setOnlineRoom(null);
              setOnlineCredentials(null);
              setActiveSection('dashboard');
            }
            notify({
              type: 'error',
              title: 'Online connection notice',
              description: message,
            });
          },
        });
      }
      onlineSocketRef.current.connect(cred.roomId, cred.playerToken);
    },
    [notify]
  );

  useEffect(() => {
    return () => {
      onlineSocketRef.current?.disconnect();
    };
  }, []);

  // Initial IndexedDB hydration + startup 2-hour inactivity evaluation (never resets inactivity timer)
  useEffect(() => {
    let mounted = true;

    const initialInvite = extractInviteFromLocation();
    const inviteRoomParam = initialInvite?.roomId ?? '';
    const inviteTokenParam = initialInvite?.inviteToken ?? '';

    Promise.all([
      loadAllVaultData(),
      listOnlineCredentials().catch(() => [] as OnlinePlayerCredentials[]),
      listOnlineCompletedGames().catch(() => [] as CompletedGameSummary[]),
    ])
      .then(async ([data, savedCreds, storedOnlineHist]) => {
        if (!mounted) return;
        const startupNow = Date.now();
        setNowTick(startupNow);
        setSettings(data.settings);
        setSavedOnlineCreds(savedCreds);
        setOnlineHistory(storedOnlineHist);

        if (data.activeGame) {
          const evalStatus = evaluateInactivityStatus(data.activeGame, startupNow);
          if (evalStatus.status === 'expired' && !closingSessionIdsRef.current.has(data.activeGame.id)) {
            closingSessionIdsRef.current.add(data.activeGame.id);
            try {
              const result = closeGameSession(
                data.activeGame,
                data.players,
                'inactivity-2h',
                startupNow
              );
              await saveCompletedGame(result.summary);
              await saveAllPlayers(result.updatedPlayers);
              await saveActiveGame(null);
              if (!mounted) return;
              setPlayers(result.updatedPlayers);
              setHistory(
                data.history.some((h) => h.id === result.summary.id)
                  ? data.history
                  : [result.summary, ...data.history]
              );
              setActiveGame(null);
              setActiveSection('dashboard');
              setAutoClosedNotice({
                gameId: result.summary.id,
                endedAt: result.summary.endedAt,
                handsPlayed: result.summary.handsPlayed,
                unfinishedHandRefunded: result.unfinishedHandRefunded,
                refundedTotal: result.refundedTotal,
              });
              setLoading(false);
              notify({
                type: 'info',
                title: 'Session automatically closed',
                description:
                  'Your session was closed after 2 hours of inactivity. Your game history and chip records have been saved.',
                dedupeKey: `startup-auto-closed:${result.summary.id}`,
              });
              if (result.unfinishedHandRefunded) {
                notify({
                  type: 'info',
                  title: 'Hand marked as abandoned',
                  description: `Unfinished hand chips (${formatChips(
                    result.refundedTotal
                  )}) were safely returned to contributors.`,
                  dedupeKey: `startup-abandoned:${result.summary.id}`,
                });
              }
              return;
            } catch {
              closingSessionIdsRef.current.delete(data.activeGame.id);
            }
          }
        }

        setPlayers(data.players);
        setActiveGame(data.activeGame);
        setHistory(data.history);
        setLoading(false);

        // Background sync closed online rooms into onlineHistory
        if (savedCreds.length > 0) {
          apiLookupOnlineHistory(savedCreds)
            .then(async ({ summaries }) => {
              if (!mounted || summaries.length === 0) return;
              for (const s of summaries) {
                await saveOnlineCompletedGame(s).catch(() => {});
                if (s.roomId) {
                  await removeOnlineCredential(s.roomId).catch(() => {});
                }
              }
              const closedRoomIds = new Set(summaries.map((s) => s.roomId).filter(Boolean));
              setSavedOnlineCreds((prev) => prev.filter((c) => !closedRoomIds.has(c.roomId)));
              setOnlineHistory((prev) => {
                const map = new Map(prev.map((h) => [h.id, h]));
                for (const s of summaries) map.set(s.id, s);
                return Array.from(map.values()).sort((a, b) => b.endedAt - a.endedAt);
              });
            })
            .catch(() => {});
        }

        // Handle /j/ROOM-TOKEN or legacy ?room=...&token=... invite URL or sessionStorage active online reconnect
        if (inviteRoomParam && inviteTokenParam) {
          const existing = savedCreds.find(
            (c) => c.roomId.toUpperCase() === inviteRoomParam.toUpperCase()
          );
          if (existing) {
            try {
              const { room } = await apiReconnectOnlineRoom(existing.roomId, existing.playerToken);
              if (mounted && room.status !== 'closed') {
                connectToOnlineRoom(existing, room);
                clearInviteUrlFromAddressBar();
                return;
              }
            } catch {
              // Fall back to invite join screen
            }
          }
          if (mounted) {
            setPendingInvite({ roomId: inviteRoomParam, inviteToken: inviteTokenParam });
            setActiveSection('online-lobby');
          }
        } else {
          let activeSessionRoomId: string | null = null;
          try {
            activeSessionRoomId = window.sessionStorage.getItem('chipora_active_online_room');
          } catch {
            activeSessionRoomId = null;
          }
          if (activeSessionRoomId) {
            const cred = savedCreds.find((c) => c.roomId === activeSessionRoomId);
            if (cred) {
              try {
                const { room } = await apiReconnectOnlineRoom(cred.roomId, cred.playerToken);
                if (mounted && room.status !== 'closed') {
                  connectToOnlineRoom(cred, room);
                } else {
                  try {
                    window.sessionStorage.removeItem('chipora_active_online_room');
                  } catch {
                    // ignore
                  }
                }
              } catch {
                // ignore offline startup
              }
            }
          }
        }
      })
      .catch((err) => {
        if (!mounted) return;
        setLoadError(err instanceof Error ? err.message : 'Unable to open local IndexedDB vault.');
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [notify, connectToOnlineRoom]);

  const inactivityEval = useMemo(
    () => (activeGame ? evaluateInactivityStatus(activeGame, nowTick) : null),
    [activeGame, nowTick]
  );

  const handInspection = useMemo(
    () => (activeGame ? hasUnfinishedActiveHand(activeGame) : null),
    [activeGame]
  );

  // Continuous 1-second check + visibility/focus wake-up check when browser returns from background
  useEffect(() => {
    if (!activeGame) return;

    const refreshClock = () => {
      setNowTick(Date.now());
    };

    refreshClock();
    const intervalId = window.setInterval(refreshClock, 1000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshClock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', refreshClock);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', refreshClock);
    };
  }, [activeGame?.id]);

  // Automatic 2-hour expiration trigger while active session is open or returning from background
  useEffect(() => {
    if (!activeGame || !inactivityEval) return;
    if (inactivityEval.status === 'expired') {
      void executeCloseSession(activeGame, 'inactivity-2h');
    }
  }, [activeGame, inactivityEval, executeCloseSession]);

  // Record meaningful UI interactions while active (never reset from toast UI or once 1h55m warning appears)
  useEffect(() => {
    if (!activeGame) return;

    const handleUserInteraction = (e: Event) => {
      const target = e.target as Element | null;
      if (target?.closest('[data-toast-ui="true"]')) return;

      const current = activeGameRef.current;
      if (!current) return;
      const now = Date.now();
      const statusNow = evaluateInactivityStatus(current, now);
      if (statusNow.status !== 'active') return;
      if (now - getSessionActivityAnchor(current) < INTERACTION_TOUCH_THROTTLE_MS) return;

      const touched = touchGameActivity(current, now);
      setActiveGame(touched);
      setNowTick(now);
      saveActiveGame(touched).catch(() => {});
    };

    window.addEventListener('pointerdown', handleUserInteraction, { passive: true });
    window.addEventListener('keydown', handleUserInteraction, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', handleUserInteraction);
      window.removeEventListener('keydown', handleUserInteraction);
    };
  }, [activeGame?.id]);

  const handleContinueSession = useCallback(() => {
    const current = activeGameRef.current;
    if (!current) return;
    const now = Date.now();
    const evalNow = evaluateInactivityStatus(current, now);
    if (evalNow.status === 'expired') {
      void executeCloseSession(current, 'inactivity-2h');
      return;
    }
    const touched = touchGameActivity(current, now);
    setActiveGame(touched);
    setNowTick(now);
    saveActiveGame(touched).catch(() =>
      notify({
        type: 'error',
        title: 'Failed to save session',
        description: 'Could not save refreshed session activity to IndexedDB.',
      })
    );
    soundEngine.play('click');
    notify({
      type: 'success',
      title: 'Session resumed',
      description: 'Inactivity timer reset for another 2 hours.',
      dedupeKey: 'session-resumed',
    });
  }, [executeCloseSession, notify]);

  const requestEndSession = useCallback(() => {
    const current = activeGameRef.current;
    if (!current) return;
    const activeCheck = hasUnfinishedActiveHand(current);
    if (activeCheck.isActive) {
      notify({
        type: 'warning',
        title: 'Unfinished hand warning',
        description: `Hand #${activeCheck.handNumber} is in progress. Ending now will return pot chips without choosing a winner.`,
        dedupeKey: `unfinished-warning:${activeCheck.handNumber}`,
      });
    }
    setEndSessionConfirmOpen(true);
  }, [notify]);

  const handleNavigate = (section: AppSection) => {
    if ((section === 'table' || section === 'bank' || section === 'pots') && !activeGame) {
      setActiveSection('dashboard');
      return;
    }
    if (section === 'start-game' && activeGame) {
      setActiveSection('table');
      return;
    }
    if (section === 'online-table' && (!onlineRoom || !onlineCredentials)) {
      setActiveSection('online-lobby');
      return;
    }
    if (activeGame && evaluateInactivityStatus(activeGame, Date.now()).status === 'active') {
      const now = Date.now();
      if (now - getSessionActivityAnchor(activeGame) >= INTERACTION_TOUCH_THROTTLE_MS) {
        const touched = touchGameActivity(activeGame, now);
        setActiveGame(touched);
        setNowTick(now);
        saveActiveGame(touched).catch(() => {});
      }
    }
    setActiveSection(section);
  };

  // Online Room lifecycle handlers
  const handleCreateOnlineRoom = async (payload: OnlineCreateRoomPayload) => {
    const { room, credentials } = await apiCreateOnlineRoom(payload);
    await saveOnlineCredential(credentials);
    setSavedOnlineCreds((prev) => [
      credentials,
      ...prev.filter((c) => c.roomId !== credentials.roomId),
    ]);
    setPendingInvite(null);
    connectToOnlineRoom(credentials, room);
  };

  const handleJoinOnlineRoom = async (params: {
    roomId: string;
    inviteToken: string;
    playerName: string;
    avatarColor: string;
    clientAttemptId?: string;
  }) => {
    const { room, credentials } = await apiJoinOnlineRoom(params.roomId, {
      inviteToken: params.inviteToken,
      playerName: params.playerName,
      avatarColor: params.avatarColor,
      existingPlayerTokens: savedOnlineCreds.map((c) => c.playerToken),
      clientAttemptId: params.clientAttemptId,
    });
    await saveOnlineCredential(credentials);
    setSavedOnlineCreds((prev) => [
      credentials,
      ...prev.filter((c) => c.roomId !== credentials.roomId),
    ]);
    setPendingInvite(null);
    clearInviteUrlFromAddressBar();
    connectToOnlineRoom(credentials, room);
    notify({
      type: 'success',
      title: 'Joined online table',
      description: `Seated at "${room.roomName}" as ${credentials.playerName}.`,
    });
  };

  const handleJoinOnlineRoomByCode = async (params: {
    roomCode: string;
    playerName: string;
    avatarColor: string;
    clientAttemptId?: string;
  }) => {
    const { room, credentials } = await apiJoinOnlineRoomByCode({
      roomCode: params.roomCode,
      playerName: params.playerName,
      avatarColor: params.avatarColor,
      existingPlayerTokens: savedOnlineCreds.map((c) => c.playerToken),
      clientAttemptId: params.clientAttemptId,
    });
    await saveOnlineCredential(credentials);
    setSavedOnlineCreds((prev) => [
      credentials,
      ...prev.filter((c) => c.roomId !== credentials.roomId),
    ]);
    setPendingInvite(null);
    clearInviteUrlFromAddressBar();
    connectToOnlineRoom(credentials, room);
    notify({
      type: 'success',
      title: 'Joined online table',
      description: `Seated at "${room.roomName}" as ${credentials.playerName}.`,
    });
  };

  const handleReconnectSavedOnline = async (cred: OnlinePlayerCredentials) => {
    try {
      const { room } = await apiReconnectOnlineRoom(cred.roomId, cred.playerToken);
      if (room.status === 'closed') {
        const { summaries } = await apiLookupOnlineHistory([cred]);
        if (summaries.length > 0) {
          for (const s of summaries) {
            await saveOnlineCompletedGame(s).catch(() => {});
          }
          setOnlineHistory((prev) => {
            const map = new Map(prev.map((h) => [h.id, h]));
            for (const s of summaries) map.set(s.id, s);
            return Array.from(map.values()).sort((a, b) => b.endedAt - a.endedAt);
          });
        }
        await removeOnlineCredential(cred.roomId);
        setSavedOnlineCreds((prev) => prev.filter((c) => c.roomId !== cred.roomId));
        notify({
          type: 'info',
          title: 'Session already completed',
          description: 'That online table has ended. View the saved summary in Game History.',
        });
        return;
      }
      setPendingInvite(null);
      clearInviteUrlFromAddressBar();
      connectToOnlineRoom(cred, room);
    } catch (err) {
      notify({
        type: 'error',
        title: 'Reconnection failed',
        description: err instanceof Error ? err.message : 'Unable to reconnect to online room.',
      });
    }
  };

  const handleRemoveSavedOnline = async (roomId: string) => {
    await removeOnlineCredential(roomId).catch(() => {});
    setSavedOnlineCreds((prev) => prev.filter((c) => c.roomId !== roomId));
    soundEngine.play('click');
  };

  const handleSendOnlineAction = useCallback(async (payload: OnlineActionPayload) => {
    if (!onlineSocketRef.current) {
      throw new Error('Not connected to online table.');
    }
    await onlineSocketRef.current.sendAction(payload);
  }, []);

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
      notify({
        type: 'error',
        title: 'Failed to save session',
        description: 'Could not persist new player profile to IndexedDB.',
      })
    );
    soundEngine.play('click');
    notify({
      type: 'success',
      title: 'Player saved',
      description: `${profile.name} added to your CHIPORA roster.`,
    });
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
          notify({
            type: 'error',
            title: 'Failed to save session',
            description: 'Unable to update player profile in IndexedDB.',
          })
        );
      }
      return updatedList;
    });
    if (activeGame) {
      const now = Date.now();
      const updatedGame: ActiveGame = touchGameActivity(
        {
          ...activeGame,
          players: activeGame.players.map((tp) =>
            tp.profileId === id ? { ...tp, name: name.trim(), avatarColor: color } : tp
          ),
        },
        now
      );
      setActiveGame(updatedGame);
      setNowTick(now);
      saveActiveGame(updatedGame).catch(() => {});
    }
    notify({
      type: 'success',
      title: 'Session saved',
      description: 'Player profile changes updated.',
    });
  };

  const handleDeletePlayer = (id: string) => {
    setPlayers((prev) => prev.filter((p) => p.id !== id));
    deletePlayerProfile(id).catch(() =>
      notify({
        type: 'error',
        title: 'Failed to save session',
        description: 'Could not remove player from IndexedDB.',
      })
    );
    notify({
      type: 'info',
      title: 'Player removed',
      description: 'Saved player deleted from roster.',
    });
  };

  // Start / Update / End Game
  const handleStartGame = (newGame: ActiveGame) => {
    const now = Date.now();
    const withActivity = touchGameActivity(newGame, now);
    setAutoClosedNotice(null);
    setActiveGame(withActivity);
    setNowTick(now);
    saveActiveGame(withActivity).catch(() =>
      notify({
        type: 'error',
        title: 'Failed to save session',
        description: 'Could not persist new session to IndexedDB.',
      })
    );
    soundEngine.play('chip');
    setActiveSection('table');
    notify({
      type: 'success',
      title: 'Session started successfully',
      description: `Seated ${withActivity.players.length} players with ${formatChips(
        withActivity.bettingConfig.smallBlind
      )}/${formatChips(withActivity.bettingConfig.bigBlind)} blinds.`,
    });
  };

  const handleUpdateActiveGame = (
    updated: ActiveGame,
    sound?: SoundType
  ) => {
    const now = Date.now();
    const withActivity = touchGameActivity(updated, now);
    setActiveGame(withActivity);
    setNowTick(now);
    saveActiveGame(withActivity).catch(() =>
      notify({
        type: 'error',
        title: 'Failed to save session',
        description: 'Latest table state could not be saved to IndexedDB.',
      })
    );
    if (sound) soundEngine.play(sound);
  };

  const handleHandCompleted = (updatedGame: ActiveGame, handRecord: HandRecord) => {
    const now = Date.now();
    const withActivity = touchGameActivity(updatedGame, now);
    setActiveGame(withActivity);
    setNowTick(now);
    saveActiveGame(withActivity).catch(() =>
      notify({
        type: 'error',
        title: 'Failed to save session',
        description: 'Completed hand could not be persisted to IndexedDB.',
      })
    );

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
    notify({
      type: 'success',
      title: 'Chips distributed successfully',
      description: `Hand #${handRecord.handNumber} awarded ${formatChips(
        handRecord.totalPot
      )} chips.`,
      dedupeKey: `hand-payout:${handRecord.handNumber}`,
    });

    const bustedPlayers = withActivity.players.filter(
      (p) => p.balance === 0 && !p.voluntarySitOut
    );
    if (bustedPlayers.length > 0) {
      const names = bustedPlayers.map((p) => p.name).join(', ');
      notify({
        type: 'warning',
        title: 'Player needs a rebuy',
        description: `${names} ${bustedPlayers.length === 1 ? 'has' : 'have'} 0 chips remaining.`,
        dedupeKey: `rebuy-needed:${handRecord.handNumber}:${bustedPlayers
          .map((p) => p.profileId)
          .join(',')}`,
      });
    }
  };

  // Settings & Backup
  const handleUpdateSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next).catch(() =>
      notify({
        type: 'error',
        title: 'Failed to save session',
        description: 'Could not save settings to IndexedDB.',
      })
    );
  };

  const handleExportBackup = async () => {
    try {
      const backup = await exportVaultBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `chipora-backup-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify({
        type: 'success',
        title: 'Session saved',
        description: 'JSON backup exported cleanly.',
      });
    } catch (err) {
      notify({
        type: 'error',
        title: 'Failed to save session',
        description: err instanceof Error ? err.message : 'Failed exporting JSON backup.',
      });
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
      setAutoClosedNotice(null);
      setNowTick(Date.now());
      setActiveSection(validated.activeGame ? 'table' : 'dashboard');
      notify({
        type: 'success',
        title: 'Session saved',
        description: 'Backup restored into IndexedDB successfully.',
      });
      return validated;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid backup JSON file.';
      notify({
        type: 'error',
        title: 'Failed to save session',
        description: msg,
      });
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
      setAutoClosedNotice(null);
      setEndSessionConfirmOpen(false);
      setActiveSection('dashboard');
      notify({
        type: 'info',
        title: 'Local records cleared',
        description: 'All local CHIPORA data has been removed from IndexedDB.',
      });
    } catch {
      notify({
        type: 'error',
        title: 'Failed to save session',
        description: 'Could not clear IndexedDB storage.',
      });
    }
  };

  const combinedHistory = useMemo(() => {
    const map = new Map<string, CompletedGameSummary>();
    for (const item of history) map.set(item.id, item);
    for (const item of onlineHistory) map.set(item.id, item);
    return Array.from(map.values()).sort((a, b) => b.endedAt - a.endedAt);
  }, [history, onlineHistory]);

  const onlineHandInspection = useMemo(
    () => (onlineRoom?.game ? hasUnfinishedActiveHand(onlineRoom.game) : null),
    [onlineRoom?.game]
  );

  if (loading) {
    return (
      <div className="relative min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col items-center justify-center gap-2.5 p-6">
        <CelestialBackdrop
          enabled={settings.theme === 'celestial'}
          animationsEnabled={settings.animationsEnabled}
        />
        <div className="relative z-10 flex flex-col items-center gap-2.5 text-center">
          <p className="font-display text-3xl font-bold tracking-[0.22em] text-[var(--gold-accent)]">
            CHIPORA
          </p>
          <p className="text-[11px] font-semibold tracking-[0.26em] uppercase text-[var(--gold-bright)]/85">
            YOUR GAME. YOUR TABLE.
          </p>
          <p className="mt-2 text-xs text-[var(--text-secondary)]">
            Restoring your local table from IndexedDB...
          </p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="relative min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col items-center justify-center gap-4 p-6 text-center">
        <CelestialBackdrop
          enabled={settings.theme === 'celestial'}
          animationsEnabled={settings.animationsEnabled}
        />
        <div className="relative z-10 flex flex-col items-center gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold tracking-[0.2em] text-[var(--gold-accent)]">
              CHIPORA
            </h1>
            <p className="text-[10px] font-semibold tracking-[0.26em] uppercase text-[var(--gold-bright)]/80 mt-1">
              YOUR GAME. YOUR TABLE.
            </p>
          </div>
          <p className="text-sm text-red-400 max-w-md">{loadError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="luxury-gold-btn rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const endOnlineWarningBanner =
    onlineHandInspection && onlineHandInspection.isActive
      ? onlineHandInspection.activePotTotal > 0
        ? `Hand #${onlineHandInspection.handNumber} is in progress with ${formatChips(
            onlineHandInspection.activePotTotal
          )} chips in the pot. Ending now will NOT declare a winner — all pot chips will be safely returned to contributors before closing.`
        : `Hand #${onlineHandInspection.handNumber} is still active. Ending now will mark it abandoned without declaring a winner.`
      : undefined;

  const endSessionWarningBanner =
    handInspection && handInspection.isActive
      ? handInspection.activePotTotal > 0
        ? `Hand #${handInspection.handNumber} is currently in progress (${handInspection.phase}) with ${formatChips(
            handInspection.activePotTotal
          )} chips in the pot. Ending now will NOT declare a winner — all unfinished pot chips will be safely returned to their contributing players before saving.`
        : `Hand #${handInspection.handNumber} is still active (${handInspection.phase}). Ending now will close the unfinished hand safely without declaring a winner.`
      : undefined;

  const renderSection = () => {
    switch (activeSection) {
      case 'dashboard':
        if (viewport.isMobile) {
          return (
            <MobileDashboardView
              activeGame={activeGame}
              onlineRoom={onlineRoom}
              players={players}
              history={combinedHistory}
              settings={settings}
              onNavigate={handleNavigate}
              onSelectHistoryGame={(id) => {
                setSelectedHistoryGameId(id);
                setActiveSection('history');
              }}
              onRequestEndSession={activeGame ? requestEndSession : undefined}
              autoClosedNotice={autoClosedNotice}
              onDismissAutoClosedNotice={() => setAutoClosedNotice(null)}
            />
          );
        }
        return (
          <DashboardView
            activeGame={activeGame}
            onlineRoom={onlineRoom}
            players={players}
            history={combinedHistory}
            settings={settings}
            onNavigate={handleNavigate}
            onSelectHistoryGame={(id) => {
              setSelectedHistoryGameId(id);
              setActiveSection('history');
            }}
            onRequestEndSession={activeGame ? requestEndSession : undefined}
            autoClosedNotice={autoClosedNotice}
            onDismissAutoClosedNotice={() => setAutoClosedNotice(null)}
          />
        );
      case 'online-lobby':
        return (
          <OnlineLobbyView
            settings={settings}
            room={onlineRoom}
            credentials={onlineCredentials}
            socketStatus={socketStatus}
            savedRooms={savedOnlineCreds}
            pendingInvite={pendingInvite}
            onClearPendingInvite={() => {
              setPendingInvite(null);
              clearInviteUrlFromAddressBar();
            }}
            onCreateRoom={handleCreateOnlineRoom}
            onJoinRoom={handleJoinOnlineRoom}
            onJoinByCode={handleJoinOnlineRoomByCode}
            onReconnectSaved={handleReconnectSavedOnline}
            onRemoveSavedRoom={handleRemoveSavedOnline}
            onSendAction={handleSendOnlineAction}
            onLeaveLocalView={() => handleNavigate('dashboard')}
            onEndRoom={() => setEndOnlineRoomConfirmOpen(true)}
            onGoToTable={() => handleNavigate('online-table')}
            onBackDashboard={() => handleNavigate('dashboard')}
            onNotify={notify}
            prefilledRoomCode={quickJoinCode}
            onConsumePrefilledRoomCode={() => setQuickJoinCode(null)}
          />
        );
      case 'online-table':
        return onlineRoom && onlineCredentials ? (
          <OnlineTableView
            room={onlineRoom}
            credentials={onlineCredentials}
            settings={settings}
            socketStatus={socketStatus}
            incomingFlights={incomingFlights}
            onSendAction={handleSendOnlineAction}
            onLeaveToDashboard={() => handleNavigate('dashboard')}
            onRequestEndRoom={() => setEndOnlineRoomConfirmOpen(true)}
            onNotify={notify}
          />
        ) : null;
      case 'players':
        if (viewport.isMobile) {
          return (
            <MobilePlayersView
              players={players}
              history={history}
              activePlayerIds={activeGame ? activeGame.players.map((p) => p.profileId) : []}
              onAddPlayer={handleAddPlayer}
              onEditPlayer={handleEditPlayer}
              onDeletePlayer={handleDeletePlayer}
            />
          );
        }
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
            onEndSession={requestEndSession}
            onNavigate={handleNavigate}
            onNotify={notify}
            onError={(msg) =>
              notify({
                type: msg.toLowerCase().includes('denomination') || msg.toLowerCase().includes('make change')
                  ? 'warning'
                  : 'error',
                title:
                  msg.toLowerCase().includes('denomination') || msg.toLowerCase().includes('make change')
                    ? 'Insufficient chip denominations'
                    : msg.toLowerCase().includes('drop') || msg.toLowerCase().includes('transfer')
                    ? 'Invalid chip transfer'
                    : 'Chip transaction failed',
                description: msg,
              })
            }
          />
        ) : null;
      case 'pots':
        return activeGame ? (
          <PotManagerView
            game={activeGame}
            settings={settings}
            onNavigate={handleNavigate}
            onHandCompleted={handleHandCompleted}
            onError={(msg) =>
              notify({
                type: 'error',
                title: 'Chip transaction failed',
                description: msg,
              })
            }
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
        if (viewport.isMobile) {
          return (
            <MobileGameHistoryView
              history={combinedHistory}
              selectedGameId={selectedHistoryGameId}
              onSelectGame={setSelectedHistoryGameId}
            />
          );
        }
        return (
          <GameHistoryView
            history={combinedHistory}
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

  const inactivityWarningData =
    activeGame && inactivityEval?.status === 'warning'
      ? {
          active: true,
          remainingMs: inactivityEval.remainingMs,
          hasActiveHand: Boolean(handInspection?.isActive),
          activePotTotal: handInspection?.activePotTotal ?? 0,
          handNumber: handInspection?.handNumber ?? activeGame.handNumber,
          onContinue: handleContinueSession,
          onEndNow: () => {
            if (activeGame) {
              void executeCloseSession(activeGame, 'manual');
            }
          },
        }
      : onlineRoom && onlineInactivityWarning
      ? {
          active: true,
          remainingMs: onlineInactivityWarning.remainingMs,
          hasActiveHand: onlineInactivityWarning.hasActiveHand,
          activePotTotal: onlineInactivityWarning.activePotTotal,
          handNumber: onlineRoom.game?.handNumber ?? 1,
          onContinue: () => {
            void handleSendOnlineAction({ kind: 'keep-alive' })
              .then(() => {
                setOnlineInactivityWarning(null);
                notify({
                  type: 'success',
                  title: 'Online session resumed',
                  description: 'Room inactivity timer reset for another 2 hours.',
                });
              })
              .catch(() => {});
          },
          onEndNow: () => {
            if (onlineCredentials && onlineRoom.hostPlayerId === onlineCredentials.playerId) {
              void handleSendOnlineAction({ kind: 'host-end-session' }).catch(() => {});
            }
          },
        }
      : null;

  const appContent = (
    <>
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

      <ConfirmDialog
        open={endSessionConfirmOpen && Boolean(activeGame)}
        title="End Poker Session?"
        warningBanner={endSessionWarningBanner}
        message="Closing this session preserves all player balances, exact chip denominations, completed hands, and transaction records in Game History, then returns you to the Dashboard."
        confirmLabel={
          handInspection?.isActive && handInspection.activePotTotal > 0
            ? 'Return Pot & End Session'
            : 'End & Save Session'
        }
        cancelLabel="Keep Playing"
        destructive={Boolean(handInspection?.isActive)}
        onConfirm={() => {
          if (activeGame) {
            void executeCloseSession(activeGame, 'manual');
          }
        }}
        onCancel={() => setEndSessionConfirmOpen(false)}
      />

      <ConfirmDialog
        open={endOnlineRoomConfirmOpen && Boolean(onlineRoom)}
        title={`End Online Table — ${onlineRoom?.roomName ?? ''}?`}
        warningBanner={endOnlineWarningBanner}
        message="Ending this online room saves final balances, chip inventories, hands, and room audit history for all seated players and closes the live room."
        confirmLabel={
          onlineHandInspection?.isActive && onlineHandInspection.activePotTotal > 0
            ? 'Return Pot & End Online Room'
            : 'End Online Session'
        }
        cancelLabel="Keep Playing"
        destructive={Boolean(onlineHandInspection?.isActive)}
        onConfirm={() => {
          setEndOnlineRoomConfirmOpen(false);
          void handleSendOnlineAction({ kind: 'host-end-session' }).catch((err) =>
            notify({
              type: 'error',
              title: 'Session closure failed',
              description: err instanceof Error ? err.message : 'Unable to end online room.',
            })
          );
        }}
        onCancel={() => setEndOnlineRoomConfirmOpen(false)}
      />

      <ToastContainer
        toasts={toastState.visible}
        onDismiss={dismissToast}
        inactivityWarning={inactivityWarningData}
      />
      <OfflineIndicator />
    </>
  );

  return (
    <ChipDragProvider appearance={settings.chipAppearance}>
      <CelestialBackdrop
        enabled={settings.theme === 'celestial'}
        animationsEnabled={settings.animationsEnabled}
      />
      {viewport.isMobile ? (
        <MobileAppShell
          activeSection={activeSection}
          onNavigate={handleNavigate}
          activeGame={activeGame}
          onlineRoom={onlineRoom}
          onRequestEndSession={activeGame ? requestEndSession : undefined}
          isLandscapeShort={viewport.isLandscape && viewport.height < 500}
        >
          {appContent}
        </MobileAppShell>
      ) : (
        <AppShell
          activeSection={activeSection}
          onNavigate={handleNavigate}
          activeGame={activeGame}
          onlineRoom={onlineRoom}
          onRequestEndSession={activeGame ? requestEndSession : undefined}
        >
          {appContent}
        </AppShell>
      )}
    </ChipDragProvider>
  );
}
