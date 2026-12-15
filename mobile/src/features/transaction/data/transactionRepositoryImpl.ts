import { and, desc, eq, gte, isNull, lte, type SQL } from 'drizzle-orm';
import * as schema from '@/core/database/schema';
import type {
  CategoryRow,
  ReceiptExtractionRow,
  ReceiptLineItemRow,
  TransactionMediaRow,
  TransactionRow,
} from '@/core/database/types';
import { generateId } from '@/core/utils/id';
import { normalizeCanonicalDecimal, parseScaledAmount } from '@/core/utils/money';
import { normalizeVietnamese } from '@/core/utils/vietnameseText';
import type {
  ParsedLineItem,
  ReceiptExtractionResult,
} from '@/features/receipt-scan/domain/entities/receipt';
import type {
  MediaType,
  PaymentMethod,
  SyncState,
  Transaction,
  TransactionFilter,
  TransactionMedia,
  TransactionSource,
  TransactionStatus,
  TransactionType,
} from '../domain/entities/types';
import type {
  ProductSnapInferenceInput,
  TransactionRepository,
} from '../domain/repositories';
import { mapCategoryRow } from './categoryRepositoryImpl';

function mapMediaRow(row: TransactionMediaRow): TransactionMedia {
  return {
    id: row.id,
    transactionId: row.transactionId,
    type: row.type as MediaType,
    originalPath: row.originalPath,
    compressedPath: row.compressedPath,
    thumbnailPath: row.thumbnailPath,
    hash: row.hash,
    width: row.width,
    height: row.height,
    fileSizeBytes: row.fileSizeBytes,
    capturedAt: row.capturedAt,
    revision: row.revision,
    deletedAt: row.deletedAt,
    syncState: (row.syncState as SyncState) || 'synced',
    lastSyncedAt: row.lastSyncedAt,
  };
}

export function mapTransactionRow(
  row: TransactionRow,
  category?: CategoryRow | null,
  media?: TransactionMediaRow | null,
): Transaction {
  return {
    id: row.id,
    type: row.type as TransactionType,
    amount: normalizeCanonicalDecimal(row.amount),
    currency: row.currency,
    categoryId: row.categoryId,
    merchant: row.merchant,
    occurredAt: row.occurredAt,
    note: row.note,
    paymentMethod: (row.paymentMethod as PaymentMethod | null) ?? null,
    source: row.source as TransactionSource,
    status: row.status as TransactionStatus,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    revision: row.revision,
    deletedAt: row.deletedAt,
    syncState: (row.syncState as SyncState) || 'synced',
    lastSyncedAt: row.lastSyncedAt,
    isShared: row.isShared,
    householdId: row.householdId,
    createdByUserId: row.createdByUserId,
    createdByName: row.createdByName,
    category: category ? mapCategoryRow(category) : null,
    media: media ? mapMediaRow(media) : null,
  };
}

export function serializeTransactionPayload(tx: Transaction): Record<string, unknown> {
  return {
    id: tx.id,
    type: tx.type,
    amount: normalizeCanonicalDecimal(tx.amount),
    currency: tx.currency,
    category_id: tx.categoryId,
    merchant: tx.merchant ?? null,
    occurred_at: tx.occurredAt.toISOString(),
    note: tx.note ?? null,
    payment_method: tx.paymentMethod ?? null,
    source: tx.source,
    status: tx.status,
    is_shared: tx.isShared,
    household_id: tx.householdId ?? null,
    created_at: tx.createdAt.toISOString(),
    updated_at: tx.updatedAt.toISOString(),
  };
}

export function serializeMediaPayload(media: TransactionMedia): Record<string, unknown> {
  return {
    id: media.id,
    transaction_id: media.transactionId,
    media_type: media.type,
    content_hash: media.hash,
    size_bytes: media.fileSizeBytes ?? 0,
    width: media.width ?? null,
    height: media.height ?? null,
    captured_at: media.capturedAt?.toISOString() ?? null,
  };
}

/**
 * Serialize receipt extraction payload WITHOUT raw_text (privacy invariant).
 */
export function serializeReceiptExtractionPayload(
  transactionId: string,
  extraction: ReceiptExtractionResult,
): Record<string, unknown> {
  return {
    transaction_id: transactionId,
    merchant: extraction.merchant ?? null,
    merchant_confidence: extraction.merchantConfidence ?? null,
    merchant_user_edited: Boolean(extraction.merchantUserEdited),
    transaction_date: extraction.transactionDate.toISOString(),
    date_confidence: extraction.dateConfidence,
    total: extraction.total ? normalizeCanonicalDecimal(extraction.total) : null,
    total_confidence: extraction.totalConfidence ?? null,
    subtotal: extraction.subtotal ? normalizeCanonicalDecimal(extraction.subtotal) : null,
    tax: extraction.tax ? normalizeCanonicalDecimal(extraction.tax) : null,
    payment_method: extraction.paymentMethod ?? null,
    overall_confidence: extraction.overallConfidence,
    requires_review: extraction.requiresReview,
  };
}

export function serializeLineItemPayload(
  transactionId: string,
  item: ParsedLineItem & { id: string },
): Record<string, unknown> {
  return {
    id: item.id,
    transaction_id: transactionId,
    name: item.name,
    quantity: item.quantity ?? null,
    unit_price: item.unitPrice ? normalizeCanonicalDecimal(item.unitPrice) : null,
    total: normalizeCanonicalDecimal(item.total),
    category_suggestion: item.categorySuggestion ?? null,
    confidence: item.confidence,
  };
}

// Repository quản lý giao dịch, media đính kèm và dữ liệu OCR hóa đơn trên SQLite cục bộ
export class DrizzleTransactionRepository implements TransactionRepository {
  constructor(
    private readonly db: any,
    private readonly onAfterMutation?: () => Promise<void>,
  ) {}

  // Tìm kiếm và lọc hóa đơn/giao dịch theo danh mục, khoảng ngày, số tiền và từ khóa tiếng Việt
  async getTransactions(filter?: TransactionFilter): Promise<Transaction[]> {
    const conditions: SQL[] = [];
    if (!filter?.includeDeleted) {
      conditions.push(isNull(schema.transactions.deletedAt));
    }
    if (filter?.categoryId) {
      conditions.push(eq(schema.transactions.categoryId, filter.categoryId));
    }
    if (filter?.type) {
      conditions.push(eq(schema.transactions.type, filter.type));
    }
    if (filter?.source) {
      conditions.push(eq(schema.transactions.source, filter.source));
    }
    if (filter?.startDate) {
      conditions.push(gte(schema.transactions.occurredAt, filter.startDate));
    }
    if (filter?.endDate) {
      conditions.push(lte(schema.transactions.occurredAt, filter.endDate));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const rows: {
      transactions: TransactionRow;
      categories: CategoryRow | null;
      transaction_medias: TransactionMediaRow | null;
    }[] = await this.db
      .select()
      .from(schema.transactions)
      .leftJoin(schema.categories, eq(schema.categories.id, schema.transactions.categoryId))
      .leftJoin(
        schema.transactionMedias,
        and(
          eq(schema.transactionMedias.transactionId, schema.transactions.id),
          isNull(schema.transactionMedias.deletedAt),
        ),
      )
      .where(whereClause)
      // Sắp xếp giao dịch mới nhất lên đầu theo ngày phát sinh và ngày tạo (đảo desc -> asc để đảo chiều)
      .orderBy(desc(schema.transactions.occurredAt), desc(schema.transactions.createdAt));

    const minScaled = filter?.minAmount ? parseScaledAmount(filter.minAmount) : null;
    const maxScaled = filter?.maxAmount ? parseScaledAmount(filter.maxAmount) : null;
    const normalizedSearch = filter?.searchQuery ? normalizeVietnamese(filter.searchQuery) : '';

    const seenTxIds = new Set<string>();
    const mapped: Transaction[] = [];
    for (const r of rows) {
      if (seenTxIds.has(r.transactions.id)) continue;
      seenTxIds.add(r.transactions.id);
      mapped.push(mapTransactionRow(r.transactions, r.categories, r.transaction_medias));
    }

    return mapped.filter((tx) => {
      const scaled = parseScaledAmount(tx.amount);
      if (minScaled !== null && scaled < minScaled) return false;
      if (maxScaled !== null && scaled > maxScaled) return false;
      // includes cho phép tìm kiếm khớp một phần không dấu trên cửa hàng, ghi chú và tên danh mục
      if (normalizedSearch) {
        const haystack = normalizeVietnamese(
          `${tx.merchant ?? ''} ${tx.note ?? ''} ${tx.category?.name ?? ''}`,
        );
        if (!haystack.includes(normalizedSearch)) return false;
      }
      return true;
    });
  }

  // Lấy chi tiết một giao dịch kèm danh mục và ảnh đính kèm (bỏ qua bản ghi đã xóa mềm)
  async getTransactionById(id: string): Promise<Transaction | null> {
    const rows: {
      transactions: TransactionRow;
      categories: CategoryRow | null;
      transaction_medias: TransactionMediaRow | null;
    }[] = await this.db
      .select()
      .from(schema.transactions)
      .leftJoin(schema.categories, eq(schema.categories.id, schema.transactions.categoryId))
      .leftJoin(
        schema.transactionMedias,
        and(
          eq(schema.transactionMedias.transactionId, schema.transactions.id),
          isNull(schema.transactionMedias.deletedAt),
        ),
      )
      .where(eq(schema.transactions.id, id));

    const first = rows[0];
    if (!first || first.transactions.deletedAt) return null;
    return mapTransactionRow(first.transactions, first.categories, first.transaction_medias);
  }

  // Thêm hóa đơn/giao dịch mới cùng ảnh đính kèm và ghi nhận hàng đợi đồng bộ sync_outbox
  async createTransaction(
    txEntity: Transaction,
    options?: {
      readonly media?: TransactionMedia;
      readonly enqueueSync?: boolean;
      readonly trx?: any;
    },
  ): Promise<void> {
    const enqueueSync = options?.enqueueSync ?? true;
    const now = new Date();
    const canonicalAmount = normalizeCanonicalDecimal(txEntity.amount);
    const normalizedTx: Transaction = { ...txEntity, amount: canonicalAmount };

    const writeInTrx = async (trx: typeof this.db) => {
      await trx.insert(schema.transactions).values({
        id: normalizedTx.id,
        type: normalizedTx.type,
        amount: canonicalAmount,
        currency: normalizedTx.currency,
        categoryId: normalizedTx.categoryId,
        merchant: normalizedTx.merchant ?? null,
        occurredAt: normalizedTx.occurredAt,
        note: normalizedTx.note ?? null,
        paymentMethod: normalizedTx.paymentMethod ?? null,
        source: normalizedTx.source,
        status: normalizedTx.status,
        createdAt: normalizedTx.createdAt,
        updatedAt: normalizedTx.updatedAt,
        revision: normalizedTx.revision,
        deletedAt: normalizedTx.deletedAt ?? null,
        syncState: enqueueSync ? 'pending' : normalizedTx.syncState,
        lastSyncedAt: normalizedTx.lastSyncedAt ?? null,
        isShared: normalizedTx.isShared,
        householdId: normalizedTx.householdId ?? null,
        createdByUserId: normalizedTx.createdByUserId ?? null,
        createdByName: normalizedTx.createdByName ?? null,
      });

      if (enqueueSync) {
        await trx.insert(schema.syncOutbox).values({
          id: generateId(),
          entityType: 'transaction',
          entityId: normalizedTx.id,
          operation: 'upsert',
          payloadJson: JSON.stringify(serializeTransactionPayload(normalizedTx)),
          baseRevision: normalizedTx.revision,
          createdAt: now,
          retryCount: 0,
        });
      }

      if (options?.media) {
        const m = options.media;
        await trx.insert(schema.transactionMedias).values({
          id: m.id,
          transactionId: m.transactionId,
          type: m.type,
          originalPath: m.originalPath ?? null,
          compressedPath: m.compressedPath,
          thumbnailPath: m.thumbnailPath,
          hash: m.hash,
          width: m.width ?? null,
          height: m.height ?? null,
          fileSizeBytes: m.fileSizeBytes ?? null,
          capturedAt: m.capturedAt ?? null,
          revision: m.revision,
          deletedAt: m.deletedAt ?? null,
          syncState: enqueueSync ? 'pending' : m.syncState,
          lastSyncedAt: m.lastSyncedAt ?? null,
        });
      }
    };

    if (options?.trx) {
      await writeInTrx(options.trx);
      return;
    }

    await this.db.transaction(writeInTrx);

    if (this.onAfterMutation) {
      await this.onAfterMutation();
    }
  }

  // Lưu hàng loạt nhiều giao dịch trong cùng một transaction (dùng cho nhập đa giao dịch)
  async createTransactionsBatch(
    txEntities: readonly Transaction[],
    options?: { readonly enqueueSync?: boolean },
  ): Promise<void> {
    if (txEntities.length === 0) return;
    const enqueueSync = options?.enqueueSync ?? true;
    const now = new Date();

    await this.db.transaction(async (trx: typeof this.db) => {
      for (const txEntity of txEntities) {
        const canonicalAmount = normalizeCanonicalDecimal(txEntity.amount);
        const normalizedTx: Transaction = { ...txEntity, amount: canonicalAmount };

        await trx.insert(schema.transactions).values({
          id: normalizedTx.id,
          type: normalizedTx.type,
          amount: canonicalAmount,
          currency: normalizedTx.currency,
          categoryId: normalizedTx.categoryId,
          merchant: normalizedTx.merchant ?? null,
          occurredAt: normalizedTx.occurredAt,
          note: normalizedTx.note ?? null,
          paymentMethod: normalizedTx.paymentMethod ?? null,
          source: normalizedTx.source,
          status: normalizedTx.status,
          createdAt: normalizedTx.createdAt,
          updatedAt: normalizedTx.updatedAt,
          revision: normalizedTx.revision,
          deletedAt: normalizedTx.deletedAt ?? null,
          syncState: enqueueSync ? 'pending' : normalizedTx.syncState,
          lastSyncedAt: normalizedTx.lastSyncedAt ?? null,
          isShared: normalizedTx.isShared,
          householdId: normalizedTx.householdId ?? null,
          createdByUserId: normalizedTx.createdByUserId ?? null,
          createdByName: normalizedTx.createdByName ?? null,
        });

        if (enqueueSync) {
          await trx.insert(schema.syncOutbox).values({
            id: generateId(),
            entityType: 'transaction',
            entityId: normalizedTx.id,
            operation: 'upsert',
            payloadJson: JSON.stringify(serializeTransactionPayload(normalizedTx)),
            baseRevision: normalizedTx.revision,
            createdAt: now,
            retryCount: 0,
          });
        }
      }
    });

    if (this.onAfterMutation) {
      await this.onAfterMutation();
    }
  }

  // Sửa hóa đơn/giao dịch hiện có và đẩy bản ghi cập nhật vào hàng đợi sync_outbox
  async updateTransaction(
    txEntity: Transaction,
    options?: { readonly enqueueSync?: boolean },
  ): Promise<void> {
    const enqueueSync = options?.enqueueSync ?? true;
    const now = new Date();
    const canonicalAmount = normalizeCanonicalDecimal(txEntity.amount);
    const updated: Transaction = {
      ...txEntity,
      amount: canonicalAmount,
      updatedAt: now,
      syncState: enqueueSync ? 'pending' : txEntity.syncState,
    };

    await this.db.transaction(async (trx: typeof this.db) => {
      await trx
        .update(schema.transactions)
        .set({
          type: updated.type,
          amount: updated.amount,
          currency: updated.currency,
          categoryId: updated.categoryId,
          merchant: updated.merchant ?? null,
          occurredAt: updated.occurredAt,
          note: updated.note ?? null,
          paymentMethod: updated.paymentMethod ?? null,
          source: updated.source,
          status: updated.status,
          updatedAt: updated.updatedAt,
          isShared: updated.isShared,
          householdId: updated.householdId ?? null,
          syncState: updated.syncState,
        })
        .where(eq(schema.transactions.id, updated.id));

      if (enqueueSync) {
        await trx.insert(schema.syncOutbox).values({
          id: generateId(),
          entityType: 'transaction',
          entityId: updated.id,
          operation: 'upsert',
          payloadJson: JSON.stringify(serializeTransactionPayload(updated)),
          baseRevision: updated.revision,
          createdAt: now,
          retryCount: 0,
        });
      }
    });

    if (this.onAfterMutation) {
      await this.onAfterMutation();
    }
  }

  /**
   * Soft-deletes with tombstone semantics so deletes propagate reliably over sync
   * and offline deletions remain recoverable until tombstone cleanup completes.
   */
  async deleteTransaction(
    id: string,
    options?: { readonly enqueueSync?: boolean },
  ): Promise<void> {
    const enqueueSync = options?.enqueueSync ?? true;
    const now = new Date();

    await this.db.transaction(async (trx: typeof this.db) => {
      const existingRows: TransactionRow[] = await trx
        .select()
        .from(schema.transactions)
        .where(eq(schema.transactions.id, id));
      const existing = existingRows[0];
      if (!existing) return;

      await trx
        .update(schema.transactions)
        .set({
          deletedAt: now,
          updatedAt: now,
          syncState: enqueueSync ? 'pending' : existing.syncState,
        })
        .where(eq(schema.transactions.id, id));

      await trx
        .update(schema.transactionMedias)
        .set({
          deletedAt: now,
          syncState: enqueueSync ? 'pending' : 'synced',
        })
        .where(eq(schema.transactionMedias.transactionId, id));

      if (enqueueSync) {
        await trx.insert(schema.syncOutbox).values({
          id: generateId(),
          entityType: 'transaction',
          entityId: id,
          operation: 'delete',
          payloadJson: '{}',
          baseRevision: existing.revision,
          createdAt: now,
          retryCount: 0,
        });
      }
    });

    if (this.onAfterMutation) {
      await this.onAfterMutation();
    }
  }

  // Lưu kết quả trích xuất OCR hóa đơn (giữ rawText cục bộ) và thay thế danh sách món hàng
  async saveReceiptScanData(params: {
    readonly transactionId: string;
    readonly extraction: ReceiptExtractionResult;
    readonly lineItems: readonly ParsedLineItem[];
    readonly enqueueSync?: boolean;
  }): Promise<void> {
    const enqueueSync = params.enqueueSync ?? true;
    const now = new Date();

    await this.db.transaction(async (trx: typeof this.db) => {
      const existingExt: ReceiptExtractionRow[] = await trx
        .select()
        .from(schema.receiptExtractions)
        .where(eq(schema.receiptExtractions.transactionId, params.transactionId));
      const baseRevision = existingExt[0]?.revision ?? 0;

      await trx
        .insert(schema.receiptExtractions)
        .values({
          transactionId: params.transactionId,
          merchant: params.extraction.merchant ?? null,
          merchantConfidence: params.extraction.merchantConfidence ?? null,
          merchantUserEdited: Boolean(params.extraction.merchantUserEdited),
          transactionDate: params.extraction.transactionDate,
          dateConfidence: params.extraction.dateConfidence,
          total: params.extraction.total
            ? normalizeCanonicalDecimal(params.extraction.total)
            : null,
          totalConfidence: params.extraction.totalConfidence ?? null,
          subtotal: params.extraction.subtotal
            ? normalizeCanonicalDecimal(params.extraction.subtotal)
            : null,
          tax: params.extraction.tax ? normalizeCanonicalDecimal(params.extraction.tax) : null,
          paymentMethod: params.extraction.paymentMethod ?? null,
          overallConfidence: params.extraction.overallConfidence,
          rawText: params.extraction.rawText,
          requiresReview: params.extraction.requiresReview,
          revision: baseRevision,
          syncState: enqueueSync ? 'pending' : 'synced',
        })
        .onConflictDoUpdate({
          target: schema.receiptExtractions.transactionId,
          set: {
            merchant: params.extraction.merchant ?? null,
            merchantConfidence: params.extraction.merchantConfidence ?? null,
            merchantUserEdited: Boolean(params.extraction.merchantUserEdited),
            transactionDate: params.extraction.transactionDate,
            dateConfidence: params.extraction.dateConfidence,
            total: params.extraction.total
              ? normalizeCanonicalDecimal(params.extraction.total)
              : null,
            totalConfidence: params.extraction.totalConfidence ?? null,
            subtotal: params.extraction.subtotal
              ? normalizeCanonicalDecimal(params.extraction.subtotal)
              : null,
            tax: params.extraction.tax ? normalizeCanonicalDecimal(params.extraction.tax) : null,
            paymentMethod: params.extraction.paymentMethod ?? null,
            overallConfidence: params.extraction.overallConfidence,
            rawText: params.extraction.rawText,
            requiresReview: params.extraction.requiresReview,
            syncState: enqueueSync ? 'pending' : 'synced',
          },
        });

      if (enqueueSync) {
        await trx.insert(schema.syncOutbox).values({
          id: generateId(),
          entityType: 'receipt_extraction',
          entityId: params.transactionId,
          operation: 'upsert',
          payloadJson: JSON.stringify(
            serializeReceiptExtractionPayload(params.transactionId, params.extraction),
          ),
          baseRevision,
          createdAt: now,
          retryCount: 0,
        });
      }

      // Replace local line items cleanly
      await trx
        .delete(schema.receiptLineItems)
        .where(eq(schema.receiptLineItems.transactionId, params.transactionId));

      for (const item of params.lineItems) {
        const itemId = item.id ?? generateId();
        const canonicalTotal = normalizeCanonicalDecimal(item.total);
        const canonicalUnit = item.unitPrice ? normalizeCanonicalDecimal(item.unitPrice) : null;

        await trx.insert(schema.receiptLineItems).values({
          id: itemId,
          transactionId: params.transactionId,
          name: item.name,
          quantity: item.quantity ?? null,
          unitPrice: canonicalUnit,
          total: canonicalTotal,
          categorySuggestion: item.categorySuggestion ?? null,
          confidence: item.confidence,
          revision: 0,
          syncState: enqueueSync ? 'pending' : 'synced',
        });

        if (enqueueSync) {
          await trx.insert(schema.syncOutbox).values({
            id: generateId(),
            entityType: 'receipt_line_item',
            entityId: itemId,
            operation: 'upsert',
            payloadJson: JSON.stringify(
              serializeLineItemPayload(params.transactionId, { ...item, id: itemId }),
            ),
            baseRevision: 0,
            createdAt: now,
            retryCount: 0,
          });
        }
      }
    });
  }

  async saveProductSnapInference(input: ProductSnapInferenceInput): Promise<void> {
    await this.db.insert(schema.aiInferences).values({
      id: input.id,
      mediaId: input.mediaId,
      modelVersion: input.modelVersion,
      labelsJson: input.labelsJson,
      suggestedCategoryId: input.suggestedCategoryId ?? null,
      suggestedCategoryConfidence: input.suggestedCategoryConfidence ?? null,
      extractedAmountsJson: input.extractedAmountsJson,
      confidence: input.confidence,
      latencyMs: input.latencyMs,
      source: 'on_device',
      revision: 0,
      syncState: 'synced',
    });
  }

  async getReceiptExtraction(transactionId: string): Promise<{
    readonly merchant?: string | null;
    readonly total?: string | null;
    readonly requiresReview: boolean;
    readonly overallConfidence: number;
    readonly rawText?: string | null;
  } | null> {
    const rows: ReceiptExtractionRow[] = await this.db
      .select()
      .from(schema.receiptExtractions)
      .where(eq(schema.receiptExtractions.transactionId, transactionId));
    const first = rows[0];
    if (!first || first.deletedAt) return null;
    return {
      merchant: first.merchant,
      total: first.total ? normalizeCanonicalDecimal(first.total) : null,
      requiresReview: first.requiresReview,
      overallConfidence: first.overallConfidence,
      rawText: first.rawText,
    };
  }

  async getReceiptLineItems(transactionId: string): Promise<ParsedLineItem[]> {
    const rows: ReceiptLineItemRow[] = await this.db
      .select()
      .from(schema.receiptLineItems)
      .where(
        and(
          eq(schema.receiptLineItems.transactionId, transactionId),
          isNull(schema.receiptLineItems.deletedAt),
        ),
      );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      quantity: r.quantity,
      unitPrice: r.unitPrice ? normalizeCanonicalDecimal(r.unitPrice) : null,
      total: normalizeCanonicalDecimal(r.total),
      categorySuggestion: r.categorySuggestion,
      confidence: r.confidence,
    }));
  }
}
