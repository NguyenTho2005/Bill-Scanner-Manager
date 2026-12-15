import { isNull } from 'drizzle-orm';
import * as schema from '@/core/database/schema';
import {
  importLegacyBackup,
  type LegacyBackupPayload,
  type LegacyImportResult,
} from '@/core/database/legacy-import';
import type {
  BudgetRow,
  CategoryRow,
  RecurringRuleRow,
  TransactionMediaRow,
  TransactionRow,
} from '@/core/database/types';

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

// Dịch vụ xuất dữ liệu (JSON/CSV), khôi phục bản sao lưu và xóa sạch dữ liệu cục bộ
export class LocalDataManagementService {
  constructor(private readonly db: any) {}

  // Xuất toàn bộ giao dịch, danh mục, ảnh, ngân sách và quy tắc định kỳ ra JSON
  async exportAsJson(): Promise<string> {
    const categories: CategoryRow[] = await this.db
      .select()
      .from(schema.categories)
      .where(isNull(schema.categories.deletedAt));
    const transactions: TransactionRow[] = await this.db
      .select()
      .from(schema.transactions)
      .where(isNull(schema.transactions.deletedAt));
    const medias: TransactionMediaRow[] = await this.db
      .select()
      .from(schema.transactionMedias)
      .where(isNull(schema.transactionMedias.deletedAt));
    const budgets: BudgetRow[] = await this.db
      .select()
      .from(schema.budgets)
      .where(isNull(schema.budgets.deletedAt));
    const recurringRules: RecurringRuleRow[] = await this.db
      .select()
      .from(schema.recurringRules);

    return JSON.stringify(
      {
        app: 'BillTracker',
        schemaVersion: 2,
        version: '1.0.0',
        exportedAt: new Date().toISOString(),
        categories: categories.map((c) => ({
          id: c.id,
          parentId: c.parentId,
          name: c.name,
          icon: c.icon,
          colorValue: c.colorValue,
          isSystem: c.isSystem,
          sortOrder: c.sortOrder,
        })),
        transactions: transactions.map((t) => ({
          id: t.id,
          type: t.type,
          amount: t.amount,
          currency: t.currency,
          categoryId: t.categoryId,
          merchant: t.merchant,
          occurredAt: t.occurredAt.toISOString(),
          note: t.note,
          paymentMethod: t.paymentMethod,
          source: t.source,
          status: t.status,
          createdAt: t.createdAt.toISOString(),
          updatedAt: t.updatedAt.toISOString(),
          isShared: t.isShared,
          householdId: t.householdId,
        })),
        medias: medias.map((m) => ({
          id: m.id,
          transactionId: m.transactionId,
          type: m.type,
          compressedPath: m.compressedPath,
          thumbnailPath: m.thumbnailPath,
          hash: m.hash,
        })),
        budgets: budgets.map((b) => ({
          id: b.id,
          categoryId: b.categoryId,
          householdId: b.householdId,
          period: b.period,
          amountLimit: b.amountLimit,
          alertThresholds: b.alertThresholds,
          periodStart: b.periodStart.toISOString(),
          periodEnd: b.periodEnd.toISOString(),
        })),
        recurringRules: recurringRules.map((r) => ({
          id: r.id,
          amount: r.amount,
          type: r.type,
          currency: r.currency,
          categoryId: r.categoryId,
          merchant: r.merchant,
          note: r.note,
          frequency: r.frequency,
          dayOfMonth: r.dayOfMonth,
          dayOfWeek: r.dayOfWeek,
          startDate: r.startDate.toISOString(),
          endDate: r.endDate?.toISOString() ?? null,
          nextRunAt: r.nextRunAt.toISOString(),
          isActive: r.isActive,
        })),
      },
      null,
      2,
    );
  }

  // Xuất danh sách giao dịch hiện có sang định dạng CSV tương thích Excel
  async exportAsCsv(): Promise<string> {
    const categories: CategoryRow[] = await this.db.select().from(schema.categories);
    const catName = new Map(categories.map((c) => [c.id, c.name]));
    const transactions: TransactionRow[] = await this.db
      .select()
      .from(schema.transactions)
      .where(isNull(schema.transactions.deletedAt));

    const header = [
      'id',
      'type',
      'amount',
      'currency',
      'category',
      'merchant',
      'occurred_at',
      'note',
      'payment_method',
      'source',
      'status',
    ].join(',');

    const lines = transactions.map((t) =>
      [
        t.id,
        t.type,
        t.amount,
        t.currency,
        catName.get(t.categoryId) ?? t.categoryId,
        t.merchant ?? '',
        t.occurredAt.toISOString(),
        t.note ?? '',
        t.paymentMethod ?? '',
        t.source,
        t.status,
      ]
        .map((c) => escapeCsvCell(String(c)))
        .join(','),
    );

    return [header, ...lines].join('\r\n');
  }

  async importFromJson(rawJson: string): Promise<LegacyImportResult> {
    const parsed = JSON.parse(rawJson) as LegacyBackupPayload;
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Dữ liệu sao lưu JSON không hợp lệ');
    }
    return importLegacyBackup(this.db, parsed);
  }

  // Xóa toàn bộ bảng dữ liệu người dùng cục bộ trong một transaction
  async deleteAllLocalData(): Promise<void> {
    await this.db.transaction(async (trx: typeof this.db) => {
      await trx.delete(schema.receiptLineItems);
      await trx.delete(schema.receiptExtractions);
      await trx.delete(schema.aiInferences);
      await trx.delete(schema.transactionMedias);
      await trx.delete(schema.transactions);
      await trx.delete(schema.budgets);
      await trx.delete(schema.recurringExecutionRuns);
      await trx.delete(schema.recurringRules);
      await trx.delete(schema.chatMessages);
      await trx.delete(schema.syncOutbox);
      await trx.delete(schema.syncMetadata);
      await trx.delete(schema.householdMembers);
    });
  }
}
