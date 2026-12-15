import { and, desc, eq, gte, isNull, lte, ne } from 'drizzle-orm';
import * as schema from '@/core/database/schema';
import type { CategoryRow, TransactionMediaRow, TransactionRow } from '@/core/database/types';
import { endOfMonth, startOfMonth } from '@/core/utils/date';
import {
  formatCanonicalDecimal,
  normalizeCanonicalDecimal,
  parseScaledAmount,
  subtractMoney,
  type DecimalString,
} from '@/core/utils/money';
import { mapCategoryRow } from '@/features/transaction/data/categoryRepositoryImpl';
import { mapTransactionRow } from '@/features/transaction/data/transactionRepositoryImpl';
import type { Category, Transaction } from '@/features/transaction/domain/entities/types';

export interface CategorySpending {
  readonly category: Category;
  readonly amount: DecimalString;
  readonly percentage: number;
  readonly transactionCount: number;
}

export interface MonthlyTrendPoint {
  readonly year: number;
  readonly month: number;
  readonly label: string;
  readonly totalExpense: DecimalString;
  readonly totalIncome: DecimalString;
}

export interface ReportSummary {
  readonly year: number;
  readonly month: number;
  readonly totalExpense: DecimalString;
  readonly totalIncome: DecimalString;
  readonly netBalance: DecimalString;
  readonly previousMonthExpense: DecimalString;
  readonly momChangePercent: number | null;
  readonly categorySpendings: readonly CategorySpending[];
  readonly topExpenses: readonly Transaction[];
  readonly monthlyTrends: readonly MonthlyTrendPoint[];
}

// Repository tổng hợp số liệu thống kê chi tiêu theo tháng, danh mục và xu hướng 6 tháng
export class DrizzleReportRepository {
  constructor(private readonly db: any) {}

  // Thống kê chi tiêu tháng: tổng thu/chi, chênh lệch MoM, cơ cấu danh mục và top 5 khoản chi
  async getMonthlyReport(month: Date): Promise<ReportSummary> {
    const start = startOfMonth(month);
    const end = endOfMonth(month);

    const prevMonth = new Date(month.getFullYear(), month.getMonth() - 1, 1);
    const prevStart = startOfMonth(prevMonth);
    const prevEnd = endOfMonth(prevMonth);

    const rows: {
      transactions: TransactionRow;
      categories: CategoryRow | null;
      transaction_medias: TransactionMediaRow | null;
    }[] = await this.db
      .select()
      .from(schema.transactions)
      .leftJoin(schema.categories, eq(schema.categories.id, schema.transactions.categoryId))
      .leftJoin(
        schema.transactionMedias,
        eq(schema.transactionMedias.transactionId, schema.transactions.id),
      )
      .where(
        and(
          isNull(schema.transactions.deletedAt),
          ne(schema.transactions.status, 'failed'),
          gte(schema.transactions.occurredAt, start),
          lte(schema.transactions.occurredAt, end),
        ),
      )
      .orderBy(desc(schema.transactions.occurredAt));

    let totalExpenseScaled = 0n;
    let totalIncomeScaled = 0n;
    const catTotals = new Map<string, bigint>();
    const catCounts = new Map<string, number>();
    const catMap = new Map<string, Category>();
    const expenses: Transaction[] = [];

    for (const r of rows) {
      const cat: Category = r.categories
        ? mapCategoryRow(r.categories)
        : {
            id: r.transactions.categoryId,
            name: 'Khác',
            icon: 'more_horiz',
            colorValue: 0xff9e9e9e,
            isSystem: true,
            sortOrder: 10,
            revision: 0,
            syncState: 'synced',
          };
      catMap.set(r.transactions.categoryId, cat);

      const tx = mapTransactionRow(r.transactions, r.categories, r.transaction_medias);
      const scaled = parseScaledAmount(tx.amount);
      if (tx.type === 'expense') {
        totalExpenseScaled += scaled;
        expenses.push(tx);
        catTotals.set(tx.categoryId, (catTotals.get(tx.categoryId) ?? 0n) + scaled);
        catCounts.set(tx.categoryId, (catCounts.get(tx.categoryId) ?? 0) + 1);
      } else {
        totalIncomeScaled += scaled;
      }
    }

    const totalExpense = formatCanonicalDecimal(totalExpenseScaled);
    const totalIncome = formatCanonicalDecimal(totalIncomeScaled);
    const netBalance = subtractMoney(totalIncome, totalExpense);

    const categorySpendings: CategorySpending[] = [];
    for (const [catId, catScaled] of catTotals.entries()) {
      const cat = catMap.get(catId)!;
      const pct =
        totalExpenseScaled > 0n
          ? Number((catScaled * 10_000n) / totalExpenseScaled) / 100
          : 0;
      categorySpendings.push({
        category: cat,
        amount: formatCanonicalDecimal(catScaled),
        percentage: pct,
        transactionCount: catCounts.get(catId) ?? 0,
      });
    }
    // Sắp xếp danh mục chi tiêu giảm dần theo tổng tiền và lấy tối đa 5 khoản chi lớn nhất
    categorySpendings.sort((a, b) =>
      parseScaledAmount(b.amount) > parseScaledAmount(a.amount) ? 1 : -1,
    );

    const topExpenses = [...expenses]
      .sort((a, b) => (parseScaledAmount(b.amount) > parseScaledAmount(a.amount) ? 1 : -1))
      .slice(0, 5);

    const prevRows: TransactionRow[] = await this.db
      .select()
      .from(schema.transactions)
      .where(
        and(
          isNull(schema.transactions.deletedAt),
          eq(schema.transactions.type, 'expense'),
          ne(schema.transactions.status, 'failed'),
          gte(schema.transactions.occurredAt, prevStart),
          lte(schema.transactions.occurredAt, prevEnd),
        ),
      );
    let prevScaled = 0n;
    for (const p of prevRows) {
      prevScaled += parseScaledAmount(normalizeCanonicalDecimal(p.amount));
    }
    const previousMonthExpense = formatCanonicalDecimal(prevScaled);
    // Công thức tính phần trăm tăng/giảm chi tiêu so với tháng trước (MoM)
    const momChangePercent =
      prevScaled > 0n
        ? Number(((totalExpenseScaled - prevScaled) * 1000n) / prevScaled) / 10
        : null;

    // 6-month trend ending at selected month
    const sixMonthsStart = startOfMonth(new Date(month.getFullYear(), month.getMonth() - 5, 1));
    const trendRows: TransactionRow[] = await this.db
      .select()
      .from(schema.transactions)
      .where(
        and(
          isNull(schema.transactions.deletedAt),
          ne(schema.transactions.status, 'failed'),
          gte(schema.transactions.occurredAt, sixMonthsStart),
          lte(schema.transactions.occurredAt, end),
        ),
      );

    const trendMap = new Map<string, { exp: bigint; inc: bigint }>();
    for (const t of trendRows) {
      const k = `${t.occurredAt.getFullYear()}-${t.occurredAt.getMonth() + 1}`;
      const entry = trendMap.get(k) ?? { exp: 0n, inc: 0n };
      const amt = parseScaledAmount(normalizeCanonicalDecimal(t.amount));
      if (t.type === 'expense') entry.exp += amt;
      else entry.inc += amt;
      trendMap.set(k, entry);
    }

    const monthlyTrends: MonthlyTrendPoint[] = [];
    for (let i = 5; i >= 0; i--) {
      const mDate = new Date(month.getFullYear(), month.getMonth() - i, 1);
      const y = mDate.getFullYear();
      const m = mDate.getMonth() + 1;
      const totals = trendMap.get(`${y}-${m}`) ?? { exp: 0n, inc: 0n };
      monthlyTrends.push({
        year: y,
        month: m,
        label: `T${m}`,
        totalExpense: formatCanonicalDecimal(totals.exp),
        totalIncome: formatCanonicalDecimal(totals.inc),
      });
    }

    return {
      year: month.getFullYear(),
      month: month.getMonth() + 1,
      totalExpense,
      totalIncome,
      netBalance,
      previousMonthExpense,
      momChangePercent,
      categorySpendings,
      topExpenses,
      monthlyTrends,
    };
  }
}
