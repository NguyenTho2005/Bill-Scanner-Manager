# Hộ gia đình

Router/schema/service household xử lý hộ, lời mời, thành viên và giao dịch chia sẻ. Quyền phải dựa membership kiểm tra ở server; chỉ dữ liệu được chia sẻ đúng scope mới hiển thị thành viên khác. ID client không thay thế authorization.

## Nguồn

- `backend/app/modules/households/router.py`
- `backend/app/modules/households/service.py`
- `backend/app/modules/households/schemas.py`
- `backend/tests/integration/test_households.py`

