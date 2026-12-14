# Tài liệu kỹ thuật

Tập tài liệu này ghi hành vi hiện hành có thể kiểm tra từ source; mỗi chủ đề dẫn tới file implementation và test liên quan. Khi nội dung khác với source, ưu tiên implementation/test; các tài liệu migration mô tả quyết định hoặc trạng thái lịch sử.

## Danh mục

- [Vòng đời ứng dụng backend](backend-lifecycle.md)
- [Cấu hình môi trường backend](backend-configuration.md)
- [Envelope lỗi API](backend-errors.md)
- [Xác thực OIDC](backend-oidc.md)
- [Token và phiên đăng nhập](backend-auth-sessions.md)
- [Hợp đồng đồng bộ](backend-sync-contract.md)
- [Đẩy thay đổi](backend-sync-push.md)
- [Kéo thay đổi và bootstrap](backend-sync-pull.md)
- [Xử lý xung đột](backend-sync-conflicts.md)
- [Ánh xạ entity đồng bộ](backend-sync-entities.md)
- [Hộ gia đình](backend-households.md)
- [Vòng đời media](backend-media.md)
- [Lưu trữ S3-compatible](backend-storage.md)
- [Quyền riêng tư và vòng đời tài khoản](backend-privacy.md)
- [OCR cloud hiện trạng](backend-ocr.md)
- [Mô hình dữ liệu backend](backend-data-model.md)
- [Migration PostgreSQL](backend-migrations.md)
- [Rate limit](backend-rate-limits.md)
- [Logging và che dữ liệu](backend-logging.md)
- [Kiểm thử backend](backend-testing.md)
- [Điều hướng Expo Router](mobile-routing.md)
- [Schema SQLite](mobile-database-schema.md)
- [Khởi tạo và migration SQLite](mobile-database-lifecycle.md)
- [Biểu diễn tiền](mobile-money.md)
- [Repository giao dịch](mobile-transactions.md)
- [Danh mục và ghép nhãn](mobile-categories.md)
- [Lịch giao dịch định kỳ](mobile-recurring.md)
- [Ngân sách và dự báo](mobile-budgets.md)
- [Báo cáo](mobile-reports.md)
- [Tìm kiếm tiếng Việt](mobile-search.md)
- [Phân tích VietQR](mobile-vietqr.md)
- [Nhập nhiều khoản chi](mobile-multi-expense.md)
- [Trích xuất hóa đơn](mobile-receipt-parsing.md)
- [Hợp nhất kết quả OCR với chỉnh sửa](mobile-receipt-review.md)
- [Lưu ảnh cục bộ](mobile-image-storage.md)
- [Sao lưu media](mobile-media-backup.md)
- [Xác thực cloud](mobile-cloud-auth.md)
- [Engine đồng bộ](mobile-sync.md)
- [Xuất và nhập dữ liệu](mobile-data-management.md)
- [Khóa ứng dụng](mobile-security.md)
- [Ý định trợ lý offline](mobile-assistant-intents.md)
- [Engine trợ lý](mobile-assistant-engine.md)
- [Theme và lỗi ứng dụng](mobile-theme-errors.md)
- [Kiểm thử mobile](mobile-testing.md)

## Quy tắc đọc

Tài liệu migration/ADR có thể ghi nhận quyết định hoặc lịch sử. Với hành vi hiện tại, đối chiếu implementation và test liên kết trong từng trang. Không đưa secret, URL ký sẵn, raw OCR hoặc dữ liệu tài chính cá nhân vào tài liệu.

## Nguồn



