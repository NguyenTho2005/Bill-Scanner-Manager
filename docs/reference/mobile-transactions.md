# Repository giao dịch

Domain ports/types giao dịch tách khỏi implementation Drizzle trong data layer. Ghi giao dịch có thể kéo theo media, receipt và outbox; giữ các thao tác liên quan nhất quán. Delete đồng bộ cần tombstone nếu server phải nhận xóa.

## Nguồn

- `mobile/src/features/transaction/domain/repositories.ts`
- `mobile/src/features/transaction/domain/entities/types.ts`
- `mobile/src/features/transaction/data/transactionRepositoryImpl.ts`
- `mobile/src/features/transaction/data/__tests__/repositories.test.ts`

