/**
 * Design tokens matching docs/rn_migration/01_DESIGN_SYSTEM_AND_NAV.md
 * Flat monochrome aesthetic with quiet green accent (#1A6B4A / #6FCF97) and Inter typography.
 */

export interface ThemeColors {
  readonly brandAccent: string;
  readonly onAccent: string;
  readonly background: string;
  readonly surface: string;
  readonly surfaceContainerLow: string;
  readonly surfaceAlt: string;
  readonly card: string;
  readonly ink: string;
  readonly muted: string;
  readonly line: string;
  readonly disabled: string;
  readonly highlight: string;
  readonly splash: string;
  readonly error: string;
  readonly onError: string;
  readonly errorContainer: string;
  readonly onErrorContainer: string;
  readonly success: string;
  readonly warning: string;
  readonly danger: string;
  readonly budgetSafe: string;
  readonly budgetWarning: string;
  readonly budgetExceeded: string;
  readonly deepOrange: string;
  readonly indigo: string;
  readonly teal: string;
  readonly billsOrange: string;
}

export const LightColors: ThemeColors = {
  brandAccent: '#1A6B4A',
  onAccent: '#FFFFFF',
  background: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceContainerLow: '#FFFFFF',
  surfaceAlt: '#F5F5F6',
  card: '#FFFFFF',
  ink: '#111113',
  muted: '#6E6E76',
  line: '#E9E9EC',
  disabled: '#6E6E7680',
  highlight: '#1111130A',
  splash: '#1111130F',
  error: '#BA1A1A',
  onError: '#FFFFFF',
  errorContainer: '#FFDAD6',
  onErrorContainer: '#410002',
  success: '#4CAF50',
  warning: '#FF9800',
  danger: '#F44336',
  budgetSafe: '#4CAF50',
  budgetWarning: '#FF9800',
  budgetExceeded: '#F44336',
  deepOrange: '#FF5722',
  indigo: '#3F51B5',
  teal: '#009688',
  billsOrange: '#FF9800',
};

export const DarkColors: ThemeColors = {
  brandAccent: '#6FCF97',
  onAccent: '#06210F',
  background: '#0B0B0C',
  surface: '#0B0B0C',
  surfaceContainerLow: '#0B0B0C',
  surfaceAlt: '#1C1C1F',
  card: '#0B0B0C',
  ink: '#F4F4F5',
  muted: '#9A9AA2',
  line: '#2A2A2E',
  disabled: '#9A9AA280',
  highlight: '#F4F4F50A',
  splash: '#F4F4F50F',
  error: '#FFB4AB',
  onError: '#690005',
  errorContainer: '#93000A',
  onErrorContainer: '#FFDAD6',
  success: '#4CAF50',
  warning: '#FF9800',
  danger: '#F44336',
  budgetSafe: '#4CAF50',
  budgetWarning: '#FF9800',
  budgetExceeded: '#F44336',
  deepOrange: '#FF5722',
  indigo: '#3F51B5',
  teal: '#009688',
  billsOrange: '#FF9800',
};

export const AppSpacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const AppRadius = {
  sm: 8,
  navIndicator: 9,
  control: 10,
  md: 12,
  card: 14,
  lg: 16,
  dialog: 18,
  sheet: 20,
  xl: 24,
  popup: 26,
  full: 999,
} as const;

export const FontFamily = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semiBold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  extraBold: 'Inter_800ExtraBold',
  black: 'Inter_900Black',
} as const;

export const TypeScale = {
  displayLarge: { fontSize: 40, lineHeight: 44, letterSpacing: -1.2, fontFamily: FontFamily.bold },
  displayMedium: { fontSize: 34, lineHeight: 39.1, letterSpacing: -1.0, fontFamily: FontFamily.bold },
  displaySmall: { fontSize: 28, lineHeight: 33.6, letterSpacing: -0.6, fontFamily: FontFamily.bold },
  headlineLarge: { fontSize: 26, letterSpacing: -0.4, fontFamily: FontFamily.bold },
  headlineMedium: { fontSize: 22, letterSpacing: -0.3, fontFamily: FontFamily.semiBold },
  headlineSmall: { fontSize: 20, letterSpacing: -0.2, fontFamily: FontFamily.semiBold },
  titleLarge: { fontSize: 18, letterSpacing: -0.2, fontFamily: FontFamily.semiBold },
  titleMedium: { fontSize: 16, letterSpacing: 0, fontFamily: FontFamily.semiBold },
  titleSmall: { fontSize: 14, letterSpacing: 0, fontFamily: FontFamily.semiBold },
  bodyLarge: { fontSize: 16, lineHeight: 23.2, letterSpacing: 0, fontFamily: FontFamily.regular },
  bodyMedium: { fontSize: 14, lineHeight: 20.3, letterSpacing: 0, fontFamily: FontFamily.regular },
  bodySmall: { fontSize: 12, lineHeight: 16.8, letterSpacing: 0, fontFamily: FontFamily.regular },
  labelLarge: { fontSize: 14, letterSpacing: 0, fontFamily: FontFamily.semiBold },
  labelMedium: { fontSize: 12, letterSpacing: 0, fontFamily: FontFamily.medium },
  labelSmall: { fontSize: 11, letterSpacing: 0, fontFamily: FontFamily.medium },
} as const;

export function withHexAlpha(hex: string, alpha01: number): string {
  const clean = hex.replace('#', '').slice(0, 6);
  const alphaByte = Math.max(0, Math.min(255, Math.round(alpha01 * 255)));
  return `#${clean}${alphaByte.toString(16).padStart(2, '0').toUpperCase()}`;
}

export function intColorToHex(colorValue: number): string {
  const rgb = colorValue & 0x00ffffff;
  return `#${rgb.toString(16).padStart(6, '0').toUpperCase()}`;
}
