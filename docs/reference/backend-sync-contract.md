# Hợp đồng đồng bộ

Sync schemas/router định nghĩa operation, payload và cursor HTTP. Idempotency gắn với danh tính user/device và operation ID. So sánh giới hạn ở schema backend với `DurableSyncEngine`; không dùng timestamp thay cursor change-log.

## Nguồn

- `backend/app/modules/sync/schemas.py`
- `backend/app/modules/sync/router.py`
- `backend/app/modules/sync/service.py`
- `mobile/src/features/transaction/data/syncEngine.ts`

