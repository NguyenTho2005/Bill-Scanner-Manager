import { mapLabelsToCategory } from '../labelToCategoryMapper';
import { buildPriceOcrResult, extractPriceCandidates } from '../priceTextExtractor';
import { parseVietnameseReceipt } from '../vietnameseReceiptParser';

describe('Vietnamese AI parsers (golden fixtures from Flutter)', () => {
  test('extracts Highlands Coffee receipt with total, MoMo, date, and line items', () => {
    const ocrText = [
      'HIGHLANDS COFFEE',
      'Dia chi: 123 Nguyen Trai, Q1',
      'Ngay: 09/09/2026 10:15',
      'Hoa don: #001294',
      '1  Phin Sua Da (L)     39.000',
      '1  Banh Mi Ga          20.000',
      'Cong tien hang:        59.000',
      'TONG CONG:             59.000',
      'Thanh toan: MoMo',
      'Cam on quy khach!',
    ].join('\n');

    const res = parseVietnameseReceipt(ocrText);
    expect(res.merchant).toBe('Highlands Coffee');
    expect(res.merchantConfidence).toBe(0.95);
    expect(res.total).toBe('59000.0000');
    expect(res.totalConfidence).toBeGreaterThan(0.85);
    expect(res.paymentMethod).toBe('ewallet');
    expect(res.transactionDate.getDate()).toBe(9);
    expect(res.transactionDate.getMonth()).toBe(8); // September (0-indexed)
    expect(res.transactionDate.getFullYear()).toBe(2026);
    expect(res.requiresReview).toBe(false);
    expect(res.lineItems).toHaveLength(2);
    expect(res.lineItems[0]?.name).toBe('Phin Sua Da (L)');
    expect(res.lineItems[0]?.total).toBe('39000.0000');
  });

  test('extracts WinMart+ receipt and computes unitPrice from quantity', () => {
    const ocrText = [
      'WINMART+',
      'Cua hang: WinMart+ 88 Lang Ha',
      'Ngay ban: 2026-09-08',
      '1 Sua tuoi Vinamilk     36.000',
      '2 Mi Hao Hao             8.000',
      'Tong tien thanh toan:  145.000',
      'Tien mat:              200.000',
      'Tien thua:              55.000',
    ].join('\n');

    const res = parseVietnameseReceipt(ocrText);
    expect(res.merchant).toBe('WinMart+');
    expect(res.total).toBe('145000.0000');
    expect(res.paymentMethod).toBe('cash');
    expect(res.requiresReview).toBe(false);
    expect(res.lineItems).toHaveLength(2);
    expect(res.lineItems[1]?.quantity).toBe(2);
    expect(res.lineItems[1]?.unitPrice).toBe('4000.0000');
  });

  test('flags requiresReview when total is missing and skips unbounded line items', () => {
    const corrupted = [
      'Cua hang tap hoa nho',
      'Keo dua                  15.000',
      'Ngay: 01/01/2026',
      '...',
    ].join('\n');

    const res = parseVietnameseReceipt(corrupted);
    expect(res.requiresReview).toBe(true);
    expect(res.overallConfidence).toBeLessThan(0.7);
    expect(res.lineItems).toHaveLength(0);
  });

  test('LabelToCategoryMapper enforces minConfidence 0.65', () => {
    expect(mapLabelsToCategory({ Coffee: 0.6 })).toBeNull();
    const hit = mapLabelsToCategory({ Coffee: 0.85, Tableware: 0.7 });
    expect(hit?.categoryId).toBe('food_drinks');
    expect(hit?.matchedLabel).toBe('Coffee');
  });

  test('PriceTextExtractor recognizes grouped, k-shorthand, and auto-fill threshold', () => {
    const candidates = extractPriceCandidates('Giá bán: 45.000đ');
    expect(candidates[0]?.value).toBe(45000);
    expect(candidates[0]?.confidence).toBe(0.9);

    const kResult = buildPriceOcrResult('Trà sữa 35k', 12);
    expect(kResult.confidentValue?.value).toBe(35000);
  });

  test('parses all 3 demo Vietnamese receipt samples and product price tag with high confidence', () => {
    const highlands = [
      'HIGHLANDS COFFEE',
      'Địa chỉ: 123 Nguyễn Trãi, Quận 1',
      'Ngày: 02/12/2026 09:30',
      'Hóa đơn: HC-204',
      '1x Phin Sữa Đá (L) 49.000đ',
      '1x Bánh Mì Que Gà 40.000đ',
      'Tổng cộng: 89.000đ',
      'Thanh toán: MoMo',
      'Cảm ơn quý khách hẹn gặp lại!',
    ].join('\n');
    const r1 = parseVietnameseReceipt(highlands);
    expect(r1.merchant).toBe('Highlands Coffee');
    expect(r1.total).toBe('89000.0000');
    expect(r1.totalConfidence).toBeGreaterThanOrEqual(0.7);
    expect(r1.requiresReview).toBe(false);
    expect(r1.lineItems).toHaveLength(2);

    const winmart = [
      'WINMART+',
      'Cửa hàng: WinMart+ 88 Láng Hạ',
      'Ngày: 02/12/2026 14:20',
      '2x Sữa tươi Vinamilk 1L 72.000đ',
      '1x Cà phê G7 hộp 20 gói 68.500đ',
      '3x Mì Hảo Hảo tôm chua 15.000đ',
      '2x Dầu ăn Neptune 1L 90.000đ',
      'Cộng tiền hàng: 223.182đ',
      'VAT 10%: 22.318đ',
      'Tổng thanh toán: 245.500đ',
      'Tiền mặt: 300.000đ',
      'Tiền thừa: 54.500đ',
    ].join('\n');
    const r2 = parseVietnameseReceipt(winmart);
    expect(r2.merchant).toBe('WinMart+');
    expect(r2.total).toBe('245500.0000');
    expect(r2.totalConfidence).toBeGreaterThanOrEqual(0.7);
    expect(r2.requiresReview).toBe(false);
    expect(r2.lineItems).toHaveLength(4);
    expect(r2.lineItems[0]?.quantity).toBe(2);
    expect(r2.lineItems[0]?.unitPrice).toBe('36000.0000');

    const circlek = [
      'CIRCLE K',
      'Cửa hàng: Circle K 45 Lê Lợi',
      'Ngày: 02/12/2026 18:05',
      '1x Bánh mì kẹp xúc xích 28.000đ',
      '2x Trà ô long TEA+ 24.000đ',
      'Tổng cộng: 52.000đ',
      'Thanh toán: Tiền mặt',
    ].join('\n');
    const r3 = parseVietnameseReceipt(circlek);
    expect(r3.merchant).toBe('Circle K');
    expect(r3.total).toBe('52000.0000');
    expect(r3.totalConfidence).toBeGreaterThanOrEqual(0.7);
    expect(r3.requiresReview).toBe(false);
    expect(r3.lineItems).toHaveLength(2);

    const productPrice = buildPriceOcrResult('COFFEE\nCà phê Sữa Đá\nGiá bán:\n45.000đ', 10);
    expect(productPrice.confidentValue?.value).toBe(45000);
  });
});
