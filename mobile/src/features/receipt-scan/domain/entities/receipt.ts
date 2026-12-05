import type { DecimalString } from '@/core/utils/money';
import type { PaymentMethod } from '@/features/transaction/domain/entities/types';

export interface ParsedLineItem {
  readonly id?: string;
  readonly name: string;
  readonly quantity?: number | null;
  readonly unitPrice?: DecimalString | null;
  readonly total: DecimalString;
  readonly categorySuggestion?: string | null;
  readonly confidence: number;
}

export interface ReceiptExtractionResult {
  /** Strictly on-device only. Never include in sync payloads, telemetry or logs. */
  readonly rawText: string;
  readonly merchant?: string | null;
  readonly merchantConfidence?: number | null;
  readonly merchantUserEdited?: boolean;
  readonly transactionDate: Date;
  readonly dateConfidence: number;
  readonly total?: DecimalString | null;
  readonly totalConfidence?: number | null;
  readonly subtotal?: DecimalString | null;
  readonly tax?: DecimalString | null;
  readonly paymentMethod?: PaymentMethod | null;
  readonly lineItems: readonly ParsedLineItem[];
  readonly overallConfidence: number;
  readonly requiresReview: boolean;
}
