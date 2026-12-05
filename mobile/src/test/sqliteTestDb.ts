import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from '@/core/database/schema';
import { seedDefaultCategories } from '@/core/database/seed';

export type TestDb = ReturnType<typeof drizzle<typeof schema>>;

export async function createTestDb(): Promise<{ db: TestDb; sqlite: Database.Database }> {
  const sqlite = new Database(':memory:');
  const drizzleDir = path.resolve(__dirname, '../../drizzle');
  const journalPath = path.join(drizzleDir, 'meta/_journal.json');
  const journal = JSON.parse(fs.readFileSync(journalPath, 'utf8')) as {
    entries: { tag: string }[];
  };

  for (const entry of journal.entries) {
    const sqlPath = path.join(drizzleDir, `${entry.tag}.sql`);
    const rawSql = fs.readFileSync(sqlPath, 'utf8');
    const statements = rawSql
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of statements) {
      sqlite.exec(stmt);
    }
  }

  const db = drizzle(sqlite, { schema });
  let spSeq = 0;
  // Drizzle's better-sqlite3 transaction() rejects async callbacks; shim async BEGIN/COMMIT/SAVEPOINT
  // so repository code written for expo-sqlite async transactions runs identically in Jest.
  (db as unknown as { transaction: (fn: (trx: TestDb) => Promise<unknown>) => Promise<unknown> }).transaction =
    async (fn) => {
      if (sqlite.inTransaction) {
        const sp = `sp_${++spSeq}`;
        sqlite.exec(`SAVEPOINT ${sp}`);
        try {
          const res = await fn(db);
          sqlite.exec(`RELEASE SAVEPOINT ${sp}`);
          return res;
        } catch (err) {
          sqlite.exec(`ROLLBACK TO SAVEPOINT ${sp}`);
          throw err;
        }
      }
      sqlite.exec('BEGIN');
      try {
        const res = await fn(db);
        sqlite.exec('COMMIT');
        return res;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    };

  await seedDefaultCategories(db as never);
  return { db, sqlite };
}
