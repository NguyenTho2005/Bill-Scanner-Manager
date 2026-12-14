# Migration PostgreSQL

Alembic env và revision nằm trong `backend/migrations/`. Migration cần upgrade/downgrade, bảo toàn dữ liệu và được kiểm tra trên PostgreSQL khi có kiểu/constraint riêng. `make migrate-reset` có tính phá hủy, không chạy trên dữ liệu cần giữ.

## Nguồn

- `backend/alembic.ini`
- `backend/migrations/env.py`
- `backend/migrations/versions/`
- `backend/Makefile`

