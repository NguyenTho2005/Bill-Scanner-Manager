# Envelope lỗi API

`AppError` và handler ở `backend/app/core/errors.py` chuẩn hóa lỗi nghiệp vụ thành envelope có code, message, requestId, retryable và detail tùy chọn. Rate limit có handler riêng với cùng hình dạng. Validation errors của FastAPI vẫn cần xem riêng.

## Nguồn

- `backend/app/core/errors.py`
- `backend/app/main.py`
- `backend/tests/integration/test_sync_push.py`

