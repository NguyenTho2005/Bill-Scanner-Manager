# Vòng đời ứng dụng backend

`create_app()` trong `backend/app/main.py` đọc settings, cấu hình logging, lifespan, middleware, handlers và routers. `/health` gắn riêng; nhóm nghiệp vụ được gắn dưới `/v1`; docs OpenAPI bị tắt khi production. Startup từ chối bật dev mock auth ở production.

## Nguồn

- `backend/app/main.py`
- `backend/app/config.py`
- `backend/tests/integration/test_health.py`

