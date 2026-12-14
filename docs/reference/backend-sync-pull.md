# Kéo thay đổi và bootstrap

Backend cung cấp bootstrap phân trang và pull từ cursor. Client lưu bootstrap cursor để tiếp tục pull, không thay bằng `updated_at`; cursor nối với change log. Kiểm tra transaction áp dụng dữ liệu trước khi client ghi cursor.

## Nguồn

- `backend/app/modules/sync/service.py`
- `backend/app/modules/sync/schemas.py`
- `mobile/src/features/transaction/data/syncEngine.ts`
- `backend/tests/integration/test_sync_bootstrap.py`
- `backend/tests/integration/test_sync_pull.py`

