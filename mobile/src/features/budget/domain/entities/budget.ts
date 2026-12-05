import type { DecimalString } from '@/core/utils/money';
import type { Category, SyncState } from '@/features/transaction/domain/entities/types';

export type BudgetPeriod = 'monthly' | 'weekly' | 'custom';

export interface Budget {
  readonly id: string;
  readonly categoryId: string;
  readonly householdId?: string | null;
  readonly period: BudgetPeriod;
  readonly amountLimit: DecimalString;
  readonly alertThresholds: readonly number[];
  readonly alertSentAt80: boolean;
  readonly alertSentAt100: boolean;
  readonly alertSentAt120: boolean;
  readonly periodStart: Date;
  readonly periodEnd: Date;
  readonly revision: number;
  readonly deletedAt?: Date | null;
  readonly syncState: SyncState;
  readonly lastSyncedAt?: Date | null;
  readonly category?: Category | null;
}

export interface CategoryBudgetProgress {
  readonly budget: Budget;
  readonly category: Category;
  readonly spentAmount: DecimalString;
  readonly percent: number;
  readonly remainingAmount: DecimalString;
  readonly isExceeded: boolean;
  readonly isNearLimit: boolean;
}

export type BudgetForecastSeverity = 'on_track' | 'near_limit' | 'likely_exceed';

export interface BudgetForecast {
  readonly spentSoFar: DecimalString;
  readonly amountLimit: DecimalString;
  readonly avgDailySpend: DecimalString;
  readonly projectedTotal: DecimalString;
  readonly projectedOverspend: DecimalString;
  readonly daysElapsed: number;
  readonly totalDays: number;
  readonly severity: BudgetForecastSeverity;
}
