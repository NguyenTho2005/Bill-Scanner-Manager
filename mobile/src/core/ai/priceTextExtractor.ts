import { normalizeCanonicalDecimal, type DecimalString } from '@/core/utils/money';

export interface PriceCandidate {
  readonly value: number;
  readonly decimalValue: DecimalString;
  readonly confidence: number;
}

export interface PriceOcrResult {
  readonly rawText: string;
  readonly candidates: readonly PriceCandidate[];
  readonly latencyMs: number;
  readonly confidentValue: PriceCandidate | null;
}

export const PRICE_AUTO_FILL_THRESHOLD = 0.7;

const GROUPED_REGEX = /(?:₫|đ)?\s*([0-9]{1,3}(?:[.,][0-9]{3})+)(?:\s*(?:₫|đ|vnd))?/gi;
const BARE_REGEX = /(?:₫|đ)?\s*([0-9]{4,6})(?:\s*(?:₫|đ|vnd))?(?![0-9])/gi;
const K_SHORTHAND_REGEX =
  /(?:₫|đ)?\s*([0-9]{1,3}(?:[.,][0-9]{1,2})?)\s*[kK](?:\s*(?:₫|đ|vnd))?(?![a-zA-Z0-9])/g;

function parseNumber(token: string): number | null {
  const clean = token.replace(/[.,]/g, '');
  const val = Number.parseFloat(clean);
  return Number.isFinite(val) ? val : null;
}

export function extractPriceCandidates(rawText: string): PriceCandidate[] {
  const found: PriceCandidate[] = [];

  const add = (value: number, confidence: number) => {
    if (value < 100 || value > 100_000_000) return;
    const existingIdx = found.findIndex((c) => c.value === value);
    if (existingIdx >= 0) {
      if (confidence > (found[existingIdx]?.confidence ?? 0)) {
        found[existingIdx] = {
          value,
          decimalValue: normalizeCanonicalDecimal(Math.round(value)),
          confidence,
        };
      }
      return;
    }
    found.push({
      value,
      decimalValue: normalizeCanonicalDecimal(Math.round(value)),
      confidence,
    });
  };

  for (const m of rawText.matchAll(GROUPED_REGEX)) {
    const val = parseNumber(m[1] ?? '');
    if (val !== null) {
      const hasSymbol = /[₫đvnd]/i.test(m[0] ?? '');
      add(val, hasSymbol ? 0.9 : 0.8);
    }
  }

  for (const m of rawText.matchAll(BARE_REGEX)) {
    const val = parseNumber(m[1] ?? '');
    if (val !== null) {
      const hasSymbol = /[₫đvnd]/i.test(m[0] ?? '');
      add(val, hasSymbol ? 0.75 : 0.55);
    }
  }

  for (const m of rawText.matchAll(K_SHORTHAND_REGEX)) {
    const numToken = (m[1] ?? '').replace(',', '.');
    const val = Number.parseFloat(numToken);
    if (Number.isFinite(val)) {
      add(Math.round(val * 1000), 0.7);
    }
  }

  found.sort((a, b) => {
    const byConf = b.confidence - a.confidence;
    return byConf !== 0 ? byConf : b.value - a.value;
  });
  return found;
}

export function buildPriceOcrResult(rawText: string, latencyMs: number): PriceOcrResult {
  const candidates = extractPriceCandidates(rawText);
  const confident = candidates.filter((c) => c.confidence >= PRICE_AUTO_FILL_THRESHOLD);
  return {
    rawText,
    candidates,
    latencyMs,
    confidentValue: confident.length === 1 ? (confident[0] ?? null) : null,
  };
}
