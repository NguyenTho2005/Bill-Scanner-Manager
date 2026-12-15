import { eq } from 'drizzle-orm';
import { normalizeCanonicalDecimal } from '@/core/utils/money';
import * as schema from './schema';
import { seedDefaultCategories } from './seed';
import type {
  NewBudgetRow,
  NewCategoryRow,
  NewReceiptExtractionRow,
  NewReceiptLineItemRow,
  NewRecurringRuleRow,
  NewTransactionMediaRow,
  NewTransactionRow,
} from './types';

/**
 * Shape of legacy Flutter Drift v6 / JSON backup payload for idempotent import.
 * Raw OCR text is never exported to cloud; if present in a local Flutter backup,
 * it remains strictly local in receipt_extractions.raw_text.
 */
export interface LegacyBackupPayload {
  readonly app?: string;
  readonly version?: string;
  readonly categories?: readonly {
    readonly id: string;
    readonly parentId?: string | null;
    readonly name: string;
    readonly icon: string;
    readonly colorValue: number;
    readonly isSystem?: boolean;
    readonly sortOrder?: number;
  }[];
  readonly transactions?: readonly {
    readonly id: string;
    readonly type: string;
    readonly amount: number | string;
    readonly currency?: string;
    readonly categoryId: string;
    readonly merchant?: string | null;
    readonly occurredAt: string | number;
    readonly note?: string | null;
    readonly paymentMethod?: string | null;
    readonly source: string;
    readonly status: string;
    readonly createdAt?: string | number;
    readonly updatedAt?: string | number;
    readonly isShared?: boolean;
    readonly householdId?: string | null;
    readonly createdByUserId?: string | null;
    readonly createdByName?: string | null;
  }[];
  readonly medias?: readonly {
    readonly id: string;
    readonly transactionId: string;
    readonly type?: string;
    readonly originalPath?: string | null;
    readonly compressedPath: string;
    readonly thumbnailPath: string;
    readonly hash: string;
    readonly width?: number | null;
    readonly height?: number | null;
    readonly fileSizeBytes?: number | null;
    readonly capturedAt?: string | number | null;
  }[];
  readonly budgets?: readonly {
    readonly id: string;
    readonly categoryId: string;
    readonly householdId?: string | null;
    readonly period?: string;
    readonly amountLimit: number | string;
    readonly alertThresholds?: string;
    readonly alertSentAt80?: boolean;
    readonly alertSentAt100?: boolean;
    readonly alertSentAt120?: boolean;
    readonly periodStart: string | number;
    readonly periodEnd: string | number;
  }[];
  readonly recurringRules?: readonly {
    readonly id: string;
    readonly amount: number | string;
    readonly type: string;
    readonly currency?: string;
    readonly categoryId: string;
    readonly merchant?: string | null;
    readonly note?: string | null;
    readonly frequency: string;
    readonly dayOfMonth?: number | null;
    readonly dayOfWeek?: number | null;
    readonly startDate: string | number;
    readonly endDate?: string | number | null;
    readonly nextRunAt: string | number;
    readonly isActive?: boolean;
    readonly createdAt?: string | number;
  }[];
  readonly receiptExtractions?: readonly {
    readonly transactionId: string;
    readonly merchant?: string | null;
    readonly merchantConfidence?: number | null;
    readonly merchantUserEdited?: boolean;
    readonly transactionDate?: string | number | null;
    readonly dateConfidence?: number | null;
    readonly total?: number | string | null;
    readonly totalConfidence?: number | null;
    readonly subtotal?: number | string | null;
    readonly tax?: number | string | null;
    readonly paymentMethod?: string | null;
    readonly overallConfidence: number;
    readonly rawText?: string | null;
    readonly requiresReview?: boolean;
  }[];
  readonly receiptLineItems?: readonly {
    readonly id: string;
    readonly transactionId: string;
    readonly name: string;
    readonly quantity?: number | null;
    readonly unitPrice?: number | string | null;
    readonly total: number | string;
    readonly categorySuggestion?: string | null;
    readonly confidence?: number;
  }[];
}

export interface LegacyImportResult {
  readonly categoriesImported: number;
  readonly transactionsImported: number;
  readonly mediasImported: number;
  readonly budgetsImported: number;
  readonly recurringRulesImported: number;
}

const SNAKE_SOURCE_MAP: Record<string, string> = {
  productSnap: 'product_snap',
  receiptScan: 'receipt_scan',
  import_: 'import',
};

const SNAKE_STATUS_MAP: Record<string, string> = {
  needsReview: 'needs_review',
};

function normalizeDate(value: string | number | null | undefined, fallback = new Date()): Date {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'number') return new Date(value);
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

// Khôi phục dữ liệu từ bản sao lưu JSON (tương thích cả bản Flutter cũ) trong một transaction
export async function importLegacyBackup(db: any, payload: LegacyBackupPayload): Promise<LegacyImportResult> {
  let categoriesImported = 0;
  let transactionsImported = 0;
  let mediasImported = 0;
  let budgetsImported = 0;
  let recurringRulesImported = 0;

  await db.transaction(async (tx: typeof db) => {
    await seedDefaultCategories(tx);

    for (const c of payload.categories ?? []) {
      const row: NewCategoryRow = {
        id: c.id,
        parentId: c.parentId ?? null,
        name: c.name,
        icon: c.icon,
        colorValue: c.colorValue,
        isSystem: Boolean(c.isSystem),
        sortOrder: c.sortOrder ?? 0,
        revision: 0,
        syncState: 'pending',
      };
      await tx.insert(schema.categories).values(row).onConflictDoNothing();
      categoriesImported++;
    }

    for (const t of payload.transactions ?? []) {
      const occurredAt = normalizeDate(t.occurredAt);
      const row: NewTransactionRow = {
        id: t.id,
        type: t.type === 'income' ? 'income' : 'expense',
        amount: normalizeCanonicalDecimal(t.amount),
        currency: t.currency ?? 'VND',
        categoryId: t.categoryId,
        merchant: t.merchant ?? null,
        occurredAt,
        note: t.note ?? null,
        paymentMethod: t.paymentMethod ?? null,
        source: SNAKE_SOURCE_MAP[t.source] ?? t.source,
        status: SNAKE_STATUS_MAP[t.status] ?? t.status,
        createdAt: normalizeDate(t.createdAt, occurredAt),
        updatedAt: normalizeDate(t.updatedAt, occurredAt),
        revision: 0,
        syncState: 'pending',
        isShared: Boolean(t.isShared),
        householdId: t.householdId ?? null,
        createdByUserId: t.createdByUserId ?? null,
        createdByName: t.createdByName ?? null,
      };
      const existing = await tx
        .select({ id: schema.transactions.id })
        .from(schema.transactions)
        .where(eq(schema.transactions.id, row.id));
      if (existing.length === 0) {
        await tx.insert(schema.transactions).values(row);
        transactionsImported++;
      }
    }

    for (const m of payload.medias ?? []) {
      const row: NewTransactionMediaRow = {
        id: m.id,
        transactionId: m.transactionId,
        type: m.type ?? 'product',
        originalPath: m.originalPath ?? null,
        compressedPath: m.compressedPath,
        thumbnailPath: m.thumbnailPath,
        hash: m.hash,
        width: m.width ?? null,
        height: m.height ?? null,
        fileSizeBytes: m.fileSizeBytes ?? null,
        capturedAt: m.capturedAt ? normalizeDate(m.capturedAt) : null,
        revision: 0,
        syncState: 'pending',
      };
      await tx.insert(schema.transactionMedias).values(row).onConflictDoNothing();
      mediasImported++;
    }

    for (const b of payload.budgets ?? []) {
      const row: NewBudgetRow = {
        id: b.id,
        categoryId: b.categoryId,
        householdId: b.householdId ?? null,
        period: b.period ?? 'monthly',
        amountLimit: normalizeCanonicalDecimal(b.amountLimit),
        alertThresholds: b.alertThresholds ?? '0.8,1.0,1.2',
        alertSentAt80: Boolean(b.alertSentAt80),
        alertSentAt100: Boolean(b.alertSentAt100),
        alertSentAt120: Boolean(b.alertSentAt120),
        periodStart: normalizeDate(b.periodStart),
        periodEnd: normalizeDate(b.periodEnd),
        revision: 0,
        syncState: 'pending',
      };
      await tx.insert(schema.budgets).values(row).onConflictDoNothing();
      budgetsImported++;
    }

    for (const r of payload.recurringRules ?? []) {
      const row: NewRecurringRuleRow = {
        id: r.id,
        amount: normalizeCanonicalDecimal(r.amount),
        type: r.type === 'income' ? 'income' : 'expense',
        currency: r.currency ?? 'VND',
        categoryId: r.categoryId,
        merchant: r.merchant ?? null,
        note: r.note ?? null,
        frequency: r.frequency,
        dayOfMonth: r.dayOfMonth ?? null,
        dayOfWeek: r.dayOfWeek ?? null,
        startDate: normalizeDate(r.startDate),
        endDate: r.endDate ? normalizeDate(r.endDate) : null,
        nextRunAt: normalizeDate(r.nextRunAt),
        isActive: r.isActive ?? true,
        createdAt: normalizeDate(r.createdAt),
      };
      await tx.insert(schema.recurringRules).values(row).onConflictDoNothing();
      recurringRulesImported++;
    }

    for (const ext of payload.receiptExtractions ?? []) {
      const row: NewReceiptExtractionRow = {
        transactionId: ext.transactionId,
        merchant: ext.merchant ?? null,
        merchantConfidence: ext.merchantConfidence ?? null,
        merchantUserEdited: Boolean(ext.merchantUserEdited),
        transactionDate: ext.transactionDate ? normalizeDate(ext.transactionDate) : null,
        dateConfidence: ext.dateConfidence ?? null,
        total: ext.total !== null && ext.total !== undefined ? normalizeCanonicalDecimal(ext.total) : null,
        totalConfidence: ext.totalConfidence ?? null,
        subtotal:
          ext.subtotal !== null && ext.subtotal !== undefined
            ? normalizeCanonicalDecimal(ext.subtotal)
            : null,
        tax: ext.tax !== null && ext.tax !== undefined ? normalizeCanonicalDecimal(ext.tax) : null,
        paymentMethod: ext.paymentMethod ?? null,
        overallConfidence: ext.overallConfidence,
        rawText: ext.rawText ?? null,
        requiresReview: Boolean(ext.requiresReview),
        revision: 0,
        syncState: 'pending',
      };
      await tx.insert(schema.receiptExtractions).values(row).onConflictDoNothing();
    }

    for (const item of payload.receiptLineItems ?? []) {
      const row: NewReceiptLineItemRow = {
        id: item.id,
        transactionId: item.transactionId,
        name: item.name,
        quantity: item.quantity ?? null,
        unitPrice:
          item.unitPrice !== null && item.unitPrice !== undefined
            ? normalizeCanonicalDecimal(item.unitPrice)
            : null,
        total: normalizeCanonicalDecimal(item.total),
        categorySuggestion: item.categorySuggestion ?? null,
        confidence: item.confidence ?? 1,
        revision: 0,
        syncState: 'pending',
      };
      await tx.insert(schema.receiptLineItems).values(row).onConflictDoNothing();
    }
  });

  return {
    categoriesImported,
    transactionsImported,
    mediasImported,
    budgetsImported,
    recurringRulesImported,
  };
}
