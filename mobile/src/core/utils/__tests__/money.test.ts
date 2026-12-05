import {
  addMoney,
  compareMoney,
  formatCanonicalDecimal,
  normalizeCanonicalDecimal,
  parseScaledAmount,
  parseVndDisplayToDecimal,
  subtractMoney,
  sumMoney,
  toVnd,
} from '../money';

describe('money utilities (NUMERIC(18,4) exact semantics)', () => {
  test('parses and formats canonical decimals without float drift', () => {
    expect(normalizeCanonicalDecimal('45000')).toBe('45000.0000');
    expect(normalizeCanonicalDecimal('30000.5')).toBe('30000.5000');
    expect(formatCanonicalDecimal(parseScaledAmount('12345678901234.1234'))).toBe(
      '12345678901234.1234',
    );
  });

  test('sums decimal strings accurately', () => {
    expect(sumMoney(['0.1000', '0.2000'])).toBe('0.3000');
    expect(addMoney('45000.0000', '15000.5000')).toBe('60000.5000');
    expect(subtractMoney('100000.0000', '45000.0000')).toBe('55000.0000');
    expect(compareMoney('59000.0000', '59000')).toBe(0);
  });

  test('formats VND display consistently with Flutter toVnd()', () => {
    expect(toVnd('0.0000')).toBe('0đ');
    expect(toVnd('45000.0000')).toBe('45.000đ');
    expect(toVnd('1234500.0000')).toBe('1.234.500đ');
    expect(toVnd('-50000.0000')).toBe('-50.000đ');
  });

  test('parses VND display string back to canonical decimal', () => {
    expect(parseVndDisplayToDecimal('1.234.500đ')).toBe('1234500.0000');
    expect(parseVndDisplayToDecimal('abc')).toBeNull();
  });
});
