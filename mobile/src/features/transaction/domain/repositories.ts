import type {
  Category,
  RecurringRule,
  Transaction,
  TransactionFilter,
  TransactionMedia,
} from './entities/types';
import type {
  ParsedLineItem,
  ReceiptExtractionResult,
} from '@/features/receipt-scan/domain/entities/receipt';
import type { DecimalString } from '@/core/utils/money';

export interface CategoryRepository {
  getAllCategories(): Promise<Category[]>;
  getCategoryById(id: string): Promise<Category | null>;
  upsertCategory(category: Category): Promise<void>;
}

export interface ProductSnapInferenceInput {
  readonly id: string;
  readonly mediaId: string;
  readonly modelVersion: string;
  readonly labelsJson: string;
  readonly suggestedCategoryId?: string | null;
  readonly suggestedCategoryConfidence?: number | null;
  readonly extractedAmountsJson: string;
  readonly confidence: number;
  readonly latencyMs: number;
}

export interface TransactionRepository {
  getTransactions(filter?: TransactionFilter): Promise<Transaction[]>;
  getTransactionById(id: string): Promise<Transaction | null>;
  createTransaction(
    tx: Transaction,
    options?: {
      readonly media?: TransactionMedia;
      readonly enqueueSync?: boolean;
    },
  ): Promise<void>;
  createTransactionsBatch(
    txs: readonly Transaction[],
    options?: { readonly enqueueSync?: boolean },
  ): Promise<void>;
  updateTransaction(tx: Transaction, options?: { readonly enqueueSync?: boolean }): Promise<void>;
  deleteTransaction(id: string, options?: { readonly enqueueSync?: boolean }): Promise<void>;
  saveReceiptScanData(params: {
    readonly transactionId: string;
    readonly extraction: ReceiptExtractionResult;
    readonly lineItems: readonly ParsedLineItem[];
    readonly enqueueSync?: boolean;
  }): Promise<void>;
  saveProductSnapInference(input: ProductSnapInferenceInput): Promise<void>;
  getReceiptExtraction(transactionId: string): Promise<{
    readonly merchant?: string | null;
    readonly total?: DecimalString | null;
    readonly requiresReview: boolean;
    readonly overallConfidence: number;
    readonly rawText?: string | null;
  } | null>;
  getReceiptLineItems(transactionId: string): Promise<ParsedLineItem[]>;
}

export interface RecurringTransactionRepository {
  getAllRules(): Promise<RecurringRule[]>;
  getDueRules(now: Date): Promise<RecurringRule[]>;
  getRuleById(id: string): Promise<RecurringRule | null>;
  saveRule(rule: RecurringRule): Promise<void>;
  deleteRule(id: string): Promise<void>;
}
