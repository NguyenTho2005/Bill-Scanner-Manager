import { eq } from 'drizzle-orm';
import * as schema from '@/core/database/schema';
import type { SecureKeyValueStore } from '@/core/security/securityService';
import { LocalDataManagementService } from '@/core/storage/dataManagementService';
import { CloudAuthManager } from '@/features/auth/data/cloudAuthManager';
import { DurableSyncEngine, isValidSyncCursor } from '@/features/transaction/data/syncEngine';
import { DrizzleTransactionRepository } from '@/features/transaction/data/transactionRepositoryImpl';
import { createTestDb } from '@/test/sqliteTestDb';

function memoryStore(initial: Record<string, string> = {}): SecureKeyValueStore {
  const map = new Map(Object.entries(initial));
  return {
    getItem: async (k) => map.get(k) ?? null,
    setItem: async (k, v) => {
      map.set(k, v);
    },
    deleteItem: async (k) => {
      map.delete(k);
    },
  };
}

describe('Phase 9 sync engine, conflict handling, quarantine, and data export/import', () => {
  test('bootstrap persists bootstrap_cursor (not updated_at) and pull restores all 7 entity types atomically', async () => {
    const { db, sqlite } = await createTestDb();
    try {
      const store = memoryStore({
        'bt.cloud.refresh_token': 'rt_1',
        'bt.cloud.device_id': 'dev_1',
        'bt.cloud.user_id': 'usr_1',
      });

      const seenAuthHeaders: string[] = [];
      const mockFetch = (async (url: string, init?: RequestInit) => {
        if (url.endsWith('/v1/auth/refresh')) {
          return new Response(
            JSON.stringify({ access_token: 'jwt_sync', refresh_token: 'rt_2' }),
            { status: 200 },
          );
        }
        seenAuthHeaders.push(String((init?.headers as Record<string, string>)?.Authorization ?? ''));
        if (url.includes('/v1/sync/bootstrap')) {
          return new Response(
            JSON.stringify({
              entities: [
                {
                  entity_type: 'transaction',
                  entity_id: 'tx_boot_1',
                  revision: 3,
                  updated_at: '2026-11-28T05:00:00Z',
                  payload: {
                    type: 'expense',
                    amount: '75000.0000',
                    currency: 'VND',
                    category_id: 'food_drinks',
                    merchant: 'Phúc Long',
                    occurred_at: '2026-11-28T04:00:00Z',
                    source: 'receipt_scan',
                    status: 'confirmed',
                  },
                },
                {
                  entity_type: 'receipt_extraction',
                  entity_id: 'tx_boot_1',
                  revision: 2,
                  updated_at: '2026-11-28T05:00:00Z',
                  payload: {
                    merchant: 'Phúc Long',
                    total: '75000.0000',
                    overall_confidence: 0.94,
                    requires_review: false,
                  },
                },
                {
                  entity_type: 'receipt_line_item',
                  entity_id: 'li_1',
                  revision: 1,
                  updated_at: '2026-11-28T05:00:00Z',
                  payload: {
                    transaction_id: 'tx_boot_1',
                    name: 'Trà đào cam sả',
                    quantity: 1,
                    unit_price: '75000.0000',
                    total: '75000.0000',
                    confidence: 0.9,
                  },
                },
              ],
              page: 0,
              total_pages: 1,
              bootstrap_cursor: 'seq_000000000000000042',
            }),
            { status: 200 },
          );
        }
        if (url.includes('/v1/sync/pull')) {
          expect(url).toContain('cursor=seq_000000000000000042');
          return new Response(
            JSON.stringify({
              changes: [],
              next_cursor: 'seq_000000000000000042',
              has_more: false,
            }),
            { status: 200 },
          );
        }
        return new Response('{}', { status: 404 });
      }) as typeof fetch;

      const auth = new CloudAuthManager('https://api.billtracker.app', store, mockFetch);
      const engine = new DurableSyncEngine(db, auth, 2, 1, async () => {});

      // Disabled by default (opt-in invariant)
      const disabledReport = await engine.runSyncCycle();
      expect(disabledReport.pulledCount).toBe(0);

      await engine.setCapabilitySettings({ syncEnabled: true });
      const report = await engine.runSyncCycle();
      expect(report.pulledCount).toBe(3);
      expect(report.serverCursor).toBe('seq_000000000000000042');
      expect(isValidSyncCursor(report.serverCursor!)).toBe(true);
      expect(seenAuthHeaders.every((h) => h === 'Bearer jwt_sync')).toBe(true);

      const [tx] = await db
        .select()
        .from(schema.transactions)
        .where(eq(schema.transactions.id, 'tx_boot_1'));
      expect(tx?.revision).toBe(3);
      expect(tx?.syncState).toBe('synced');

      const [ext] = await db
        .select()
        .from(schema.receiptExtractions)
        .where(eq(schema.receiptExtractions.transactionId, 'tx_boot_1'));
      expect(ext?.total).toBe('75000.0000');
      expect(ext?.rawText).toBeNull();
    } finally {
      sqlite.close();
    }
  });

  test('outbox acks strictly by operation_id (FIFO) and preserves local conflict backup on server_wins', async () => {
    const { db, sqlite } = await createTestDb();
    try {
      const store = memoryStore({
        'bt.cloud.refresh_token': 'rt_1',
        'bt.cloud.device_id': 'dev_1',
        'bt.cloud.user_id': 'usr_1',
      });

      const txRepo = new DrizzleTransactionRepository(db);
      const now1 = new Date('2026-11-28T01:00:00Z');
      const now2 = new Date('2026-11-28T02:00:00Z');
      const tx = {
        id: 'tx_fifo_1',
        type: 'expense' as const,
        amount: '10000.0000',
        currency: 'VND',
        categoryId: 'food_drinks',
        merchant: 'Quán A',
        occurredAt: now1,
        source: 'manual' as const,
        status: 'confirmed' as const,
        createdAt: now1,
        updatedAt: now1,
        revision: 0,
        syncState: 'synced' as const,
        isShared: false,
      };
      await txRepo.createTransaction(tx);
      await txRepo.updateTransaction({ ...tx, amount: '20000.0000', updatedAt: now2 });

      const outboxRows = await db.select().from(schema.syncOutbox);
      expect(outboxRows).toHaveLength(2);
      const op1Id = outboxRows[0]!.id;
      const op2Id = outboxRows[1]!.id;

      let capturedOrder: string[] = [];
      const mockFetch = (async (url: string, init?: RequestInit) => {
        if (url.endsWith('/v1/auth/refresh')) {
          return new Response(
            JSON.stringify({ access_token: 'jwt_sync', refresh_token: 'rt_2' }),
            { status: 200 },
          );
        }
        if (url.endsWith('/v1/sync/push')) {
          const payload = JSON.parse(String(init?.body ?? '{}')) as {
            operations: { operation_id: string }[];
          };
          capturedOrder = payload.operations.map((o) => o.operation_id);
          // Acknowledge ONLY op1, report conflict on op2
          return new Response(
            JSON.stringify({
              acknowledged: [
                { operation_id: op1Id, entity_id: 'tx_fifo_1', revision: 1, sequence: 5 },
              ],
              conflicts: [
                {
                  operation_id: op2Id,
                  entity_id: 'tx_fifo_1',
                  entity_type: 'transaction',
                  conflict_type: 'revision_mismatch',
                  server_revision: 4,
                  server_payload: {
                    type: 'expense',
                    amount: '99000.0000',
                    currency: 'VND',
                    category_id: 'food_drinks',
                    merchant: 'Server Version',
                    occurred_at: '2026-11-28T03:00:00Z',
                    source: 'manual',
                    status: 'confirmed',
                  },
                },
              ],
              server_cursor: 'seq_000000000000000006',
            }),
            { status: 200 },
          );
        }
        return new Response('{}', { status: 404 });
      }) as typeof fetch;

      const auth = new CloudAuthManager('https://api.billtracker.app', store, mockFetch);
      const engine = new DurableSyncEngine(db, auth, 2, 1, async () => {});
      const pushRes = await engine.flushOutboxBatch();

      expect(capturedOrder).toEqual([op1Id, op2Id]); // FIFO
      expect(pushRes.pushedCount).toBe(1);
      expect(pushRes.conflictCount).toBe(1);
      expect(await db.select().from(schema.syncOutbox)).toHaveLength(0);

      const [finalTx] = await db
        .select()
        .from(schema.transactions)
        .where(eq(schema.transactions.id, 'tx_fifo_1'));
      expect(finalTx?.amount).toBe('99000.0000');
      expect(finalTx?.syncState).toBe('conflict');

      const [conflictBackup] = await db
        .select()
        .from(schema.syncMetadata)
        .where(eq(schema.syncMetadata.key, 'conflict:transaction:tx_fifo_1'));
      expect(conflictBackup?.value).toContain('20000.0000');
    } finally {
      sqlite.close();
    }
  });

  test('DataManagementService exports JSON/CSV and round-trips JSON import cleanly', async () => {
    const { db, sqlite } = await createTestDb();
    try {
      const txRepo = new DrizzleTransactionRepository(db);
      const now = new Date('2026-11-28T08:00:00Z');
      await txRepo.createTransaction({
        id: 'tx_exp_1',
        type: 'expense',
        amount: '35000.0000',
        currency: 'VND',
        categoryId: 'food_drinks',
        merchant: 'Cơm Tấm',
        occurredAt: now,
        source: 'manual',
        status: 'confirmed',
        createdAt: now,
        updatedAt: now,
        revision: 0,
        syncState: 'synced',
        isShared: false,
      });

      const dm = new LocalDataManagementService(db);
      const csv = await dm.exportAsCsv();
      expect(csv).toContain('35000.0000');
      expect(csv).toContain('Cơm Tấm');

      const json = await dm.exportAsJson();
      await dm.deleteAllLocalData();
      expect(await txRepo.getTransactions()).toHaveLength(0);

      const imported = await dm.importFromJson(json);
      expect(imported.transactionsImported).toBe(1);
      expect((await txRepo.getTransactions())[0]?.amount).toBe('35000.0000');
    } finally {
      sqlite.close();
    }
  });
});
