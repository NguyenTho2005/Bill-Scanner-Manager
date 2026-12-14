# Báo cáo kiểm thử an toàn

Snapshot: `e529461`. CI công khai run #2: <https://github.com/NguyenTho2005/Bill-Scanner-Manager/actions/runs/49319503327>, SHA `901444e` (khác HEAD local). API jobs ghi `mobile-checks`: `npm ci`, TypeScript, ESLint, Jest **thành công**, `expo-doctor` **thất bại**. `backend-checks`: cài dependencies và `make check` thành công, pytest **đang chạy tại lần truy vấn**. Log job qua API trả HTTP 403 “Must have admin rights to Repository”, nên chưa có nguyên nhân gốc chi tiết. Run #1 ngày 05/12 bị hủy, không được tính là pass.

Test lịch sử trong `PROJECT_CONTEXT.md:4`: backend 91 pass, mobile Jest 14 suite/50 pass, Expo Doctor 20/20, export iOS OK ở lần ghi tài liệu. Đây **không phải** kết quả kiểm tra hiện tại. `docs/baseline-status.md:13-22` và `docs/migration/phase-0-discovery.md:51-60` là baseline cũ, đã từng có lỗi backend.

Test local của audit: `npm test -- --no-cache --silent` trong `mobile/` **exit 0: 16/16 suite, 61/61 test pass, 0 snapshot**, thời gian Jest 9,117 giây. Lệnh chỉ dùng bộ test có sẵn, không cài dependency và không dùng dữ liệu thật. Chưa chạy backend local vì fixture mặc định in-memory nhưng một số integration test lịch sử từng kết nối dịch vụ bên ngoài (`phase-0-discovery.md:55-60`); CI đang chạy bộ backend với môi trường riêng. Chưa chạy Expo Go/camera, Docker, seed, migration, cloud API hay test với dữ liệu thật.

## Ma trận hành vi đọc từ source/test

| Luồng | Source / test hiện có | Giới hạn kiểm chứng |
|---|---|---|
| Product Snap, Receipt Scan | `mobile/app/product-snap.tsx:76-176,324`; `mobile/app/receipt-scan.tsx:88-193,361` | Có xử lý permission/error và nhập tay khi cloud tắt; chưa demo camera thiết bị |
| VietQR | `mobile/src/features/transaction/domain/vietQrParser.ts:165-212`; `__tests__/vietQrParser.test.ts:9-77` | Test QR động/tĩnh, CRC hỏng; chưa demo camera |
| Giao dịch thủ công | `mobile/src/features/transaction/data/transactionRepositoryImpl.ts:159`; `__tests__/repositories.test.ts:19-72` | CRUD, tìm kiếm, tombstone/outbox; chưa demo UI |
| Nhiều giao dịch | `mobile/src/features/transaction/domain/__tests__/multiExpenseParser.test.ts:6-59` | Có ca số tiền, SMS, mơ hồ; chưa demo UI |
| Assistant | `mobile/src/features/assistant/domain/assistantEngine.ts:26`; `__tests__/assistantNlu.test.ts:17-47` | Intent/draft offline; cloud LLM chưa xác minh thực tế |
| Budget, Reports | `__tests__/repositories.test.ts:139-284` | Có test ngưỡng ngân sách và tổng hợp; chưa xác minh hiển thị thiết bị |
| Offline/Cloud, privacy | `__tests__/syncAndPrivacy.test.ts:23-277`; `backend/tests/conftest.py:19-90` | SQLite test, cursor/outbox/export; chưa chạy cloud E2E hiện tại |

Đề xuất CI (chưa thực hiện): lấy log `expo-doctor` bằng quyền repo phù hợp, so sánh cảnh báo với Expo SDK 58 và `mobile/package-lock.json`, sau đó chọn sửa tương thích package/config hoặc điều chỉnh check **chỉ khi có bằng chứng**. File có thể liên quan: `mobile/package.json`, `mobile/package-lock.json`, `mobile/app.config.ts`, `.github/workflows/ci.yml`; rủi ro cao nhất là đổi dependencies sát ngày demo. Không vô hiệu hóa check để làm xanh CI. Với backend, chỉ đề xuất sửa sau khi có kết luận pytest và log.
