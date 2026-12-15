import { Platform } from 'react-native';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import * as SQLite from 'expo-sqlite';
import migrations from '../../../drizzle/migrations';
import * as schema from './schema';
import { seedDefaultCategories } from './seed';

export const DATABASE_FILENAME = 'billtracker_rn.sqlite';

const IS_WEB = Platform.OS === 'web';

export type AppDb = ReturnType<typeof drizzle<typeof schema>>;

let dbInstance: AppDb | null = null;
let initPromise: Promise<AppDb> | null = null;

/**
 * On web, `openDatabaseSync` throws until the SQLite WASM worker has finished
 * loading (see expo-sqlite/web/WorkerChannel). The worker is started in the
 * background when the module is imported, so retry briefly until it is ready.
 * Native platforms open synchronously as before.
 */
// Thời gian chờ tối đa trên Web (~15 giây = 300 * 50ms) để SQLite WASM worker tải xong
async function openExpoDatabase(): Promise<ReturnType<typeof SQLite.openDatabaseSync>> {
  const openOptions = { enableChangeListener: false } as const;

  if (!IS_WEB) {
    return SQLite.openDatabaseSync(DATABASE_FILENAME, openOptions);
  }

  const maxAttempts = 300; // ~15s at 50ms intervals
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return SQLite.openDatabaseSync(DATABASE_FILENAME, openOptions);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const workerLoading = message.includes('worker has not finished loading');
      if (!workerLoading || attempt === maxAttempts - 1) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }

  throw new Error('SQLite web worker failed to load');
}

// Kết nối cơ sở dữ liệu SQLite cục bộ, chạy migration Drizzle và nạp danh mục mặc định
export async function getDatabase(): Promise<AppDb> {
  if (dbInstance) {
    return dbInstance;
  }
  if (!initPromise) {
    initPromise = (async () => {
      const expoDb = await openExpoDatabase();
      // WAL is not supported by the SQLite web (WASM) VFS; use the default journal there.
      const pragmas = IS_WEB
        ? 'PRAGMA foreign_keys = OFF;'
        : 'PRAGMA foreign_keys = OFF; PRAGMA journal_mode = WAL;';
      expoDb.execSync(pragmas);
      const db = drizzle(expoDb, { schema });
      await migrate(db, migrations);
      await seedDefaultCategories(db);
      dbInstance = db;
      return db;
    })().catch((error) => {
      // Allow a later call to retry instead of caching a rejected promise.
      initPromise = null;
      throw error;
    });
  }
  return initPromise;
}

export function resetDatabaseSingletonForTests(): void {
  dbInstance = null;
  initPromise = null;
}
