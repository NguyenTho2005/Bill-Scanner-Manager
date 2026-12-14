# Kiểm soát AI: quy tắc và bằng chứng phiên

Nguồn gốc quy tắc: `docs/billtracker-rn-migration-kit/MASTER_AGENT_PROMPT.md`, `mobile/AGENTS.md`, các ADR và [AI_SESSION_EVIDENCE.md](AI_SESSION_EVIDENCE.md). Phân biệt **quy tắc được viết** với **hành vi đã thấy trong transcript**.

| Kiểm soát | Bằng chứng thực hành | Giới hạn |
|---|---|---|
| Chia phase, khảo sát trước khi code | Prompt Flutter `AG-F idx=0` yêu cầu giai đoạn 1 dừng chờ duyệt; prompt migration kit và `AG-M c4a36954 idx=0,14` yêu cầu đọc docs trước | `AG-F idx=13` nói đã được duyệt, nhưng chưa thấy thông điệp duyệt riêng ở đoạn đó. |
| Chỉ đọc trước khi cho phép sửa | `AG-M 8d2d8d64 idx=0` cấm sửa/xóa và chạy Gradle; `idx=86` là báo cáo; `idx=87` mới duyệt bốn bước sửa. `idx=148` lặp lại audit chỉ đọc; `idx=282` duyệt subset AUD | Transcript chứng minh trình tự ở những phiên này, không chứng minh mọi phiên khác đều tuân thủ. |
| Giới hạn file và phạm vi | `idx=0` ở phiên Expo Go bỏ qua `bill_tracker/`; `idx=87` chỉ nâng bốn package patch; `idx=282` tạm bỏ AUD-08, một phần AUD-10, AUD-15. `AG-F idx=1266` yêu cầu giữ thiết kế/logic khi sửa chọn ảnh | Có thể kiểm tra source hiện tại cho một số đầu ra; không có diff đầy đủ gắn với mỗi bước để chứng minh toàn bộ phạm vi đã được giữ. |
| Test và báo trạng thái trung thực | `idx=148` bắt buộc PASS/FAIL/UNVERIFIED; AI `idx=281` ghi `make test-pg` UNVERIFIED; `idx=413` báo kiểm thử lại sau sửa. Codex audit 14/12 ghi rõ CI `expo-doctor` fail và log 403 | Log AI thuật lại không thay thế log CI hoặc test chạy lại hiện tại. Chưa có demo thiết bị và cloud E2E đã xác minh. |
| Bảo mật và quyền riêng tư | Prompt Flutter `AG-F idx=0` yêu cầu consent ảnh, local-first; backend `AG-B idx=0` giới hạn Cloud OCR; `idx=282` duyệt sửa tiền tệ bằng Decimal và bảo toàn contract | Không suy ra toàn bộ hệ thống đã đạt chuẩn bảo mật chỉ từ prompt hoặc test unit. |

Khi bàn giao: đối chiếu code/test trước lời kể AI; không tự nhận pass khi lệnh chưa kết thúc; không đưa bí mật vào prompt hoặc báo cáo; dùng `.env.example` chỉ để mô tả tên biến. Đây là quy tắc áp dụng cho review hiện tại, không phải lời xác nhận mọi phiên lịch sử đều tuân thủ.
