import { asc, eq, inArray } from 'drizzle-orm';
import * as schema from '@/core/database/schema';
import type { SyncOutboxRow } from '@/core/database/types';
import { AppFailure } from '@/core/errors/AppFailure';
import { normalizeCanonicalDecimal } from '@/core/utils/money';
import type { CloudAuthManager } from '@/features/auth/data/cloudAuthManager';
import { formatAlertThresholdsCsv } from '@/features/budget/data/budgetRepositoryImpl';
import type { MediaBackupService } from './mediaBackupService';

export interface SyncCapabilitySettings {
  readonly syncEnabled: boolean;
  readonly mediaBackupEnabled: boolean;
  readonly originalPhotoBackupEnabled: boolean;
  readonly cloudOcrEnabled: boolean;
}

export interface SyncOperationDto {
  readonly operation_id: string;
  readonly entity_type: string;
  readonly entity_id: string;
  readonly operation: 'upsert' | 'delete';
  readonly base_revision: number;
  readonly occurred_at: string;
  readonly payload: Record<string, unknown> | null;
}

export interface SyncCycleReport {
  readonly pulledCount: number;
  readonly pushedCount: number;
  readonly conflictCount: number;
  readonly mediaUploadedCount?: number;
  readonly serverCursor: string | null;
}

const META_KEYS = {
  serverCursor: 'server_cursor',
  syncEnabled: 'capability.sync_enabled',
  mediaBackupEnabled: 'capability.media_backup_enabled',
  originalPhotoBackupEnabled: 'capability.original_photo_backup_enabled',
  cloudOcrEnabled: 'capability.cloud_ocr_enabled',
  lastSyncAt: 'sync.last_success_at',
  lastSyncError: 'sync.last_error',
} as const;

const SUPPORTED_ENTITY_TYPES = new Set([
  'transaction',
  'category',
  'budget',
  'media',
  'receipt_extraction',
  'receipt_line_item',
  'ai_inference',
]);

// Giới hạn kích thước lô đồng bộ theo hợp đồng backend: đẩy <=100 op, kéo <=200, bootstrap <=100
const MAX_PUSH_OPS = 100;
const MAX_PULL_LIMIT = 200;
const BOOTSTRAP_PAGE_SIZE = 100;

export function isValidSyncCursor(cursor: string): boolean {
  return /^seq_\d{18}$/.test(cursor);
}

// Bộ đồng bộ dữ liệu hai chiều bền vững: đọc cấu hình opt-in, kéo từ server và đẩy hàng đợi outbox
export class DurableSyncEngine {
  constructor(
    private readonly db: any,
    private readonly auth: CloudAuthManager,
    private readonly maxAttempts = 4,
    private readonly baseDelayMs = 200,
    private readonly sleep: (ms: number) => Promise<void> = (ms) =>
      new Promise((r) => setTimeout(r, ms)),
    private readonly mediaBackup?: MediaBackupService,
  ) {}

  async getCapabilitySettings(): Promise<SyncCapabilitySettings> {
    const rows: { key: string; value: string }[] = await this.db
      .select()
      .from(schema.syncMetadata)
      .where(
        inArray(schema.syncMetadata.key, [
          META_KEYS.syncEnabled,
          META_KEYS.mediaBackupEnabled,
          META_KEYS.originalPhotoBackupEnabled,
          META_KEYS.cloudOcrEnabled,
        ]),
      );
    const map = new Map(rows.map((r) => [r.key, r.value]));
    return {
      syncEnabled: map.get(META_KEYS.syncEnabled) === 'true',
      mediaBackupEnabled: map.get(META_KEYS.mediaBackupEnabled) === 'true',
      originalPhotoBackupEnabled: map.get(META_KEYS.originalPhotoBackupEnabled) === 'true',
      cloudOcrEnabled: map.get(META_KEYS.cloudOcrEnabled) === 'true',
    };
  }

  async setCapabilitySettings(partial: Partial<SyncCapabilitySettings>): Promise<void> {
    const entries: [string, string][] = [];
    if (partial.syncEnabled !== undefined) {
      entries.push([META_KEYS.syncEnabled, String(partial.syncEnabled)]);
    }
    if (partial.mediaBackupEnabled !== undefined) {
      entries.push([META_KEYS.mediaBackupEnabled, String(partial.mediaBackupEnabled)]);
    }
    if (partial.originalPhotoBackupEnabled !== undefined) {
      entries.push([
        META_KEYS.originalPhotoBackupEnabled,
        String(partial.originalPhotoBackupEnabled),
      ]);
    }
    if (partial.cloudOcrEnabled !== undefined) {
      entries.push([META_KEYS.cloudOcrEnabled, String(partial.cloudOcrEnabled)]);
    }
    for (const [key, value] of entries) {
      await this.setMetadata(key, value);
    }
  }

  async getServerCursor(): Promise<string> {
    return (await this.getMetadata(META_KEYS.serverCursor)) ?? '';
  }

  // Thực thi một chu kỳ đồng bộ đầy đủ (pull -> push -> backup ảnh) nếu người dùng đã bật
  async runSyncCycle(): Promise<SyncCycleReport> {
    const caps = await this.getCapabilitySettings();
    if (!caps.syncEnabled && !caps.mediaBackupEnabled) {
      return {
        pulledCount: 0,
        pushedCount: 0,
        conflictCount: 0,
        mediaUploadedCount: 0,
        serverCursor: await this.getServerCursor(),
      };
    }

    try {
      let pulledCount = 0;
      let pushedCount = 0;
      let conflictCount = 0;

      if (caps.syncEnabled) {
        pulledCount = await this.withRetry(() => this.pullAll());
        const pushRes = await this.withRetry(() => this.flushOutboxBatch());
        pushedCount = pushRes.pushedCount;
        conflictCount = pushRes.conflictCount;
      }

      let mediaUploadedCount = 0;
      if (caps.mediaBackupEnabled && this.mediaBackup) {
        const mediaRes = await this.mediaBackup.flushPendingMedia(caps);
        mediaUploadedCount = mediaRes.uploadedCount;
        if (mediaRes.failedCount > 0 && mediaRes.lastError) {
          await this.setMetadata(
            META_KEYS.lastSyncError,
            mediaRes.lastError.message.slice(0, 200),
          );
        }
      }

      await this.setMetadata(META_KEYS.lastSyncAt, new Date().toISOString());
      if (caps.syncEnabled || mediaUploadedCount > 0) {
        await this.setMetadata(META_KEYS.lastSyncError, '');
      }
      return {
        pulledCount,
        pushedCount,
        conflictCount,
        mediaUploadedCount,
        serverCursor: await this.getServerCursor(),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi đồng bộ';
      await this.setMetadata(META_KEYS.lastSyncError, msg.slice(0, 200));
      throw err;
    }
  }

  // Kéo dữ liệu từ server: bootstrap phân trang cho máy mới rồi kéo tăng dần theo server_cursor
  async pullAll(): Promise<number> {
    let cursor = await this.getServerCursor();
    let totalApplied = 0;

    if (!cursor) {
      // Fresh device: paginated bootstrap storing response.bootstrap_cursor
      let page = 0;
      let totalPages = 1;
      let latestBootstrapCursor = '';

      while (page < totalPages) {
        const res = await this.auth.authenticatedFetch(
          `/v1/sync/bootstrap?page=${page}&page_size=${BOOTSTRAP_PAGE_SIZE}`,
          { method: 'GET' },
        );
        this.assertOk(res);
        const body = (await res.json()) as {
          entities: {
            entity_type: string;
            entity_id: string;
            revision: number;
            updated_at: string;
            payload: Record<string, unknown>;
          }[];
          page: number;
          total_pages: number;
          bootstrap_cursor: string;
        };

        totalPages = Math.max(1, body.total_pages ?? 1);
        latestBootstrapCursor = body.bootstrap_cursor;

        await this.db.transaction(async (trx: typeof this.db) => {
          for (const item of body.entities) {
            await this.applyChange(trx, {
              entityType: item.entity_type,
              entityId: item.entity_id,
              operation: 'upsert',
              revision: item.revision,
              updatedAt: item.updated_at,
              payload: item.payload,
            });
            totalApplied++;
          }
          if (page + 1 >= totalPages && isValidSyncCursor(latestBootstrapCursor)) {
            await this.setMetadataTx(trx, META_KEYS.serverCursor, latestBootstrapCursor);
          }
        });

        page++;
      }
      cursor = await this.getServerCursor();
      if (!cursor) return totalApplied;
    }

    // Incremental pull loop
    let hasMore = true;
    while (hasMore) {
      const res = await this.auth.authenticatedFetch(
        `/v1/sync/pull?cursor=${encodeURIComponent(cursor)}&limit=${MAX_PULL_LIMIT}`,
        { method: 'GET' },
      );
      this.assertOk(res);
      const body = (await res.json()) as {
        changes: {
          entity_type: string;
          entity_id: string;
          operation: 'upsert' | 'delete';
          revision: number;
          updated_at: string;
          payload: Record<string, unknown> | null;
        }[];
        next_cursor: string;
        has_more: boolean;
      };

      await this.db.transaction(async (trx: typeof this.db) => {
        for (const ch of body.changes) {
          await this.applyChange(trx, {
            entityType: ch.entity_type,
            entityId: ch.entity_id,
            operation: ch.operation,
            revision: ch.revision,
            updatedAt: ch.updated_at,
            payload: ch.payload,
          });
          totalApplied++;
        }
        if (body.next_cursor && isValidSyncCursor(body.next_cursor)) {
          await this.setMetadataTx(trx, META_KEYS.serverCursor, body.next_cursor);
        }
      });

      cursor = body.next_cursor;
      hasMore = Boolean(body.has_more) && Boolean(body.next_cursor);
    }

    return totalApplied;
  }

  // Đẩy các thao tác đang chờ trong sync_outbox theo thứ tự FIFO và xử lý phản hồi ack/conflict
  async flushOutboxBatch(): Promise<{ pushedCount: number; conflictCount: number }> {
    const deviceId = (await this.auth.getDeviceId()) ?? '';
    if (!deviceId) {
      throw new AppFailure('AUTH_ERROR', 'Thiếu device_id để đồng bộ');
    }

    let pushedCount = 0;
    let conflictCount = 0;

    while (true) {
      // Deterministic FIFO ordering by createdAt ASC, id ASC
      const rows: SyncOutboxRow[] = await this.db
        .select()
        .from(schema.syncOutbox)
        .orderBy(asc(schema.syncOutbox.createdAt), asc(schema.syncOutbox.id))
        .limit(MAX_PUSH_OPS);

      if (rows.length === 0) break;

      const operations: SyncOperationDto[] = rows.map((row) => ({
        operation_id: row.id,
        entity_type: row.entityType,
        entity_id: row.entityId,
        operation: row.operation === 'delete' ? 'delete' : 'upsert',
        base_revision: row.baseRevision,
        occurred_at: row.createdAt.toISOString(),
        payload:
          row.operation === 'delete'
            ? null
            : (JSON.parse(row.payloadJson) as Record<string, unknown>),
      }));

      const res = await this.auth.authenticatedFetch('/v1/sync/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device_id: deviceId, operations }),
      });
      this.assertOk(res);

      const body = (await res.json()) as {
        acknowledged: { operation_id: string; entity_id: string; revision: number }[];
        conflicts: {
          operation_id: string;
          entity_id: string;
          entity_type: string;
          conflict_type: string;
          server_revision: number;
          server_payload: Record<string, unknown> | null;
        }[];
        server_cursor: string;
      };

      const ackOpIds = new Set(body.acknowledged.map((a) => a.operation_id));
      const conflictOpIds = new Set(body.conflicts.map((c) => c.operation_id));
      const ackMap = new Map(body.acknowledged.map((a) => [a.operation_id, a]));

      await this.db.transaction(async (trx: typeof this.db) => {
        // Delete ONLY acknowledged or resolved conflict operations by operation_id (never by entity_id!)
        const handledIds = rows
          .filter((r) => ackOpIds.has(r.id) || conflictOpIds.has(r.id))
          .map((r) => r.id);

        if (handledIds.length > 0) {
          await trx.delete(schema.syncOutbox).where(inArray(schema.syncOutbox.id, handledIds));
        }

        for (const row of rows) {
          const ack = ackMap.get(row.id);
          if (ack) {
            await this.markEntitySynced(trx, row.entityType, row.entityId, ack.revision);
          }
        }

        for (const conflict of body.conflicts) {
          await this.handleServerConflict(trx, conflict);
          conflictCount++;
        }

        if (body.server_cursor && isValidSyncCursor(body.server_cursor)) {
          await this.setMetadataTx(trx, META_KEYS.serverCursor, body.server_cursor);
        }
      });

      pushedCount += body.acknowledged.length;
      if (rows.length < MAX_PUSH_OPS) break;
    }

    return { pushedCount, conflictCount };
  }

  // Áp dụng từng thay đổi nhận từ server (upsert hoặc xóa mềm) vào bảng SQLite tương ứng
  private async applyChange(
    trx: typeof this.db,
    change: {
      entityType: string;
      entityId: string;
      operation: 'upsert' | 'delete';
      revision: number;
      updatedAt: string;
      payload: Record<string, unknown> | null;
    },
  ): Promise<void> {
    if (!SUPPORTED_ENTITY_TYPES.has(change.entityType)) {
      // Never silently discard unknown entities
      await this.setMetadataTx(
        trx,
        'sync.quarantine_error',
        `Unsupported entity_type "${change.entityType}" (id=${change.entityId})`,
      );
      throw new AppFailure(
        'VALIDATION_ERROR',
        `Phiên bản ứng dụng chưa hỗ trợ entity "${change.entityType}". Vui lòng cập nhật ứng dụng.`,
      );
    }

    const now = new Date();
    const updatedAt = change.updatedAt ? new Date(change.updatedAt) : now;
    const p = change.payload ?? {};

    switch (change.entityType) {
      case 'transaction': {
        if (change.operation === 'delete' || p.deleted_at) {
          await trx
            .update(schema.transactions)
            .set({
              deletedAt: p.deleted_at ? new Date(String(p.deleted_at)) : updatedAt,
              revision: change.revision,
              syncState: 'synced',
              lastSyncedAt: now,
            })
            .where(eq(schema.transactions.id, change.entityId));
          return;
        }
        await trx
          .insert(schema.transactions)
          .values({
            id: change.entityId,
            type: String(p.type ?? 'expense'),
            amount: normalizeCanonicalDecimal(String(p.amount ?? '0')),
            currency: String(p.currency ?? 'VND'),
            categoryId: String(p.category_id ?? 'other'),
            merchant: p.merchant ? String(p.merchant) : null,
            occurredAt: p.occurred_at ? new Date(String(p.occurred_at)) : updatedAt,
            note: p.note ? String(p.note) : null,
            paymentMethod: p.payment_method ? String(p.payment_method) : null,
            source: String(p.source ?? 'manual'),
            status: String(p.status ?? 'confirmed'),
            createdAt: p.created_at ? new Date(String(p.created_at)) : updatedAt,
            updatedAt,
            revision: change.revision,
            deletedAt: null,
            syncState: 'synced',
            lastSyncedAt: now,
            isShared: Boolean(p.is_shared),
            householdId: p.household_id ? String(p.household_id) : null,
            createdByUserId: p.created_by_user_id ? String(p.created_by_user_id) : null,
            createdByName: p.created_by_name ? String(p.created_by_name) : null,
          })
          .onConflictDoUpdate({
            target: schema.transactions.id,
            set: {
              type: String(p.type ?? 'expense'),
              amount: normalizeCanonicalDecimal(String(p.amount ?? '0')),
              currency: String(p.currency ?? 'VND'),
              categoryId: String(p.category_id ?? 'other'),
              merchant: p.merchant ? String(p.merchant) : null,
              occurredAt: p.occurred_at ? new Date(String(p.occurred_at)) : updatedAt,
              note: p.note ? String(p.note) : null,
              paymentMethod: p.payment_method ? String(p.payment_method) : null,
              source: String(p.source ?? 'manual'),
              status: String(p.status ?? 'confirmed'),
              updatedAt,
              revision: change.revision,
              deletedAt: null,
              syncState: 'synced',
              lastSyncedAt: now,
              isShared: Boolean(p.is_shared),
              householdId: p.household_id ? String(p.household_id) : null,
              createdByUserId: p.created_by_user_id ? String(p.created_by_user_id) : null,
              createdByName: p.created_by_name ? String(p.created_by_name) : null,
            },
          });
        return;
      }
      case 'category': {
        if (change.operation === 'delete' || p.deleted_at) {
          await trx
            .update(schema.categories)
            .set({
              deletedAt: p.deleted_at ? new Date(String(p.deleted_at)) : updatedAt,
              revision: change.revision,
              syncState: 'synced',
              lastSyncedAt: now,
            })
            .where(eq(schema.categories.id, change.entityId));
          return;
        }
        await trx
          .insert(schema.categories)
          .values({
            id: change.entityId,
            parentId: p.parent_id ? String(p.parent_id) : null,
            name: String(p.name ?? 'Khác'),
            icon: String(p.icon ?? 'more_horiz'),
            colorValue: Number(p.color_value ?? 0xff9e9e9e),
            isSystem: Boolean(p.is_system),
            sortOrder: Number(p.sort_order ?? 0),
            revision: change.revision,
            deletedAt: null,
            syncState: 'synced',
            lastSyncedAt: now,
          })
          .onConflictDoUpdate({
            target: schema.categories.id,
            set: {
              name: String(p.name ?? 'Khác'),
              icon: String(p.icon ?? 'more_horiz'),
              colorValue: Number(p.color_value ?? 0xff9e9e9e),
              sortOrder: Number(p.sort_order ?? 0),
              revision: change.revision,
              deletedAt: null,
              syncState: 'synced',
              lastSyncedAt: now,
            },
          });
        return;
      }
      case 'budget': {
        if (change.operation === 'delete' || p.deleted_at) {
          await trx
            .update(schema.budgets)
            .set({
              deletedAt: p.deleted_at ? new Date(String(p.deleted_at)) : updatedAt,
              revision: change.revision,
              syncState: 'synced',
              lastSyncedAt: now,
            })
            .where(eq(schema.budgets.id, change.entityId));
          return;
        }
        const nextPeriodStart = p.period_start ? new Date(String(p.period_start)) : now;
        const nextPeriodEnd = p.period_end ? new Date(String(p.period_end)) : now;
        const existingRows: {
          periodStart: Date;
          periodEnd: Date;
          alertSentAt120: boolean;
        }[] = await trx
          .select({
            periodStart: schema.budgets.periodStart,
            periodEnd: schema.budgets.periodEnd,
            alertSentAt120: schema.budgets.alertSentAt120,
          })
          .from(schema.budgets)
          .where(eq(schema.budgets.id, change.entityId));
        const existingBudget = existingRows[0];
        const sameCycle =
          existingBudget &&
          existingBudget.periodStart.getTime() === nextPeriodStart.getTime() &&
          existingBudget.periodEnd.getTime() === nextPeriodEnd.getTime();
        const preservedAlert120 = sameCycle ? existingBudget.alertSentAt120 : false;
        const normalizedThresholds = formatAlertThresholdsCsv(
          p.alert_thresholds as string | readonly number[] | null | undefined,
        );

        await trx
          .insert(schema.budgets)
          .values({
            id: change.entityId,
            categoryId: String(p.category_id ?? 'other'),
            householdId: p.household_id ? String(p.household_id) : null,
            period: String(p.period ?? 'monthly'),
            amountLimit: normalizeCanonicalDecimal(String(p.amount_limit ?? '0')),
            alertThresholds: normalizedThresholds,
            alertSentAt80: Boolean(p.alert_sent_at_80),
            alertSentAt100: Boolean(p.alert_sent_at_100),
            alertSentAt120: preservedAlert120,
            periodStart: nextPeriodStart,
            periodEnd: nextPeriodEnd,
            revision: change.revision,
            deletedAt: null,
            syncState: 'synced',
            lastSyncedAt: now,
          })
          .onConflictDoUpdate({
            target: schema.budgets.id,
            set: {
              categoryId: String(p.category_id ?? 'other'),
              householdId: p.household_id ? String(p.household_id) : null,
              period: String(p.period ?? 'monthly'),
              amountLimit: normalizeCanonicalDecimal(String(p.amount_limit ?? '0')),
              alertThresholds: normalizedThresholds,
              alertSentAt80: Boolean(p.alert_sent_at_80),
              alertSentAt100: Boolean(p.alert_sent_at_100),
              alertSentAt120: preservedAlert120,
              periodStart: nextPeriodStart,
              periodEnd: nextPeriodEnd,
              revision: change.revision,
              deletedAt: null,
              syncState: 'synced',
              lastSyncedAt: now,
            },
          });
        return;
      }
      case 'media': {
        if (change.operation === 'delete' || p.deleted_at) {
          await trx
            .update(schema.transactionMedias)
            .set({
              deletedAt: p.deleted_at ? new Date(String(p.deleted_at)) : updatedAt,
              revision: change.revision,
              syncState: 'synced',
              lastSyncedAt: now,
            })
            .where(eq(schema.transactionMedias.id, change.entityId));
          return;
        }
        await trx
          .insert(schema.transactionMedias)
          .values({
            id: change.entityId,
            transactionId: String(p.transaction_id ?? ''),
            type: String(p.media_type ?? 'product'),
            compressedPath: '',
            thumbnailPath: '',
            hash: String(p.content_hash ?? ''),
            width: p.width !== undefined && p.width !== null ? Number(p.width) : null,
            height: p.height !== undefined && p.height !== null ? Number(p.height) : null,
            fileSizeBytes:
              p.size_bytes !== undefined && p.size_bytes !== null ? Number(p.size_bytes) : null,
            capturedAt: p.captured_at ? new Date(String(p.captured_at)) : null,
            revision: change.revision,
            deletedAt: null,
            syncState: 'synced',
            lastSyncedAt: now,
          })
          .onConflictDoUpdate({
            target: schema.transactionMedias.id,
            set: {
              revision: change.revision,
              deletedAt: null,
              syncState: 'synced',
              lastSyncedAt: now,
            },
          });
        return;
      }
      case 'receipt_extraction': {
        if (change.operation === 'delete' || p.deleted_at) {
          await trx
            .update(schema.receiptExtractions)
            .set({
              deletedAt: p.deleted_at ? new Date(String(p.deleted_at)) : updatedAt,
              revision: change.revision,
              syncState: 'synced',
              lastSyncedAt: now,
            })
            .where(eq(schema.receiptExtractions.transactionId, change.entityId));
          return;
        }
        await trx
          .insert(schema.receiptExtractions)
          .values({
            transactionId: change.entityId,
            merchant: p.merchant ? String(p.merchant) : null,
            merchantConfidence:
              p.merchant_confidence !== undefined && p.merchant_confidence !== null
                ? Number(p.merchant_confidence)
                : null,
            merchantUserEdited: Boolean(p.merchant_user_edited),
            transactionDate: p.transaction_date ? new Date(String(p.transaction_date)) : null,
            dateConfidence:
              p.date_confidence !== undefined && p.date_confidence !== null
                ? Number(p.date_confidence)
                : null,
            total: p.total !== undefined && p.total !== null ? normalizeCanonicalDecimal(String(p.total)) : null,
            totalConfidence:
              p.total_confidence !== undefined && p.total_confidence !== null
                ? Number(p.total_confidence)
                : null,
            subtotal:
              p.subtotal !== undefined && p.subtotal !== null
                ? normalizeCanonicalDecimal(String(p.subtotal))
                : null,
            tax: p.tax !== undefined && p.tax !== null ? normalizeCanonicalDecimal(String(p.tax)) : null,
            paymentMethod: p.payment_method ? String(p.payment_method) : null,
            overallConfidence: Number(p.overall_confidence ?? 0),
            rawText: null, // raw_text stays strictly local
            requiresReview: Boolean(p.requires_review),
            revision: change.revision,
            deletedAt: null,
            syncState: 'synced',
            lastSyncedAt: now,
          })
          .onConflictDoUpdate({
            target: schema.receiptExtractions.transactionId,
            set: {
              merchant: p.merchant ? String(p.merchant) : null,
              total:
                p.total !== undefined && p.total !== null
                  ? normalizeCanonicalDecimal(String(p.total))
                  : null,
              overallConfidence: Number(p.overall_confidence ?? 0),
              requiresReview: Boolean(p.requires_review),
              revision: change.revision,
              deletedAt: null,
              syncState: 'synced',
              lastSyncedAt: now,
            },
          });
        return;
      }
      case 'receipt_line_item': {
        if (change.operation === 'delete' || p.deleted_at) {
          await trx
            .update(schema.receiptLineItems)
            .set({
              deletedAt: p.deleted_at ? new Date(String(p.deleted_at)) : updatedAt,
              revision: change.revision,
              syncState: 'synced',
              lastSyncedAt: now,
            })
            .where(eq(schema.receiptLineItems.id, change.entityId));
          return;
        }
        await trx
          .insert(schema.receiptLineItems)
          .values({
            id: change.entityId,
            transactionId: String(p.transaction_id ?? ''),
            name: String(p.name ?? ''),
            quantity: p.quantity !== undefined && p.quantity !== null ? Number(p.quantity) : null,
            unitPrice:
              p.unit_price !== undefined && p.unit_price !== null
                ? normalizeCanonicalDecimal(String(p.unit_price))
                : null,
            total: normalizeCanonicalDecimal(String(p.total ?? '0')),
            categorySuggestion: p.category_suggestion ? String(p.category_suggestion) : null,
            confidence: Number(p.confidence ?? 1),
            revision: change.revision,
            deletedAt: null,
            syncState: 'synced',
            lastSyncedAt: now,
          })
          .onConflictDoUpdate({
            target: schema.receiptLineItems.id,
            set: {
              name: String(p.name ?? ''),
              total: normalizeCanonicalDecimal(String(p.total ?? '0')),
              revision: change.revision,
              deletedAt: null,
              syncState: 'synced',
              lastSyncedAt: now,
            },
          });
        return;
      }
      case 'ai_inference': {
        if (change.operation === 'delete' || p.deleted_at) {
          await trx
            .update(schema.aiInferences)
            .set({
              deletedAt: p.deleted_at ? new Date(String(p.deleted_at)) : updatedAt,
              revision: change.revision,
              syncState: 'synced',
              lastSyncedAt: now,
            })
            .where(eq(schema.aiInferences.id, change.entityId));
          return;
        }
        await trx
          .insert(schema.aiInferences)
          .values({
            id: change.entityId,
            mediaId: String(p.media_id ?? ''),
            modelVersion: String(p.model_version ?? ''),
            labelsJson: JSON.stringify(p.labels_json ?? []),
            suggestedCategoryId: p.suggested_category_id ? String(p.suggested_category_id) : null,
            suggestedCategoryConfidence:
              p.suggested_category_confidence !== undefined &&
              p.suggested_category_confidence !== null
                ? Number(p.suggested_category_confidence)
                : null,
            extractedAmountsJson: JSON.stringify(p.extracted_amounts_json ?? []),
            confidence: Number(p.confidence ?? 0),
            latencyMs: Number(p.latency_ms ?? 0),
            source: String(p.source ?? 'on_device'),
            revision: change.revision,
            deletedAt: null,
            syncState: 'synced',
            lastSyncedAt: now,
          })
          .onConflictDoUpdate({
            target: schema.aiInferences.id,
            set: {
              revision: change.revision,
              deletedAt: null,
              syncState: 'synced',
              lastSyncedAt: now,
            },
          });
      }
    }
  }

  // Xử lý xung đột đồng bộ theo quy tắc server-wins và lưu bản sao cục bộ có thể khôi phục
  private async handleServerConflict(
    trx: typeof this.db,
    conflict: {
      entity_id: string;
      entity_type: string;
      conflict_type: string;
      server_revision: number;
      server_payload: Record<string, unknown> | null;
    },
  ): Promise<void> {
    // Preserve recoverable local state copy before applying server-wins payload
    if (conflict.entity_type === 'transaction') {
      const localRows = await trx
        .select()
        .from(schema.transactions)
        .where(eq(schema.transactions.id, conflict.entity_id));
      if (localRows[0]) {
        await this.setMetadataTx(
          trx,
          `conflict:transaction:${conflict.entity_id}`,
          JSON.stringify({
            amount: localRows[0].amount,
            merchant: localRows[0].merchant,
            note: localRows[0].note,
            capturedAt: new Date().toISOString(),
          }),
        );
      }
    }

    if (conflict.conflict_type === 'tombstone_wins' || !conflict.server_payload) {
      await this.applyChange(trx, {
        entityType: conflict.entity_type,
        entityId: conflict.entity_id,
        operation: 'delete',
        revision: conflict.server_revision,
        updatedAt: new Date().toISOString(),
        payload: null,
      });
    } else {
      await this.applyChange(trx, {
        entityType: conflict.entity_type,
        entityId: conflict.entity_id,
        operation: 'upsert',
        revision: conflict.server_revision,
        updatedAt: new Date().toISOString(),
        payload: conflict.server_payload,
      });
      if (conflict.entity_type === 'transaction') {
        await trx
          .update(schema.transactions)
          .set({ syncState: 'conflict' })
          .where(eq(schema.transactions.id, conflict.entity_id));
      }
    }
  }

  private async markEntitySynced(
    trx: typeof this.db,
    entityType: string,
    entityId: string,
    revision: number,
  ): Promise<void> {
    const now = new Date();
    const tableMap: Record<string, any> = {
      transaction: schema.transactions,
      category: schema.categories,
      budget: schema.budgets,
      media: schema.transactionMedias,
      receipt_line_item: schema.receiptLineItems,
      ai_inference: schema.aiInferences,
    };
    if (entityType === 'receipt_extraction') {
      await trx
        .update(schema.receiptExtractions)
        .set({ revision, syncState: 'synced', lastSyncedAt: now })
        .where(eq(schema.receiptExtractions.transactionId, entityId));
      return;
    }
    const tbl = tableMap[entityType];
    if (tbl) {
      await trx
        .update(tbl)
        .set({ revision, syncState: 'synced', lastSyncedAt: now })
        .where(eq(tbl.id, entityId));
    }
  }

  private assertOk(res: Response): void {
    if (res.ok) return;
    const retryable = res.status >= 500 || res.status === 429;
    throw new AppFailure('NETWORK_ERROR', `Lỗi máy chủ (${res.status})`, { retryable });
  }

  private async withRetry<T>(fn: () => Promise<T>): Promise<T> {
    let attempt = 0;
    while (true) {
      try {
        return await fn();
      } catch (err) {
        const retryable = err instanceof AppFailure ? err.retryable : true;
        if (!retryable || attempt >= this.maxAttempts - 1) {
          throw err;
        }
        attempt++;
        // Thời gian chờ backoff tăng theo cấp số nhân (baseDelayMs * 2^(attempt-1)) kèm jitter ngẫu nhiên 0..49ms
        const exp = this.baseDelayMs * Math.pow(2, attempt - 1);
        const jitter = Math.floor(Math.random() * 50);
        await this.sleep(exp + jitter);
      }
    }
  }

  private async getMetadata(key: string): Promise<string | null> {
    const rows: { value: string }[] = await this.db
      .select({ value: schema.syncMetadata.value })
      .from(schema.syncMetadata)
      .where(eq(schema.syncMetadata.key, key));
    return rows[0]?.value ?? null;
  }

  private async setMetadata(key: string, value: string): Promise<void> {
    await this.setMetadataTx(this.db, key, value);
  }

  private async setMetadataTx(trx: typeof this.db, key: string, value: string): Promise<void> {
    await trx
      .insert(schema.syncMetadata)
      .values({ key, value })
      .onConflictDoUpdate({ target: schema.syncMetadata.key, set: { value } });
  }
}
