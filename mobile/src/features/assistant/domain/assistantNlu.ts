import { normalizeVietnamese, squashWhitespace } from '@/core/utils/vietnameseText';
import { extractVietnameseAmount } from '@/features/transaction/domain/vietnameseQueryParser';
import type { Category } from '@/features/transaction/domain/entities/types';
import type { DecimalString } from '@/core/utils/money';

export interface AssistantTimeFrame {
  readonly label: string;
  readonly start: Date;
  readonly endExclusive: Date;
  readonly endInclusive: Date;
  readonly isSingleMonth: boolean;
}

export type AssistantIntent =
  | 'greeting'
  | 'help'
  | 'total_spend'
  | 'income_report'
  | 'top_expenses'
  | 'category_breakdown'
  | 'count_transactions'
  | 'compare_months'
  | 'budget_status'
  | 'recent_transactions'
  | 'create_transaction'
  | 'support'
  | 'unknown';

export interface AssistantQuery {
  readonly raw: string;
  readonly normalized: string;
  readonly intent: AssistantIntent;
  readonly timeframe: AssistantTimeFrame;
  readonly category?: Category | null;
  readonly amount?: DecimalString | null;
  readonly limit: number;
}

function makeTimeFrame(label: string, start: Date, endExclusive: Date): AssistantTimeFrame {
  const isSingleMonth =
    start.getDate() === 1 &&
    start.getHours() === 0 &&
    start.getMinutes() === 0 &&
    endExclusive.getDate() === 1 &&
    endExclusive.getHours() === 0;
  return {
    label,
    start,
    endExclusive,
    endInclusive: new Date(endExclusive.getTime() - 1),
    isSingleMonth,
  };
}

function mondayOf(date: Date): Date {
  const jsDay = date.getDay();
  const diff = jsDay === 0 ? 6 : jsDay - 1;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - diff, 0, 0, 0, 0);
}

const KEYWORD_HINTS: Record<string, readonly string[]> = {
  food_drinks: [
    'an', 'uong', 'ca phe', 'coffee', 'tra sua', 'tra', 'com', 'pho', 'bun', 'banh',
    'nha hang', 'quan an', 'do an', 'snack', 'beer', 'bia', 'cf',
  ],
  transport: [
    'xang', 'grab', 'taxi', 'be', 'xe buyt', 'gui xe', 'do xe', 've xe',
    've may bay', 'tau', 'ship hang', 'phi ship',
  ],
  shopping: [
    'mua', 'shop', 'sieu thi', 'quan ao', 'ao', 'giay', 'dep', 'tui',
    'my pham', 'shopee', 'lazada', 'tiki',
  ],
  entertainment: ['phim', 'cinema', 'game', 'karaoke', 'nhac', 'concert', 'gym', 'travel', 'du lich'],
  health: ['thuoc', 'kham', 'benh vien', 'phong kham', 'nha thuoc', 'y te', 'nha khoa', 'bac si'],
  education: ['sach', 'hoc phi', 'khoa hoc', 'truong', 'giao trinh', 'hoc'],
  bills: ['tien dien', 'tien nuoc', 'internet', 'wifi', 'dien thoai', 'hoa don', 'cuoc', 'tien nha', 'phi quan ly'],
  work: ['cong viec', 'van phong', 'in an', 'thiet bi'],
};

export function categoryIdForKeyword(normalized: string): string | null {
  const padded = ` ${normalized} `;
  for (const [catId, words] of Object.entries(KEYWORD_HINTS)) {
    for (const kw of words) {
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`[^a-z0-9]${escaped}[^a-z0-9]`).test(padded)) {
        return catId;
      }
    }
  }
  return null;
}

export function stripTimePhrases(normalized: string): string {
  let result = normalized;
  const phrases = [
    'hom kia', 'hom qua', 'hom nay', 'tuan truoc', 'tuan nay', 'thang truoc',
    'thang nay', 'thang hien tai', 'nam ngoai', 'nam nay', 'gan day', 'moi nhat', 'luc ',
  ];
  for (const p of phrases) {
    result = result.split(p).join(' ');
  }
  result = result.replace(/thang\s*\d{1,2}/g, ' ');
  result = result.replace(/nam\s*20\d{2}/g, ' ');
  result = result.replace(/\d+\s*(ngay|tuan|thang)\s*(qua|gan day|truoc|tro lai)/g, ' ');
  return squashWhitespace(result);
}

// Phân giải cụm từ chỉ khoảng thời gian tiếng Việt (hôm qua, tuần này, tháng N...)
export function resolveAssistantTimeFrame(normalized: string, now: Date): AssistantTimeFrame {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

  if (normalized.includes('hom kia')) {
    const day = addDays(today, -2);
    return makeTimeFrame('Hôm kia', day, addDays(day, 1));
  }
  if (normalized.includes('hom qua')) {
    const day = addDays(today, -1);
    return makeTimeFrame('Hôm qua', day, addDays(day, 1));
  }
  if (normalized.includes('hom nay')) {
    return makeTimeFrame('Hôm nay', today, addDays(today, 1));
  }
  if (normalized.includes('tuan truoc')) {
    const mon = addDays(mondayOf(today), -7);
    return makeTimeFrame('Tuần trước', mon, addDays(mon, 7));
  }
  if (normalized.includes('tuan nay')) {
    const mon = mondayOf(today);
    return makeTimeFrame('Tuần này', mon, addDays(mon, 7));
  }

  const rolling = /(\d+)\s*(ngay|tuan|thang)\s*(?:qua|gan day|truoc|tro lai)/.exec(normalized);
  if (rolling) {
    const count = Number.parseInt(rolling[1] ?? '0', 10);
    const unit = rolling[2] ?? '';
    if (count > 0) {
      if (unit === 'ngay') {
        return makeTimeFrame(`${count} ngày gần đây`, addDays(today, -(count - 1)), addDays(today, 1));
      }
      if (unit === 'tuan') {
        return makeTimeFrame(`${count} tuần gần đây`, addDays(today, -(count * 7 - 1)), addDays(today, 1));
      }
      return makeTimeFrame(
        `${count} tháng gần đây`,
        new Date(now.getFullYear(), now.getMonth() - (count - 1), 1),
        new Date(now.getFullYear(), now.getMonth() + 1, 1),
      );
    }
  }

  if (normalized.includes('thang truoc')) {
    return makeTimeFrame(
      'Tháng trước',
      new Date(now.getFullYear(), now.getMonth() - 1, 1),
      new Date(now.getFullYear(), now.getMonth(), 1),
    );
  }
  if (normalized.includes('thang nay') || normalized.includes('thang hien tai')) {
    return makeTimeFrame(
      'Tháng này',
      new Date(now.getFullYear(), now.getMonth(), 1),
      new Date(now.getFullYear(), now.getMonth() + 1, 1),
    );
  }

  const explicitMonth = /thang\s*(\d{1,2})/.exec(normalized);
  if (explicitMonth) {
    const month = Number.parseInt(explicitMonth[1] ?? '0', 10);
    if (month >= 1 && month <= 12) {
      const year = month <= now.getMonth() + 1 ? now.getFullYear() : now.getFullYear() - 1;
      return makeTimeFrame(
        `Tháng ${month}/${year === now.getFullYear() ? 'nay' : year}`,
        new Date(year, month - 1, 1),
        new Date(year, month, 1),
      );
    }
  }

  if (normalized.includes('nam ngoai')) {
    return makeTimeFrame(
      'Năm ngoái',
      new Date(now.getFullYear() - 1, 0, 1),
      new Date(now.getFullYear(), 0, 1),
    );
  }
  if (normalized.includes('nam nay')) {
    return makeTimeFrame(
      'Năm nay',
      new Date(now.getFullYear(), 0, 1),
      new Date(now.getFullYear() + 1, 0, 1),
    );
  }

  const explicitYear = /nam\s*(20\d{2})/.exec(normalized);
  if (explicitYear) {
    const year = Number.parseInt(explicitYear[1] ?? `${now.getFullYear()}`, 10);
    return makeTimeFrame(`Năm ${year}`, new Date(year, 0, 1), new Date(year + 1, 0, 1));
  }

  return makeTimeFrame(
    'Tháng này',
    new Date(now.getFullYear(), now.getMonth(), 1),
    new Date(now.getFullYear(), now.getMonth() + 1, 1),
  );
}

// Bộ hiểu ngôn ngữ tự nhiên tiếng Việt (NLU) chạy offline cho trợ lý chi tiêu
export class AssistantNlu {
  constructor(private readonly categories: readonly Category[]) {}

  parse(input: string, now: Date = new Date()): AssistantQuery {
    const normalized = normalizeVietnamese(input);
    const timeframe = resolveAssistantTimeFrame(normalized, now);
    const amount = extractVietnameseAmount(stripTimePhrases(normalized));
    const category = this.resolveCategory(normalized);
    const limit = this.resolveLimit(normalized);
    const intent = this.resolveIntent(normalized, amount);

    const resolvedFrame =
      intent === 'compare_months' &&
      /(thang|tuan) truoc|hom qua/.test(normalized) &&
      !/thang\s*\d/.test(normalized)
        ? resolveAssistantTimeFrame('thang nay', now)
        : timeframe;

    return {
      raw: input,
      normalized,
      intent,
      timeframe: resolvedFrame,
      category,
      amount,
      limit,
    };
  }

  resolveCategory(normalized: string): Category | null {
    let best: Category | null = null;
    let bestLen = 0;
    for (const cat of this.categories) {
      const name = normalizeVietnamese(cat.name);
      if (name && normalized.includes(name) && name.length > bestLen) {
        best = cat;
        bestLen = name.length;
      }
    }
    return best;
  }

  // Phân loại câu hỏi vào một trong 13 intent dựa trên từ khóa và số tiền trích xuất
  private resolveIntent(normalized: string, amount: DecimalString | null): AssistantIntent {
    const has = (kws: readonly string[]) => kws.some((k) => normalized.includes(k));

    if (
      has([
        'ho tro', 'lien he', 'phan hoi', 'gop y', 'bao loi', 'bao bug',
        'khieu nai', 'lien lac', 'hotro', 'support', 'feedback',
      ])
    ) {
      return 'support';
    }
    if (
      has([
        'ban la ai', 'lam duoc gi', 'lam gi duoc', 'huong dan', 'giup',
        'giup do', 'tro giup', 'help', 'cach dung', 'vi du',
      ])
    ) {
      return 'help';
    }
    if (has(['ngan sach', 'han muc', 'vuot muc', 'con lai bao nhieu'])) {
      return 'budget_status';
    }
    if (
      has([
        'so sanh', 'so voi', 'chenh lech', 'tang hay giam', 'giam hay tang',
        'nhieu hon thang truoc', 'it hon thang truoc',
      ])
    ) {
      return 'compare_months';
    }
    if (
      has([
        'theo danh muc', 'danh muc nao', 'phan bo', 'chia theo',
        'cac danh muc', 'ty trong', 'ti trong', 'co cau',
      ])
    ) {
      return 'category_breakdown';
    }
    if (has(['top ', 'lon nhat', 'cao nhat', 'dat nhat', 'nhieu nhat', 'chi lon', 'khoan chi lon'])) {
      return 'top_expenses';
    }
    if (
      has([
        'bao nhieu giao dich', 'may giao dich', 'so giao dich',
        'bao nhieu lan', 'dem giao dich', 'so lan',
      ])
    ) {
      return 'count_transactions';
    }
    if (
      normalized.includes('thu nhap') ||
      normalized.includes('nhan duoc') ||
      normalized.includes('kiem duoc') ||
      normalized.includes('tien luong') ||
      normalized.startsWith('luong') ||
      normalized.includes(' thu ')
    ) {
      return 'income_report';
    }
    if (
      [
        'bao nhieu', 'tong', 'het bao nhieu', 'chi tieu', 'tieu', 'chi ',
        'tieu het', 'chi het', 'da chi', 'da tieu', 'tong chi', 'trung binh',
      ].some((k) => normalized.includes(k))
    ) {
      return 'total_spend';
    }
    if (
      has([
        'gan day', 'moi nhat', 'liet ke', 'xem giao dich',
        'nhung giao dich', 'lich su', 'vua chi', 'vua mua',
      ])
    ) {
      return 'recent_transactions';
    }

    const isQuestion = [
      'bao nhieu', 'tong', 'top', 'liet ke', 'danh muc', 'ngan sach', 'so sanh', '?',
    ].some((t) => normalized.includes(t));

    if (amount !== null && !isQuestion) return 'create_transaction';
    if (has(['xin chao', 'chao ban', 'chao ', 'hello', 'hi ban', 'alo'])) return 'greeting';
    if (amount !== null) return 'create_transaction';
    if (!isQuestion && categoryIdForKeyword(normalized) !== null) return 'create_transaction';
    return 'unknown';
  }

  // Giới hạn số kết quả trả về trong khoảng 1..20 (mặc định 5 khi câu hỏi không nêu số lượng)
  private resolveLimit(normalized: string): number {
    const m = /(?:top|(\d+)\s*(?:khoan|giao dich|mon|lan))/.exec(normalized);
    const raw = m?.[1] ?? /\d+/.exec(normalized)?.[0] ?? '';
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return 5;
    return Math.max(1, Math.min(20, parsed));
  }
}
