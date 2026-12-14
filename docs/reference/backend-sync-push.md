# Đẩy thay đổi

`POST /v1/sync/push` được xử lý bởi sync router/service; serializer ánh xạ entity và revision. Idempotency được kiểm tra trước khi apply. Response từng operation và tính atomic phải đọc trực tiếp từ implementation/schema.

## Nguồn

- `backend/app/modules/sync/router.py`
- `backend/app/modules/sync/service.py`
- `backend/app/modules/sync/entity_serializer.py`
- `backend/tests/integration/test_sync_push.py`

