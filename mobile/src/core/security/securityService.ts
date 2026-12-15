import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

export interface SecureKeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  deleteItem(key: string): Promise<void>;
}

const nativeSecureKeyValueStore: SecureKeyValueStore = {
  getItem: async (key) => {
    try {
      return await SecureStore.getItemAsync(key);
    } catch {
      return webMemory.get(key) ?? null;
    }
  },
  setItem: async (key, value) => {
    try {
      await SecureStore.setItemAsync(key, value, {
        keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
      });
    } catch {
      webMemory.set(key, value);
    }
  },
  deleteItem: async (key) => {
    try {
      await SecureStore.deleteItemAsync(key);
    } catch {
      webMemory.delete(key);
    }
  },
};

// expo-secure-store is not available on web. Use an in-memory store there so the
// web preview keeps working; PIN/lock state simply does not persist across reloads.
const webMemory = new Map<string, string>();
const webSecureKeyValueStore: SecureKeyValueStore = {
  getItem: async (key) => (webMemory.has(key) ? (webMemory.get(key) as string) : null),
  setItem: async (key, value) => {
    webMemory.set(key, value);
  },
  deleteItem: async (key) => {
    webMemory.delete(key);
  },
};

export const expoSecureKeyValueStore: SecureKeyValueStore =
  Platform.OS === 'web' ? webSecureKeyValueStore : nativeSecureKeyValueStore;

const KEYS = {
  isPinSet: 'bt.security.is_pin_set',
  pinHash: 'bt.security.pin_hash_v2',
  isLockEnabled: 'bt.security.lock_enabled',
  autoLockSeconds: 'bt.security.auto_lock_seconds',
} as const;

// Cấu hình tự động khóa mặc định sau 60 giây và 5000 vòng KDF bảo vệ mã PIN
const DEFAULT_AUTO_LOCK_SECONDS = 60;
const KDF_ROUNDS = 5000;

export type BiometricAuthResult =
  | { readonly status: 'success' }
  | { readonly status: 'cancelled' }
  | { readonly status: 'unavailable'; readonly message: string }
  | { readonly status: 'failed'; readonly message: string };

// So sánh chuỗi theo thời gian hằng để hạn chế tấn công dò tìm mã PIN
function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

// Băm mã PIN lặp 5000 vòng SHA-256 kèm salt ngẫu nhiên trước khi lưu vào SecureStore
export async function derivePinHash(
  pin: string,
  saltHex: string,
  sha256Hex: (input: string) => Promise<string> = (s) =>
    Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, s),
): Promise<string> {
  let acc = `${saltHex}:${pin}:bt_v2`;
  for (let i = 0; i < KDF_ROUNDS; i++) {
    acc = await sha256Hex(`${saltHex}:${acc}`);
  }
  return `v2$${saltHex}$${acc}`;
}

// Quản lý khóa ứng dụng cục bộ bằng mã PIN và xác thực sinh trắc học
export class LocalSecurityService {
  constructor(
    private readonly store: SecureKeyValueStore = expoSecureKeyValueStore,
    private readonly sha256Hex: (input: string) => Promise<string> = (s) =>
      Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, s),
    private readonly randomBytesHex: (bytes: number) => string = (bytes) => {
      const arr = Crypto.getRandomBytes(bytes);
      return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
    },
  ) {}

  async isBiometricAvailable(): Promise<boolean> {
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();
      return hasHardware && isEnrolled;
    } catch {
      return false;
    }
  }

  async isPinSet(): Promise<boolean> {
    return (await this.store.getItem(KEYS.isPinSet)) === 'true';
  }

  async isLockEnabled(): Promise<boolean> {
    const val = await this.store.getItem(KEYS.isLockEnabled);
    if (val === null) return this.isPinSet();
    return val === 'true';
  }

  async setLockEnabled(enabled: boolean): Promise<void> {
    await this.store.setItem(KEYS.isLockEnabled, String(enabled));
  }

  // Thiết lập mã PIN 4-6 chữ số mới và lưu hash an toàn
  async setPin(pin: string): Promise<void> {
    // Kiểm tra định dạng mã PIN chỉ cho phép từ 4 đến 6 chữ số
    if (!/^\d{4,6}$/.test(pin)) {
      throw new Error('Mã PIN phải gồm 4-6 chữ số');
    }
    const salt = this.randomBytesHex(16);
    const derived = await derivePinHash(pin, salt, this.sha256Hex);
    await this.store.setItem(KEYS.pinHash, derived);
    await this.store.setItem(KEYS.isPinSet, 'true');
  }

  // Kiểm tra mã PIN người dùng nhập với hash đã lưu
  async verifyPin(pin: string): Promise<boolean> {
    const stored = await this.store.getItem(KEYS.pinHash);
    if (!stored) return false;
    const parts = stored.split('$');
    if (parts.length !== 3 || parts[0] !== 'v2' || !parts[1]) return false;
    const candidate = await derivePinHash(pin, parts[1], this.sha256Hex);
    return constantTimeEquals(candidate, stored);
  }

  async clearPin(): Promise<void> {
    await this.store.deleteItem(KEYS.pinHash);
    await this.store.setItem(KEYS.isPinSet, 'false');
    await this.store.setItem(KEYS.isLockEnabled, 'false');
  }

  async getAutoLockSeconds(): Promise<number> {
    const raw = await this.store.getItem(KEYS.autoLockSeconds);
    const parsed = Number.parseInt(raw ?? '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_AUTO_LOCK_SECONDS;
  }

  async setAutoLockSeconds(seconds: number): Promise<void> {
    await this.store.setItem(KEYS.autoLockSeconds, String(Math.max(0, seconds)));
  }

  // Kích hoạt hộp thoại xác thực vân tay / Face ID của thiết bị
  async authenticateWithBiometric(
    reason = 'Xác thực để mở BillTracker',
  ): Promise<BiometricAuthResult> {
    try {
      const available = await this.isBiometricAvailable();
      if (!available) {
        return { status: 'unavailable', message: 'Thiết bị chưa bật sinh trắc học' };
      }
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: reason,
        cancelLabel: 'Dùng mã PIN',
        disableDeviceFallback: false,
      });
      if (res.success) return { status: 'success' };
      if (res.error === 'user_cancel' || res.error === 'system_cancel') {
        return { status: 'cancelled' };
      }
      return { status: 'failed', message: res.error ?? 'Xác thực thất bại' };
    } catch (err) {
      return {
        status: 'failed',
        message: err instanceof Error ? err.message : 'Lỗi sinh trắc học',
      };
    }
  }
}
