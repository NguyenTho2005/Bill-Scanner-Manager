# Mô hình dữ liệu backend

ORM models tập trung trong `backend/app/db/models/`; các nhóm gồm auth, transaction, budget, media/receipt/AI, household và sync. Thay model cần migration; entity sync cần cập nhật serializer/schema và test. Kiểm tra PostgreSQL cho kiểu đặc thù.

## Nguồn

- `backend/app/db/models/`
- `backend/migrations/versions/`
- `backend/tests/integration/test_postgres_types.py`

