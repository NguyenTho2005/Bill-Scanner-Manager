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
import { suggestCategoryFromText } from './categoryMatcher';
import type { PaymentMethod, TransactionType } from './entities/types';
import { parseVietnameseAmountPhrase } from './vietnameseQueryParser';

export interface MultiExpenseDraft {
  readonly id: string;
  readonly title: string;
  readonly amount: DecimalString;
  readonly type: TransactionType;
  readonly categoryId: string;
  readonly occurredAt: Date;
  readonly paymentMethod: PaymentMethod;
  readonly note: string | null;
  readonly rawSegment: string;
}

export interface MultiExpenseParseResult {
  readonly drafts: readonly MultiExpenseDraft[];
  readonly unrecognizedSegments: readonly string[];
}

const INCOME_HINTS = [
  'nhan luong',
  'luong ve',
  'duoc tang',
  'thu nhap',
  'hoan tien',
  'tien thuong',
  'ban duoc',
  'khach chuyen',
];

function resolveDateOffset(normalized: string, baseDate: Date): Date | null {
  const target = new Date(baseDate);
  if (normalized.includes('hom kia')) {
    target.setDate(target.getDate() - 2);
    return target;
  }
  if (normalized.includes('hom qua')) {
    target.setDate(target.getDate() - 1);
    return target;
  }
  if (normalized.includes('hom nay')) {
    return target;
  }
  const dateMatch = /(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(normalized);
  if (dateMatch) {
    const d = Number.parseInt(dateMatch[1] ?? '', 10);
    const m = Number.parseInt(dateMatch[2] ?? '', 10);
    const y = Number.parseInt(dateMatch[3] ?? '', 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2020 && y <= 2035) {
      return new Date(y, m - 1, d, baseDate.getHours(), baseDate.getMinutes(), 0, 0);
    }
  }
  return null;
}

function stripTimeTokens(text: string): string {
  const flat = stripDiacritics(text.toLowerCase());
  const patterns = [
    /\bhom\s+kia\b/g,
    /\bhom\s+qua\b/g,
    /\bhom\s+nay\b/g,
    /\bsang\s+nay\b/g,
    /\btrua\s+nay\b/g,
    /\bchieu\s+nay\b/g,
    /\btoi\s+nay\b/g,
    /\bluc\s+\d{1,2}[:h]\d{0,2}\b/g,
    /\b\d{1,2}[/-]\d{1,2}[/-]\d{4}\b/g,
  ];
  const ranges: { start: number; end: number }[] = [];
  for (const rx of patterns) {
    for (const m of flat.matchAll(rx)) {
      if (m.index !== undefined) {
        ranges.push({ start: m.index, end: m.index + m[0].length });
      }
    }
  }
  ranges.sort((a, b) => b.start - a.start);
  let out = text;
  for (const r of ranges) {
    if (r.start >= 0 && r.end <= out.length) {
      out = `${out.slice(0, r.start)} ${out.slice(r.end)}`;
    }
  }
  return squashWhitespace(out);
}

interface ExtractedAmountHit {
  readonly amount: DecimalString;
  readonly matchStart: number;
  readonly matchEnd: number;
}

function hasLeadingMinus(flat: string, matchIndex: number): boolean {
  const prefix = flat.slice(0, matchIndex);
  return /(?:^|[\s(,;:])-\s*$/.test(prefix);
}

// Trích xuất giá trị tiền tệ từ một vế câu chi tiêu tiếng Việt (hỗ trợ cả "1tr2", "45k5")
function extractAmountFromSegment(segment: string): ExtractedAmountHit | null {
  const flat = stripDiacritics(segment.toLowerCase());

  // 1. Compound shorthand: "1tr2", "2 trieu 5", "1tr25", "1tr500"
  const trCompound = /(\d+)\s*(?:trieu|tr)\s*(\d{1,3})(?![0-9a-zA-Z])/g.exec(flat);
  if (trCompound && trCompound.index !== undefined) {
    if (hasLeadingMinus(flat, trCompound.index)) return null;
    const whole = BigInt(trCompound[1] ?? '0') * 1_000_000n;
    const tailStr = trCompound[2] ?? '0';
    const tailScale =
      tailStr.length === 1 ? 100_000n : tailStr.length === 2 ? 10_000n : 1_000n;
    const total = whole + BigInt(tailStr) * tailScale;
    return {
      amount: formatCanonicalDecimal(total * 10_000n),
      matchStart: trCompound.index,
      matchEnd: trCompound.index + trCompound[0].length,
    };
  }

  // 2. Compound k shorthand: "45k5" -> 45,500
  const kCompound = /(\d+)\s*k\s*(\d)(?![0-9a-zA-Z])/g.exec(flat);
  if (kCompound && kCompound.index !== undefined) {
    if (hasLeadingMinus(flat, kCompound.index)) return null;
    const whole = BigInt(kCompound[1] ?? '0') * 1000n;
    const extra = BigInt(kCompound[2] ?? '0') * 100n;
    return {
      amount: formatCanonicalDecimal((whole + extra) * 10_000n),
      matchStart: kCompound.index,
      matchEnd: kCompound.index + kCompound[0].length,
    };
  }

  // 3. Standard phrase: "45k", "1.5tr", "50 nghin", "120.000d", "120,000 VND", "50000"
  const stdRegex =
    /(\d+(?:[.,]\d+)*)\s*(nghin|ngan|k|trieu|tr|vnd|d\b|đ)?/gi;
  const candidates: ExtractedAmountHit[] = [];
  for (const m of flat.matchAll(stdRegex)) {
    if (m.index === undefined) continue;
    if (hasLeadingMinus(flat, m.index)) continue;
    const full = m[0] ?? '';
    const numStr = m[1] ?? '';
    const unit = m[2]?.toLowerCase() ?? '';
    // Skip tiny bare numbers like "1", "2" without currency unit (likely quantity or time)
    const digitsOnly = numStr.replace(/[.,]/g, '');
    if (!unit && digitsOnly.length < 4) continue;
    const parsed = parseVietnameseAmountPhrase(`${numStr}${unit ? ` ${unit}` : ''}`);
    if (!parsed) continue;
    const scaled = parseScaledAmount(parsed);
    if (scaled < 1000n * 10_000n || scaled > 1_000_000_000n * 10_000n) continue;
    candidates.push({
      amount: normalizeCanonicalDecimal(parsed),
      matchStart: m.index,
      matchEnd: m.index + full.length,
    });
  }

  return candidates[0] ?? null;
}

// Trình phân tách chuỗi thông báo biến động số dư ngân hàng (SMS/notification)
function tryParseBankSms(raw: string, baseDate: Date): MultiExpenseDraft | null {
  const flat = stripDiacritics(raw.toLowerCase());
  const isBankMsg =
    /(?:gd|giao dich|bien dong|so du|tai khoan|\btk\b|\bnd\b\s*:)/.test(flat) &&
    /[+-]\s*\d/.test(flat);
  if (!isBankMsg) return null;

  const amtMatch = /([+-])\s*(\d{1,3}(?:[.,]\d{3})+|\d{4,})(?:\s*(?:vnd|d|đ))?/i.exec(flat);
  if (!amtMatch) return null;

  const sign = amtMatch[1];
  const digits = (amtMatch[2] ?? '').replace(/[.,]/g, '');
  if (!digits) return null;
  const amount = normalizeCanonicalDecimal(digits);

  // Extract description after "ND:" / "Noi dung:"
  const ndMatch = /(?:noi dung|nd)\s*:\s*(.+?)(?:\s+(?:so du|sd|luc|ref|ma gd)\b|$)/i.exec(
    raw,
  );
  const ndText = ndMatch?.[1]?.trim() ?? '';
  const title = ndText || (sign === '+' ? 'Biến động cộng tiền' : 'Biến động trừ tiền');
  const occurredAt = resolveDateOffset(flat, baseDate) ?? baseDate;

  return {
    id: 'draft_bank',
    title,
    amount,
    type: sign === '+' ? 'income' : 'expense',
    categoryId: sign === '+' ? 'other' : suggestCategoryFromText(title),
    occurredAt,
    paymentMethod: 'transfer',
    note: raw.trim(),
    rawSegment: raw.trim(),
  };
}

function splitSegments(input: string): string[] {
  // Replace conjunctions outside numbers with a unique delimiter
  const prepared = input
    .replace(/\r\n/g, '\n')
    .replace(/[\n;]+/g, '\u0000')
    .replace(/,(?!\d)/g, '\u0000')
    .replace(/\s+(?:cộng với|cong voi|sau đó|sau do|với|voi|và|va|rồi|roi|thêm|them)\s+/gi, '\u0000');

  return prepared
    .split('\u0000')
    .map((s) => squashWhitespace(s))
    .filter((s) => s.length > 0);
}

function cleanDraftTitle(segment: string, hit: ExtractedAmountHit): string {
  const withoutAmt = `${segment.slice(0, hit.matchStart)} ${segment.slice(hit.matchEnd)}`;
  const withoutTime = stripTimeTokens(withoutAmt);
  // Trim leading verbs like "chi", "mua", "trả", "hết"
  const cleaned = squashWhitespace(
    withoutTime.replace(/^(?:da\s+|vua\s+|het\s+|chi\s+|tra\s+|dong\s+|mua\s+|uong\s+|an\s+)/i, ''),
  );
  if (!cleaned) return 'Chi tiêu';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/**
 * Parse natural Vietnamese multi-expense text (or bank SMS) into multiple TransactionDrafts.
 * Runs 100% offline.
 */
export function parseMultiExpenseInput(
  input: string,
  now: Date = new Date(),
): MultiExpenseParseResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return { drafts: [], unrecognizedSegments: [] };
  }

  // Check line-by-line or whole text for bank notification format first
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 1) {
    const bankDraft = tryParseBankSms(lines[0]!, now);
    if (bankDraft) {
      return {
        drafts: [{ ...bankDraft, id: 'draft_1' }],
        unrecognizedSegments: [],
      };
    }
  }

  const globalDate = resolveDateOffset(normalizeVietnamese(trimmed), now) ?? now;
  const segments = splitSegments(trimmed);
  const drafts: MultiExpenseDraft[] = [];
  const unrecognizedSegments: string[] = [];

  for (const segment of segments) {
    const bankLine = tryParseBankSms(segment, now);
    if (bankLine) {
      drafts.push({ ...bankLine, id: `draft_${drafts.length + 1}` });
      continue;
    }

    const hit = extractAmountFromSegment(segment);
    if (!hit) {
      unrecognizedSegments.push(segment);
      continue;
    }

    const normSeg = normalizeVietnamese(segment);
    const localDate = resolveDateOffset(normSeg, now) ?? globalDate;
    const isIncome = INCOME_HINTS.some((kw) => normSeg.includes(kw));
    const title = cleanDraftTitle(segment, hit);
    const categoryId = isIncome ? 'other' : suggestCategoryFromText(`${title} ${segment}`);

    drafts.push({
      id: `draft_${drafts.length + 1}`,
      title,
      amount: hit.amount,
      type: isIncome ? 'income' : 'expense',
      categoryId,
      occurredAt: localDate,
      paymentMethod: 'cash',
      note: title,
      rawSegment: segment,
    });
  }

  return { drafts, unrecognizedSegments };
}
