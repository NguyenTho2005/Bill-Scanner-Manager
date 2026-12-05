import { eq } from 'drizzle-orm';
import * as schema from '@/core/database/schema';
import type { SecureKeyValueStore } from '@/core/security/securityService';
import { CloudAuthManager } from '@/features/auth/data/cloudAuthManager';
import { DrizzleBudgetRepository } from '@/features/budget/data/budgetRepositoryImpl';
import {
  mergeProductSnapAi,
  mergeReceiptScanAi,
} from '@/features/receipt-scan/domain/aiReviewMerge';
import {
  DrizzleRecurringRepository,
  RecurringTransactionExecutor,
} from '@/features/transaction/data/recurringRepositoryImpl';
import { DurableSyncEngine } from '@/features/transaction/data/syncEngine';
import { DrizzleTransactionRepository } from '@/features/transaction/data/transactionRepositoryImpl';
import { parseMultiExpenseInput } from '@/features/transaction/domain/multiExpenseParser';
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

describe('Audit regressions AUD-04, AUD-05, AUD-06, AUD-09, AUD-10', () => {
  test('AUD-04: recurring execution rolls back execution_runs on failure and deactivates expired rule', async () => {
    const { db, sqlite } = await createTestDb();
    try {
      const recRepo = new DrizzleRecurringRepository(db);
      const realTxRepo = new DrizzleTransactionRepository(db);
      let shouldFail = true;
      const flakyTxRepo = {
        createTransaction: async (...args: Parameters<DrizzleTransactionRepository['createTransaction']>) => {
          if (shouldFail) {
            throw new Error('simulated tx failure');
          }
          return realTxRepo.createTransaction(...args);
        },
      } as unknown as DrizzleTransactionRepository;

      const start = new Date(2026, 0, 10, 9, 0, 0);
      const end = new Date(2026, 0, 11, 9, 0, 0);
      await recRepo.saveRule({
        id: 'rec_aud04_1',
        amount: '50000.0000',
        type: 'expense',
        currency: 'VND',
        categoryId: 'bills',
        merchant: 'Điện',
        frequency: 'daily',
        startDate: start,
        endDate: end,
        nextRunAt: start,
        isActive: true,
        createdAt: start,
      });

      const executor = new RecurringTransactionExecutor(db, recRepo, flakyTxRepo);
      await expect(executor.checkAndRunDueRules(new Date(2026, 0, 12, 9, 0, 0))).rejects.toThrow(
        'simulated tx failure',
      );

      // Execution run must NOT remain recorded when transaction insert failed
      const runsAfterFail = await db.select().from(schema.recurringExecutionRuns);
      expect(runsAfterFail).toHaveLength(0);

      // Retry succeeds and deactivates rule because endDate has passed
      shouldFail = false;
      const created = await executor.checkAndRunDueRules(new Date(2026, 0, 12, 9, 0, 0));
      expect(created).toBe(2);
      const updatedRule = await recRepo.getRuleById('rec_aud04_1');
      expect(updatedRule?.isActive).toBe(false);
    } finally {
      sqlite.close();
    }
  });

  test('AUD-05: multiExpenseParser rejects negative amounts and parses 3-digit tr compound (1tr500)', () => {
    const now = new Date(2026, 11, 2, 10, 0, 0);
    const negRes = parseMultiExpenseInput('Hoàn tiền -45k, mua bánh 25k', now);
    expect(negRes.drafts).toHaveLength(1);
    expect(negRes.drafts[0]?.amount).toBe('25000.0000');
    expect(negRes.unrecognizedSegments).toContain('Hoàn tiền -45k');

    const compoundRes = parseMultiExpenseInput('Mua màn hình 1tr500', now);
    expect(compoundRes.drafts).toHaveLength(1);
    expect(compoundRes.drafts[0]?.amount).toBe('1500000.0000');
  });

  test('AUD-06: budget sync parses JSON alert_thresholds, updates cycle dates, and preserves alertSentAt120 within same cycle', async () => {
    const { db, sqlite } = await createTestDb();
    try {
      const budgetRepo = new DrizzleBudgetRepository(db);
      const start = new Date('2026-12-01T00:00:00.000Z');
      const end = new Date('2026-12-31T23:59:59.999Z');

      await budgetRepo.saveBudget(
        {
          id: 'bgt_aud06_1',
          categoryId: 'food_drinks',
          period: 'monthly',
          amountLimit: '1000000.0000',
          alertThresholds: [0.8, 1.0, 1.2],
          alertSentAt80: true,
          alertSentAt100: true,
          alertSentAt120: true,
          periodStart: start,
          periodEnd: end,
          revision: 1,
          syncState: 'synced',
        },
        false,
      );

      const store = memoryStore({
        'bt.cloud.refresh_token': 'rt_1',
        'bt.cloud.device_id': 'dev_1',
        'bt.cloud.user_id': 'usr_1',
      });
      const mockFetch = (async (url: string) => {
        if (url.endsWith('/v1/auth/refresh')) {
          return new Response(
            JSON.stringify({ access_token: 'jwt_1', refresh_token: 'rt_2' }),
            { status: 200 },
          );
        }
        if (url.includes('/v1/sync/bootstrap')) {
          return new Response(
            JSON.stringify({
              entities: [
                {
                  entity_type: 'budget',
                  entity_id: 'bgt_aud06_1',
                  revision: 2,
                  updated_at: '2026-12-02T00:00:00.000Z',
                  payload: {
                    category_id: 'shopping',
                    period: 'monthly',
                    amount_limit: '2500000.0000',
                    alert_thresholds: '[0.75, 0.95, 1.15]',
                    alert_sent_at_80: true,
                    alert_sent_at_100: true,
                    period_start: start.toISOString(),
                    period_end: end.toISOString(),
                  },
                },
              ],
              page: 0,
              total_pages: 1,
              bootstrap_cursor: 'seq_000000000000000010',
            }),
            { status: 200 },
          );
        }
        if (url.includes('/v1/sync/pull')) {
          return new Response(
            JSON.stringify({
              changes: [],
              next_cursor: 'seq_000000000000000010',
              has_more: false,
            }),
            { status: 200 },
          );
        }
        return new Response('{}', { status: 404 });
      }) as typeof fetch;

      const auth = new CloudAuthManager('https://api.billtracker.app', store, mockFetch);
      const engine = new DurableSyncEngine(db, auth, 2, 1, async () => {});
      await engine.setCapabilitySettings({ syncEnabled: true });
      await engine.runSyncCycle();

      const synced = await budgetRepo.getBudgetById('bgt_aud06_1');
      expect(synced?.categoryId).toBe('shopping');
      expect(synced?.amountLimit).toBe('2500000.0000');
      expect(synced?.alertThresholds).toEqual([0.75, 0.95, 1.15]);
      // Preserved for the same billing cycle!
      expect(synced?.alertSentAt120).toBe(true);
    } finally {
      sqlite.close();
    }
  });

  test('AUD-09: transaction queries ignore soft-deleted media and do not duplicate rows', async () => {
    const { db, sqlite } = await createTestDb();
    try {
      const txRepo = new DrizzleTransactionRepository(db);
      const now = new Date('2026-12-01T10:00:00.000Z');
      await txRepo.createTransaction(
        {
          id: 'tx_aud09_1',
          type: 'expense',
          amount: '50000.0000',
          currency: 'VND',
          categoryId: 'food_drinks',
          occurredAt: now,
          source: 'product_snap',
          status: 'confirmed',
          createdAt: now,
          updatedAt: now,
          revision: 0,
          syncState: 'synced',
          isShared: false,
        },
        {
          media: {
            id: 'med_aud09_deleted',
            transactionId: 'tx_aud09_1',
            type: 'product',
            compressedPath: '/tmp/deleted.jpg',
            thumbnailPath: '/tmp/deleted_t.jpg',
            hash: 'h1',
            revision: 0,
            syncState: 'synced',
          },
        },
      );

      // Soft-delete the media row directly (e.g., synced media deletion)
      await db
        .update(schema.transactionMedias)
        .set({ deletedAt: now })
        .where(eq(schema.transactionMedias.id, 'med_aud09_deleted'));

      const detail = await txRepo.getTransactionById('tx_aud09_1');
      expect(detail).not.toBeNull();
      expect(detail?.media).toBeNull();

      const list = await txRepo.getTransactions();
      expect(list).toHaveLength(1);
      expect(list[0]?.media).toBeNull();
    } finally {
      sqlite.close();
    }
  });

  test('AUD-10: CloudAuthManager skips redundant refresh when another request already rotated accessToken', async () => {
    const store = memoryStore({
      'bt.cloud.refresh_token': 'rt_1',
      'bt.cloud.device_id': 'dev_1',
      'bt.cloud.user_id': 'usr_1',
    });

    let refreshCalls = 0;
    let firstApiAttempt = 0;
    let releaseSecond401!: () => void;
    const second401Gate = new Promise<void>((resolve) => {
      releaseSecond401 = resolve;
    });

    const mockFetch = (async (url: string, init?: RequestInit) => {
      if (url.endsWith('/v1/auth/refresh')) {
        refreshCalls++;
        if (refreshCalls === 1) {
          return new Response(
            JSON.stringify({ access_token: 'jwt_new', refresh_token: 'rt_2' }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({ access_token: 'jwt_newer', refresh_token: 'rt_3' }),
          { status: 200 },
        );
      }

      const auth = (init?.headers as Record<string, string>)?.Authorization;
      if (auth === 'Bearer jwt_new') {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }

      // First wave with stale jwt_old: request #1 returns 401 immediately,
      // request #2 stalls until after request #1 completes refresh, then returns 401.
      firstApiAttempt++;
      if (firstApiAttempt === 2) {
        await second401Gate;
      }
      return new Response('{}', { status: 401 });
    }) as typeof fetch;

    const mgr = new CloudAuthManager('https://api.billtracker.app', store, mockFetch);
    // Prime stale accessToken
    (mgr as unknown as { accessToken: string }).accessToken = 'jwt_old';

    const p1 = mgr.authenticatedFetch('/v1/devices');
    const p2 = mgr.authenticatedFetch('/v1/devices');
    await p1;
    releaseSecond401();
    await p2;

    expect(refreshCalls).toBe(1);
  });

  test('AUD-11: AI merge preserves user-edited fields on Product Snap and Receipt Scan', () => {
    const productMerged = mergeProductSnapAi({
      currentCategoryId: 'transport',
      currentAmount: 120000,
      categoryEdited: true,
      amountEdited: true,
      suggestedCategoryId: 'food_drinks',
      suggestedAmount: 45000,
    });
    expect(productMerged.categoryId).toBe('transport');
    expect(productMerged.amount).toBe(120000);
    expect(productMerged.amountAutoFilled).toBe(false);

    const receiptMerged = mergeReceiptScanAi({
      currentAmount: 99000,
      currentMerchant: 'Quán Tự Nhập',
      currentOccurredAt: new Date('2026-12-01T00:00:00Z'),
      currentPaymentMethod: 'cash',
      amountEdited: true,
      merchantEdited: true,
      paymentMethodEdited: false,
      extraction: {
        rawText: '',
        merchant: 'AI Merchant',
        transactionDate: new Date('2026-12-02T00:00:00Z'),
        dateConfidence: 0.9,
        total: '50000.0000',
        paymentMethod: 'ewallet',
        lineItems: [],
        overallConfidence: 0.9,
        requiresReview: false,
      },
    });
    expect(receiptMerged.amount).toBe(99000);
    expect(receiptMerged.merchant).toBe('Quán Tự Nhập');
    expect(receiptMerged.paymentMethod).toBe('ewallet');
  });
});
