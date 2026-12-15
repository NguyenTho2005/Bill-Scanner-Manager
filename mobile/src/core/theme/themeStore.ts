import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { preferencesStorage } from '@/core/storage/preferencesStorage';

export type ThemeMode = 'system' | 'light' | 'dark';

interface ThemeModeState {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
}

// Store lưu tùy chọn giao diện (hệ thống/sáng/tối) bền vững qua preferencesStorage
export const useThemeModeStore = create<ThemeModeState>()(
  persist(
    (set) => ({
      mode: 'system',
      setMode: (mode) => set({ mode }),
    }),
    {
      name: 'bt.appearance.theme_mode',
      storage: createJSONStorage(() => preferencesStorage),
    },
  ),
);
