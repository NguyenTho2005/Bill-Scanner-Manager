# Logging và che dữ liệu

Logging cấu trúc được cấu hình ở `core/logging.py`; middleware thêm request context. Không log token, URL ký sẵn, raw OCR hay payload tài chính. Test redaction là căn cứ cho quy tắc hiện có; log dùng ID/trạng thái thay payload.

## Nguồn

- `backend/app/core/logging.py`
- `backend/app/middleware.py`
- `backend/tests/integration/test_logging_redaction.py`

