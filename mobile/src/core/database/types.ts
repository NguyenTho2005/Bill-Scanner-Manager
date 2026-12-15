// Kiểu dữ liệu suy diễn từ schema Drizzle cho thao tác đọc/ghi SQLite
import type * as schema from './schema';

export type CategoryRow = typeof schema.categories.$inferSelect;
export type NewCategoryRow = typeof schema.categories.$inferInsert;

export type TransactionRow = typeof schema.transactions.$inferSelect;
export type NewTransactionRow = typeof schema.transactions.$inferInsert;

export type TransactionMediaRow = typeof schema.transactionMedias.$inferSelect;
export type NewTransactionMediaRow = typeof schema.transactionMedias.$inferInsert;

export type BudgetRow = typeof schema.budgets.$inferSelect;
export type NewBudgetRow = typeof schema.budgets.$inferInsert;

export type AIInferenceRow = typeof schema.aiInferences.$inferSelect;
export type NewAIInferenceRow = typeof schema.aiInferences.$inferInsert;

export type ReceiptExtractionRow = typeof schema.receiptExtractions.$inferSelect;
export type NewReceiptExtractionRow = typeof schema.receiptExtractions.$inferInsert;

export type ReceiptLineItemRow = typeof schema.receiptLineItems.$inferSelect;
export type NewReceiptLineItemRow = typeof schema.receiptLineItems.$inferInsert;

export type ChatMessageRow = typeof schema.chatMessages.$inferSelect;
export type NewChatMessageRow = typeof schema.chatMessages.$inferInsert;

export type SyncOutboxRow = typeof schema.syncOutbox.$inferSelect;
export type NewSyncOutboxRow = typeof schema.syncOutbox.$inferInsert;

export type SyncMetadataRow = typeof schema.syncMetadata.$inferSelect;

export type RecurringRuleRow = typeof schema.recurringRules.$inferSelect;
export type NewRecurringRuleRow = typeof schema.recurringRules.$inferInsert;

export type HouseholdMemberRow = typeof schema.householdMembers.$inferSelect;
export type NewHouseholdMemberRow = typeof schema.householdMembers.$inferInsert;
