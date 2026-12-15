import {
  formatCanonicalDecimal,
  normalizeCanonicalDecimal,
  parseScaledAmount,
  type DecimalString,
} from '@/core/utils/money';
import {
  normalizeVietnamese,
  squashWhitespace,
  stripDiacritics,
} from '@/core/utils/vietnameseText';
import type { Category } from './entities/types';

export interface ParsedTransactionQuery {
  readonly isStructured: boolean;
  readonly startDate?: Date | null;
  readonly endDate?: Date | null;
  readonly minAmount?: DecimalString | null;
  readonly maxAmount?: DecimalString | null;
  readonly keyword: string;
}

const TIME_REGEX =
  /(\d+\s+ngay\s+qua|hom\s+nay|hom\s+qua|tuan\s+nay|tuan\s+truoc|thang\s+nay|thang\s+truoc|nam\s+nay|nam\s+ngoai)/g;

const AMOUNT_REGEX =
  /(tren|toi thieu|it hon|nho hon|toi da|duoi|hon|tu|khoang)\s*(\d+(?:[.,]\d+)*)\s*(nghin|ngan|k|trieu|tr)?/g;

const UNIT_REGEX = /\s*(nghin|ngan|k|trieu|tr)\b/;

function mondayOf(date: Date): Date {
  // JS getDay(): 0 = Sun, 1 = Mon ... 6 = Sat
  const jsDay = date.getDay();
  const diffToMon = jsDay === 0 ? 6 : jsDay - 1;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - diffToMon, 0, 0, 0, 0);
}

function endOfDay(start: Date): Date {
  return new Date(start.getFullYear(), start.getMonth(), start.getDate(), 23, 59, 59, 999);
}

function parseTimeRange(normalized: string, now: Date): { start: Date; end: Date } | null {
  const m = new RegExp(TIME_REGEX.source).exec(normalized);
  if (!m) return null;
  const phrase = m[0] ?? '';
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  if (phrase.includes('hom nay')) {
    return { start: today, end: endOfDay(today) };
  }
  if (phrase.includes('hom qua')) {
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    return { start: yesterday, end: endOfDay(yesterday) };
  }
  if (phrase.includes('tuan nay')) {
    const mon = mondayOf(today);
    const sunEnd = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 7, 0, 0, 0, -1);
    return { start: mon, end: sunEnd };
  }
  if (phrase.includes('tuan truoc')) {
    const thisMon = mondayOf(today);
    const lastMon = new Date(thisMon.getFullYear(), thisMon.getMonth(), thisMon.getDate() - 7);
    const lastSunEnd = new Date(thisMon.getTime() - 1);
    return { start: lastMon, end: lastSunEnd };
  }
  if (phrase.includes('thang truoc')) {
    const firstThis = new Date(now.getFullYear(), now.getMonth(), 1);
    const firstLast = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return { start: firstLast, end: new Date(firstThis.getTime() - 1) };
  }
  if (phrase.includes('thang nay')) {
    const firstThis = new Date(now.getFullYear(), now.getMonth(), 1);
    const firstNext = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return { start: firstThis, end: new Date(firstNext.getTime() - 1) };
  }
  if (phrase.includes('nam ngoai')) {
    const firstLast = new Date(now.getFullYear() - 1, 0, 1);
    const firstThis = new Date(now.getFullYear(), 0, 1);
    return { start: firstLast, end: new Date(firstThis.getTime() - 1) };
  }
  if (phrase.includes('nam nay')) {
    const firstThis = new Date(now.getFullYear(), 0, 1);
    const firstNext = new Date(now.getFullYear() + 1, 0, 1);
    return { start: firstThis, end: new Date(firstNext.getTime() - 1) };
  }

  const daysMatch = /(\d+)\s*ngay\s+qua/.exec(phrase);
  const days = Number.parseInt(daysMatch?.[1] ?? '0', 10);
  if (days > 0) {
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1));
    return { start, end: endOfDay(today) };
  }
  return null;
}

// Phân tích cụm từ tiền tệ tiếng Việt ("45k", "1.5tr", "50 nghìn") sang chuỗi thập phân chuẩn
export function parseVietnameseAmountPhrase(phrase: string): DecimalString | null {
  const numMatch = /(\d+(?:[.,]\d+)*)/.exec(phrase);
  if (!numMatch) return null;
  const numberText = numMatch[1] ?? '';
  const digitsOnly = numberText.replace(/[.,]/g, '');
  if (!digitsOnly) return null;

  const unitMatch = UNIT_REGEX.exec(phrase);
  const unit = unitMatch?.[1];
  const hasSepGroups = /[.,]\d{3}/.test(numberText);
  const hasDecimalTail = /[.,]\d{1,2}$/.test(numberText);

  let baseDecimalStr: string;
  if (hasDecimalTail && !hasSepGroups) {
    baseDecimalStr = numberText.replace(',', '.');
  } else {
    baseDecimalStr = digitsOnly;
  }

  const scaledBase = parseScaledAmount(baseDecimalStr);
  let multiplier = 1n;
  if (unit === 'nghin' || unit === 'ngan' || unit === 'k') {
    multiplier = 1000n;
  } else if (unit === 'trieu' || unit === 'tr') {
    multiplier = 1_000_000n;
  }
  return formatCanonicalDecimal(scaledBase * multiplier);
}

export function extractVietnameseAmount(text: string): DecimalString | null {
  const normalized = normalizeVietnamese(text);
  const m = /(\d+(?:[.,]\d+)*)\s*(nghin|ngan|k|trieu|tr)?/.exec(normalized);
  if (!m) return null;
  return parseVietnameseAmountPhrase(m[0] ?? '');
}

function isMaxComparator(comparator: string): boolean {
  const c = stripDiacritics(comparator.trim());
  return c === 'duoi' || c === 'it hon' || c === 'nho hon' || c === 'toi da';
}

// Phân tích truy vấn tìm kiếm tự nhiên tiếng Việt thành bộ lọc thời gian, khoảng tiền và từ khóa
export function parseVietnameseTransactionQuery(
  query: string,
  now: Date = new Date(),
): ParsedTransactionQuery {
  const normalized = normalizeVietnamese(query);
  const timeRange = parseTimeRange(normalized, now);

  let minAmount: DecimalString | null = null;
  let maxAmount: DecimalString | null = null;

  const amountRegex = new RegExp(AMOUNT_REGEX.source, 'g');
  const amountMatches: { start: number; end: number }[] = [];
  for (const m of normalized.matchAll(amountRegex)) {
    const comparator = m[1] ?? '';
    const phrase = m[0] ?? '';
    const val = parseVietnameseAmountPhrase(phrase);
    if (!val) continue;
    if (m.index !== undefined) {
      amountMatches.push({ start: m.index, end: m.index + phrase.length });
    }
    if (isMaxComparator(comparator)) {
      maxAmount = val;
    // Với từ khóa "khoảng X", tạo biên tìm kiếm ±10% (từ 0.9X đến 1.1X)
    } else if (comparator.trim() === 'khoang') {
      const scaled = parseScaledAmount(val);
      minAmount = formatCanonicalDecimal((scaled * 9n) / 10n);
      maxAmount = formatCanonicalDecimal((scaled * 11n) / 10n);
    } else {
      minAmount = val;
    }
  }

  const hasTime = timeRange !== null;
  const hasAmount = minAmount !== null || maxAmount !== null;

  // Strip matched phrases using normalized 1:1 offsets from stripDiacritics(lowercase)
  const flat = stripDiacritics(query.toLowerCase());
  let keyword = query;
  if (hasTime || hasAmount) {
    const ranges: { start: number; end: number }[] = [];
    if (hasTime) {
      for (const m of flat.matchAll(new RegExp(TIME_REGEX.source, 'g'))) {
        if (m.index !== undefined) {
          ranges.push({ start: m.index, end: m.index + m[0].length });
        }
      }
    }
    if (hasAmount) {
      for (const m of flat.matchAll(new RegExp(AMOUNT_REGEX.source, 'g'))) {
        if (m.index !== undefined) {
          ranges.push({ start: m.index, end: m.index + m[0].length });
        }
      }
    }
    ranges.sort((a, b) => b.start - a.start);
    for (const r of ranges) {
      if (r.start >= 0 && r.end <= keyword.length) {
        keyword = `${keyword.slice(0, r.start)} ${keyword.slice(r.end)}`;
      }
    }
  }

  return {
    isStructured: hasTime || hasAmount,
    startDate: timeRange?.start ?? null,
    endDate: timeRange?.end ?? null,
    minAmount: minAmount ? normalizeCanonicalDecimal(minAmount) : null,
    maxAmount: maxAmount ? normalizeCanonicalDecimal(maxAmount) : null,
    keyword: squashWhitespace(keyword),
  };
}

export function resolveCategoryIdFromKeyword(
  keyword: string,
  categories: readonly Category[],
): string | null {
  const key = normalizeVietnamese(keyword);
  if (!key) return null;
  for (const cat of categories) {
    const name = normalizeVietnamese(cat.name);
    if (name === key || name.includes(key) || key.includes(name)) {
      return cat.id;
    }
  }
  return null;
}
