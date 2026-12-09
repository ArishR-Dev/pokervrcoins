import { migrateGameToCurrentSchema } from '../engine/chipInventory';
import {
  ActiveGame,
  AppSettings,
  CompletedGameSummary,
  CURRENT_GAME_SCHEMA_VERSION,
  DEFAULT_SETTINGS,
  PlayerProfile,
  PokerVaultBackup,
} from '../types/poker';

const DB_NAME = 'poker_vault_db';
const DB_VERSION = 2;

const STORE_PLAYERS = 'players';
const STORE_ACTIVE_GAME = 'activeGame';
const STORE_HISTORY = 'history';
const STORE_SETTINGS = 'settings';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PLAYERS)) {
        db.createObjectStore(STORE_PLAYERS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_ACTIVE_GAME)) {
        db.createObjectStore(STORE_ACTIVE_GAME);
      }
      if (!db.objectStoreNames.contains(STORE_HISTORY)) {
        db.createObjectStore(STORE_HISTORY, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS);
      }

      // Lossless migration from v1 numeric balances to v2 denomination inventories
      if (event.oldVersion > 0 && event.oldVersion < 2 && request.transaction) {
        try {
          const activeStore = request.transaction.objectStore(STORE_ACTIVE_GAME);
          const getReq = activeStore.get('current');
          getReq.onsuccess = () => {
            const raw = getReq.result as ActiveGame | undefined;
            if (raw && (!raw.schemaVersion || raw.schemaVersion < CURRENT_GAME_SCHEMA_VERSION)) {
              activeStore.put(migrateGameToCurrentSchema(raw), 'current');
            }
          };
        } catch {
          // Defensive: loadAllVaultData also executes migrateGameToCurrentSchema
        }
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

function runTx<T>(
  storeNames: string[],
  mode: IDBTransactionMode,
  fn: (tx: IDBTransaction) => Promise<T> | IDBRequest<T>
): Promise<T> {
  return openDatabase().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeNames, mode);
        let resultValue: T;

        tx.oncomplete = () => {
          db.close();
          resolve(resultValue);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error ?? new Error('IndexedDB transaction failed'));
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error ?? new Error('IndexedDB transaction aborted'));
        };

        try {
          const out = fn(tx);
          if (out instanceof IDBRequest) {
            out.onsuccess = () => {
              resultValue = out.result;
            };
          } else {
            out.then((val) => {
              resultValue = val;
            }).catch((err) => {
              tx.abort();
              reject(err);
            });
          }
        } catch (err) {
          tx.abort();
          reject(err);
        }
      })
  );
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export interface LoadedVaultState {
  players: PlayerProfile[];
  activeGame: ActiveGame | null;
  history: CompletedGameSummary[];
  settings: AppSettings;
}

export async function loadAllVaultData(): Promise<LoadedVaultState> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      [STORE_PLAYERS, STORE_ACTIVE_GAME, STORE_HISTORY, STORE_SETTINGS],
      'readonly'
    );

    const playersReq = tx.objectStore(STORE_PLAYERS).getAll();
    const activeGameReq = tx.objectStore(STORE_ACTIVE_GAME).get('current');
    const historyReq = tx.objectStore(STORE_HISTORY).getAll();
    const settingsReq = tx.objectStore(STORE_SETTINGS).get('app_settings');

    tx.oncomplete = () => {
      db.close();
      const players = ((playersReq.result as PlayerProfile[]) || []).sort(
        (a, b) => a.createdAt - b.createdAt
      );
      const history = ((historyReq.result as CompletedGameSummary[]) || []).sort(
        (a, b) => b.endedAt - a.endedAt
      );
      const savedSettings = settingsReq.result as Partial<AppSettings> | undefined;
      const validTheme =
        savedSettings?.theme === 'light' ||
        savedSettings?.theme === 'dark' ||
        savedSettings?.theme === 'celestial'
          ? savedSettings.theme
          : DEFAULT_SETTINGS.theme;
      const settings: AppSettings = {
        ...DEFAULT_SETTINGS,
        ...savedSettings,
        theme: validTheme,
        defaultBettingConfig: {
          ...DEFAULT_SETTINGS.defaultBettingConfig,
          ...(savedSettings?.defaultBettingConfig || {}),
        },
        defaultDenominations:
          savedSettings?.defaultDenominations && savedSettings.defaultDenominations.length > 0
            ? savedSettings.defaultDenominations
            : DEFAULT_SETTINGS.defaultDenominations,
      };
      const rawGame = (activeGameReq.result as ActiveGame) || null;
      resolve({
        players,
        activeGame: rawGame ? migrateGameToCurrentSchema(rawGame) : null,
        history,
        settings,
      });
    };

    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed loading CHIPORA data'));
    };
  });
}

export async function savePlayerProfile(player: PlayerProfile): Promise<void> {
  await runTx([STORE_PLAYERS], 'readwrite', (tx) =>
    tx.objectStore(STORE_PLAYERS).put(player)
  );
}

export async function saveAllPlayers(players: PlayerProfile[]): Promise<void> {
  await runTx([STORE_PLAYERS], 'readwrite', async (tx) => {
    const store = tx.objectStore(STORE_PLAYERS);
    await reqToPromise(store.clear());
    for (const p of players) {
      await reqToPromise(store.put(p));
    }
  });
}

export async function deletePlayerProfile(playerId: string): Promise<void> {
  await runTx([STORE_PLAYERS], 'readwrite', (tx) =>
    tx.objectStore(STORE_PLAYERS).delete(playerId)
  );
}

export async function saveActiveGame(game: ActiveGame | null): Promise<void> {
  await runTx<void>([STORE_ACTIVE_GAME], 'readwrite', async (tx) => {
    const store = tx.objectStore(STORE_ACTIVE_GAME);
    if (game) {
      await reqToPromise(store.put(game, 'current'));
    } else {
      await reqToPromise(store.delete('current'));
    }
  });
}

export async function saveCompletedGame(summary: CompletedGameSummary): Promise<void> {
  await runTx([STORE_HISTORY], 'readwrite', (tx) =>
    tx.objectStore(STORE_HISTORY).put(summary)
  );
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await runTx([STORE_SETTINGS], 'readwrite', (tx) =>
    tx.objectStore(STORE_SETTINGS).put(settings, 'app_settings')
  );
}

export async function clearAllVaultData(): Promise<void> {
  await runTx(
    [STORE_PLAYERS, STORE_ACTIVE_GAME, STORE_HISTORY, STORE_SETTINGS],
    'readwrite',
    async (tx) => {
      await reqToPromise(tx.objectStore(STORE_PLAYERS).clear());
      await reqToPromise(tx.objectStore(STORE_ACTIVE_GAME).clear());
      await reqToPromise(tx.objectStore(STORE_HISTORY).clear());
      await reqToPromise(tx.objectStore(STORE_SETTINGS).clear());
    }
  );
}

export async function exportVaultBackup(): Promise<PokerVaultBackup> {
  const data = await loadAllVaultData();
  return {
    version: CURRENT_GAME_SCHEMA_VERSION,
    exportedAt: Date.now(),
    players: data.players,
    activeGame: data.activeGame,
    history: data.history,
    settings: data.settings,
  };
}

export function validateBackupPayload(raw: unknown): PokerVaultBackup {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid backup file: expected JSON object.');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.players) || !Array.isArray(obj.history) || !obj.settings) {
    throw new Error('Backup file is missing required CHIPORA collections.');
  }
  if (obj.activeGame !== null && obj.activeGame !== undefined) {
    const g = obj.activeGame as ActiveGame;
    if (!g.id || !Array.isArray(g.players) || g.players.length < 2) {
      throw new Error('Backup contains an invalid active game state.');
    }
    const invalidBal = g.players.some((p) => typeof p.balance !== 'number' || p.balance < 0);
    if (invalidBal) {
      throw new Error('Backup rejected: negative player balances are not permitted.');
    }
  }
  const rawSettings = obj.settings as Partial<AppSettings>;
  const importedTheme =
    rawSettings?.theme === 'light' ||
    rawSettings?.theme === 'dark' ||
    rawSettings?.theme === 'celestial'
      ? rawSettings.theme
      : DEFAULT_SETTINGS.theme;
  return {
    version: CURRENT_GAME_SCHEMA_VERSION,
    exportedAt: typeof obj.exportedAt === 'number' ? obj.exportedAt : Date.now(),
    players: obj.players as PlayerProfile[],
    activeGame: obj.activeGame ? migrateGameToCurrentSchema(obj.activeGame as ActiveGame) : null,
    history: obj.history as CompletedGameSummary[],
    settings: {
      ...DEFAULT_SETTINGS,
      ...rawSettings,
      theme: importedTheme,
    },
  };
}

export async function importVaultBackup(backup: PokerVaultBackup): Promise<void> {
  await runTx(
    [STORE_PLAYERS, STORE_ACTIVE_GAME, STORE_HISTORY, STORE_SETTINGS],
    'readwrite',
    async (tx) => {
      const pStore = tx.objectStore(STORE_PLAYERS);
      const aStore = tx.objectStore(STORE_ACTIVE_GAME);
      const hStore = tx.objectStore(STORE_HISTORY);
      const sStore = tx.objectStore(STORE_SETTINGS);

      await reqToPromise(pStore.clear());
      await reqToPromise(aStore.clear());
      await reqToPromise(hStore.clear());
      await reqToPromise(sStore.clear());

      for (const p of backup.players) {
        await reqToPromise(pStore.put(p));
      }
      if (backup.activeGame) {
        await reqToPromise(aStore.put(backup.activeGame, 'current'));
      }
      for (const h of backup.history) {
        await reqToPromise(hStore.put(h));
      }
      await reqToPromise(sStore.put(backup.settings, 'app_settings'));
    }
  );
}
