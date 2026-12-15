import { normalizeCanonicalDecimal, parseScaledAmount, type DecimalString } from '@/core/utils/money';
import { normalizeVietnamese, stripDiacritics } from '@/core/utils/vietnameseText';
import { extractVietnameseAmount } from '@/features/transaction/domain/vietnameseQueryParser';
import type { Category } from '@/features/transaction/domain/entities/types';
import { AssistantNlu, categoryIdForKeyword, stripTimePhrases } from './assistantNlu';
import type { TransactionDraft } from './entities/assistant';

const AMOUNT_TOKEN = /(\d+(?:[.,]\d+)*)\s*(nghin|ngan|k|trieu|tr)?/g;

const META_WORDS = [
  'them vao', 'them', 'ghi lai', 'ghi', 'tao', 'giup minh', 'giup', 'minh', 'toi',
  'vua', 'vao', 'luc', 'cho', 'chi', 'het', 'mat', 'thanh toan', 'tra tien', 'so tien', 'khoan',
];

const INCOME_HINTS = [
  'nhan duoc', 'nhan tien', 'luong', 'thu nhap', 'duoc tra', 'hoan tien', 'ban duoc', 'thuong',
];

// Chuyển câu nhập tự nhiên (VD: "cà phê 45k hôm qua") thành bản nháp giao dịch để xác nhận
export class ChatExpenseDraftParser {
  constructor(private readonly categories: readonly Category[]) {}

  parse(input: string, now: Date = new Date()): TransactionDraft | null {
    const flat = stripDiacritics(input.toLowerCase());
    const normalized = normalizeVietnamese(input);
    const stripped = stripTimePhrases(flat);
    const amount = this.pickAmount(stripped) ?? extractVietnameseAmount(stripped);

    if (!amount || parseScaledAmount(amount) <= 0n) {
      return null;
    }

    const note = this.extractNote(input, flat);
    const isIncome = INCOME_HINTS.some((h) => normalized.includes(h));
    const category = this.guessCategory(note, normalized);
    const occurredAt = this.resolveDate(normalized, now);

    return {
      amount: normalizeCanonicalDecimal(amount),
      categoryId: category.id,
      categoryName: category.name,
      occurredAt,
      note: note || null,
      type: isIncome ? 'income' : 'expense',
      status: 'pending',
    };
  }

  private pickAmount(text: string): DecimalString | null {
    let best: DecimalString | null = null;
    let bestScore = -1;

    for (const m of text.matchAll(AMOUNT_TOKEN)) {
      const token = m[0] ?? '';
      const unit = m[2];
      const value = extractVietnameseAmount(token);
      if (!value) continue;
      const scaled = parseScaledAmount(value);
      if (scaled <= 0n) continue;

      let score = 0;
      if (unit) score = 2;
      else if (scaled >= 1000n * 10_000n) score = 1;

      if (score > bestScore || (score === bestScore && best !== null && scaled > parseScaledAmount(best))) {
        best = value;
        bestScore = score;
      }
    }
    return best;
  }

  private extractNote(input: string, flat: string): string {
    const ranges: { start: number; end: number }[] = [];
    const addRegex = (rx: RegExp, target: string) => {
      for (const m of target.matchAll(rx)) {
        if (m.index !== undefined) ranges.push({ start: m.index, end: m.index + m[0].length });
      }
    };

    addRegex(
      /(hom kia|hom qua|hom nay|tuan truoc|tuan nay|thang truoc|thang nay|nam ngoai|nam nay|gan day|moi nhat)/g,
      flat,
    );
    addRegex(/thang\s*\d{1,2}/g, flat);
    addRegex(/\d+\s*(ngay|tuan|thang)\s*(qua|gan day|truoc|tro lai)/g, flat);

    for (const m of flat.matchAll(AMOUNT_TOKEN)) {
      const token = m[0] ?? '';
      const unit = m[2];
      const value = extractVietnameseAmount(token);
      const scaled = value ? parseScaledAmount(value) : 0n;
      if (!unit && scaled < 1000n * 10_000n) continue;
      if (m.index !== undefined) ranges.push({ start: m.index, end: m.index + token.length });
    }

    ranges.sort((a, b) => b.start - a.start);
    let note = input;
    for (const r of ranges) {
      if (r.start >= 0 && r.end <= note.length) {
        note = `${note.slice(0, r.start)} ${note.slice(r.end)}`;
      }
    }

    const flatNote = stripDiacritics(note.toLowerCase());
    const fillerRanges: { start: number; end: number }[] = [];
    for (const word of META_WORDS) {
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      for (const m of flatNote.matchAll(new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, 'g'))) {
        if (m.index !== undefined) {
          fillerRanges.push({ start: m.index, end: m.index + m[0].length });
        }
      }
    }
    fillerRanges.sort((a, b) => b.start - a.start);
    for (const r of fillerRanges) {
      if (r.start >= 0 && r.end <= note.length) {
        note = `${note.slice(0, r.start)} ${note.slice(r.end)}`;
      }
    }

    const cleaned = note
      .replace(/\s+/g, ' ')
      .replace(/^[\s,.\-–]+|[\s,.\-–]+$/g, '')
      .trim();
    if (cleaned.length < 2) return '';
    return cleaned[0]!.toUpperCase() + cleaned.slice(1);
  }

  private guessCategory(note: string, normalized: string): Category {
    const nlu = new AssistantNlu(this.categories);
    const direct = nlu.resolveCategory(normalizeVietnamese(note));
    if (direct) return direct;

    const hinted = categoryIdForKeyword(normalizeVietnamese(`${note} ${normalized}`));
    if (hinted) {
      const found = this.categories.find((c) => c.id === hinted);
      if (found) return found;
    }

    return (
      this.categories.find((c) => c.id === 'other') ??
      this.categories[0] ?? {
        id: 'other',
        name: 'Khác',
        icon: 'more_horiz',
        colorValue: 0xff9e9e9e,
        isSystem: true,
        sortOrder: 10,
        revision: 0,
        syncState: 'synced',
      }
    );
  }

  private resolveDate(normalized: string, now: Date): Date {
    if (normalized.includes('hom qua')) return new Date(now.getTime() - 86_400_000);
    if (normalized.includes('hom kia')) return new Date(now.getTime() - 2 * 86_400_000);
    if (normalized.includes('thang truoc')) {
      return new Date(now.getFullYear(), now.getMonth() - 1, now.getDate(), now.getHours(), now.getMinutes());
    }
    return now;
  }
}
