import { create } from 'zustand';

interface AppLockState {
  isUnlocked: boolean;
  lockEnabled: boolean;
  initialized: boolean;
  lastBackgroundAt: number | null;
  setInitialized: (unlocked: boolean, lockEnabled: boolean) => void;
  unlock: () => void;
  lock: () => void;
  setLockEnabled: (enabled: boolean) => void;
  markBackground: (timestamp?: number) => void;
}

export const useAppLockStore = create<AppLockState>((set) => ({
  isUnlocked: true,
  lockEnabled: false,
  initialized: false,
  lastBackgroundAt: null,
  setInitialized: (unlocked, lockEnabled) =>
    set({ isUnlocked: unlocked, lockEnabled, initialized: true }),
  unlock: () => set({ isUnlocked: true, lastBackgroundAt: null }),
  lock: () => set((s) => ({ isUnlocked: s.lockEnabled ? false : true })),
  setLockEnabled: (lockEnabled) => set({ lockEnabled }),
  markBackground: (timestamp = Date.now()) => set({ lastBackgroundAt: timestamp }),
}));
