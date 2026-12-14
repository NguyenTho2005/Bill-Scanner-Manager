# Kiểm thử backend

Pytest config nằm trong pyproject và fixture chung trong `tests/conftest.py`. Makefile có test, test-security, test-sync, test-pg, lint, format-check và typecheck. SQLite không xác nhận đầy đủ semantics NUMERIC PostgreSQL; chọn test theo thay đổi.

## Nguồn

- `backend/pyproject.toml`
- `backend/Makefile`
- `backend/tests/conftest.py`
- `backend/tests/integration/`

