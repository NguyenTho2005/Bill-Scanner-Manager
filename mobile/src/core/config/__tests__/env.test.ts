import { loadAppConfig } from '../env';

describe('loadAppConfig', () => {
  test('allows offline development mode without backend URL', () => {
    const cfg = loadAppConfig({ EXPO_PUBLIC_APP_ENV: 'development' });
    expect(cfg.appEnv).toBe('development');
    expect(cfg.apiBaseUrl).toBeNull();
    expect(cfg.isDevAuthAllowed).toBe(true);
  });

  test('rejects non-https API URL in production', () => {
    expect(() =>
      loadAppConfig({
        EXPO_PUBLIC_APP_ENV: 'production',
        EXPO_PUBLIC_API_BASE_URL: 'http://api.billtracker.app',
      }),
    ).toThrow(/https/);
  });

  test('rejects localhost API URL in production', () => {
    expect(() =>
      loadAppConfig({
        EXPO_PUBLIC_APP_ENV: 'production',
        EXPO_PUBLIC_API_BASE_URL: 'https://localhost:8000',
      }),
    ).toThrow(/localhost/);
  });

  test('normalizes trailing slash in valid production HTTPS URL', () => {
    const cfg = loadAppConfig({
      EXPO_PUBLIC_APP_ENV: 'production',
      EXPO_PUBLIC_API_BASE_URL: 'https://api.billtracker.app/',
    });
    expect(cfg.apiBaseUrl).toBe('https://api.billtracker.app');
    expect(cfg.isDevAuthAllowed).toBe(false);
  });
});
