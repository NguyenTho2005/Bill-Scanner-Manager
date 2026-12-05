/**
 * Vietnamese text normalization and fuzzy matching utilities.
 * Direct 1:1 behavioral port of bill_tracker/lib/core/utils/vietnamese_text_utils.dart.
 * All processing happens on-device.
 */

const FROM_CHARS = [
  'à', 'á', 'ạ', 'ả', 'ã', 'â', 'ầ', 'ấ', 'ậ', 'ẩ', 'ẫ', 'ă', 'ằ', 'ắ', 'ặ', 'ẳ', 'ẵ',
  'è', 'é', 'ẹ', 'ẻ', 'ẽ', 'ê', 'ề', 'ế', 'ệ', 'ể', 'ễ',
  'ì', 'í', 'ị', 'ỉ', 'ĩ',
  'ò', 'ó', 'ọ', 'ỏ', 'õ', 'ô', 'ồ', 'ố', 'ộ', 'ổ', 'ỗ', 'ơ', 'ờ', 'ớ', 'ợ', 'ở', 'ỡ',
  'ù', 'ú', 'ụ', 'ủ', 'ũ', 'ư', 'ừ', 'ứ', 'ự', 'ử', 'ữ',
  'ỳ', 'ý', 'ỵ', 'ỷ', 'ỹ',
  'đ',
  'À', 'Á', 'Ạ', 'Ả', 'Ã', 'Â', 'Ầ', 'Ấ', 'Ậ', 'Ẩ', 'Ẫ', 'Ă', 'Ằ', 'Ắ', 'Ặ', 'Ẳ', 'Ẵ',
  'È', 'É', 'Ẹ', 'Ẻ', 'Ẽ', 'Ê', 'Ề', 'Ế', 'Ệ', 'Ể', 'Ễ',
  'Ì', 'Í', 'Ị', 'Ỉ', 'Ĩ',
  'Ò', 'Ó', 'Ọ', 'Ỏ', 'Õ', 'Ô', 'Ồ', 'Ố', 'Ộ', 'Ổ', 'Ỗ', 'Ơ', 'Ờ', 'Ớ', 'Ợ', 'Ở', 'Ỡ',
  'Ù', 'Ú', 'Ụ', 'Ủ', 'Ũ', 'Ư', 'Ừ', 'Ứ', 'Ự', 'Ử', 'Ữ',
  'Ỳ', 'Ý', 'Ỵ', 'Ỷ', 'Ỹ',
  'Đ',
] as const;

const TO_CHARS = [
  'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a',
  'e', 'e', 'e', 'e', 'e', 'e', 'e', 'e', 'e', 'e', 'e',
  'i', 'i', 'i', 'i', 'i',
  'o', 'o', 'o', 'o', 'o', 'o', 'o', 'o', 'o', 'o', 'o', 'o', 'o', 'o', 'o', 'o', 'o',
  'u', 'u', 'u', 'u', 'u', 'u', 'u', 'u', 'u', 'u', 'u',
  'y', 'y', 'y', 'y', 'y',
  'd',
  'A', 'A', 'A', 'A', 'A', 'A', 'A', 'A', 'A', 'A', 'A', 'A', 'A', 'A', 'A', 'A', 'A',
  'E', 'E', 'E', 'E', 'E', 'E', 'E', 'E', 'E', 'E', 'E',
  'I', 'I', 'I', 'I', 'I',
  'O', 'O', 'O', 'O', 'O', 'O', 'O', 'O', 'O', 'O', 'O', 'O', 'O', 'O', 'O', 'O', 'O',
  'U', 'U', 'U', 'U', 'U', 'U', 'U', 'U', 'U', 'U', 'U',
  'Y', 'Y', 'Y', 'Y', 'Y',
  'D',
] as const;

const DIACRITICS_MAP = new Map<string, string>(
  FROM_CHARS.map((ch, idx) => [ch, TO_CHARS[idx] ?? ch]),
);

export function squashWhitespace(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

/**
 * Character-by-character Vietnamese diacritic removal preserving 1:1 character offsets.
 */
export function stripDiacritics(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    out += DIACRITICS_MAP.get(ch) ?? ch;
  }
  return out;
}

export function normalizeVietnamese(input: string): string {
  return squashWhitespace(stripDiacritics(input.toLowerCase()));
}

function levenshtein(a: string, b: string): number {
  const aLen = a.length;
  const bLen = b.length;
  let previous = Array.from({ length: bLen + 1 }, (_, i) => i);
  let current = new Array<number>(bLen + 1).fill(0);

  for (let i = 1; i <= aLen; i++) {
    current[0] = i;
    for (let j = 1; j <= bLen; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const del = (previous[j] ?? 0) + 1;
      const ins = (current[j - 1] ?? 0) + 1;
      const sub = (previous[j - 1] ?? 0) + cost;
      current[j] = Math.min(del, ins, sub);
    }
    const tmp = previous;
    previous = current;
    current = tmp;
  }
  return previous[bLen] ?? 0;
}

export function similarity(a: string, b: string): number {
  const na = normalizeVietnamese(a);
  const nb = normalizeVietnamese(b);
  if (!na && !nb) return 1;
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const dist = levenshtein(na, nb);
  const longest = Math.max(na.length, nb.length);
  return 1 - dist / longest;
}

export function tokenOverlapSimilarity(a: string, b: string): number {
  const tokensA = normalizeVietnamese(a).split(' ').filter(Boolean);
  const tokensB = normalizeVietnamese(b).split(' ').filter(Boolean);
  if (tokensA.length === 0 && tokensB.length === 0) return 1;
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const shortTokens = tokensA.length <= tokensB.length ? tokensA : tokensB;
  const longTokens = shortTokens === tokensA ? [...tokensB] : [...tokensA];

  let matched = 0;
  for (const token of shortTokens) {
    const idx = longTokens.indexOf(token);
    if (idx >= 0) {
      longTokens.splice(idx, 1);
      matched++;
    }
  }
  return matched / shortTokens.length;
}
