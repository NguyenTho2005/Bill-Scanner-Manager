# Sao lưu media

Media backup là capability riêng trong sync metadata; original photo backup có cờ tách biệt. Client xin intent, upload object và complete metadata với backend. URL ký sẵn không được ghi log; lỗi media cần giữ khả năng retry.

## Nguồn

- `mobile/src/features/transaction/data/mediaBackupService.ts`
- `mobile/src/features/transaction/data/syncEngine.ts`
- `backend/app/modules/media/service.py`
- `mobile/src/features/transaction/data/__tests__/mediaBackup.test.ts`

