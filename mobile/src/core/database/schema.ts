import { index, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// Định nghĩa schema SQLite cục bộ bằng Drizzle ORM phục vụ lưu trữ offline-first

export const categories = sqliteTable('categories', {
  id: text('id').primaryKey(),
  parentId: text('parent_id'),
  name: text('name').notNull(),
  icon: text('icon').notNull(),
  colorValue: integer('color_value').notNull(),
  isSystem: integer('is_system', { mode: 'boolean' }).notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  revision: integer('revision').notNull().default(0),
  deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
  syncState: text('sync_state').notNull().default('synced'),
  lastSyncedAt: integer('last_synced_at', { mode: 'timestamp_ms' }),
});

export const transactions = sqliteTable(
  'transactions',
  {
    id: text('id').primaryKey(),
    type: text('type').notNull(),
    /** Canonical decimal string preserving PostgreSQL NUMERIC(18,4) precision. */
    amount: text('amount').notNull(),
    currency: text('currency').notNull().default('VND'),
    categoryId: text('category_id').notNull(),
    merchant: text('merchant'),
    occurredAt: integer('occurred_at', { mode: 'timestamp_ms' }).notNull(),
    note: text('note'),
    paymentMethod: text('payment_method'),
    source: text('source').notNull(),
    status: text('status').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
    revision: integer('revision').notNull().default(0),
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
    syncState: text('sync_state').notNull().default('synced'),
    lastSyncedAt: integer('last_synced_at', { mode: 'timestamp_ms' }),
    isShared: integer('is_shared', { mode: 'boolean' }).notNull().default(false),
    householdId: text('household_id'),
    createdByUserId: text('created_by_user_id'),
    createdByName: text('created_by_name'),
  },
  (table) => [
    index('idx_tx_occurred_at').on(table.occurredAt),
    index('idx_tx_category_occurred').on(table.categoryId, table.occurredAt),
    index('idx_tx_deleted_sync').on(table.deletedAt, table.syncState),
    index('idx_tx_household').on(table.householdId, table.isShared),
  ],
);

export const transactionMedias = sqliteTable(
  'transaction_medias',
  {
    id: text('id').primaryKey(),
    transactionId: text('transaction_id').notNull(),
    type: text('type').notNull(),
    originalPath: text('original_path'),
    compressedPath: text('compressed_path').notNull(),
    thumbnailPath: text('thumbnail_path').notNull(),
    hash: text('hash').notNull(),
    width: integer('width'),
    height: integer('height'),
    fileSizeBytes: integer('file_size_bytes'),
    capturedAt: integer('captured_at', { mode: 'timestamp_ms' }),
    revision: integer('revision').notNull().default(0),
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
    syncState: text('sync_state').notNull().default('synced'),
    lastSyncedAt: integer('last_synced_at', { mode: 'timestamp_ms' }),
  },
  (table) => [index('idx_media_tx').on(table.transactionId)],
);

export const budgets = sqliteTable(
  'budgets',
  {
    id: text('id').primaryKey(),
    categoryId: text('category_id').notNull(),
    householdId: text('household_id'),
    period: text('period').notNull().default('monthly'),
    /** Canonical decimal string preserving NUMERIC(18,4) precision. */
    amountLimit: text('amount_limit').notNull(),
    alertThresholds: text('alert_thresholds').notNull().default('0.8,1.0,1.2'),
    alertSentAt80: integer('alert_sent_at_80', { mode: 'boolean' }).notNull().default(false),
    alertSentAt100: integer('alert_sent_at_100', { mode: 'boolean' }).notNull().default(false),
    alertSentAt120: integer('alert_sent_at_120', { mode: 'boolean' }).notNull().default(false),
    periodStart: integer('period_start', { mode: 'timestamp_ms' }).notNull(),
    periodEnd: integer('period_end', { mode: 'timestamp_ms' }).notNull(),
    revision: integer('revision').notNull().default(0),
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
    syncState: text('sync_state').notNull().default('synced'),
    lastSyncedAt: integer('last_synced_at', { mode: 'timestamp_ms' }),
  },
  (table) => [index('idx_budget_cat_hh').on(table.categoryId, table.householdId)],
);

export const aiInferences = sqliteTable('ai_inferences', {
  id: text('id').primaryKey(),
  mediaId: text('media_id').notNull(),
  modelVersion: text('model_version').notNull(),
  labelsJson: text('labels_json').notNull().default('[]'),
  suggestedCategoryId: text('suggested_category_id'),
  suggestedCategoryConfidence: real('suggested_category_confidence'),
  extractedAmountsJson: text('extracted_amounts_json').notNull().default('[]'),
  confidence: real('confidence').notNull(),
  latencyMs: integer('latency_ms').notNull(),
  source: text('source').notNull().default('on_device'),
  revision: integer('revision').notNull().default(0),
  deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
  syncState: text('sync_state').notNull().default('synced'),
  lastSyncedAt: integer('last_synced_at', { mode: 'timestamp_ms' }),
});

export const receiptExtractions = sqliteTable('receipt_extractions', {
  transactionId: text('transaction_id').primaryKey(),
  merchant: text('merchant'),
  merchantConfidence: real('merchant_confidence'),
  merchantUserEdited: integer('merchant_user_edited', { mode: 'boolean' })
    .notNull()
    .default(false),
  transactionDate: integer('transaction_date', { mode: 'timestamp_ms' }),
  dateConfidence: real('date_confidence'),
  total: text('total'),
  totalConfidence: real('total_confidence'),
  subtotal: text('subtotal'),
  tax: text('tax'),
  paymentMethod: text('payment_method'),
  overallConfidence: real('overall_confidence').notNull(),
  /** Local-only raw OCR text. Never serialized into sync payloads or telemetry. */
  rawText: text('raw_text'),
  requiresReview: integer('requires_review', { mode: 'boolean' }).notNull().default(false),
  revision: integer('revision').notNull().default(0),
  deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
  syncState: text('sync_state').notNull().default('synced'),
  lastSyncedAt: integer('last_synced_at', { mode: 'timestamp_ms' }),
});

export const receiptLineItems = sqliteTable(
  'receipt_line_items',
  {
    id: text('id').primaryKey(),
    transactionId: text('transaction_id').notNull(),
    name: text('name').notNull(),
    quantity: real('quantity'),
    unitPrice: text('unit_price'),
    total: text('total').notNull(),
    categorySuggestion: text('category_suggestion'),
    confidence: real('confidence').notNull().default(1),
    revision: integer('revision').notNull().default(0),
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
    syncState: text('sync_state').notNull().default('synced'),
    lastSyncedAt: integer('last_synced_at', { mode: 'timestamp_ms' }),
  },
  (table) => [index('idx_line_items_tx').on(table.transactionId)],
);

export const chatMessages = sqliteTable('chat_messages', {
  id: text('id').primaryKey(),
  role: text('role').notNull(),
  body: text('body').notNull(),
  blocksJson: text('blocks_json').notNull().default('[]'),
  suggestionsJson: text('suggestions_json').notNull().default('[]'),
  isLocal: integer('is_local', { mode: 'boolean' }).notNull().default(true),
  isFeedback: integer('is_feedback', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
});

// Bảng hàng đợi thao tác cục bộ chờ đẩy lên máy chủ khi bật đồng bộ
export const syncOutbox = sqliteTable(
  'sync_outbox',
  {
    /** Unique ULID operation_id — acknowledged individually per operation. */
    id: text('id').primaryKey(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    operation: text('operation').notNull(),
    payloadJson: text('payload_json').notNull().default('{}'),
    baseRevision: integer('base_revision').notNull().default(0),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    retryCount: integer('retry_count').notNull().default(0),
    lastError: text('last_error'),
  },
  (table) => [index('idx_outbox_created').on(table.createdAt)],
);

// Bảng lưu cấu hình cục bộ và con trỏ đồng bộ server_cursor
export const syncMetadata = sqliteTable('sync_metadata', {
  key: text('key').primaryKey(),
  value: text('value').notNull().default(''),
});

export const recurringRules = sqliteTable('recurring_rules', {
  id: text('id').primaryKey(),
  amount: text('amount').notNull(),
  type: text('type').notNull(),
  currency: text('currency').notNull().default('VND'),
  categoryId: text('category_id').notNull(),
  merchant: text('merchant'),
  note: text('note'),
  frequency: text('frequency').notNull(),
  dayOfMonth: integer('day_of_month'),
  dayOfWeek: integer('day_of_week'),
  startDate: integer('start_date', { mode: 'timestamp_ms' }).notNull(),
  endDate: integer('end_date', { mode: 'timestamp_ms' }),
  nextRunAt: integer('next_run_at', { mode: 'timestamp_ms' }).notNull(),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
});

/** Idempotency log guaranteeing (ruleId, scheduledOccurrenceMs) creates at most one transaction. */
export const recurringExecutionRuns = sqliteTable(
  'recurring_execution_runs',
  {
    ruleId: text('rule_id').notNull(),
    scheduledOccurrence: integer('scheduled_occurrence', { mode: 'timestamp_ms' }).notNull(),
    transactionId: text('transaction_id').notNull(),
    executedAt: integer('executed_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.ruleId, table.scheduledOccurrence] })],
);

export const householdMembers = sqliteTable(
  'household_members',
  {
    householdId: text('household_id').notNull(),
    householdName: text('household_name').notNull().default(''),
    userId: text('user_id').notNull(),
    role: text('role').notNull().default('member'),
    displayName: text('display_name'),
    joinedAt: integer('joined_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.householdId, table.userId] })],
);
