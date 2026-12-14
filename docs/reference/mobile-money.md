# Biểu diễn tiền

`money.ts` chuẩn hóa decimal và giữ amount dưới dạng chuỗi để tránh mất chính xác IEEE-754. Backend dùng PostgreSQL NUMERIC; ranh giới sync cần giữ biểu diễn. Giá trị đã format cho UI không dùng để lưu hay tính toán.

## Nguồn

- `mobile/src/core/utils/money.ts`
- `mobile/src/core/utils/__tests__/money.test.ts`
- `mobile/src/core/database/schema.ts`
- `docs/adr/003-money-precision-and-numeric-semantics.md`

