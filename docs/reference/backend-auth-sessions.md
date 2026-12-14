# Token và phiên đăng nhập

Auth schema/router định nghĩa exchange và refresh; JWT helpers ở `backend/app/core/security.py`. Refresh token được lưu dạng hash và liên kết device. Xem service/tests để biết vòng đời/rotation cụ thể; không sao chép token vào tài liệu.

## Nguồn

- `backend/app/core/security.py`
- `backend/app/modules/auth/service.py`
- `backend/app/modules/auth/schemas.py`
- `backend/tests/integration/test_auth.py`

