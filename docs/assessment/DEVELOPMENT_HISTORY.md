# Lịch sử phát triển có thể xác minh

Repository gốc tại lúc audit: nhánh `recovery/integrate-history`, HEAD `e529461`, sạch; `origin/main` ở `901444e`, nhánh local đi trước 8 commit. Không push trong nhiệm vụ này.

| Ngày UTC+7 | Mốc | Bằng chứng |
|---|---|---|
| 12/09 | Flutter đầu tiên | `291865b` trong lịch sử Flutter |
| 27/09 | Backend xuất hiện trong repo Flutter | `a7b77ca` |
| 06/11 | Lọc tiền, dự báo ngân sách, parser tiếng Việt | `87d57e1` |
| 25–26/11 | Assistant, household, recurring, sync, backend/docs/demo | `816a943`, `e3fe6df`, `09292a1`, `b0edd8a` |
| 28/11 | Phase 0 khảo sát, `mobile/` Expo chưa tồn tại | `docs/migration/phase-0-discovery.md:5,13-17` |
| 05/12 | Commit đầu monorepo Expo/FastAPI | `db61574` |
| 14/12 | Fix ULID, camera offline, demo, 45 commit tài liệu | `29d2e72`, `608e22e`, `a12538c`, `48cf944`, `3499726..901444e` |
| 14/12 | Tích hợp lịch sử Flutter vào nhánh recovery ở local | `e529461` có hai parent `901444e`, `b0edd8a`; chưa có trên `origin/main` lúc audit |

Commit Flutter trước migration có 7 mốc; commit monorepo gốc có 50 mốc đến `901444e`, trong đó 46 là docs. Việc viết source, ngày commit và ngày push là ba thời điểm khác nhau. Git không cung cấp ngày viết từng file. `e529461` là merge lưu lịch sử Git, không chứng minh code Flutter được merge trở lại app Expo.
