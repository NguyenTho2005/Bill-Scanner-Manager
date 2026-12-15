import { normalizeCanonicalDecimal, parseScaledAmount } from '@/core/utils/money';
import { similarity, tokenOverlapSimilarity } from '@/core/utils/vietnameseText';
import type { Transaction } from './entities/types';

export interface DuplicateMatch {
  readonly existing: Transaction;
  readonly merchantSimilarity: number;
  readonly hoursApart: number;
}

// Phát hiện giao dịch trùng lặp dựa trên số tiền, khoảng cách thời gian (24h) và tên cửa hàng
export class DuplicateDetector {
// Tham số mặc định: cửa sổ thời gian 24 giờ, ngưỡng giống tên cửa hàng 0.8 và dung sai số tiền 0
  constructor(
    private readonly timeWindowHours = 24,
    private readonly merchantThreshold = 0.8,
    private readonly amountTolerance = '0.0000',
  ) {}

  findDuplicates(
    candidate: Transaction,
    existing: readonly Transaction[],
  ): DuplicateMatch[] {
    const matches: DuplicateMatch[] = [];
    const maxGapMs = this.timeWindowHours * 3_600_000;
    const tol = parseScaledAmount(normalizeCanonicalDecimal(this.amountTolerance));
    const candScaled = parseScaledAmount(candidate.amount);

    for (const other of existing) {
      if (candidate.id === other.id) continue;
      if (candidate.type !== other.type || candidate.currency !== other.currency) continue;
      const diff = candScaled - parseScaledAmount(other.amount);
      if ((diff < 0n ? -diff : diff) > tol) continue;

      const gapMs = Math.abs(candidate.occurredAt.getTime() - other.occurredAt.getTime());
      if (gapMs > maxGapMs) continue;

      const sim = this.merchantSimilarity(candidate, other);
      if (sim < this.merchantThreshold) continue;

      matches.push({
        existing: other,
        merchantSimilarity: sim,
        hoursApart: Math.floor(gapMs / 3_600_000),
      });
    }

    matches.sort((a, b) => {
      const gapA = Math.abs(candidate.occurredAt.getTime() - a.existing.occurredAt.getTime());
      const gapB = Math.abs(candidate.occurredAt.getTime() - b.existing.occurredAt.getTime());
      return gapA - gapB;
    });
    return matches;
  }

  private merchantSimilarity(a: Transaction, b: Transaction): number {
    const ma = a.merchant?.trim();
    const mb = b.merchant?.trim();
    if (ma && mb) {
      return Math.max(similarity(ma, mb), tokenOverlapSimilarity(ma, mb));
    }
    const na = a.note?.trim();
    const nb = b.note?.trim();
    if (na && nb) {
      return Math.max(similarity(na, nb), tokenOverlapSimilarity(na, nb));
    }
    return 0;
  }
}
