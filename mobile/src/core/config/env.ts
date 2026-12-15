import { z } from 'zod';

const AppEnvSchema = z.enum(['development', 'staging', 'production']);

export type AppEnvironment = z.infer<typeof AppEnvSchema>;

export interface AppConfig {
  readonly appEnv: AppEnvironment;
  readonly apiBaseUrl: string | null;
  readonly isDevAuthAllowed: boolean;
  readonly googleClientId: string | null;
  readonly appleClientId: string | null;
}

// Chuẩn hóa URL API tùy chọn và bắt buộc dùng HTTPS trên môi trường production
function normalizeOptionalUrl(raw: string | undefined, appEnv: AppEnvironment): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid EXPO_PUBLIC_API_BASE_URL: "${trimmed}"`);
  }
  if (appEnv === 'production' && parsed.protocol !== 'https:') {
    throw new Error('Production EXPO_PUBLIC_API_BASE_URL must use https://');
  }
  return parsed.toString().replace(/\/+$/, '');
}

// Đọc và kiểm tra biến môi trường EXPO_PUBLIC_* lúc khởi động ứng dụng
export function loadAppConfig(
  rawEnv: Record<string, string | undefined> = process.env,
): AppConfig {
  const parsedEnv = AppEnvSchema.safeParse(rawEnv.EXPO_PUBLIC_APP_ENV ?? 'development');
  if (!parsedEnv.success) {
    throw new Error(
      `Invalid EXPO_PUBLIC_APP_ENV: "${rawEnv.EXPO_PUBLIC_APP_ENV}". Expected development, staging, or production.`,
    );
  }
  const appEnv = parsedEnv.data;
  const apiBaseUrl = normalizeOptionalUrl(rawEnv.EXPO_PUBLIC_API_BASE_URL, appEnv);

  if (appEnv === 'production' && apiBaseUrl && apiBaseUrl.includes('localhost')) {
    throw new Error('Production build cannot target localhost API URL');
  }

  return {
    appEnv,
    apiBaseUrl,
    isDevAuthAllowed: appEnv === 'development',
    googleClientId: rawEnv.EXPO_PUBLIC_GOOGLE_CLIENT_ID?.trim() || null,
    appleClientId: rawEnv.EXPO_PUBLIC_APPLE_CLIENT_ID?.trim() || null,
  };
}
