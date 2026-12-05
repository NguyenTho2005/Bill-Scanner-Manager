import crypto from 'node:crypto';
import { LocalSecurityService, type SecureKeyValueStore } from '@/core/security/securityService';
import { CloudAuthManager } from '@/features/auth/data/cloudAuthManager';

function createMemoryStore(): SecureKeyValueStore {
  const map = new Map<string, string>();
  return {
    getItem: async (k) => map.get(k) ?? null,
    setItem: async (k, v) => {
      map.set(k, v);
    },
    deleteItem: async (k) => {
      map.delete(k);
    },
  };
}

const nodeSha256 = async (s: string) => crypto.createHash('sha256').update(s).digest('hex');

describe('Phase 8 security & single-flight cloud auth', () => {
  test('LocalSecurityService derives salted v2 KDF PIN hash and verifies cleanly', async () => {
    const store = createMemoryStore();
    const svc = new LocalSecurityService(
      store,
      nodeSha256,
      (bytes) => crypto.randomBytes(bytes).toString('hex'),
    );

    await svc.setPin('2580');
    expect(await svc.isPinSet()).toBe(true);
    expect(await svc.verifyPin('2580')).toBe(true);
    expect(await svc.verifyPin('1111')).toBe(false);

    // Ensure stored value is salted KDF v2, never plaintext or 32-bit hex
    const rawHash = await store.getItem('bt.security.pin_hash_v2');
    expect(rawHash?.startsWith('v2$')).toBe(true);
    expect(rawHash).not.toContain('2580');
  });

  test('CloudAuthManager serializes concurrent 401 refreshes (single-flight) and handles reuse revocation', async () => {
    const store = createMemoryStore();
    await store.setItem('bt.cloud.refresh_token', 'rt_initial');
    await store.setItem('bt.cloud.device_id', 'dev_1');
    await store.setItem('bt.cloud.user_id', 'usr_1');

    let refreshCalls = 0;
    let revokedTriggered = false;

    const mockFetch = (async (url: string, init?: RequestInit) => {
      if (url.endsWith('/v1/auth/refresh')) {
        refreshCalls++;
        const body = JSON.parse(String(init?.body ?? '{}')) as { refresh_token: string };
        if (body.refresh_token === 'rt_initial') {
          return new Response(
            JSON.stringify({ access_token: 'jwt_new', refresh_token: 'rt_rotated' }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ error: { code: 'unauthorized' } }), { status: 401 });
      }
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      if (auth === 'Bearer jwt_new') {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      return new Response('{}', { status: 401 });
    }) as typeof fetch;

    const mgr = new CloudAuthManager('https://api.billtracker.app', store, mockFetch, () => {
      revokedTriggered = true;
    });

    // Two concurrent requests share ONE refresh call
    await Promise.all([mgr.authenticatedFetch('/v1/devices'), mgr.authenticatedFetch('/v1/devices')]);
    expect(refreshCalls).toBe(1);
    expect(await store.getItem('bt.cloud.refresh_token')).toBe('rt_rotated');

    // Simulate token reuse/revocation on refresh
    await store.setItem('bt.cloud.refresh_token', 'rt_stolen');
    const refreshed = await mgr.refreshAccessToken();
    expect(refreshed).toBeNull();
    expect(revokedTriggered).toBe(true);
    expect(await mgr.isSignedIn()).toBe(false);
  });
});
