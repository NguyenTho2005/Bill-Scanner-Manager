import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { DarkColors, LightColors, type ThemeColors } from './tokens';
import { useThemeModeStore, type ThemeMode } from './themeStore';

export interface AppThemeValue {
  readonly isDark: boolean;
  readonly colors: ThemeColors;
  readonly mode: ThemeMode;
  readonly setMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<AppThemeValue>({
  isDark: false,
  colors: LightColors,
  mode: 'system',
  setMode: () => {},
});

// Provider cung cấp bảng màu sáng/tối và chế độ giao diện cho toàn bộ cây component
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const mode = useThemeModeStore((s) => s.mode);
  const setMode = useThemeModeStore((s) => s.setMode);

  const value = useMemo<AppThemeValue>(() => {
    const resolved = mode === 'system' ? systemScheme : mode;
    const isDark = resolved === 'dark';
    return {
      isDark,
      colors: isDark ? DarkColors : LightColors,
      mode,
      setMode,
    };
  }, [mode, setMode, systemScheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): AppThemeValue {
  return useContext(ThemeContext);
}
