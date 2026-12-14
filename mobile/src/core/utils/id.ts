import { getRandomBytes } from 'expo-crypto';

/**
 * ULID-compatible IDs (26 chars, Crockford Base32, time-sortable).
 *
 * We generate them ourselves instead of using the `ulid` package: ulid v3 calls
 * `globalThis.crypto.getRandomValues`, which does not exist in Hermes (Expo Go),
 * so every `generateId()` threw `Failed to find a reliable PRNG (PRNG_DETECT)`.
 * `expo-crypto` ships with Expo Go and uses the native CSPRNG instead.
 */

const ENCODING = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const ENCODING_LEN = 32;
const TIME_LEN = 10;
const RANDOM_LEN = 16;

function encodeTime(timestampMs: number): string {
  let time = Math.floor(timestampMs);
  let out = '';
  for (let i = 0; i < TIME_LEN; i += 1) {
    out = ENCODING.charAt(time % ENCODING_LEN) + out;
    time = Math.floor(time / ENCODING_LEN);
  }
  return out;
}

function encodeRandom(): string {
  const bytes = getRandomBytes(RANDOM_LEN);
  let out = '';
  for (let i = 0; i < RANDOM_LEN; i += 1) {
    out += ENCODING.charAt((bytes[i] ?? 0) % ENCODING_LEN);
  }
  return out;
}

export function generateId(): string {
  return encodeTime(Date.now()) + encodeRandom();
}
