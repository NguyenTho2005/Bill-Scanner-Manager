import { and, asc, eq, lte } from 'drizzle-orm';
import * as schema from '@/core/database/schema';
import type { RecurringRuleRow } from '@/core/database/types';
import { generateId } from '@/core/utils/id';
import { normalizeCanonicalDecimal } from '@/core/utils/money';
import type {
  RecurringFrequency,
  RecurringRule,
  Transaction,
  TransactionType,
} from '../domain/entities/types';
import type {
  RecurringTransactionRepository,
  TransactionRepository,
} from '../domain/repositories';
import { computeNextRunAt } from '../domain/recurringSchedule';

function mapRuleRow(row: RecurringRuleRow): RecurringRule {
  return {
    id: row.id,
    amount: normalizeCanonicalDecimal(row.amount),
    type: row.type as TransactionType,
    currency: row.currency,
    categoryId: row.categoryId,
    merchant: row.merchant,
    note: row.note,
    frequency: row.frequency as RecurringFrequency,
    dayOfMonth: row.dayOfMonth,
    dayOfWeek: row.dayOfWeek,
    startDate: row.startDate,
    endDate: row.endDate,
    nextRunAt: row.nextRunAt,
    isActive: row.isActive,
    createdAt: row.createdAt,
  };
}

// Repository lưu trữ các quy tắc giao dịch định kỳ trong SQLite
export class DrizzleRecurringRepository implements RecurringTransactionRepository {
  constructor(private readonly db: any) {}

  async getAllRules(): Promise<RecurringRule[]> {
    const rows: RecurringRuleRow[] = await this.db
      .select()
      .from(schema.recurringRules)
      .orderBy(asc(schema.recurringRules.nextRunAt));
    return rows.map(mapRuleRow);
  }

  async getDueRules(now: Date): Promise<RecurringRule[]> {
    const rows: RecurringRuleRow[] = await this.db
      .select()
      .from(schema.recurringRules)
      .where(
        and(
          eq(schema.recurringRules.isActive, true),
          lte(schema.recurringRules.nextRunAt, now),
        ),
      )
      .orderBy(asc(schema.recurringRules.nextRunAt));
    return rows.map(mapRuleRow);
  }

  async getRuleById(id: string): Promise<RecurringRule | null> {
    const rows: RecurringRuleRow[] = await this.db
      .select()
      .from(schema.recurringRules)
      .where(eq(schema.recurringRules.id, id));
    return rows[0] ? mapRuleRow(rows[0]) : null;
  }

  async saveRule(rule: RecurringRule): Promise<void> {
    const canonicalAmount = normalizeCanonicalDecimal(rule.amount);
    await this.db
      .insert(schema.recurringRules)
      .values({
        id: rule.id,
        amount: canonicalAmount,
        type: rule.type,
        currency: rule.currency,
        categoryId: rule.categoryId,
        merchant: rule.merchant ?? null,
        note: rule.note ?? null,
        frequency: rule.frequency,
        dayOfMonth: rule.dayOfMonth ?? null,
        dayOfWeek: rule.dayOfWeek ?? null,
        startDate: rule.startDate,
        endDate: rule.endDate ?? null,
        nextRunAt: rule.nextRunAt,
        isActive: rule.isActive,
        createdAt: rule.createdAt,
      })
      .onConflictDoUpdate({
        target: schema.recurringRules.id,
        set: {
          amount: canonicalAmount,
          type: rule.type,
          currency: rule.currency,
          categoryId: rule.categoryId,
          merchant: rule.merchant ?? null,
          note: rule.note ?? null,
          frequency: rule.frequency,
          dayOfMonth: rule.dayOfMonth ?? null,
          dayOfWeek: rule.dayOfWeek ?? null,
          startDate: rule.startDate,
          endDate: rule.endDate ?? null,
          nextRunAt: rule.nextRunAt,
          isActive: rule.isActive,
        },
      });
  }

  async deleteRule(id: string): Promise<void> {
    await this.db.delete(schema.recurringRules).where(eq(schema.recurringRules.id, id));
  }
}

export interface RecurringNotifier {
  showRecurringAlert(params: {
    id: string;
    title: string;
    body: string;
    transactionId: string;
  }): Promise<void>;
}

// Chặn tối đa 500 kỳ lặp cho mỗi quy tắc trong một lần chạy để tránh vòng lặp vô hạn
const MAX_OCCURRENCES_PER_RULE = 500;

// Bộ thực thi quy tắc định kỳ idempotent: tự sinh giao dịch đến hạn khi mở app
export class RecurringTransactionExecutor {
  private runningPromise: Promise<number> | null = null;

  constructor(
    private readonly db: any,
    private readonly recurringRepo: RecurringTransactionRepository,
    private readonly txRepo: TransactionRepository & {
      createTransaction(
        tx: Transaction,
        options?: { readonly media?: any; readonly enqueueSync?: boolean; readonly trx?: any },
      ): Promise<void>;
    },
    private readonly notifier?: RecurringNotifier,
  ) {}

  async checkAndRunDueRules(now: Date = new Date()): Promise<number> {
    if (this.runningPromise) {
      return this.runningPromise;
    }
    this.runningPromise = this.runDueRulesInternal(now).finally(() => {
      this.runningPromise = null;
    });
    return this.runningPromise;
  }

  private async runDueRulesInternal(now: Date): Promise<number> {
    const rules = await this.recurringRepo.getDueRules(now);
    let totalCreated = 0;

    for (const rule of rules) {
      if (rule.endDate && rule.endDate.getTime() < rule.nextRunAt.getTime()) {
        await this.recurringRepo.saveRule({ ...rule, isActive: false });
        continue;
      }

      let candidate = rule.nextRunAt;
      let guard = 0;
      const createdForRule: Transaction[] = [];

      await this.db.transaction(async (trx: typeof this.db) => {
        while (
          candidate.getTime() <= now.getTime() &&
          (!rule.endDate || candidate.getTime() <= rule.endDate.getTime()) &&
          guard < MAX_OCCURRENCES_PER_RULE
        ) {
          const existingRun = await trx
            .select()
            .from(schema.recurringExecutionRuns)
            .where(
              and(
                eq(schema.recurringExecutionRuns.ruleId, rule.id),
                eq(schema.recurringExecutionRuns.scheduledOccurrence, candidate),
              ),
            );

          if (existingRun.length === 0) {
            const txId = generateId();
            const tx: Transaction = {
              id: txId,
              type: rule.type,
              amount: rule.amount,
              currency: rule.currency,
              categoryId: rule.categoryId,
              merchant: rule.merchant ?? null,
              occurredAt: candidate,
              note: rule.note ?? null,
              paymentMethod: null,
              source: 'recurring',
              status: 'confirmed',
              createdAt: candidate,
              updatedAt: candidate,
              revision: 0,
              syncState: 'pending',
              isShared: false,
            };

            await trx
              .insert(schema.recurringExecutionRuns)
              .values({
                ruleId: rule.id,
                scheduledOccurrence: candidate,
                transactionId: txId,
                executedAt: now,
              })
              .onConflictDoNothing();

            await this.txRepo.createTransaction(tx, { trx });
            createdForRule.push(tx);
            totalCreated++;
          }

          candidate = computeNextRunAt(rule, candidate);
          guard++;
        }

        const expired = Boolean(rule.endDate && candidate.getTime() > rule.endDate.getTime());
        await trx
          .update(schema.recurringRules)
          .set({
            nextRunAt: candidate,
            isActive: expired ? false : rule.isActive,
          })
          .where(eq(schema.recurringRules.id, rule.id));
      });

      const first = createdForRule[0];
      if (first) {
        await this.notifier?.showRecurringAlert({
          id: `recurring_${rule.id}_${first.id}`,
          title: `Giao dịch định kỳ (${rule.frequency})`,
          body: `${rule.merchant ?? rule.categoryId}`,
          transactionId: first.id,
        });
      }
    }

    return totalCreated;
  }
}
