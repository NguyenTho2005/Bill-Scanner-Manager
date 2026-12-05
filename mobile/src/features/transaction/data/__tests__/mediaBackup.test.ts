import { eq } from 'drizzle-orm';
import * as schema from '@/core/database/schema';
import { AppFailure } from '@/core/errors/AppFailure';
import type { SecureKeyValueStore } from '@/core/security/securityService';
import { CloudAuthManager } from '@/features/auth/data/cloudAuthManager';
import {
  MediaBackupService,
  type MediaFileData,
} from '@/features/transaction/data/mediaBackupService';
import { DurableSyncEngine } from '@/features/transaction/data/syncEngine';
import { DrizzleTransactionRepository } from '@/features/transaction/data/transactionRepositoryImpl';
import { createTestDb } from '@/test/sqliteTestDb';

function memoryStore(initial: Record<string, string> = {}): SecureKeyValueStore {
  const map = new Map(Object.entries(initial));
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

function fakeFileReader(files: Record<string, Uint8Array>) {
  return async (uri: string): Promise<MediaFileData | null> => {
    const bytes = files[uri];
    if (!bytes) return null;
    return {
      bytes,
      contentHash: `hash_${uri}_${bytes.byteLength}`,
      sizeBytes: bytes.byteLength,
    };
  };
}

describe('MediaBackupService opt-in, 3-step S3 flow, and offline resilience', () => {
  test('does NOT upload any media when media_backup_enabled = false', async () => {
    const { db, sqlite } = await createTestDb();
    try {
      const store = memoryStore({
        'bt.cloud.refresh_token': 'rt_1',
        'bt.cloud.device_id': 'dev_1',
        'bt.cloud.user_id': 'usr_1',
      });
      const calledUrls: string[] = [];
      const mockFetch = (async (url: string) => {
        calledUrls.push(url);
        return new Response('{}', { status: 200 });
      }) as typeof fetch;

      const auth = new CloudAuthManager('http://localhost:8000', store, mockFetch);
      const reader = fakeFileReader({
        'file:///comp.jpg': new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
        'file:///thumb.jpg': new Uint8Array([0xff, 0xd8, 0xff, 0xe1]),
        'file:///orig.jpg': new Uint8Array([0xff, 0xd8, 0xff, 0xe2]),
      });
      const mediaBackup = new MediaBackupService(auth, db, mockFetch, reader);

      const txRepo = new DrizzleTransactionRepository(db);
      const now = new Date('2026-12-02T03:00:00Z');
      await txRepo.createTransaction(
        {
          id: 'tx_no_optin',
          type: 'expense',
          amount: '55000.0000',
          currency: 'VND',
          categoryId: 'food_drinks',
          occurredAt: now,
          source: 'product_snap',
          status: 'confirmed',
          createdAt: now,
          updatedAt: now,
          revision: 0,
          syncState: 'pending',
          isShared: false,
        },
        {
          media: {
            id: 'med_no_optin',
            transactionId: 'tx_no_optin',
            type: 'product',
            originalPath: 'file:///orig.jpg',
            compressedPath: 'file:///comp.jpg',
            thumbnailPath: 'file:///thumb.jpg',
            hash: 'abc',
            revision: 0,
            syncState: 'pending',
          },
        },
      );

      const afterSave = await mediaBackup.tryBackupMediaAfterSave(
        {
          id: 'med_no_optin',
          transactionId: 'tx_no_optin',
          originalPath: 'file:///orig.jpg',
          compressedPath: 'file:///comp.jpg',
          thumbnailPath: 'file:///thumb.jpg',
        },
        { mediaBackupEnabled: false, originalPhotoBackupEnabled: true },
      );
      expect(afterSave.uploadedVariants).toBe(0);
      expect(afterSave.failure).toBeNull();
      expect(calledUrls).toHaveLength(0);

      // Even if syncEnabled = true, mediaBackupEnabled = false must never upload images
      const engine = new DurableSyncEngine(db, auth, 1, 1, async () => {}, mediaBackup);
      await engine.setCapabilitySettings({ syncEnabled: true, mediaBackupEnabled: false });
      const flushRes = await mediaBackup.flushPendingMedia({
        mediaBackupEnabled: false,
        originalPhotoBackupEnabled: true,
      });
      expect(flushRes.uploadedCount).toBe(0);
      expect(calledUrls).toHaveLength(0);
    } finally {
      sqlite.close();
    }
  });

  test('uploads compressed + thumbnail (and skips original unless opted in) via 3-step flow', async () => {
    const { db, sqlite } = await createTestDb();
    try {
      const store = memoryStore({
        'bt.cloud.refresh_token': 'rt_1',
        'bt.cloud.device_id': 'dev_1',
        'bt.cloud.user_id': 'usr_1',
      });

      const uploadedVariants: string[] = [];
      const steps: string[] = [];
      let intentSeq = 0;

      const mockFetch = (async (url: string, init?: RequestInit) => {
        if (url.endsWith('/v1/auth/refresh')) {
          return new Response(
            JSON.stringify({ access_token: 'jwt_media', refresh_token: 'rt_2' }),
            { status: 200 },
          );
        }
        if (url.endsWith('/v1/media/upload-intents')) {
          intentSeq++;
          const body = JSON.parse(String(init?.body ?? '{}')) as { media_type: string };
          uploadedVariants.push(body.media_type);
          steps.push(`intent:${body.media_type}`);
          return new Response(
            JSON.stringify({
              media_id: `srv_med_${intentSeq}`,
              upload_url: `http://localhost:9000/billtracker-media/obj_${intentSeq}?X-Amz-Signature=sig`,
              expires_at: '2026-12-02T04:00:00Z',
            }),
            { status: 200 },
          );
        }
        if (url.startsWith('http://localhost:9000/')) {
          expect(init?.method).toBe('PUT');
          steps.push(`put:${url.includes('obj_1') ? 1 : 2}`);
          return new Response('', { status: 200 });
        }
        if (url.includes('/v1/media/') && url.endsWith('/complete')) {
          steps.push(`complete:${url.split('/').slice(-2, -1)[0]}`);
          return new Response(
            JSON.stringify({ media_id: 'srv_med', state: 'ready', revision: 2 }),
            { status: 200 },
          );
        }
        return new Response('{}', { status: 404 });
      }) as typeof fetch;

      const auth = new CloudAuthManager('http://localhost:8000', store, mockFetch);
      const reader = fakeFileReader({
        'file:///comp.jpg': new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1]),
        'file:///thumb.jpg': new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 2]),
        'file:///orig.jpg': new Uint8Array([0xff, 0xd8, 0xff, 0xe2, 3]),
      });
      const mediaBackup = new MediaBackupService(auth, db, mockFetch, reader);

      const txRepo = new DrizzleTransactionRepository(db);
      const now = new Date('2026-12-02T03:00:00Z');
      await txRepo.createTransaction(
        {
          id: 'tx_optin',
          type: 'expense',
          amount: '125000.0000',
          currency: 'VND',
          categoryId: 'food_drinks',
          occurredAt: now,
          source: 'receipt_scan',
          status: 'confirmed',
          createdAt: now,
          updatedAt: now,
          revision: 0,
          syncState: 'pending',
          isShared: false,
        },
        {
          media: {
            id: 'med_optin',
            transactionId: 'tx_optin',
            type: 'receipt',
            originalPath: 'file:///orig.jpg',
            compressedPath: 'file:///comp.jpg',
            thumbnailPath: 'file:///thumb.jpg',
            hash: 'abc',
            width: 1024,
            height: 768,
            fileSizeBytes: 5,
            capturedAt: now,
            revision: 0,
            syncState: 'pending',
          },
        },
      );

      const res = await mediaBackup.tryBackupMediaAfterSave(
        {
          id: 'med_optin',
          transactionId: 'tx_optin',
          originalPath: 'file:///orig.jpg',
          compressedPath: 'file:///comp.jpg',
          thumbnailPath: 'file:///thumb.jpg',
          width: 1024,
          height: 768,
          capturedAt: now,
        },
        { mediaBackupEnabled: true, originalPhotoBackupEnabled: false },
      );

      expect(res.failure).toBeNull();
      expect(res.uploadedVariants).toBe(2);
      expect(uploadedVariants).toEqual(['compressed', 'thumbnail']);
      expect(steps).toEqual([
        'intent:compressed',
        'put:1',
        'complete:srv_med_1',
        'intent:thumbnail',
        'put:2',
        'complete:srv_med_2',
      ]);

      const [row] = await db
        .select()
        .from(schema.transactionMedias)
        .where(eq(schema.transactionMedias.id, 'med_optin'));
      expect(row?.syncState).toBe('synced');
    } finally {
      sqlite.close();
    }
  });

  test('handles offline network failure gracefully with retryable AppFailure and retries in runSyncCycle', async () => {
    const { db, sqlite } = await createTestDb();
    try {
      const store = memoryStore({
        'bt.cloud.refresh_token': 'rt_1',
        'bt.cloud.device_id': 'dev_1',
        'bt.cloud.user_id': 'usr_1',
      });

      let online = false;
      const uploadedTypes: string[] = [];
      let intentSeq = 0;

      const mockFetch = (async (url: string, init?: RequestInit) => {
        if (!online) {
          throw new TypeError('Network request failed');
        }
        if (url.endsWith('/v1/auth/refresh')) {
          return new Response(
            JSON.stringify({ access_token: 'jwt_sync', refresh_token: 'rt_2' }),
            { status: 200 },
          );
        }
        if (url.includes('/v1/sync/bootstrap')) {
          return new Response(
            JSON.stringify({
              entities: [],
              page: 0,
              total_pages: 1,
              bootstrap_cursor: 'seq_000000000000000001',
            }),
            { status: 200 },
          );
        }
        if (url.includes('/v1/sync/pull')) {
          return new Response(
            JSON.stringify({
              changes: [],
              next_cursor: 'seq_000000000000000001',
              has_more: false,
            }),
            { status: 200 },
          );
        }
        if (url.endsWith('/v1/sync/push')) {
          const payload = JSON.parse(String(init?.body ?? '{}')) as {
            operations: { operation_id: string; entity_id: string }[];
          };
          return new Response(
            JSON.stringify({
              acknowledged: payload.operations.map((o, idx) => ({
                operation_id: o.operation_id,
                entity_id: o.entity_id,
                revision: 1,
                sequence: idx + 2,
              })),
              conflicts: [],
              server_cursor: 'seq_000000000000000002',
            }),
            { status: 200 },
          );
        }
        if (url.endsWith('/v1/media/upload-intents')) {
          intentSeq++;
          const body = JSON.parse(String(init?.body ?? '{}')) as { media_type: string };
          uploadedTypes.push(body.media_type);
          return new Response(
            JSON.stringify({
              media_id: `srv_m_${intentSeq}`,
              upload_url: `http://localhost:9000/billtracker-media/obj_${intentSeq}`,
              expires_at: '2026-12-02T04:00:00Z',
            }),
            { status: 200 },
          );
        }
        if (url.startsWith('http://localhost:9000/')) {
          return new Response('', { status: 200 });
        }
        if (url.endsWith('/complete')) {
          return new Response(
            JSON.stringify({ media_id: 'srv_m', state: 'ready', revision: 2 }),
            { status: 200 },
          );
        }
        return new Response('{}', { status: 404 });
      }) as typeof fetch;

      const auth = new CloudAuthManager('http://localhost:8000', store, mockFetch);
      const reader = fakeFileReader({
        'file:///comp_off.jpg': new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
        'file:///thumb_off.jpg': new Uint8Array([0xff, 0xd8, 0xff, 0xe1]),
        'file:///orig_off.jpg': new Uint8Array([0xff, 0xd8, 0xff, 0xe2]),
      });
      const mediaBackup = new MediaBackupService(auth, db, mockFetch, reader);
      const engine = new DurableSyncEngine(db, auth, 2, 1, async () => {}, mediaBackup);
      await engine.setCapabilitySettings({
        syncEnabled: true,
        mediaBackupEnabled: true,
        originalPhotoBackupEnabled: true,
      });

      const txRepo = new DrizzleTransactionRepository(db);
      const now = new Date('2026-12-02T03:00:00Z');
      await txRepo.createTransaction(
        {
          id: 'tx_offline',
          type: 'expense',
          amount: '89000.0000',
          currency: 'VND',
          categoryId: 'food_drinks',
          occurredAt: now,
          source: 'product_snap',
          status: 'confirmed',
          createdAt: now,
          updatedAt: now,
          revision: 0,
          syncState: 'pending',
          isShared: false,
        },
        {
          media: {
            id: 'med_offline',
            transactionId: 'tx_offline',
            type: 'product',
            originalPath: 'file:///orig_off.jpg',
            compressedPath: 'file:///comp_off.jpg',
            thumbnailPath: 'file:///thumb_off.jpg',
            hash: 'abc',
            revision: 0,
            syncState: 'pending',
          },
        },
      );

      // Offline save backup attempt fails gracefully with retryable AppFailure
      const offlineRes = await mediaBackup.tryBackupMediaAfterSave(
        {
          id: 'med_offline',
          transactionId: 'tx_offline',
          originalPath: 'file:///orig_off.jpg',
          compressedPath: 'file:///comp_off.jpg',
          thumbnailPath: 'file:///thumb_off.jpg',
        },
        { mediaBackupEnabled: true, originalPhotoBackupEnabled: true },
      );
      expect(offlineRes.uploadedVariants).toBe(0);
      expect(offlineRes.failure).toBeInstanceOf(AppFailure);
      expect(offlineRes.failure?.retryable).toBe(true);

      // Local transaction & media remain intact and pending
      expect(await txRepo.getTransactionById('tx_offline')).not.toBeNull();
      const [pendingRow] = await db
        .select()
        .from(schema.transactionMedias)
        .where(eq(schema.transactionMedias.id, 'med_offline'));
      expect(pendingRow?.syncState).toBe('pending');

      // Network restored -> DurableSyncEngine.runSyncCycle() uploads queued media (including original since opted in)
      online = true;
      const report = await engine.runSyncCycle();
      expect(report.pushedCount).toBe(1);
      expect(report.mediaUploadedCount).toBe(3);
      expect(uploadedTypes).toEqual(['compressed', 'thumbnail', 'original']);

      const [syncedRow] = await db
        .select()
        .from(schema.transactionMedias)
        .where(eq(schema.transactionMedias.id, 'med_offline'));
      expect(syncedRow?.syncState).toBe('synced');
    } finally {
      sqlite.close();
    }
  });
});
