# Engine đồng bộ

`DurableSyncEngine` bootstrap khi chưa có cursor, pull trước rồi flush outbox khi capability bật. Outbox có operation ID, revision và retry metadata. Cursor chỉ cập nhật sau khi page apply thành công; raw OCR không được serialize.

## Nguồn

- `mobile/src/features/transaction/data/syncEngine.ts`
- `mobile/src/core/database/schema.ts`
- `mobile/src/features/transaction/data/__tests__/syncAndPrivacy.test.ts`
- `backend/app/modules/sync/service.py`

