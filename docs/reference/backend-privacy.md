# Quyền riêng tư và vòng đời tài khoản

Privacy router/service cung cấp endpoint dữ liệu user, export và yêu cầu xóa. Mọi thao tác cần scope user từ token. Export/deletion có thể gồm nhiều bước database và media; chỉ mô tả phần source hiện làm, không suy rộng thành xóa mọi bản sao.

## Nguồn

- `backend/app/modules/privacy/router.py`
- `backend/app/modules/privacy/service.py`
- `backend/app/modules/privacy/schemas.py`
- `backend/tests/integration/test_privacy.py`

