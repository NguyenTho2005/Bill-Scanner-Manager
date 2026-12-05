import {
  normalizeVietnamese,
  similarity,
  stripDiacritics,
  tokenOverlapSimilarity,
} from '../vietnameseText';

describe('vietnameseText utilities', () => {
  test('strips Vietnamese diacritics preserving 1:1 length', () => {
    const input = 'Cà phê sữa đá WinMart+';
    const stripped = stripDiacritics(input);
    expect(stripped).toBe('Ca phe sua da WinMart+');
    expect(stripped.length).toBe(input.length);
  });

  test('normalizes whitespace and casing', () => {
    expect(normalizeVietnamese('  Ăn   uống  Tháng  3  ')).toBe('an uong thang 3');
  });

  test('computes similarity and token overlap', () => {
    expect(similarity('Highlands Coffee', 'highlands coffee')).toBe(1);
    expect(tokenOverlapSimilarity('Highlands Nguyễn Trãi', 'Highlands Coffee Nguyễn Trãi')).toBe(1);
  });
});
