import { AppFailure } from '@/core/errors/AppFailure';
import { normalizeCanonicalDecimal, type DecimalString } from '@/core/utils/money';
import { suggestCategoryFromText } from './categoryMatcher';

export interface ParsedVietQr {
  readonly format: 'vietqr' | 'emvco' | 'json_invoice';
  readonly bankBin: string | null;
  readonly bankName: string | null;
  readonly accountNumber: string | null;
  readonly merchantName: string;
  readonly amount: DecimalString | null;
  readonly currency: string;
  readonly note: string | null;
  readonly suggestedCategoryId: string;
  readonly isStatic: boolean;
  readonly rawPayload: string;
}

const VN_BANK_BINS: Record<string, string> = {
  '970436': 'Vietcombank',
  '970407': 'Techcombank',
  '970422': 'MB Bank',
  '970418': 'BIDV',
  '970415': 'VietinBank',
  '970416': 'ACB',
  '970432': 'VPBank',
  '970423': 'TPBank',
  '970405': 'Agribank',
  '970403': 'Sacombank',
  '970441': 'VIB',
  '970443': 'SHB',
  '970437': 'HDBank',
  '970448': 'OCB',
  '970426': 'MSB',
  '970454': 'BVBank',
  '970414': 'OceanBank',
  '970431': 'Eximbank',
  '970428': 'Nam A Bank',
  '970438': 'BaoViet Bank',
  '970449': 'LPBank',
  '970429': 'SCB',
  '970433': 'VietBank',
  '970440': 'SeABank',
  '970412': 'PVcomBank',
  '970406': 'DongA Bank',
  '970424': 'Shinhan Bank',
  '970458': 'UOB Vietnam',
  '970434': 'Indovina Bank',
  '970452': 'KienlongBank',
  '970446': 'Co-opBank',
  '971005': 'Viettel Money',
  '971011': 'MoMo',
  '970499': 'VNPay',
};

const NUMERIC_CURRENCY_MAP: Record<string, string> = {
  '704': 'VND',
  '840': 'USD',
  '978': 'EUR',
  '392': 'JPY',
};

/**
 * Compute standard EMVCo CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF).
 */
export function computeCrc16Ccitt(data: string): string {
  let crc = 0xffff;
  for (let i = 0; i < data.length; i++) {
    crc ^= (data.charCodeAt(i) & 0xff) << 8;
    for (let b = 0; b < 8; b++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function encodeTlv(tag: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${tag}${len}${value}`;
}

/**
 * Build a valid EMVCo / VietQR payload string with CRC-16 checksum.
 */
export function buildVietQrString(params: {
  readonly bankBin: string;
  readonly accountNumber: string;
  readonly amount?: number | string | null;
  readonly merchantName?: string | null;
  readonly merchantCity?: string | null;
  readonly note?: string | null;
}): string {
  const hasAmount =
    params.amount !== undefined &&
    params.amount !== null &&
    String(params.amount).trim() !== '' &&
    Number(params.amount) > 0;

  const bankInfo =
    encodeTlv('00', params.bankBin) + encodeTlv('01', params.accountNumber);
  const tag38 =
    encodeTlv('00', 'A000000727') +
    encodeTlv('01', bankInfo) +
    encodeTlv('02', 'QRIBFTTA');

  const parts = [
    encodeTlv('00', '01'),
    encodeTlv('01', hasAmount ? '12' : '11'),
    encodeTlv('38', tag38),
    encodeTlv('53', '704'),
  ];

  if (hasAmount) {
    parts.push(encodeTlv('54', String(Math.round(Number(params.amount)))));
  }
  parts.push(encodeTlv('58', 'VN'));
  if (params.merchantName?.trim()) {
    parts.push(encodeTlv('59', params.merchantName.trim()));
  }
  if (params.merchantCity?.trim()) {
    parts.push(encodeTlv('60', params.merchantCity.trim()));
  }
  if (params.note?.trim()) {
    parts.push(encodeTlv('62', encodeTlv('08', params.note.trim())));
  }

  const bodyWithoutCrc = `${parts.join('')}6304`;
  return `${bodyWithoutCrc}${computeCrc16Ccitt(bodyWithoutCrc)}`;
}

/**
 * Parse flat EMVCo TLV tags (2-char tag + 2-digit length + value).
 */
export function parseEmvTlv(raw: string): Map<string, string> {
  const tags = new Map<string, string>();
  let idx = 0;

  while (idx < raw.length) {
    if (idx + 4 > raw.length) {
      throw new AppFailure('VALIDATION_ERROR', 'Mã QR EMVCo/VietQR bị thiếu dữ liệu.');
    }
    const tag = raw.slice(idx, idx + 2);
    const lenStr = raw.slice(idx + 2, idx + 4);
    if (!/^\d{2}$/.test(lenStr)) {
      throw new AppFailure('VALIDATION_ERROR', 'Độ dài thẻ TLV trong mã QR không hợp lệ.');
    }
    const len = Number.parseInt(lenStr, 10);
    const start = idx + 4;
    const end = start + len;
    if (end > raw.length) {
      throw new AppFailure('VALIDATION_ERROR', 'Nội dung thẻ TLV trong mã QR bị cắt ngắn.');
    }
    tags.set(tag, raw.slice(start, end));
    idx = end;
  }

  return tags;
}

function tryParseTlvSafe(raw: string): Map<string, string> | null {
  try {
    return parseEmvTlv(raw);
  } catch {
    return null;
  }
}

// Kiểm tra checksum CRC-16 ở thẻ 63 của mã QR EMVCo trước khi trích xuất dữ liệu
function verifyEmvCrcIfPresent(raw: string, rootTags: Map<string, string>): void {
  const crcValue = rootTags.get('63');
  if (!crcValue) return;
  if (!/^[0-9A-Fa-f]{4}$/.test(crcValue)) {
    throw new AppFailure('VALIDATION_ERROR', 'Mã kiểm tra CRC của QR thanh toán không hợp lệ.');
  }
  const crcTagIdx = raw.lastIndexOf(`6304${crcValue}`);
  if (crcTagIdx === -1) return;
  const expected = computeCrc16Ccitt(raw.slice(0, crcTagIdx + 4));
  if (expected !== crcValue.toUpperCase()) {
    throw new AppFailure(
      'VALIDATION_ERROR',
      'Mã QR thanh toán bị sai checksum (CRC). Vui lòng quét lại.',
    );
  }
}

function extractBankFromMerchantTemplate(
  templateValue: string,
): { bankBin: string | null; accountNumber: string | null; aid: string | null } {
  const sub = tryParseTlvSafe(templateValue);
  if (!sub) return { bankBin: null, accountNumber: null, aid: null };
  const aid = sub.get('00') ?? null;
  const nestedRaw = sub.get('01');
  if (!nestedRaw) {
    return { bankBin: null, accountNumber: null, aid };
  }
  const nested = tryParseTlvSafe(nestedRaw);
  if (nested) {
    return {
      bankBin: nested.get('00') ?? null,
      accountNumber: nested.get('01') ?? nested.get('02') ?? null,
      aid,
    };
  }
  return { bankBin: null, accountNumber: nestedRaw, aid };
}

function tryParseJsonInvoiceQr(trimmed: string): ParsedVietQr | null {
  if (!trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    const rawAmt = parsed.amount ?? parsed.total;
    const rawMerchant = parsed.merchant ?? parsed.merchantName ?? parsed.store;
    if (rawAmt === undefined && !rawMerchant) return null;

    let amount: DecimalString | null = null;
    if (rawAmt !== undefined && rawAmt !== null && String(rawAmt).trim() !== '') {
      amount = normalizeCanonicalDecimal(String(rawAmt));
    }
    const merchantName =
      typeof rawMerchant === 'string' && rawMerchant.trim()
        ? rawMerchant.trim()
        : 'Hóa đơn QR';
    const note =
      typeof parsed.note === 'string' && parsed.note.trim() ? parsed.note.trim() : null;

    return {
      format: 'json_invoice',
      bankBin: null,
      bankName: null,
      accountNumber: null,
      merchantName,
      amount,
      currency: typeof parsed.currency === 'string' ? parsed.currency : 'VND',
      note,
      suggestedCategoryId: suggestCategoryFromText(`${merchantName} ${note ?? ''}`),
      isStatic: amount === null,
      rawPayload: trimmed,
    };
  } catch {
    return null;
  }
}

/**
 * Parse a VietQR (NAPAS EMVCo) or JSON receipt QR string into structured transaction fields.
 */
export function parseVietQrPayload(rawInput: string): ParsedVietQr {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new AppFailure('VALIDATION_ERROR', 'Mã QR trống.');
  }

  const jsonInvoice = tryParseJsonInvoiceQr(trimmed);
  if (jsonInvoice) return jsonInvoice;

  if (!trimmed.startsWith('0002')) {
    throw new AppFailure(
      'VALIDATION_ERROR',
      'Đây không phải mã thanh toán VietQR / EMVCo hợp lệ.',
    );
  }

  const root = parseEmvTlv(trimmed);
  verifyEmvCrcIfPresent(trimmed, root);

  let bankBin: string | null = null;
  let accountNumber: string | null = null;
  let aid: string | null = null;

  // Prefer Tag 38 (NAPAS VietQR), fallback to other merchant templates 26..45
  const tag38 = root.get('38');
  if (tag38) {
    const info = extractBankFromMerchantTemplate(tag38);
    bankBin = info.bankBin;
    accountNumber = info.accountNumber;
    aid = info.aid;
  } else {
    for (let t = 26; t <= 45; t++) {
      const val = root.get(String(t));
      if (!val) continue;
      const info = extractBankFromMerchantTemplate(val);
      if (info.bankBin || info.accountNumber || info.aid) {
        bankBin = info.bankBin;
        accountNumber = info.accountNumber;
        aid = info.aid;
        break;
      }
    }
  }

  const bankName = bankBin
    ? (VN_BANK_BINS[bankBin] ?? `Ngân hàng (${bankBin})`)
    : aid?.toUpperCase().includes('VNPAY')
      ? 'VNPay'
      : aid?.toUpperCase().includes('MOMO')
        ? 'MoMo'
        : null;

  const rawCurrency = root.get('53') ?? '704';
  const currency = NUMERIC_CURRENCY_MAP[rawCurrency] ?? 'VND';

  let amount: DecimalString | null = null;
  const rawAmount = root.get('54')?.trim();
  if (rawAmount) {
    const cleaned = rawAmount.replace(/,/g, '');
    if (!/^\d+(?:\.\d+)?$/.test(cleaned)) {
      throw new AppFailure('VALIDATION_ERROR', 'Số tiền trong mã VietQR không hợp lệ.');
    }
    const normalized = normalizeCanonicalDecimal(cleaned);
    if (Number.parseFloat(normalized) > 0) {
      amount = normalized;
    }
  }

  let note: string | null = null;
  const tag62 = root.get('62');
  if (tag62) {
    const addTags = tryParseTlvSafe(tag62);
    if (addTags) {
      const purpose = addTags.get('08')?.trim();
      const billNo = addTags.get('01')?.trim();
      const refLabel = addTags.get('05')?.trim();
      note = purpose || billNo || refLabel || null;
    }
  }

  const tag59 = root.get('59')?.trim();
  const fallbackMerchant =
    bankName && accountNumber
      ? `${bankName} • ${accountNumber}`
      : bankName || (accountNumber ? `TK ${accountNumber}` : 'Thanh toán QR');
  const merchantName = tag59 && tag59.length > 0 ? tag59 : fallbackMerchant;

  const isVietQr = aid === 'A000000727' || Boolean(bankBin && VN_BANK_BINS[bankBin]);
  const poiMethod = root.get('01');
  const isStatic = amount === null || poiMethod === '11';

  return {
    format: isVietQr ? 'vietqr' : 'emvco',
    bankBin,
    bankName,
    accountNumber,
    merchantName,
    amount,
    currency,
    note,
    suggestedCategoryId: suggestCategoryFromText(`${merchantName} ${note ?? ''}`),
    isStatic,
    rawPayload: trimmed,
  };
}
