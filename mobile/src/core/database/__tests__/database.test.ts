import { eq } from 'drizzle-orm';
import { createTestDb } from '@/test/sqliteTestDb';
import * as schema from '../schema';
import { importLegacyBackup } from '../legacy-import';
import { seedDefaultCategories } from '../seed';

describe('SQLite schema, seed, and legacy Flutter v6 import', () => {
  test('applies migrations and seeds 10 system categories idempotently', async () => {
    const { db, sqlite } = await createTestDb();
    try {
      await seedDefaultCategories(db as never); // second call is idempotent
      const cats = await db.select().from(schema.categories);
      expect(cats).toHaveLength(10);
      expect(cats.map((c) => c.id)).toContain('food_drinks');
      expect(cats.map((c) => c.id)).toContain('other');
    } finally {
      sqlite.close();
    }
  });

  test('imports legacy Flutter backup idempotently preserving decimal precision & camelCase enum conversion', async () => {
    const { db, sqlite } = await createTestDb();
    try {
      const backup = {
        app: 'BillTracker',
        version: '1.0.0',
        transactions: [
          {
            id: '01JLEGACYTX000000000000001',
            type: 'expense',
            amount: 59000,
            currency: 'VND',
            categoryId: 'food_drinks',
            merchant: 'Highlands Coffee',
            occurredAt: '2026-11-20T10:15:00.000Z',
            source: 'receiptScan',
            status: 'needsReview',
          },
        ],
        budgets: [
          {
            id: '01JLEGACYBGT00000000000001',
            categoryId: 'food_drinks',
            amountLimit: '3000000.0000',
            periodStart: '2026-11-01T00:00:00.000Z',
            periodEnd: '2026-11-30T23:59:59.999Z',
          },
        ],
        receiptExtractions: [
          {
            transactionId: '01JLEGACYTX000000000000001',
            merchant: 'Highlands Coffee',
            total: 59000,
            overallConfidence: 0.92,
            rawText: 'RAW OCR SECRET TEXT',
            requiresReview: false,
          },
        ],
      };

      const first = await importLegacyBackup(db, backup);
      expect(first.transactionsImported).toBe(1);
      expect(first.budgetsImported).toBe(1);

      const second = await importLegacyBackup(db, backup);
      expect(second.transactionsImported).toBe(0);

      const [tx] = await db
        .select()
        .from(schema.transactions)
        .where(eq(schema.transactions.id, '01JLEGACYTX000000000000001'));
      expect(tx?.amount).toBe('59000.0000');
      expect(tx?.source).toBe('receipt_scan');
      expect(tx?.status).toBe('needs_review');

      const [ext] = await db
        .select()
        .from(schema.receiptExtractions)
        .where(eq(schema.receiptExtractions.transactionId, '01JLEGACYTX000000000000001'));
      expect(ext?.rawText).toBe('RAW OCR SECRET TEXT');
    } finally {
      sqlite.close();
    }
  });
});
