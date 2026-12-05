import { Platform } from 'react-native';
import KvStorage from 'expo-sqlite/kv-store';

export interface PreferencesStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

// Web: use localStorage so the preference survives reloads without touching SQLite.
const webPreferencesStorage: PreferencesStorage = {
  getItem: async (key) => {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  },
  setItem: async (key, value) => {
    try {
      globalThis.localStorage?.setItem(key, value);
    } catch {
      // ignore storage-unavailable (private mode, disabled storage)
    }
  },
  removeItem: async (key) => {
    try {
      globalThis.localStorage?.removeItem(key);
    } catch {
      // ignore
    }
  },
};

// Native: expo-sqlite's AsyncStorage-compatible key-value store.
const nativePreferencesStorage: PreferencesStorage = {
  getItem: (key) => KvStorage.getItem(key),
  setItem: (key, value) => KvStorage.setItem(key, value),
  removeItem: (key) => KvStorage.removeItem(key),
};

export const preferencesStorage: PreferencesStorage =
  Platform.OS === 'web' ? webPreferencesStorage : nativePreferencesStorage;
