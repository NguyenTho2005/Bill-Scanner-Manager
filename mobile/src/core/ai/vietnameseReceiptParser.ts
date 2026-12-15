import { normalizeCanonicalDecimal } from '@/core/utils/money';
import { stripDiacritics } from '@/core/utils/vietnameseText';
import type { PaymentMethod } from '@/features/transaction/domain/entities/types';
import type {
  ParsedLineItem,
  ReceiptExtractionResult,
} from '@/features/receipt-scan/domain/entities/receipt';

const KNOWN_MERCHANTS = [
  'Highlands Coffee',
  'Phúc Long',
  'The Coffee House',
  'Starbucks',
  'WinMart+',
  'WinMart',
  'Circle K',
  'GS25',
  'FamilyMart',
  '7-Eleven',
  'Co.opmart',
  'Bách Hóa Xanh',
  'Lotte Mart',
  'Big C',
  'KFC',
  'Lotteria',
  'Jollibee',
  "McDonald's",
  'Pizza Hut',
  'Domino Pizza',
  'Golden Gate',
  'Kichi Kichi',
  'Gogi House',
  'ShopeeFood',
  'GrabFood',
] as const;

const TOTAL_KEYWORDS = [
  /t[ổo]ng\s*c[ộo]ng/i,
  /t[ổo]ng\s*ti[ềe]n/i,
  /thanh\s*to[áa]n/i,
  /ti[ềe]n\s*ph[ảa]i\s*tr[ảa]/i,
  /c[ộo]ng\s*ti[ềe]n\s*h[àa]ng/i,
  /total/i,
  /amount\s*due/i,
];

const AMOUNT_REGEX = /(?:[0-9]{1,3}(?:[.,][0-9]{3})+|[0-9]{4,})/g;

const LINE_ITEM_SKIP_KEYWORDS =
  /\b(tong cong|tong tien|thanh toan|thanh tien|tien phai tra|tien mat|tien thua|tien tra lai|cong tien|vat|giam gia|khuyen mai|phi phuc vu|phi ship|phi giao hang|dat coc|tra hang|doi tra|ngay|dia chi|hoa don|cam on|thoi gian|nhan vien|thu ngan|ma don|ma vach|hotline|website)\b/i;

const LEADING_QTY = /^(\d{1,3})\s*[xX×]?\s+/;
const LEADING_X_QTY = /^[xX×]\s*(\d{1,3})\s+/;
const TRAILING_X_QTY = /\s[xX×]\s*(\d{1,3})$/;
const HAS_LETTERS = /[a-zA-Z]/;
const DATE_REGEX = /(\d{1,2})[/-](\d{1,2})[/-](\d{4})|(\d{4})[/-](\d{1,2})[/-](\d{1,2})/;

function extractAmount(line: string): number | null {
  const matches = [...line.matchAll(AMOUNT_REGEX)];
  if (matches.length === 0) return null;
  const last = matches[matches.length - 1]?.[0];
  if (!last) return null;
  const clean = last.replace(/[.,]/g, '');
  const val = Number.parseFloat(clean);
  return Number.isFinite(val) ? val : null;
}

function parseDateMatch(match: RegExpExecArray): Date | null {
  if (match[1] && match[2] && match[3]) {
    const d = Number.parseInt(match[1], 10);
    const m = Number.parseInt(match[2], 10);
    const y = Number.parseInt(match[3], 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2020 && y <= 2030) {
      return new Date(y, m - 1, d);
    }
  } else if (match[4] && match[5] && match[6]) {
    const y = Number.parseInt(match[4], 10);
    const m = Number.parseInt(match[5], 10);
    const d = Number.parseInt(match[6], 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2020 && y <= 2030) {
      return new Date(y, m - 1, d);
    }
  }
  return null;
}

// Phân tích một dòng sản phẩm trên hóa đơn thành tên món, số lượng, đơn giá và thành tiền
function parseLineItemLine(line: string): ParsedLineItem | null {
  const normalized = stripDiacritics(line).toLowerCase();
  if (LINE_ITEM_SKIP_KEYWORDS.test(normalized)) return null;
  if (DATE_REGEX.test(line)) return null;

  const matches = [...line.matchAll(AMOUNT_REGEX)];
  if (matches.length === 0) return null;
  const firstStart = matches[0]?.index ?? 0;
  const namePart = line.slice(0, firstStart).trim();
  if (namePart.length < 2 || !HAS_LETTERS.test(namePart)) return null;

  const totalNum = extractAmount(line);
  if (totalNum === null || totalNum < 100 || totalNum > 100_000_000) return null;

  let quantity: number | null = null;
  let name = namePart;

  const leadQty = LEADING_QTY.exec(namePart);
  if (leadQty?.[1]) {
    quantity = Number.parseInt(leadQty[1], 10);
    name = namePart.slice(leadQty[0].length).trim();
  } else {
    const leadX = LEADING_X_QTY.exec(namePart);
    if (leadX?.[1]) {
      quantity = Number.parseInt(leadX[1], 10);
      name = namePart.slice(leadX[0].length).trim();
    }
  }

  if (quantity === null) {
    const trail = TRAILING_X_QTY.exec(name);
    if (trail?.[1]) {
      quantity = Number.parseInt(trail[1], 10);
      name = name.slice(0, trail.index).trim();
    }
  }
  if (name.length < 2) return null;

  let unitPriceStr: string | null = null;
  if (quantity !== null && quantity > 0) {
    const perUnit = totalNum / quantity;
    if (Math.abs(perUnit - Math.round(perUnit)) < 0.01) {
      unitPriceStr = normalizeCanonicalDecimal(Math.round(perUnit));
    }
  }

  let confidence = 0.85;
  if (matches.length > 1) confidence = 0.65;
  if (/[|;]/.test(line)) confidence -= 0.1;
  if (quantity !== null) {
    confidence = Math.min(0.9, confidence + 0.05);
  }

  return {
    name,
    quantity,
    unitPrice: unitPriceStr,
    total: normalizeCanonicalDecimal(Math.round(totalNum)),
    confidence: Math.max(0, Math.min(1, confidence)),
  };
}

// Trích xuất dữ liệu từ văn bản OCR hóa đơn tiếng Việt (cửa hàng, tổng tiền, ngày, món hàng)
export function parseVietnameseReceipt(
  rawText: string,
  now: Date = new Date(),
): ReceiptExtractionResult {
  const lines = rawText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  let merchant: string | null = null;
  let merchantConfidence: number | null = null;
  let transactionDate: Date | null = null;
  let dateConfidence: number | null = null;
  let totalNum: number | null = null;
  let totalConfidence: number | null = null;
  let paymentMethod: PaymentMethod | null = null;

  // Chỉ quét tên cửa hàng trong 6 dòng đầu của hóa đơn để tránh nhầm với nội dung bên dưới
  // 1. Merchant detection
  for (const line of lines.slice(0, 6)) {
    const normLine = stripDiacritics(line).toLowerCase();
    for (const brand of KNOWN_MERCHANTS) {
      const normBrand = stripDiacritics(brand).toLowerCase();
      if (normLine.includes(normBrand)) {
        merchant = brand;
        merchantConfidence = 0.95;
        break;
      }
    }
    if (merchant) break;
  }

  if (!merchant && lines.length > 0) {
    const candidate = lines[0]!;
    if (candidate.length >= 3 && !/[0-9]{4,}/.test(candidate)) {
      merchant = candidate;
      merchantConfidence = 0.65;
    }
  }

  // 2. Total detection (bottom-up)
  let totalLineIndex = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]!;
    if (TOTAL_KEYWORDS.some((rx) => rx.test(line))) {
      const amount = extractAmount(line);
      if (amount !== null && amount > 1000) {
        totalNum = amount;
        totalConfidence = 0.92;
        totalLineIndex = i;
        break;
      }
      if (i + 1 < lines.length) {
        const nextAmt = extractAmount(lines[i + 1]!);
        if (nextAmt !== null && nextAmt > 1000) {
          totalNum = nextAmt;
          totalConfidence = 0.88;
          totalLineIndex = i;
          break;
        }
      }
    }
  }

  // Nếu không khớp từ khóa tổng tiền, lấy số tiền lớn nhất trong 8 dòng cuối với độ tin cậy thấp (0.6)
  if (totalNum === null) {
    let maxFound = 0;
    const tail = [...lines].reverse().slice(0, 8);
    for (const line of tail) {
      const amount = extractAmount(line);
      if (amount !== null && amount > maxFound && amount < 100_000_000) {
        maxFound = amount;
      }
    }
    if (maxFound > 1000) {
      totalNum = maxFound;
      totalConfidence = 0.6;
    }
  }

  // 3. Date detection
  for (const line of lines) {
    const m = DATE_REGEX.exec(line);
    if (m) {
      const parsed = parseDateMatch(m);
      if (parsed) {
        transactionDate = parsed;
        dateConfidence = 0.9;
        break;
      }
    }
  }

  // 4. Payment method
  const normText = stripDiacritics(rawText).toLowerCase();
  if (normText.includes('momo') || normText.includes('zalopay') || normText.includes('shopeepay')) {
    paymentMethod = 'ewallet';
  } else if (
    normText.includes('chuyen khoan') ||
    normText.includes('vnpay') ||
    normText.includes('vietqr') ||
    normText.includes('qr code')
  ) {
    paymentMethod = 'transfer';
  } else if (
    normText.includes('the') ||
    normText.includes('visa') ||
    normText.includes('master') ||
    normText.includes('card')
  ) {
    paymentMethod = 'card';
  } else if (normText.includes('tien mat') || normText.includes('cash')) {
    paymentMethod = 'cash';
  }

  // 5. Line items (only when keyword total line bounded the itemized region)
  const lineItems: ParsedLineItem[] = [];
  if (totalLineIndex >= 0) {
    for (let i = 0; i < totalLineIndex && i < lines.length; i++) {
      const parsedItem = parseLineItemLine(lines[i]!);
      if (parsedItem) lineItems.push(parsedItem);
    }
  }

  // Yêu cầu người dùng kiểm tra lại nếu thiếu tổng tiền hoặc tổng tiền có độ tin cậy < 0.7
  const hasConfidentTotal = totalNum !== null && (totalConfidence ?? 0) >= 0.7;
  const requiresReview = !hasConfidentTotal;
  const overallConfidence = totalNum !== null ? (totalConfidence ?? 0.5) : 0.2;

  return {
    rawText,
    merchant,
    merchantConfidence,
    transactionDate: transactionDate ?? now,
    dateConfidence: dateConfidence ?? 0.5,
    total: totalNum !== null ? normalizeCanonicalDecimal(Math.round(totalNum)) : null,
    totalConfidence,
    paymentMethod,
    lineItems,
    overallConfidence,
    requiresReview,
  };
}
