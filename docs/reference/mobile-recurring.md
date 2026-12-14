# Lịch giao dịch định kỳ

`recurringSchedule.ts` biểu diễn quy tắc lịch và repository lưu CRUD; route nằm dưới `app/recurring/`. Có màn hình/quy tắc không tự chứng minh scheduler được gọi nền. Xác minh caller trước khi mô tả tự động tạo giao dịch.

## Nguồn

- `mobile/src/features/transaction/domain/recurringSchedule.ts`
- `mobile/src/features/transaction/data/recurringRepositoryImpl.ts`
- `mobile/app/recurring/`
- `mobile/src/core/database/schema.ts`

