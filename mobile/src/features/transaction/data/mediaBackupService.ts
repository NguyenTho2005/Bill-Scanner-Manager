import { and, eq, isNull, ne } from 'drizzle-orm';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import * as schema from '@/core/database/schema';
import type { TransactionMediaRow } from '@/core/database/types';
import { AppFailure, toAppFailure } from '@/core/errors/AppFailure';
import type { CloudAuthManager } from '@/features/auth/data/cloudAuthManager';

export const MEDIA_SIZE_LIMITS = {
  originalMaxBytes: 20 * 1024 * 1024,
  compressedMaxBytes: 5 * 1024 * 1024,
  thumbnailMaxBytes: 200 * 1024,
} as const;

export interface UploadMediaInput {
  readonly transactionId?: string | null;
  readonly mediaType: 'product' | 'receipt' | 'screenshot' | 'compressed' | 'thumbnail' | 'original';
  readonly contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  readonly contentHash: string;
  readonly sizeBytes: number;
  readonly bytes: Uint8Array;
  readonly width?: number | null;
  readonly height?: number | null;
  readonly capturedAt?: string | null;
}

export interface MediaFileData {
  readonly bytes: Uint8Array;
  readonly contentHash: string;
  readonly sizeBytes: number;
}

export type MediaFileReader = (uri: string) => Promise<MediaFileData | null>;

export interface BackupMediaTarget {
  readonly id: string;
  readonly transactionId: string;
  readonly originalPath?: string | null;
  readonly compressedPath: string;
  readonly thumbnailPath: string;
  readonly width?: number | null;
  readonly height?: number | null;
  readonly capturedAt?: Date | null;
}

export interface BackupMediaOptions {
  readonly mediaBackupEnabled: boolean;
  readonly originalPhotoBackupEnabled: boolean;
}

export interface FlushMediaResult {
  readonly uploadedCount: number;
  readonly failedCount: number;
  readonly lastError: AppFailure | null;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_LOOKUP = new Uint8Array(128).fill(255);
for (let i = 0; i < BASE64_CHARS.length; i++) {
  BASE64_LOOKUP[BASE64_CHARS.charCodeAt(i)] = i;
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/[\r\n\s=]/g, '');
  const byteLen = Math.floor((clean.length * 3) / 4);
  const out = new Uint8Array(byteLen);
  let outIdx = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = BASE64_LOOKUP[clean.charCodeAt(i)] ?? 0;
    const b = BASE64_LOOKUP[clean.charCodeAt(i + 1)] ?? 0;
    const c = BASE64_LOOKUP[clean.charCodeAt(i + 2)] ?? 0;
    const d = BASE64_LOOKUP[clean.charCodeAt(i + 3)] ?? 0;
    if (outIdx < byteLen) out[outIdx++] = (a << 2) | (b >> 4);
    if (outIdx < byteLen && i + 2 < clean.length) out[outIdx++] = ((b & 0x0f) << 4) | (c >> 2);
    if (outIdx < byteLen && i + 3 < clean.length) out[outIdx++] = ((c & 0x03) << 6) | d;
  }
  return out;
}

async function defaultExpoMediaFileReader(uri: string): Promise<MediaFileData | null> {
  if (!uri) return null;
  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists) return null;
  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const bytes = base64ToUint8Array(base64);
  const contentHash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, base64);
  return {
    bytes,
    contentHash,
    sizeBytes: bytes.byteLength,
  };
}

// Dịch vụ sao lưu ảnh giao dịch lên S3/MinIO qua pre-signed URL và kiểm tra kích thước/SHA-256
export class MediaBackupService {
  constructor(
    private readonly auth: CloudAuthManager,
    private readonly db?: any,
    private readonly httpFetch: typeof fetch = fetch,
    private readonly fileReader: MediaFileReader = defaultExpoMediaFileReader,
  ) {}

  // Quy trình upload 3 bước: xin upload-intent -> PUT lên S3 -> gọi complete để xác nhận
  async uploadMedia(input: UploadMediaInput): Promise<{ mediaId: string }> {
    if (input.sizeBytes <= 0 || input.sizeBytes !== input.bytes.byteLength) {
      throw new AppFailure('VALIDATION_ERROR', 'Kích thước ảnh không hợp lệ');
    }
    if (input.mediaType === 'thumbnail' && input.sizeBytes > MEDIA_SIZE_LIMITS.thumbnailMaxBytes) {
      throw new AppFailure('VALIDATION_ERROR', 'Ảnh thu nhỏ vượt quá 200 KB');
    }
    if (input.mediaType === 'original' && input.sizeBytes > MEDIA_SIZE_LIMITS.originalMaxBytes) {
      throw new AppFailure('VALIDATION_ERROR', 'Ảnh gốc vượt quá 20 MB');
    }
    if (
      input.mediaType !== 'original' &&
      input.mediaType !== 'thumbnail' &&
      input.sizeBytes > MEDIA_SIZE_LIMITS.compressedMaxBytes
    ) {
      throw new AppFailure('VALIDATION_ERROR', 'Ảnh nén vượt quá 5 MB');
    }

    let intentRes: Response;
    try {
      intentRes = await this.auth.authenticatedFetch('/v1/media/upload-intents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transaction_id: input.transactionId ?? null,
          media_type: input.mediaType,
          content_type: input.contentType,
          content_hash: input.contentHash,
          size_bytes: input.sizeBytes,
          width: input.width ?? null,
          height: input.height ?? null,
          captured_at: input.capturedAt ?? null,
        }),
      });
    } catch (err) {
      if (err instanceof AppFailure) throw err;
      throw new AppFailure('NETWORK_ERROR', 'Không thể kết nối máy chủ để tạo phiên tải ảnh', {
        retryable: true,
        cause: err,
      });
    }

    if (!intentRes.ok) {
      throw new AppFailure('STORAGE_ERROR', `Không thể tạo phiên tải ảnh (${intentRes.status})`, {
        retryable: intentRes.status >= 500 || intentRes.status === 429,
      });
    }
    const intent = (await intentRes.json()) as { media_id: string; upload_url: string };

    // Upload directly to S3/MinIO pre-signed URL without logging the URL
    let putRes: Response;
    try {
      putRes = await this.httpFetch(intent.upload_url, {
        method: 'PUT',
        headers: { 'Content-Type': input.contentType },
        body: input.bytes as unknown as BodyInit,
      });
    } catch (err) {
      if (err instanceof AppFailure) throw err;
      throw new AppFailure('NETWORK_ERROR', 'Không thể tải ảnh lên lưu trữ đám mây', {
        retryable: true,
        cause: err,
      });
    }
    if (!putRes.ok) {
      throw new AppFailure('STORAGE_ERROR', `Tải ảnh lên lưu trữ thất bại (${putRes.status})`, {
        retryable: putRes.status >= 500 || putRes.status === 429,
      });
    }

    let completeRes: Response;
    try {
      completeRes = await this.auth.authenticatedFetch(
        `/v1/media/${encodeURIComponent(intent.media_id)}/complete`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content_hash: input.contentHash,
            size_bytes: input.sizeBytes,
          }),
        },
      );
    } catch (err) {
      if (err instanceof AppFailure) throw err;
      throw new AppFailure('NETWORK_ERROR', 'Không thể xác nhận hoàn tất tải ảnh', {
        retryable: true,
        cause: err,
      });
    }
    if (!completeRes.ok) {
      throw new AppFailure(
        'STORAGE_ERROR',
        `Xác nhận hoàn tất tải ảnh thất bại (${completeRes.status})`,
        { retryable: completeRes.status >= 500 || completeRes.status === 429 },
      );
    }

    return { mediaId: intent.media_id };
  }

  // Sao lưu các phiên bản ảnh (nén, thumbnail, và ảnh gốc nếu opt-in) chưa upload của giao dịch
  async backupTransactionMedia(
    media: BackupMediaTarget,
    options: BackupMediaOptions,
  ): Promise<{ uploadedVariants: number; skipped: boolean }> {
    if (!options.mediaBackupEnabled) {
      return { uploadedVariants: 0, skipped: true };
    }
    if (!(await this.auth.isSignedIn())) {
      return { uploadedVariants: 0, skipped: true };
    }

    const variants: { kind: 'compressed' | 'thumbnail' | 'original'; path: string }[] = [];
    if (media.compressedPath) {
      variants.push({ kind: 'compressed', path: media.compressedPath });
    }
    if (media.thumbnailPath) {
      variants.push({ kind: 'thumbnail', path: media.thumbnailPath });
    }
    if (options.originalPhotoBackupEnabled && media.originalPath) {
      variants.push({ kind: 'original', path: media.originalPath });
    }
    if (variants.length === 0) {
      return { uploadedVariants: 0, skipped: true };
    }

    let uploadedVariants = 0;
    for (const variant of variants) {
      const metaKey = `media_backup.done:${media.id}:${variant.kind}`;
      if (await this.isVariantUploaded(metaKey)) {
        continue;
      }

      const fileData = await this.fileReader(variant.path);
      if (!fileData) {
        throw new AppFailure('STORAGE_ERROR', 'Không tìm thấy tệp ảnh cục bộ để sao lưu', {
          retryable: false,
        });
      }

      const { mediaId } = await this.uploadMedia({
        transactionId: media.transactionId,
        mediaType: variant.kind,
        contentType: 'image/jpeg',
        contentHash: fileData.contentHash,
        sizeBytes: fileData.sizeBytes,
        bytes: fileData.bytes,
        width: variant.kind === 'compressed' ? (media.width ?? null) : null,
        height: variant.kind === 'compressed' ? (media.height ?? null) : null,
        capturedAt: media.capturedAt?.toISOString() ?? null,
      });

      await this.markVariantUploaded(metaKey, mediaId);
      uploadedVariants++;
    }

    if (this.db) {
      await this.db
        .update(schema.transactionMedias)
        .set({ syncState: 'synced', lastSyncedAt: new Date() })
        .where(eq(schema.transactionMedias.id, media.id));
    }

    return { uploadedVariants, skipped: false };
  }

  async tryBackupMediaAfterSave(
    media: BackupMediaTarget,
    options: BackupMediaOptions,
  ): Promise<{ uploadedVariants: number; failure: AppFailure | null }> {
    try {
      const res = await this.backupTransactionMedia(media, options);
      return { uploadedVariants: res.uploadedVariants, failure: null };
    } catch (err) {
      return {
        uploadedVariants: 0,
        failure: toAppFailure(err, 'Không thể sao lưu ảnh ngay, sẽ thử lại khi đồng bộ'),
      };
    }
  }

  // Quét toàn bộ ảnh còn ở trạng thái pending và tải lên đám mây khi đồng bộ chạy
  async flushPendingMedia(options: BackupMediaOptions): Promise<FlushMediaResult> {
    if (!options.mediaBackupEnabled || !this.db || !(await this.auth.isSignedIn())) {
      return { uploadedCount: 0, failedCount: 0, lastError: null };
    }

    const pendingRows: TransactionMediaRow[] = await this.db
      .select()
      .from(schema.transactionMedias)
      .where(
        and(
          eq(schema.transactionMedias.syncState, 'pending'),
          isNull(schema.transactionMedias.deletedAt),
          ne(schema.transactionMedias.compressedPath, ''),
        ),
      );

    let uploadedCount = 0;
    let failedCount = 0;
    let lastError: AppFailure | null = null;

    for (const row of pendingRows) {
      try {
        const res = await this.backupTransactionMedia(
          {
            id: row.id,
            transactionId: row.transactionId,
            originalPath: row.originalPath,
            compressedPath: row.compressedPath,
            thumbnailPath: row.thumbnailPath,
            width: row.width,
            height: row.height,
            capturedAt: row.capturedAt,
          },
          options,
        );
        if (!res.skipped) {
          uploadedCount += res.uploadedVariants;
        }
      } catch (err) {
        failedCount++;
        lastError = toAppFailure(err, 'Lỗi sao lưu ảnh lên đám mây');
      }
    }

    return { uploadedCount, failedCount, lastError };
  }

  private async isVariantUploaded(metaKey: string): Promise<boolean> {
    if (!this.db) return false;
    const rows: { value: string }[] = await this.db
      .select({ value: schema.syncMetadata.value })
      .from(schema.syncMetadata)
      .where(eq(schema.syncMetadata.key, metaKey));
    return Boolean(rows[0]?.value);
  }

  private async markVariantUploaded(metaKey: string, mediaId: string): Promise<void> {
    if (!this.db) return;
    await this.db
      .insert(schema.syncMetadata)
      .values({ key: metaKey, value: mediaId })
      .onConflictDoUpdate({ target: schema.syncMetadata.key, set: { value: mediaId } });
  }
}
