/**
 * Exact decimal money arithmetic preserving PostgreSQL NUMERIC(18,4) semantics.
 * Internally uses scaled BigInt with SCALE = 4 (1 unit = 10_000n micro-units).
 * Avoids IEEE-754 floating-point drift for financial totals and sync payloads.
 */

// Hệ số nhân 10^4 (SCALE = 4) giúp tính toán số tiền chính xác bằng BigInt thay vì số thực
const SCALE = 4;
const FACTOR = 10_000n;

export type DecimalString = string;

/**
 * Parse a decimal string, integer, or legacy float string into scaled BigInt (scale 4).
 */
export function parseScaledAmount(input: string | number | bigint): bigint {
  if (typeof input === 'bigint') {
    return input * FACTOR;
  }
  const raw = typeof input === 'number' ? String(input) : input.trim();
  if (!raw) {
    throw new Error('Empty money amount');
  }
  const negative = raw.startsWith('-');
  const unsigned = negative || raw.startsWith('+') ? raw.slice(1) : raw;
  const match = /^(\d+)(?:\.(\d+))?$/.exec(unsigned);
  if (!match) {
    throw new Error(`Invalid decimal money value: "${raw}"`);
  }
  const wholePart = match[1] ?? '0';
  const fracRaw = match[2] ?? '';
  const padded = (fracRaw + '0000').slice(0, SCALE);
  const roundedUp = fracRaw.length > SCALE && (fracRaw[SCALE] ?? '0') >= '5' ? 1n : 0n;
  const scaled = BigInt(wholePart) * FACTOR + BigInt(padded) + roundedUp;
  return negative ? -scaled : scaled;
}

export function tryParseScaledAmount(input: string | number | null | undefined): bigint | null {
  if (input === null || input === undefined) return null;
  try {
    return parseScaledAmount(input);
  } catch {
    return null;
  }
}

/**
 * Formats scaled BigInt (scale 4) into canonical NUMERIC(18,4) string e.g. "45000.0000".
 */
export function formatCanonicalDecimal(scaled: bigint): DecimalString {
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const whole = abs / FACTOR;
  const frac = (abs % FACTOR).toString().padStart(SCALE, '0');
  return `${negative ? '-' : ''}${whole.toString()}.${frac}`;
}

export function normalizeCanonicalDecimal(input: string | number): DecimalString {
  return formatCanonicalDecimal(parseScaledAmount(input));
}

export function addMoney(a: DecimalString, b: DecimalString): DecimalString {
  return formatCanonicalDecimal(parseScaledAmount(a) + parseScaledAmount(b));
}

export function subtractMoney(a: DecimalString, b: DecimalString): DecimalString {
  return formatCanonicalDecimal(parseScaledAmount(a) - parseScaledAmount(b));
}

export function sumMoney(items: readonly DecimalString[]): DecimalString {
  let total = 0n;
  for (const item of items) {
    total += parseScaledAmount(item);
  }
  return formatCanonicalDecimal(total);
}

export function compareMoney(a: DecimalString, b: DecimalString): -1 | 0 | 1 {
  const sa = parseScaledAmount(a);
  const sb = parseScaledAmount(b);
  if (sa < sb) return -1;
  if (sa > sb) return 1;
  return 0;
}

export function isPositiveMoney(a: DecimalString): boolean {
  return parseScaledAmount(a) > 0n;
}

/**
 * Converts canonical decimal string to integer VND for display/numpad (truncated/rounded cleanly).
 */
export function toIntegerVnd(input: string | number | bigint): number {
  const scaled = typeof input === 'bigint' ? input : parseScaledAmount(input);
  const rounded = scaled >= 0n ? (scaled + 5_000n) / FACTOR : (scaled - 5_000n) / FACTOR;
  return Number(rounded);
}

/**
 * Formats VND exactly as Flutter's CurrencyFormatX.toVnd():
 * e.g. 1234500 -> "1.234.500đ", -50000 -> "-50.000đ".
 */
// Nhóm hàng nghìn bằng dấu chấm theo chuẩn hiển thị tiền Việt Nam (VD: 1.234.500đ)
export function toVnd(input: string | number | bigint): string {
  const intVal = typeof input === 'number' ? Math.round(input) : toIntegerVnd(input);
  const negative = intVal < 0;
  const absStr = Math.abs(intVal).toString();
  const grouped = absStr.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negative ? '-' : ''}${grouped}đ`;
}

/**
 * Parses Vietnamese display input like "1.234.500đ" or "45000" into canonical decimal string.
 */
export function parseVndDisplayToDecimal(raw: string): DecimalString | null {
  const cleaned = raw.replace(/[đ₫,.\s]/g, '').trim();
  if (!/^\d+$/.test(cleaned)) return null;
  return normalizeCanonicalDecimal(cleaned);
}
