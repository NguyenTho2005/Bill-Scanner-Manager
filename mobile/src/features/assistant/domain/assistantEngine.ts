import { toDisplayDate, toDisplayDateTime } from '@/core/utils/date';
import {
  formatCanonicalDecimal,
  parseScaledAmount,
  subtractMoney,
  sumMoney,
  toVnd,
} from '@/core/utils/money';
import type { DrizzleBudgetRepository } from '@/features/budget/data/budgetRepositoryImpl';
import type { DrizzleReportRepository } from '@/features/reports/data/reportRepositoryImpl';
import type {
  CategoryRepository,
  TransactionRepository,
} from '@/features/transaction/domain/repositories';
import { AssistantNlu, type AssistantQuery } from './assistantNlu';
import { ChatExpenseDraftParser } from './chatExpenseDraftParser';
import type { AssistantReply, MetricRow } from './entities/assistant';

const DEFAULT_SUGGESTIONS = [
  'Tháng này tôi tiêu bao nhiêu?',
  'Top 5 khoản chi lớn nhất',
  'Chi tiêu theo danh mục',
  'Ngân sách còn lại',
];

// Bộ xử lý trợ lý chi tiêu cục bộ: phân loại ý định NLU và truy vấn số liệu từ SQLite
export class AssistantEngine {
  constructor(
    private readonly txRepo: TransactionRepository,
    private readonly categoryRepo: CategoryRepository,
    private readonly reportRepo: DrizzleReportRepository,
    private readonly budgetRepo: DrizzleBudgetRepository,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async understand(input: string): Promise<AssistantQuery> {
    const categories = await this.categoryRepo.getAllCategories();
    return new AssistantNlu(categories).parse(input, this.clock());
  }

  // Điều phối ý định người dùng sang bộ xử lý thống kê, ngân sách hoặc tạo nháp giao dịch
  async respondTo(query: AssistantQuery): Promise<AssistantReply> {
    switch (query.intent) {
      case 'greeting':
        return {
          text:
            'Chào bạn! Mình là trợ lý chi tiêu của BillTracker.\n\n' +
            'Mình trả lời hoàn toàn trên máy: tổng chi, danh mục, ngân sách, ' +
            'so sánh tháng, và có thể ghi giao dịch nhanh như "cà phê 45k".',
          blocks: [],
          suggestions: [
            'Tháng này tôi tiêu bao nhiêu?',
            'Top 5 khoản chi lớn nhất',
            'Ngân sách còn lại',
            'Cà phê 45k',
          ],
          isLocal: true,
        };
      case 'help':
        return {
          text:
            'Mình làm được những việc sau, tất cả xử lý trên thiết bị:\n' +
            '• Tổng chi/thu: "tháng này tôi tiêu bao nhiêu?"\n' +
            '• Khoản lớn nhất: "top 5 khoản chi tháng trước"\n' +
            '• Phân bổ danh mục: "chi tiêu theo danh mục"\n' +
            '• Ngân sách: "ngân sách còn lại bao nhiêu?"\n' +
            '• So sánh: "so với tháng trước thế nào?"\n' +
            '• Ghi nhanh: "cà phê 45k", "grab 60k hôm qua"\n' +
            '• Hỗ trợ: "báo lỗi", "góp ý"',
          blocks: [],
          suggestions: DEFAULT_SUGGESTIONS,
          isLocal: true,
        };
      case 'total_spend':
        return this.handleTotal(query);
      case 'income_report':
        return this.handleIncome(query);
      case 'top_expenses':
        return this.handleTop(query);
      case 'category_breakdown':
        return this.handleBreakdown(query);
      case 'count_transactions':
        return this.handleCount(query);
      case 'compare_months':
        return this.handleCompare(query);
      case 'budget_status':
        return this.handleBudgets();
      case 'recent_transactions':
        return this.handleRecent(query);
      case 'create_transaction':
        return this.handleDraft(query);
      case 'support':
        return {
          text:
            'Bạn cần hỗ trợ gì cứ nhắn thẳng vào đây nhé — góp ý và báo lỗi ' +
            'sẽ được lưu cùng thông tin chẩn đoán để bạn gửi đi khi cần.',
          blocks: [
            {
              type: 'note',
              tone: 'info',
              copyable: true,
              text:
                `BillTracker 1.0.0\nThời điểm: ${toDisplayDateTime(this.clock())}\n` +
                'Chế độ dữ liệu: local-only (SQLite)',
            },
          ],
          suggestions: ['Hướng dẫn sử dụng', 'Tháng này tôi tiêu bao nhiêu?'],
          isLocal: true,
        };
      case 'unknown':
        return {
          text:
            'Mình chưa hiểu ý này. Bạn có thể hỏi về tổng chi, danh mục, ' +
            'ngân sách, so sánh tháng — hoặc ghi nhanh một khoản chi.',
          blocks: [],
          suggestions: [
            'Tháng này tôi tiêu bao nhiêu?',
            'Chi tiêu theo danh mục',
            'Cà phê 45k',
            'Bạn làm được gì?',
          ],
          isLocal: true,
        };
    }
  }

  /**
   * Builds aggregated financial summary ONLY (never raw receipts or full dumps)
   * for optional opt-in cloud LLM follow-ups.
   */
  async buildAggregatedSnapshot(months = 4): Promise<string> {
    const now = this.clock();
    const lines: string[] = [`Hôm nay: ${toDisplayDate(now)}`, 'Tiền tệ: VND', 'Tổng theo tháng:'];

    for (let offset = 0; offset < months; offset++) {
      const m = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const rpt = await this.reportRepo.getMonthlyReport(m);
      lines.push(
        `T${rpt.month}/${rpt.year}: chi ${toVnd(rpt.totalExpense)}, thu ${toVnd(rpt.totalIncome)}, ${rpt.categorySpendings.length} danh mục`,
      );
    }

    const current = await this.reportRepo.getMonthlyReport(new Date(now.getFullYear(), now.getMonth(), 1));
    if (current.categorySpendings.length > 0) {
      lines.push('Chi tiết tháng này theo danh mục:');
      for (const item of current.categorySpendings.slice(0, 8)) {
        lines.push(
          `- ${item.category.name}: ${toVnd(item.amount)} (${item.percentage.toFixed(1)}%, ${item.transactionCount} giao dịch)`,
        );
      }
    }

    const budgets = await this.budgetRepo.getBudgetProgressList(now);
    if (budgets.length > 0) {
      lines.push('Ngân sách tháng này:');
      for (const b of budgets) {
        lines.push(
          `- ${b.category.name}: đã chi ${toVnd(b.spentAmount)} / hạn mức ${toVnd(b.budget.amountLimit)} (${b.percent}%)`,
        );
      }
    }

    return lines.join('\n');
  }

  private async handleTotal(query: AssistantQuery): Promise<AssistantReply> {
    const all = await this.txRepo.getTransactions({
      startDate: query.timeframe.start,
      endDate: query.timeframe.endInclusive,
      categoryId: query.category?.id ?? null,
    });
    const scope = query.category ? ` cho ${query.category.name.toLowerCase()}` : '';
    if (all.length === 0) {
      return {
        text: `Trong ${query.timeframe.label.toLowerCase()} mình chưa thấy giao dịch nào${scope}.`,
        blocks: [],
        suggestions: ['Cà phê 45k', 'Bạn làm được gì?'],
        isLocal: true,
      };
    }

    const expenses = all.filter((t) => t.type === 'expense');
    const incomes = all.filter((t) => t.type === 'income');
    const expTotal = sumMoney(expenses.map((t) => t.amount));
    const incTotal = sumMoney(incomes.map((t) => t.amount));
    const net = subtractMoney(incTotal, expTotal);

    const rows: MetricRow[] = [
      { label: `Tổng chi${scope}`, value: toVnd(expTotal), hint: `${expenses.length} giao dịch` },
    ];
    if (!query.category) {
      rows.push({ label: 'Tổng thu', value: toVnd(incTotal) });
      rows.push({ label: 'Chênh lệch thu - chi', value: toVnd(net) });
    }

    return {
      text: `Trong ${query.timeframe.label.toLowerCase()}, bạn đã chi ${toVnd(expTotal)}${scope} qua ${expenses.length} giao dịch.`,
      blocks: [{ type: 'metrics', title: 'Tổng quan', rows }],
      suggestions: DEFAULT_SUGGESTIONS,
      isLocal: true,
    };
  }

  private async handleIncome(query: AssistantQuery): Promise<AssistantReply> {
    const incomes = await this.txRepo.getTransactions({
      startDate: query.timeframe.start,
      endDate: query.timeframe.endInclusive,
      categoryId: query.category?.id ?? null,
      type: 'income',
    });
    if (incomes.length === 0) {
      return {
        text: `Trong ${query.timeframe.label.toLowerCase()} mình chưa thấy khoản thu nào.`,
        blocks: [],
        suggestions: ['Tháng này tôi tiêu bao nhiêu?'],
        isLocal: true,
      };
    }
    const total = sumMoney(incomes.map((t) => t.amount));
    return {
      text: `Trong ${query.timeframe.label.toLowerCase()}, bạn ghi nhận ${incomes.length} khoản thu, tổng ${toVnd(total)}.`,
      blocks: [
        {
          type: 'transactions',
          title: 'Các khoản thu',
          items: incomes.slice(0, query.limit).map((t) => ({
            id: t.id,
            title: t.merchant ?? t.note ?? t.category?.name ?? 'Thu nhập',
            categoryName: t.category?.name ?? 'Khác',
            colorValue: t.category?.colorValue ?? 0xff4caf50,
            dateLabel: toDisplayDate(t.occurredAt),
            amountFormatted: toVnd(t.amount),
            isExpense: false,
          })),
          totalFormatted: toVnd(total),
        },
      ],
      suggestions: ['Tháng này tôi tiêu bao nhiêu?', 'Ngân sách còn lại'],
      isLocal: true,
    };
  }

  private async handleTop(query: AssistantQuery): Promise<AssistantReply> {
    const expenses = await this.txRepo.getTransactions({
      startDate: query.timeframe.start,
      endDate: query.timeframe.endInclusive,
      categoryId: query.category?.id ?? null,
      type: 'expense',
    });
    if (expenses.length === 0) {
      return {
        text: `Chưa có khoản chi nào trong ${query.timeframe.label.toLowerCase()}.`,
        blocks: [],
        suggestions: DEFAULT_SUGGESTIONS,
        isLocal: true,
      };
    }
    const sorted = [...expenses].sort((a, b) =>
      parseScaledAmount(b.amount) > parseScaledAmount(a.amount) ? 1 : -1,
    );
    const top = sorted.slice(0, query.limit);
    const topTotal = sumMoney(top.map((t) => t.amount));
    return {
      text: `Top ${top.length} khoản chi lớn nhất trong ${query.timeframe.label.toLowerCase()} tổng ${toVnd(topTotal)}.`,
      blocks: [
        {
          type: 'transactions',
          title: 'Khoản chi lớn nhất',
          items: top.map((t) => ({
            id: t.id,
            title: t.merchant ?? t.note ?? t.category?.name ?? 'Chi tiêu',
            categoryName: t.category?.name ?? 'Khác',
            colorValue: t.category?.colorValue ?? 0xff9e9e9e,
            dateLabel: toDisplayDate(t.occurredAt),
            amountFormatted: toVnd(t.amount),
            isExpense: true,
          })),
          totalFormatted: toVnd(topTotal),
        },
      ],
      suggestions: ['Chi tiêu theo danh mục', 'So với tháng trước'],
      isLocal: true,
    };
  }

  private async handleBreakdown(query: AssistantQuery): Promise<AssistantReply> {
    const expenses = await this.txRepo.getTransactions({
      startDate: query.timeframe.start,
      endDate: query.timeframe.endInclusive,
      type: 'expense',
    });
    if (expenses.length === 0) {
      return {
        text: `Chưa có dữ liệu chi tiêu trong ${query.timeframe.label.toLowerCase()}.`,
        blocks: [],
        suggestions: DEFAULT_SUGGESTIONS,
        isLocal: true,
      };
    }
    const totalScaled = parseScaledAmount(sumMoney(expenses.map((e) => e.amount)));
    const map = new Map<string, { name: string; total: bigint; count: number }>();
    for (const tx of expenses) {
      const name = tx.category?.name ?? 'Khác';
      const cur = map.get(name) ?? { name, total: 0n, count: 0 };
      cur.total += parseScaledAmount(tx.amount);
      cur.count += 1;
      map.set(name, cur);
    }
    const entries = [...map.values()].sort((a, b) => (b.total > a.total ? 1 : -1));
    const rows: MetricRow[] = entries.map((e) => {
      const pct = totalScaled > 0n ? Number((e.total * 100n) / totalScaled) : 0;
      return {
        label: e.name,
        value: toVnd(e.total),
        hint: `${pct}% · ${e.count} giao dịch`,
      };
    });
    return {
      text: `Trong ${query.timeframe.label.toLowerCase()}, ${entries[0]?.name} chiếm nhiều nhất với ${toVnd(entries[0]?.total ?? 0n)}.`,
      blocks: [{ type: 'metrics', title: 'Phân bổ theo danh mục', rows }],
      suggestions: ['Top 5 khoản chi lớn nhất', 'Ngân sách còn lại'],
      isLocal: true,
    };
  }

  private async handleCount(query: AssistantQuery): Promise<AssistantReply> {
    const all = await this.txRepo.getTransactions({
      startDate: query.timeframe.start,
      endDate: query.timeframe.endInclusive,
      categoryId: query.category?.id ?? null,
    });
    const expCount = all.filter((t) => t.type === 'expense').length;
    const incCount = all.filter((t) => t.type === 'income').length;
    return {
      text: `Trong ${query.timeframe.label.toLowerCase()} có ${all.length} giao dịch: ${expCount} khoản chi và ${incCount} khoản thu.`,
      blocks: [],
      suggestions: DEFAULT_SUGGESTIONS,
      isLocal: true,
    };
  }

  private async handleCompare(query: AssistantQuery): Promise<AssistantReply> {
    const currentStart = query.timeframe.start;
    const currentEnd = query.timeframe.endExclusive;
    const spanMs = currentEnd.getTime() - currentStart.getTime();
    const prevStart = query.timeframe.isSingleMonth
      ? new Date(currentStart.getFullYear(), currentStart.getMonth() - 1, 1)
      : new Date(currentStart.getTime() - spanMs);
    const prevEnd = currentStart;

    const curTx = await this.txRepo.getTransactions({
      startDate: currentStart,
      endDate: new Date(currentEnd.getTime() - 1),
      categoryId: query.category?.id ?? null,
      type: 'expense',
    });
    const prevTx = await this.txRepo.getTransactions({
      startDate: prevStart,
      endDate: new Date(prevEnd.getTime() - 1),
      categoryId: query.category?.id ?? null,
      type: 'expense',
    });

    const curTotal = sumMoney(curTx.map((t) => t.amount));
    const prevTotal = sumMoney(prevTx.map((t) => t.amount));
    const diff = subtractMoney(curTotal, prevTotal);
    const diffScaled = parseScaledAmount(diff);
    const prevScaled = parseScaledAmount(prevTotal);
    const pct = prevScaled > 0n ? Number((diffScaled * 100n) / prevScaled) : null;

    return {
      text:
        pct === null
          ? `Kỳ này chi ${toVnd(curTotal)}, kỳ trước chưa có khoản chi nào.`
          : `Kỳ này chi ${toVnd(curTotal)}, kỳ trước ${toVnd(prevTotal)} (${diffScaled >= 0n ? 'tăng' : 'giảm'} ${Math.abs(pct)}%).`,
      blocks: [
        {
          type: 'metrics',
          title: 'So sánh chi tiêu',
          rows: [
            { label: 'Kỳ này', value: toVnd(curTotal) },
            { label: 'Kỳ trước', value: toVnd(prevTotal) },
            { label: 'Chênh lệch', value: toVnd(diff), hint: pct !== null ? `${pct}%` : null },
          ],
        },
      ],
      suggestions: ['Chi tiêu theo danh mục', 'Top 5 khoản chi lớn nhất'],
      isLocal: true,
    };
  }

  private async handleBudgets(): Promise<AssistantReply> {
    const now = this.clock();
    const progress = await this.budgetRepo.getBudgetProgressList(now);
    if (progress.length === 0) {
      return {
        text: `Bạn chưa đặt ngân sách nào cho tháng ${now.getMonth() + 1}.`,
        blocks: [],
        suggestions: ['Tháng này tôi tiêu bao nhiêu?'],
        isLocal: true,
      };
    }
    const rows: MetricRow[] = progress.map((b) => ({
      label: b.category.name,
      value: `${toVnd(b.spentAmount)} / ${toVnd(b.budget.amountLimit)}`,
      hint: b.isExceeded
        ? `Vượt ${toVnd(subtractMoney(b.spentAmount, b.budget.amountLimit))} (${b.percent}%)`
        : `Còn ${toVnd(b.remainingAmount)} (${b.percent}% đã dùng)`,
    }));
    return {
      text: `Bạn đang theo dõi ${progress.length} ngân sách trong tháng ${now.getMonth() + 1}.`,
      blocks: [{ type: 'metrics', title: `Ngân sách tháng ${now.getMonth() + 1}`, rows }],
      suggestions: ['Chi tiêu theo danh mục', 'Top 5 khoản chi lớn nhất'],
      isLocal: true,
    };
  }

  private async handleRecent(query: AssistantQuery): Promise<AssistantReply> {
    const all = await this.txRepo.getTransactions({
      startDate: query.timeframe.start,
      endDate: query.timeframe.endInclusive,
      categoryId: query.category?.id ?? null,
    });
    const recent = all.slice(0, query.limit);
    return {
      text: `${recent.length} giao dịch gần nhất trong ${query.timeframe.label.toLowerCase()}:`,
      blocks: [
        {
          type: 'transactions',
          title: 'Giao dịch gần đây',
          items: recent.map((t) => ({
            id: t.id,
            title: t.merchant ?? t.note ?? t.category?.name ?? 'Giao dịch',
            categoryName: t.category?.name ?? 'Khác',
            colorValue: t.category?.colorValue ?? 0xff9e9e9e,
            dateLabel: toDisplayDate(t.occurredAt),
            amountFormatted: toVnd(t.amount),
            isExpense: t.type === 'expense',
          })),
        },
      ],
      suggestions: ['Tháng này tôi tiêu bao nhiêu?', 'Chi tiêu theo danh mục'],
      isLocal: true,
    };
  }

  private async handleDraft(query: AssistantQuery): Promise<AssistantReply> {
    const cats = await this.categoryRepo.getAllCategories();
    const draft = new ChatExpenseDraftParser(cats).parse(query.raw, this.clock());
    if (!draft) {
      return {
        text: 'Mình chưa đọc được số tiền. Bạn thử lại theo mẫu: "cà phê 45k", "grab 60k hôm qua".',
        blocks: [],
        suggestions: ['Cà phê 45k', 'Grab 60k hôm qua'],
        isLocal: true,
      };
    }
    const label = draft.type === 'income' ? 'khoản thu' : 'khoản chi';
    return {
      text: `Mình hiểu đây là ${label} ${toVnd(draft.amount)} (${draft.categoryName}) vào ${toDisplayDate(draft.occurredAt)}. Bấm "Lưu giao dịch" để xác nhận nhé.`,
      blocks: [{ type: 'draft', draft }],
      suggestions: [],
      isLocal: true,
    };
  }
}

export function formatCanonicalForTest(val: string) {
  return formatCanonicalDecimal(parseScaledAmount(val));
}
