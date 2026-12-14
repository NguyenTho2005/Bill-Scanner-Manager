# Khởi tạo và migration SQLite

Database client mở SQLite; Drizzle migration nằm trong `mobile/drizzle/`. Schema mới phải có migration cho DB hiện hữu lẫn cài mới. `legacy-import.ts` xử lý dữ liệu cũ; không đổi đường dẫn hoặc xóa dữ liệu mà chưa xác minh.

## Nguồn

- `mobile/src/core/database/client.ts`
- `mobile/src/core/database/legacy-import.ts`
- `mobile/drizzle.config.ts`
- `mobile/drizzle/`

