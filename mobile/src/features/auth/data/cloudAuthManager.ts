import { AppFailure } from '@/core/errors/AppFailure';
import { expoSecureKeyValueStore, type SecureKeyValueStore } from '@/core/security/securityService';

const AUTH_KEYS = {
  refreshToken: 'bt.cloud.refresh_token',
  deviceId: 'bt.cloud.device_id',
  userId: 'bt.cloud.user_id',
} as const;

export interface AuthSessionTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly deviceId: string;
  readonly userId: string;
  readonly expiresInSeconds: number;
}

export interface DeviceInfo {
  readonly id: string;
  readonly name: string;
  readonly platform: string;
  readonly lastSeenAt: string;
  readonly isCurrent: boolean;
}

export type FetchLike = typeof fetch;

// Quản lý xác thực đám mây: đổi OIDC token, làm mới JWT an toàn (single-flight) và quản lý thiết bị
export class CloudAuthManager {
  private accessToken: string | null = null;
  private refreshInFlight: Promise<string | null> | null = null;

  constructor(
    private readonly baseUrl: string | null,
    private readonly store: SecureKeyValueStore = expoSecureKeyValueStore,
    private readonly httpFetch: FetchLike = fetch,
    private readonly onSessionInvalidated?: () => void,
  ) {}

  getAccessToken(): string | null {
    return this.accessToken;
  }

  async isSignedIn(): Promise<boolean> {
    if (this.accessToken) return true;
    const rt = await this.store.getItem(AUTH_KEYS.refreshToken);
    return Boolean(rt);
  }

  async getDeviceId(): Promise<string | null> {
    return this.store.getItem(AUTH_KEYS.deviceId);
  }

  async getUserId(): Promise<string | null> {
    return this.store.getItem(AUTH_KEYS.userId);
  }

  // Đổi id_token từ nhà cung cấp OIDC lấy cặp access/refresh token của BillTracker
  async exchangeOidcToken(params: {
    provider: 'google' | 'apple' | 'dev_mock';
    idToken: string;
    deviceName: string;
    devicePlatform: 'android' | 'ios';
  }): Promise<AuthSessionTokens> {
    const url = this.requireBaseUrl();
    const res = await this.httpFetch(`${url}/v1/auth/exchange`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: params.provider,
        id_token: params.idToken,
        device_name: params.deviceName,
        device_platform: params.devicePlatform,
      }),
    });

    if (!res.ok) {
      throw new AppFailure('AUTH_ERROR', `Đăng nhập thất bại (${res.status})`, {
        retryable: res.status >= 500,
      });
    }

    const data = (await res.json()) as {
      access_token: string;
      refresh_token: string;
      device_id: string;
      user_id: string;
      expires_in?: number;
    };

    this.accessToken = data.access_token;
    await this.store.setItem(AUTH_KEYS.refreshToken, data.refresh_token);
    await this.store.setItem(AUTH_KEYS.deviceId, data.device_id);
    await this.store.setItem(AUTH_KEYS.userId, data.user_id);

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      deviceId: data.device_id,
      userId: data.user_id,
      expiresInSeconds: data.expires_in ?? 900,
    };
  }

  /**
   * Single-flight serialized token refresh. Prevents refresh-token reuse races
   * across concurrent 401 responses.
   */
  async refreshAccessToken(): Promise<string | null> {
    if (this.refreshInFlight) {
      return this.refreshInFlight;
    }

    this.refreshInFlight = (async () => {
      try {
        const url = this.requireBaseUrl();
        const refreshToken = await this.store.getItem(AUTH_KEYS.refreshToken);
        const deviceId = await this.store.getItem(AUTH_KEYS.deviceId);
        if (!refreshToken || !deviceId) {
          await this.signOutLocal();
          return null;
        }

        const res = await this.httpFetch(`${url}/v1/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            refresh_token: refreshToken,
            device_id: deviceId,
          }),
        });

        if (res.status === 401 || res.status === 403) {
          // Reuse detected or device revoked -> clear cloud credentials without touching SQLite
          await this.signOutLocal();
          this.onSessionInvalidated?.();
          return null;
        }

        if (!res.ok) {
          throw new AppFailure('AUTH_ERROR', `Làm mới phiên thất bại (${res.status})`, {
            retryable: res.status >= 500,
          });
        }

        const data = (await res.json()) as {
          access_token: string;
          refresh_token: string;
        };
        this.accessToken = data.access_token;
        await this.store.setItem(AUTH_KEYS.refreshToken, data.refresh_token);
        return data.access_token;
      } finally {
        this.refreshInFlight = null;
      }
    })();

    return this.refreshInFlight;
  }

  // Gọi API có đính kèm Bearer token và tự động làm mới token một lần nếu gặp 401
  async authenticatedFetch(path: string, init: RequestInit = {}): Promise<Response> {
    const url = this.requireBaseUrl();
    let token = this.accessToken ?? (await this.refreshAccessToken());
    if (!token) {
      throw new AppFailure('AUTH_ERROR', 'Chưa đăng nhập tài khoản đám mây');
    }

    const buildHeaders = (bearer: string) => ({
      ...(init.headers ?? {}),
      Authorization: `Bearer ${bearer}`,
    });

    let res = await this.httpFetch(`${url}${path}`, {
      ...init,
      headers: buildHeaders(token),
    });

    if (res.status === 401) {
      if (this.accessToken && this.accessToken !== token) {
        token = this.accessToken;
      } else {
        token = await this.refreshAccessToken();
      }
      if (!token) {
        throw new AppFailure('AUTH_ERROR', 'Phiên đăng nhập đã hết hạn hoặc bị thu hồi');
      }
      res = await this.httpFetch(`${url}${path}`, {
        ...init,
        headers: buildHeaders(token),
      });
    }

    return res;
  }

  async listDevices(): Promise<DeviceInfo[]> {
    const res = await this.authenticatedFetch('/v1/devices', { method: 'GET' });
    if (!res.ok) {
      throw new AppFailure('NETWORK_ERROR', `Không thể tải danh sách thiết bị (${res.status})`);
    }
    const items = (await res.json()) as {
      id: string;
      name: string;
      platform: string;
      last_seen_at: string;
      is_current: boolean;
    }[];
    return items.map((d) => ({
      id: d.id,
      name: d.name,
      platform: d.platform,
      lastSeenAt: d.last_seen_at,
      isCurrent: d.is_current,
    }));
  }

  async revokeDevice(deviceId: string): Promise<void> {
    const res = await this.authenticatedFetch(`/v1/devices/${encodeURIComponent(deviceId)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      throw new AppFailure('NETWORK_ERROR', `Không thể thu hồi thiết bị (${res.status})`);
    }
    const currentId = await this.getDeviceId();
    if (currentId === deviceId) {
      await this.signOutLocal();
      this.onSessionInvalidated?.();
    }
  }

  // Xóa toàn bộ thông tin xác thực đám mây cục bộ mà không ảnh hưởng dữ liệu SQLite
  async signOutLocal(): Promise<void> {
    this.accessToken = null;
    await this.store.deleteItem(AUTH_KEYS.refreshToken);
    await this.store.deleteItem(AUTH_KEYS.deviceId);
    await this.store.deleteItem(AUTH_KEYS.userId);
  }

  private requireBaseUrl(): string {
    if (!this.baseUrl) {
      throw new AppFailure('AUTH_ERROR', 'Chưa cấu hình máy chủ đám mây');
    }
    return this.baseUrl;
  }
}
