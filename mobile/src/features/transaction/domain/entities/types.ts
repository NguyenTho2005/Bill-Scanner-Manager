import type { DecimalString } from '@/core/utils/money';

export type TransactionType = 'expense' | 'income';

export type TransactionSource =
  | 'product_snap'
  | 'receipt_scan'
  | 'manual'
  | 'import'
  | 'recurring';

export type TransactionStatus = 'draft' | 'confirmed' | 'needs_review' | 'failed';

export type PaymentMethod = 'cash' | 'card' | 'transfer' | 'ewallet' | 'other';

export type MediaType = 'product' | 'receipt' | 'screenshot';

export type SyncState = 'synced' | 'pending' | 'conflict';

export type RecurringFrequency = 'daily' | 'weekly' | 'monthly';

export interface Category {
  readonly id: string;
  readonly parentId?: string | null;
  readonly name: string;
  readonly icon: string;
  readonly colorValue: number;
  readonly isSystem: boolean;
  readonly sortOrder: number;
  readonly revision: number;
  readonly deletedAt?: Date | null;
  readonly syncState: SyncState;
  readonly lastSyncedAt?: Date | null;
}

export interface TransactionMedia {
  readonly id: string;
  readonly transactionId: string;
  readonly type: MediaType;
  readonly originalPath?: string | null;
  readonly compressedPath: string;
  readonly thumbnailPath: string;
  readonly hash: string;
  readonly width?: number | null;
  readonly height?: number | null;
  readonly fileSizeBytes?: number | null;
  readonly capturedAt?: Date | null;
  readonly revision: number;
  readonly deletedAt?: Date | null;
  readonly syncState: SyncState;
  readonly lastSyncedAt?: Date | null;
}

export interface Transaction {
  readonly id: string;
  readonly type: TransactionType;
  readonly amount: DecimalString;
  readonly currency: string;
  readonly categoryId: string;
  readonly merchant?: string | null;
  readonly occurredAt: Date;
  readonly note?: string | null;
  readonly paymentMethod?: PaymentMethod | null;
  readonly source: TransactionSource;
  readonly status: TransactionStatus;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly revision: number;
  readonly deletedAt?: Date | null;
  readonly syncState: SyncState;
  readonly lastSyncedAt?: Date | null;
  readonly isShared: boolean;
  readonly householdId?: string | null;
  readonly createdByUserId?: string | null;
  readonly createdByName?: string | null;
  // Hydrated convenience fields
  readonly category?: Category | null;
  readonly media?: TransactionMedia | null;
}

export interface TransactionFilter {
  readonly categoryId?: string | null;
  readonly type?: TransactionType | null;
  readonly source?: TransactionSource | null;
  readonly startDate?: Date | null;
  readonly endDate?: Date | null;
  readonly minAmount?: DecimalString | null;
  readonly maxAmount?: DecimalString | null;
  readonly searchQuery?: string | null;
  readonly includeDeleted?: boolean;
}

export interface RecurringRule {
  readonly id: string;
  readonly amount: DecimalString;
  readonly type: TransactionType;
  readonly currency: string;
  readonly categoryId: string;
  readonly merchant?: string | null;
  readonly note?: string | null;
  readonly frequency: RecurringFrequency;
  readonly dayOfMonth?: number | null;
  readonly dayOfWeek?: number | null;
  readonly startDate: Date;
  readonly endDate?: Date | null;
  readonly nextRunAt: Date;
  readonly isActive: boolean;
  readonly createdAt: Date;
}
