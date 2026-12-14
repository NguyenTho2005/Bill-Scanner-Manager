# Chính sách kiểm soát AI khi bàn giao

1. Source và test thực tế ưu tiên hơn lời kể của AI (`MASTER_AGENT_PROMPT.md:21`).
2. Mỗi thay đổi cần scope nhỏ, diff có thể review và tiêu chí chấp nhận theo PRD (`MASTER_AGENT_PROMPT.md:66-78`).
3. Với Expo/React Native, kiểm tra phiên bản SDK và tài liệu tương ứng (`mobile/AGENTS.md:5-13`); không tin API nhớ từ mô hình.
4. Không tự nhận đã test thiết bị, native, backend hay AI cloud nếu chỉ đọc source; ghi rõ test pass/fail/chưa chạy (`MASTER_AGENT_PROMPT.md:140`).
5. Mọi thay đổi API/schema, xử lý tiền, dữ liệu người dùng, bảo mật phải có review người phát triển và test thích hợp (`docs/adr/003-money-precision-and-numeric-semantics.md`; `MASTER_AGENT_PROMPT.md:116-126`).
6. Không đưa bí mật vào prompt, tài liệu hoặc log; dùng `.env.example` để mô tả tên biến, không chép giá trị thật.

Đây là chính sách khuyến nghị phục vụ review; không phải bằng chứng các phiên trước đã tuân thủ đầy đủ.
