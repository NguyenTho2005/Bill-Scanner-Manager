import type { DecimalString } from '@/core/utils/money';
import type { TransactionType } from '@/features/transaction/domain/entities/types';

export interface MetricRow {
  readonly label: string;
  readonly value: string;
  readonly hint?: string | null;
}

export type DraftStatus = 'pending' | 'created' | 'dismissed';

export interface TransactionDraft {
  readonly amount: DecimalString;
  readonly categoryId: string;
  readonly categoryName: string;
  readonly occurredAt: Date;
  readonly note?: string | null;
  readonly merchant?: string | null;
  readonly type: TransactionType;
  readonly status?: DraftStatus;
}

export type AssistantBlock =
  | { readonly type: 'metrics'; readonly title?: string; readonly rows: readonly MetricRow[] }
  | {
      readonly type: 'transactions';
      readonly title?: string;
      readonly items: readonly {
        readonly id: string;
        readonly title: string;
        readonly categoryName: string;
        readonly colorValue: number;
        readonly dateLabel: string;
        readonly amountFormatted: string;
        readonly isExpense: boolean;
      }[];
      readonly totalFormatted?: string;
    }
  | {
      readonly type: 'note';
      readonly tone: 'info' | 'warning' | 'success';
      readonly text: string;
      readonly copyable?: boolean;
    }
  | {
      readonly type: 'draft';
      readonly draft: TransactionDraft;
    };

export interface AssistantReply {
  readonly text: string;
  readonly blocks: readonly AssistantBlock[];
  readonly suggestions: readonly string[];
  readonly isLocal: boolean;
}

export interface ChatMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly body: string;
  readonly blocks: readonly AssistantBlock[];
  readonly suggestions: readonly string[];
  readonly isLocal: boolean;
  readonly isFeedback: boolean;
  readonly createdAt: Date;
}

export type LlmProvider = 'openai' | 'gemini';

export interface AssistantSettings {
  readonly cloudEnabled: boolean;
  readonly provider: LlmProvider;
  readonly baseUrl: string;
  readonly model: string;
  readonly apiKey?: string; // stored ONLY in SecureStore
}
