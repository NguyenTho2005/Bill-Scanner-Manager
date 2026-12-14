# Xử lý xung đột

`conflict.py` xử lý revision và trạng thái delete trong sync. Không suy rộng thành last-write-wins theo timestamp; kiểm tra từng entity và response schema. ID collision cũng cần bảo đảm không truy cập dữ liệu user khác.

## Nguồn

- `backend/app/modules/sync/conflict.py`
- `backend/app/modules/sync/service.py`
- `backend/tests/integration/test_sync_two_devices.py`
- `backend/tests/integration/test_idor.py`

