# Schema SQLite

Drizzle schema định nghĩa transaction, category, media, budget, receipt, AI inference, chat, outbox, metadata và recurring rules. Amount chính là decimal string; timestamp thường là epoch milliseconds. Revision/deletion/sync fields hỗ trợ đồng bộ mềm.

## Nguồn

- `mobile/src/core/database/schema.ts`
- `mobile/src/core/database/types.ts`
- `mobile/drizzle/0000_smooth_cerebro.sql`

