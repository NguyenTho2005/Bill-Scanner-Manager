import { generateId } from '../id';

const ENCODING = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function decodeTime(ulid: string): number {
  let time = 0;
  for (const char of ulid.slice(0, 10)) {
    time = time * 32 + ENCODING.indexOf(char);
  }
  return time;
}

describe('generateId (ULID-compatible)', () => {
  test('returns a 26-char Crockford Base32 ULID', () => {
    expect(generateId()).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  });

  test('encodes the current timestamp in the first 10 characters', () => {
    const before = Date.now();
    const decoded = decodeTime(generateId());
    expect(decoded).toBeGreaterThanOrEqual(before);
    expect(decoded).toBeLessThanOrEqual(Date.now());
  });

  test('generates unique ids in the same millisecond', () => {
    const ids = new Set(Array.from({ length: 2000 }, () => generateId()));
    expect(ids.size).toBe(2000);
  });
});
