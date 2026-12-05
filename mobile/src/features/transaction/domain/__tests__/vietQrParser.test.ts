import { AppFailure } from '@/core/errors/AppFailure';
import {
  buildVietQrString,
  computeCrc16Ccitt,
  parseVietQrPayload,
} from '@/features/transaction/domain/vietQrParser';

describe('VietQR / EMVCo QR parser', () => {
  test('parses dynamic VietQR with amount, Techcombank BIN, merchant, note, and category', () => {
    const qr = buildVietQrString({
      bankBin: '970407',
      accountNumber: '19036888999',
      amount: 65000,
      merchantName: 'Highlands Coffee',
      merchantCity: 'Ho Chi Minh',
      note: 'Thanh toan ca phe Highlands',
    });

    const parsed = parseVietQrPayload(qr);
    expect(parsed.format).toBe('vietqr');
    expect(parsed.bankBin).toBe('970407');
    expect(parsed.bankName).toBe('Techcombank');
    expect(parsed.accountNumber).toBe('19036888999');
    expect(parsed.amount).toBe('65000.0000');
    expect(parsed.currency).toBe('VND');
    expect(parsed.merchantName).toBe('Highlands Coffee');
    expect(parsed.note).toBe('Thanh toan ca phe Highlands');
    expect(parsed.suggestedCategoryId).toBe('food_drinks');
    expect(parsed.isStatic).toBe(false);
  });

  test('parses static personal VietQR without amount and falls back merchant to bank + account', () => {
    const qr = buildVietQrString({
      bankBin: '970422',
      accountNumber: '0987654321',
      note: 'Thanh toan com tam',
    });

    const parsed = parseVietQrPayload(qr);
    expect(parsed.bankName).toBe('MB Bank');
    expect(parsed.amount).toBeNull();
    expect(parsed.isStatic).toBe(true);
    expect(parsed.merchantName).toBe('MB Bank • 0987654321');
    expect(parsed.note).toBe('Thanh toan com tam');
    expect(parsed.suggestedCategoryId).toBe('food_drinks');
  });

  test('parses merchant VietQR with Tag 59 WinMart+ and decimal VND amount', () => {
    const qr = buildVietQrString({
      bankBin: '970436',
      accountNumber: '0011001234567',
      amount: 185500,
      merchantName: 'WinMart+',
      note: 'Mua hang sieu thi WinMart+',
    });

    const parsed = parseVietQrPayload(qr);
    expect(parsed.bankName).toBe('Vietcombank');
    expect(parsed.merchantName).toBe('WinMart+');
    expect(parsed.amount).toBe('185500.0000');
    expect(parsed.suggestedCategoryId).toBe('shopping');
  });

  test('normalizes fractional Tag 54 amount to DecimalString scale 4', () => {
    const qr =
      '00020101021238570010A00000072701270006970418011321510001234560208QRIBFTTA5303704540870000.505802VN5910Petrolimex62180814Do xang xe A956304';
    // Append valid CRC
    const fullQr = `${qr}${computeCrc16Ccitt(qr)}`;

    const parsed = parseVietQrPayload(fullQr);
    expect(parsed.bankName).toBe('BIDV');
    expect(parsed.merchantName).toBe('Petrolimex');
    expect(parsed.amount).toBe('70000.5000');
    expect(parsed.suggestedCategoryId).toBe('transport');
  });

  test('rejects invalid non-payment QR or corrupted CRC with friendly Vietnamese AppFailure', () => {
    expect(() => parseVietQrPayload('https://example.com/menu')).toThrow(AppFailure);

    const validQr = buildVietQrString({
      bankBin: '970436',
      accountNumber: '123456',
      amount: 50000,
    });
    const corruptedQr = `${validQr.slice(0, -4)}0000`;
    expect(() => parseVietQrPayload(corruptedQr)).toThrow(/checksum|CRC/i);
  });
});
