# Xác thực OIDC

OIDC verifier ở `backend/app/modules/auth/oidc.py`; auth service/router điều phối exchange. User identity phải xuất phát từ claim đã xác minh, không từ user ID trong payload. Dev mock là nhánh riêng và bị chặn khi production.

## Nguồn

- `backend/app/modules/auth/oidc.py`
- `backend/app/modules/auth/service.py`
- `backend/app/modules/auth/router.py`
- `backend/tests/integration/test_auth.py`

