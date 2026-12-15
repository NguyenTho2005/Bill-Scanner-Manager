import { and, eq, gte, isNull, lte, or } from 'drizzle-orm';
import * as schema from '@/core/database/schema';
import type { BudgetRow, CategoryRow, TransactionRow } from '@/core/database/types';
import { endOfMonth, startOfMonth } from '@/core/utils/date';
import { generateId } from '@/core/utils/id';
import {
  formatCanonicalDecimal,
  normalizeCanonicalDecimal,
  parseScaledAmount,
  subtractMoney,
  sumMoney,
} from '@/core/utils/money';
import { mapCategoryRow } from '@/features/transaction/data/categoryRepositoryImpl';
import type { Category } from '@/features/transaction/domain/entities/types';
import type { Budget, BudgetPeriod, CategoryBudgetProgress } from '../domain/entities/budget';

// Các ngưỡng cảnh báo ngân sách mặc định: 80%, 100% và 120%
const DEFAULT_THRESHOLDS = [0.8, 1.0, 1.2] as const;

export function parseAlertThresholds(
  raw: string | readonly number[] | null | undefined,
): number[] {
  if (Array.isArray(raw)) {
    const nums = raw.map(Number).filter((n) => Number.isFinite(n) && n > 0);
    return nums.length > 0 ? nums : [...DEFAULT_THRESHOLDS];
  }
  if (typeof raw !== 'string' || !raw.trim()) {
    return [...DEFAULT_THRESHOLDS];
  }
  const trimmed = raw.trim();
  if (trimmed.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        const nums = parsed.map(Number).filter((n) => Number.isFinite(n) && n > 0);
        if (nums.length > 0) return nums;
      }
    } catch {
      // Fall through to CSV parser
    }
  }
  const csvNums = trimmed
    .split(',')
    .map((s) => Number.parseFloat(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  return csvNums.length > 0 ? csvNums : [...DEFAULT_THRESHOLDS];
}

export function formatAlertThresholdsCsv(
  raw: string | readonly number[] | null | undefined,
): string {
  return parseAlertThresholds(raw).join(',');
}

export interface BudgetAlertNotifier {
  showBudgetAlert(params: { id: string; title: string; body: string }): Promise<void>;
}

// Repository quản lý ngân sách, tính toán tiến độ chi tiêu và kích hoạt cảnh báo 80/100/120%
export class DrizzleBudgetRepository {
  constructor(
    private readonly db: any,
    private readonly notifier?: BudgetAlertNotifier,
  ) {}

  async getAllBudgets(): Promise<Budget[]> {
    const rows: { budgets: BudgetRow; categories: CategoryRow | null }[] = await this.db
      .select()
      .from(schema.budgets)
      .leftJoin(schema.categories, eq(schema.categories.id, schema.budgets.categoryId))
      .where(isNull(schema.budgets.deletedAt));
    return rows.map((r) => this.mapRow(r.budgets, r.categories ? mapCategoryRow(r.categories) : null));
  }

  async getBudgetById(id: string): Promise<Budget | null> {
    const rows: { budgets: BudgetRow; categories: CategoryRow | null }[] = await this.db
      .select()
      .from(schema.budgets)
      .leftJoin(schema.categories, eq(schema.categories.id, schema.budgets.categoryId))
      .where(and(eq(schema.budgets.id, id), isNull(schema.budgets.deletedAt)));
    const first = rows[0];
    if (!first) return null;
    return this.mapRow(first.budgets, first.categories ? mapCategoryRow(first.categories) : null);
  }

  // Tính tổng đã chi trong tháng và tỷ lệ phần trăm cho từng ngân sách đang hoạt động
  async getBudgetProgressList(month: Date = new Date()): Promise<CategoryBudgetProgress[]> {
    const pStart = startOfMonth(month);
    const pEnd = endOfMonth(month);
    const allBudgets = await this.getAllBudgets();
    const categoriesList: CategoryRow[] = await this.db.select().from(schema.categories);
    const catMap = new Map(categoriesList.map((c) => [c.id, mapCategoryRow(c)]));

    const results: CategoryBudgetProgress[] = [];
    for (const budget of allBudgets) {
      const cat = budget.category ?? catMap.get(budget.categoryId);
      if (!cat) continue;
      const spent = await this.computeSpentForBudget({
        categoryId: budget.categoryId,
        householdId: budget.householdId ?? null,
        periodStart: pStart,
        periodEnd: pEnd,
      });
      const spentScaled = parseScaledAmount(spent);
      const limitScaled = parseScaledAmount(budget.amountLimit);
      // Công thức tính phần trăm ngân sách đã dùng và số tiền còn lại
      const percent = limitScaled > 0n ? Number((spentScaled * 100n) / limitScaled) : 0;
      const remaining = subtractMoney(budget.amountLimit, spent);
      results.push({
        budget,
        category: cat,
        spentAmount: spent,
        percent,
        remainingAmount: remaining,
        isExceeded: spentScaled > limitScaled,
        isNearLimit: percent >= 80 && spentScaled <= limitScaled,
      });
    }
    return results;
  }

  // Lưu ngân sách mới hoặc cập nhật hạn mức, sau đó đồng bộ outbox và kiểm tra ngưỡng cảnh báo
  async saveBudget(budget: Budget, enqueueSync = true): Promise<void> {
    const now = new Date();
    const canonicalLimit = normalizeCanonicalDecimal(budget.amountLimit);

    await this.db.transaction(async (trx: typeof this.db) => {
      await trx
        .insert(schema.budgets)
        .values({
          id: budget.id,
          categoryId: budget.categoryId,
          householdId: budget.householdId ?? null,
          period: budget.period,
          amountLimit: canonicalLimit,
          alertThresholds: budget.alertThresholds.join(','),
          alertSentAt80: budget.alertSentAt80,
          alertSentAt100: budget.alertSentAt100,
          alertSentAt120: budget.alertSentAt120,
          periodStart: budget.periodStart,
          periodEnd: budget.periodEnd,
          revision: budget.revision,
          deletedAt: budget.deletedAt ?? null,
          syncState: enqueueSync ? 'pending' : budget.syncState,
          lastSyncedAt: budget.lastSyncedAt ?? null,
        })
        .onConflictDoUpdate({
          target: schema.budgets.id,
          set: {
            categoryId: budget.categoryId,
            householdId: budget.householdId ?? null,
            period: budget.period,
            amountLimit: canonicalLimit,
            alertThresholds: budget.alertThresholds.join(','),
            alertSentAt80: budget.alertSentAt80,
            alertSentAt100: budget.alertSentAt100,
            alertSentAt120: budget.alertSentAt120,
            periodStart: budget.periodStart,
            periodEnd: budget.periodEnd,
            syncState: enqueueSync ? 'pending' : budget.syncState,
          },
        });

      if (enqueueSync) {
        await trx.insert(schema.syncOutbox).values({
          id: generateId(),
          entityType: 'budget',
          entityId: budget.id,
          operation: 'upsert',
          payloadJson: JSON.stringify({
            id: budget.id,
            category_id: budget.categoryId,
            household_id: budget.householdId ?? null,
            period: budget.period,
            amount_limit: canonicalLimit,
            alert_thresholds: JSON.stringify(budget.alertThresholds),
            alert_sent_at_80: budget.alertSentAt80,
            alert_sent_at_100: budget.alertSentAt100,
            period_start: budget.periodStart.toISOString(),
            period_end: budget.periodEnd.toISOString(),
          }),
          baseRevision: budget.revision,
          createdAt: now,
          retryCount: 0,
        });
      }
    });

    await this.checkAndTriggerAlerts();
  }

  async deleteBudget(id: string, enqueueSync = true): Promise<void> {
    const now = new Date();
    await this.db.transaction(async (trx: typeof this.db) => {
      const existingRows: BudgetRow[] = await trx
        .select()
        .from(schema.budgets)
        .where(eq(schema.budgets.id, id));
      const existing = existingRows[0];
      if (!existing) return;

      await trx
        .update(schema.budgets)
        .set({ deletedAt: now, syncState: enqueueSync ? 'pending' : existing.syncState })
        .where(eq(schema.budgets.id, id));

      if (enqueueSync) {
        await trx.insert(schema.syncOutbox).values({
          id: generateId(),
          entityType: 'budget',
          entityId: id,
          operation: 'delete',
          payloadJson: '{}',
          baseRevision: existing.revision,
          createdAt: now,
          retryCount: 0,
        });
      }
    });
  }

  /**
   * Checks monthly rollover and evaluates 80%, 100%, 120% thresholds.
   * Crossing 120% marks 80% and 100% as sent so lower alerts don't double-fire.
   */
  async checkAndTriggerAlerts(now: Date = new Date()): Promise<void> {
    const all = await this.getAllBudgets();
    const curStart = startOfMonth(now);
    const curEnd = endOfMonth(now);

    for (const budget of all) {
      let active = budget;
      if (budget.period === 'monthly' && budget.periodEnd.getTime() < now.getTime()) {
        active = {
          ...budget,
          periodStart: curStart,
          periodEnd: curEnd,
          alertSentAt80: false,
          alertSentAt100: false,
          alertSentAt120: false,
        };
        await this.db
          .update(schema.budgets)
          .set({
            periodStart: curStart,
            periodEnd: curEnd,
            alertSentAt80: false,
            alertSentAt100: false,
            alertSentAt120: false,
          })
          .where(eq(schema.budgets.id, budget.id));
      }

      const spent = await this.computeSpentForBudget({
        categoryId: active.categoryId,
        householdId: active.householdId ?? null,
        periodStart: active.periodStart,
        periodEnd: active.periodEnd,
      });

      const spentScaled = parseScaledAmount(spent);
      const limitScaled = parseScaledAmount(active.amountLimit);
      if (limitScaled <= 0n) continue;

      const t120 = (limitScaled * 12n) / 10n;
      const t100 = limitScaled;
      const t80 = (limitScaled * 8n) / 10n;
      const catName = active.category?.name ?? 'Ngân sách';

      if (spentScaled >= t120 && !active.alertSentAt120) {
        await this.notifier?.showBudgetAlert({
          id: `budget_${active.id}_120`,
          title: `Vượt ngân sách nghiêm trọng: ${catName}`,
          body: `Đã vượt 120% hạn mức ${catName}`,
        });
        await this.db
          .update(schema.budgets)
          .set({ alertSentAt80: true, alertSentAt100: true, alertSentAt120: true })
          .where(eq(schema.budgets.id, active.id));
      } else if (spentScaled >= t100 && !active.alertSentAt100) {
        await this.notifier?.showBudgetAlert({
          id: `budget_${active.id}_100`,
          title: `Đã chạm 100% ngân sách: ${catName}`,
          body: `Bạn đã dùng hết hạn mức ${catName}`,
        });
        await this.db
          .update(schema.budgets)
          .set({ alertSentAt80: true, alertSentAt100: true })
          .where(eq(schema.budgets.id, active.id));
      } else if (spentScaled >= t80 && !active.alertSentAt80) {
        await this.notifier?.showBudgetAlert({
          id: `budget_${active.id}_80`,
          title: `Cảnh báo 80% ngân sách: ${catName}`,
          body: `Bạn sắp chạm hạn mức ${catName}`,
        });
        await this.db
          .update(schema.budgets)
          .set({ alertSentAt80: true })
          .where(eq(schema.budgets.id, active.id));
      }
    }
  }

  // Tính tổng chi tiêu theo danh mục, tách biệt giao dịch cá nhân và giao dịch chia sẻ của nhóm
  private async computeSpentForBudget(params: {
    categoryId: string;
    householdId: string | null;
    periodStart: Date;
    periodEnd: Date;
  }): Promise<string> {
    // Quy tắc tách biệt quyền riêng tư: ngân sách nhóm chỉ cộng giao dịch isShared=true, ngân sách cá nhân loại trừ giao dịch đã chia sẻ của thành viên khác
    const privacyCondition = params.householdId
      ? and(
          eq(schema.transactions.isShared, true),
          eq(schema.transactions.householdId, params.householdId),
        )
      : or(
          isNull(schema.transactions.createdByUserId),
          eq(schema.transactions.isShared, false),
        );

    const rows: TransactionRow[] = await this.db
      .select()
      .from(schema.transactions)
      .where(
        and(
          isNull(schema.transactions.deletedAt),
          eq(schema.transactions.categoryId, params.categoryId),
          eq(schema.transactions.type, 'expense'),
          eq(schema.transactions.status, 'confirmed'),
          gte(schema.transactions.occurredAt, params.periodStart),
          lte(schema.transactions.occurredAt, params.periodEnd),
          privacyCondition,
        ),
      );

    return formatCanonicalDecimal(
      parseScaledAmount(sumMoney(rows.map((r) => normalizeCanonicalDecimal(r.amount)))),
    );
  }

  private mapRow(row: BudgetRow, category: Category | null): Budget {
    const thresholds = parseAlertThresholds(row.alertThresholds);
    return {
      id: row.id,
      categoryId: row.categoryId,
      householdId: row.householdId,
      period: (row.period as BudgetPeriod) || 'monthly',
      amountLimit: normalizeCanonicalDecimal(row.amountLimit),
      alertThresholds: thresholds,
      alertSentAt80: row.alertSentAt80,
      alertSentAt100: row.alertSentAt100,
      alertSentAt120: row.alertSentAt120,
      periodStart: row.periodStart,
      periodEnd: row.periodEnd,
      revision: row.revision,
      deletedAt: row.deletedAt,
      syncState: (row.syncState as Budget['syncState']) || 'synced',
      lastSyncedAt: row.lastSyncedAt,
      category,
    };
  }
}
