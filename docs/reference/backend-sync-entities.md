# Ánh xạ entity đồng bộ

`entity_serializer.py` là ranh giới payload/model; danh sách mobile hỗ trợ transaction, category, budget, media, receipt extraction/line item và AI inference. Trường local-only không tự động được serialize; raw OCR cần tiếp tục ở local.

## Nguồn

- `backend/app/modules/sync/entity_serializer.py`
- `backend/app/modules/sync/schemas.py`
- `mobile/src/features/transaction/data/syncEngine.ts`
- `mobile/src/core/database/schema.ts`

