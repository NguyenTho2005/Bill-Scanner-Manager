import { eq } from 'drizzle-orm';
import * as schema from '@/core/database/schema';
import { DrizzleBudgetRepository } from '@/features/budget/data/budgetRepositoryImpl';
import { forecastBudget } from '@/features/budget/domain/budgetForecaster';
import { DrizzleReportRepository } from '@/features/reports/data/reportRepositoryImpl';
import { createTestDb } from '@/test/sqliteTestDb';
import { DuplicateDetector } from '@/features/transaction/domain/duplicateDetector';
import type { Transaction } from '@/features/transaction/domain/entities/types';
import { computeNextRunAt } from '@/features/transaction/domain/recurringSchedule';
import { parseVietnameseTransactionQuery } from '@/features/transaction/domain/vietnameseQueryParser';
import { DrizzleCategoryRepository } from '../categoryRepositoryImpl';
import {
  DrizzleRecurringRepository,
  RecurringTransactionExecutor,
} from '../recurringRepositoryImpl';
import { DrizzleTransactionRepository } from '../transactionRepositoryImpl';

describe('Phase 3 repositories and domain logic (real SQLite)', () => {
  test('TransactionRepository creates, searches accent-insensitively, updates, and tombstones with outbox', async () => {
    const { db, sqlite } = await createTestDb();
    try {
      const repo = new DrizzleTransactionRepository(db);
      const now = new Date('2026-11-28T10:00:00.000Z');
      const tx: Transaction = {
        id: '01JTX000000000000000000001',
        type: 'expense',
        amount: '45000.0000',
        currency: 'VND',
        categoryId: 'food_drinks',
        merchant: 'Cà Phê Highlands',
        occurredAt: now,
        note: 'Phin sữa đá',
        paymentMethod: 'ewallet',
        source: 'manual',
        status: 'confirmed',
        createdAt: now,
        updatedAt: now,
        revision: 0,
        syncState: 'synced',
        isShared: false,
      };

      await repo.createTransaction(tx);

      const found = await repo.getTransactions({ searchQuery: 'ca phe' });
      expect(found).toHaveLength(1);
      expect(found[0]?.amount).toBe('45000.0000');
      expect(found[0]?.category?.name).toBe('Ăn uống');

      await repo.updateTransaction({ ...tx, amount: '50000.0000', merchant: 'Highlands Coffee' });
      const fetched = await repo.getTransactionById(tx.id);
      expect(fetched?.amount).toBe('50000.0000');

      await repo.deleteTransaction(tx.id);
      expect(await repo.getTransactionById(tx.id)).toBeNull();

      // Verify tombstone row remains in DB + 3 outbox ops (create, update, delete)
      const [raw] = await db
        .select()
        .from(schema.transactions)
        .where(eq(schema.transactions.id, tx.id));
      expect(raw?.deletedAt).not.toBeNull();

      const outbox = await db.select().from(schema.syncOutbox);
      expect(outbox).toHaveLength(3);
      expect(outbox.map((o) => o.operation)).toEqual(['upsert', 'upsert', 'delete']);
    } finally {
      sqlite.close();
    }
  });

  test('saveReceiptScanData persists line items and omits rawText from sync outbox', async () => {
    const { db, sqlite } = await createTestDb();
    try {
      const repo = new DrizzleTransactionRepository(db);
      const now = new Date('2026-11-28T11:00:00.000Z');
      await repo.createTransaction({
        id: '01JTX000000000000000000002',
        type: 'expense',
        amount: '59000.0000',
        currency: 'VND',
        categoryId: 'food_drinks',
        merchant: 'Highlands Coffee',
        occurredAt: now,
        source: 'receipt_scan',
        status: 'confirmed',
        createdAt: now,
        updatedAt: now,
        revision: 0,
        syncState: 'synced',
        isShared: false,
      });

      await repo.saveReceiptScanData({
        transactionId: '01JTX000000000000000000002',
        extraction: {
          rawText: 'SENSITIVE_LOCAL_RAW_OCR_LINE',
          merchant: 'Highlands Coffee',
          merchantConfidence: 0.95,
          transactionDate: now,
          dateConfidence: 0.9,
          total: '59000.0000',
          totalConfidence: 0.92,
          paymentMethod: 'ewallet',
          lineItems: [],
          overallConfidence: 0.92,
          requiresReview: false,
        },
        lineItems: [
          {
            name: 'Phin Sua Da',
            quantity: 1,
            unitPrice: '39000.0000',
            total: '39000.0000',
            confidence: 0.9,
          },
          {
            name: 'Banh Mi Ga',
            quantity: 1,
            unitPrice: '20000.0000',
            total: '20000.0000',
            confidence: 0.88,
          },
        ],
      });

      const items = await repo.getReceiptLineItems('01JTX000000000000000000002');
      expect(items).toHaveLength(2);

      const outbox = await db.select().from(schema.syncOutbox);
      const joined = outbox.map((o) => o.payloadJson).join('\n');
      expect(joined).not.toContain('SENSITIVE_LOCAL_RAW_OCR_LINE');
      expect(joined).not.toContain('raw_text');
    } finally {
      sqlite.close();
    }
  });

  test('BudgetRepository enforces personal vs household privacy and 80/100/120% alerts', async () => {
    const { db, sqlite } = await createTestDb();
    try {
      const alerts: string[] = [];
      const budgetRepo = new DrizzleBudgetRepository(db, {
        showBudgetAlert: async ({ title, body }) => {
          alerts.push(`${title} — ${body}`);
        },
      });
      const txRepo = new DrizzleTransactionRepository(db, () => budgetRepo.checkAndTriggerAlerts());

      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

      await budgetRepo.saveBudget({
        id: '01JBGT00000000000000000001',
        categoryId: 'food_drinks',
        period: 'monthly',
        amountLimit: '100000.0000',
        alertThresholds: [0.8, 1.0, 1.2],
        alertSentAt80: false,
        alertSentAt100: false,
        alertSentAt120: false,
        periodStart: monthStart,
        periodEnd: monthEnd,
        revision: 0,
        syncState: 'synced',
      });

      // Another household member's shared transaction must NOT count toward personal budget
      await txRepo.createTransaction({
        id: '01JTXHH0000000000000000001',
        type: 'expense',
        amount: '500000.0000',
        currency: 'VND',
        categoryId: 'food_drinks',
        occurredAt: now,
        source: 'manual',
        status: 'confirmed',
        createdAt: now,
        updatedAt: now,
        revision: 0,
        syncState: 'synced',
        isShared: true,
        householdId: 'hh_1',
        createdByUserId: 'other_user',
      });
      expect(alerts).toHaveLength(0);

      // Personal expense reaching 125% triggers 120% alert and marks 80% & 100% as sent
      await txRepo.createTransaction({
        id: '01JTXPERS00000000000000001',
        type: 'expense',
        amount: '125000.0000',
        currency: 'VND',
        categoryId: 'food_drinks',
        occurredAt: now,
        source: 'manual',
        status: 'confirmed',
        createdAt: now,
        updatedAt: now,
        revision: 0,
        syncState: 'synced',
        isShared: false,
      });

      expect(alerts).toHaveLength(1);
      expect(alerts[0]).toContain('120%');
      const saved = await budgetRepo.getBudgetById('01JBGT00000000000000000001');
      expect(saved?.alertSentAt80).toBe(true);
      expect(saved?.alertSentAt100).toBe(true);
      expect(saved?.alertSentAt120).toBe(true);
    } finally {
      sqlite.close();
    }
  });

  test('ReportRepository aggregates totals, MoM comparison, category breakdown, and 6-month trend', async () => {
    const { db, sqlite } = await createTestDb();
    try {
      const txRepo = new DrizzleTransactionRepository(db);
      const reportRepo = new DrizzleReportRepository(db);
      const nov = new Date(2026, 10, 15, 12, 0, 0);
      const oct = new Date(2026, 9, 15, 12, 0, 0);

      await txRepo.createTransaction({
        id: '01JTXRPT1',
        type: 'expense',
        amount: '200000.0000',
        currency: 'VND',
        categoryId: 'food_drinks',
        occurredAt: oct,
        source: 'manual',
        status: 'confirmed',
        createdAt: oct,
        updatedAt: oct,
        revision: 0,
        syncState: 'synced',
        isShared: false,
      });
      await txRepo.createTransaction({
        id: '01JTXRPT2',
        type: 'expense',
        amount: '300000.0000',
        currency: 'VND',
        categoryId: 'food_drinks',
        occurredAt: nov,
        source: 'manual',
        status: 'confirmed',
        createdAt: nov,
        updatedAt: nov,
        revision: 0,
        syncState: 'synced',
        isShared: false,
      });
      await txRepo.createTransaction({
        id: '01JTXRPT3',
        type: 'income',
        amount: '1000000.0000',
        currency: 'VND',
        categoryId: 'other',
        occurredAt: nov,
        source: 'manual',
        status: 'confirmed',
        createdAt: nov,
        updatedAt: nov,
        revision: 0,
        syncState: 'synced',
        isShared: false,
      });

      const report = await reportRepo.getMonthlyReport(nov);
      expect(report.totalExpense).toBe('300000.0000');
      expect(report.totalIncome).toBe('1000000.0000');
      expect(report.netBalance).toBe('700000.0000');
      expect(report.previousMonthExpense).toBe('200000.0000');
      expect(report.momChangePercent).toBe(50);
      expect(report.monthlyTrends).toHaveLength(6);
      expect(report.topExpenses).toHaveLength(1);
    } finally {
      sqlite.close();
    }
  });

  test('RecurringTransactionExecutor is idempotent and handles leap year Feb clamping', async () => {
    const { db, sqlite } = await createTestDb();
    try {
      const catRepo = new DrizzleCategoryRepository(db);
      expect((await catRepo.getAllCategories()).length).toBe(10);

      const recRepo = new DrizzleRecurringRepository(db);
      const txRepo = new DrizzleTransactionRepository(db);
      const executor = new RecurringTransactionExecutor(db, recRepo, txRepo);

      const start = new Date(2026, 0, 31, 9, 0, 0);
      const rule = {
        id: '01JREC00000000000000000001',
        amount: '100000.0000',
        type: 'expense' as const,
        currency: 'VND',
        categoryId: 'bills',
        merchant: 'Internet',
        frequency: 'monthly' as const,
        dayOfMonth: 31,
        startDate: start,
        nextRunAt: start,
        isActive: true,
        createdAt: start,
      };

      const nextFeb = computeNextRunAt(rule, start);
      expect(nextFeb.getMonth()).toBe(1);
      expect(nextFeb.getDate()).toBe(28); // 2026 non-leap year

      await recRepo.saveRule(rule);
      const firstCount = await executor.checkAndRunDueRules(new Date(2026, 2, 1, 0, 0, 0));
      expect(firstCount).toBe(2); // Jan 31 and Feb 28

      // Re-running with same timestamp or resetting nextRunAt back will NOT duplicate
      await recRepo.saveRule(rule);
      const secondCount = await executor.checkAndRunDueRules(new Date(2026, 2, 1, 0, 0, 0));
      expect(secondCount).toBe(0);
    } finally {
      sqlite.close();
    }
  });

  test('DuplicateDetector, VietnameseTransactionQueryParser, and BudgetForecaster match golden behavior', () => {
    const now = new Date(2026, 10, 3, 14, 30);
    const parsed = parseVietnameseTransactionQuery('WinMart tháng trước trên 200 nghìn', now);
    expect(parsed.isStructured).toBe(true);
    expect(parsed.minAmount).toBe('200000.0000');
    expect(parsed.keyword).toBe('WinMart');
    expect(parsed.startDate?.getMonth()).toBe(9);

    const detector = new DuplicateDetector();
    const t1: Transaction = {
      id: '1',
      type: 'expense',
      amount: '45000.0000',
      currency: 'VND',
      categoryId: 'food_drinks',
      merchant: 'Highlands Coffee',
      occurredAt: now,
      source: 'manual',
      status: 'confirmed',
      createdAt: now,
      updatedAt: now,
      revision: 0,
      syncState: 'synced',
      isShared: false,
    };
    const t2: Transaction = {
      ...t1,
      id: '2',
      merchant: 'Highlands Coffee Nguyễn Trãi',
      occurredAt: new Date(now.getTime() + 3_600_000),
    };
    expect(detector.findDuplicates(t2, [t1])).toHaveLength(1);

    const forecast = forecastBudget({
      spentAmount: '900000.0000',
      amountLimit: '1000000.0000',
      periodStart: new Date(2026, 10, 1),
      periodEnd: new Date(2026, 10, 30, 23, 59, 59, 999),
      now: new Date(2026, 10, 15),
    });
    expect(forecast.severity).toBe('likely_exceed');
  });
});
