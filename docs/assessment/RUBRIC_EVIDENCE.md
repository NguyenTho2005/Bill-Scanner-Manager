# Đối chiếu rubric cuối kỳ

Điểm dự kiến là ước lượng thận trọng theo bằng chứng truy cập được, không phải điểm giảng viên. Tổng tối đa **48**. Trước khi tìm được transcript: **34/48**. Sau khi đối chiếu lịch sử phiên: **37/48**. Việc bổ sung tài liệu không tự làm tăng điểm cho tính năng hoặc test chưa chạy lại.

| Tiêu chí | Tối đa | Dự kiến | Trạng thái | Bằng chứng | Hạn chế / cải thiện |
|---|---:|---:|---|---|---|
| C5 Kiến trúc | 4 | 3 | Đạt | `README.md:38-65`; `docs/adr/001-react-native-expo-stack.md:9-28`; `backend/app/main.py:114-136` | Cần sơ đồ demo và giải thích boundary cloud/offline |
| D1 Giao việc AI | 6 | 5 | Mạnh hơn | [AI_SESSION_EVIDENCE.md](AI_SESSION_EVIDENCE.md) mục 1–5a: prompt Flutter/PRD backend/Codex→Antigravity, đặc tả migration; `MASTER_AGENT_PROMPT.md` | Có prompt và phản hồi thật, nhưng phê duyệt giai đoạn Flutter ban đầu chưa có thông điệp người dùng độc lập; chưa nối mọi prompt với commit tương ứng |
| D2 Review AI và sửa | 10 | 8 | Mạnh hơn | [AI_SESSION_EVIDENCE.md](AI_SESSION_EVIDENCE.md) mục 6–9; [AI_REVIEW_LOG.md](AI_REVIEW_LOG.md): UI, ảnh, log Flutter, AUD review→fix→test | Có vòng review thật; chưa có xác nhận thiết bị, diff từng bước và log độc lập cho mọi lần AI báo test |
| D3 Kiểm soát AI | 4 | 3 | Giữ điểm | [AI_SESSION_EVIDENCE.md](AI_SESSION_EVIDENCE.md) mục 7, 9–11; [AI_CONTROL_POLICY.md](AI_CONTROL_POLICY.md): read-only trước duyệt, subset AUD, phạm vi Expo Go | Hành vi kiểm soát được chứng minh ở một số phiên; chưa xác minh tuân thủ xuyên suốt mọi phiên |
| E1 Luồng chính có code | 6 | 5 | Đạt | `mobile/app/product-snap.tsx:76-176`; `receipt-scan.tsx:88-193`; `README.md:22-36` | Chưa demo trên thiết bị trong audit |
| E2 Xử lý ca lỗi | 4 | 3 | Đạt | `29d2e72`; `mobile/src/features/transaction/domain/__tests__/vietQrParser.test.ts:77`; `multiExpenseParser.test.ts:59` | Cần demo permission/offline/invalid input |
| E3 Test theo hành vi | 6 | 5 | Đạt | `mobile/src/features/transaction/data/__tests__/repositories.test.ts:19-284`; `syncAndPrivacy.test.ts:23-277`; backend integration tests | CI doctor fail; backend CI chưa kết luận |
| E4 Kết quả đã kiểm | 4 | 2 | Một phần | CI run #2; `TEST_REPORT.md`; `PROJECT_CONTEXT.md:4` (lịch sử) | Thiếu log doctor, kết quả backend và demo thiết bị hiện tại |
| F1 Bàn giao chạy lại | 4 | 3 | Đạt | `README.md:105-145`; `Use.md:34-88,93-130`; `backend/README.md:33-59` | Chưa tái hiện máy khác trong audit |
| **Tổng** | **48** | **37** | **Dự kiến** | | |

## Thay đổi điểm do transcript

| Tiêu chí | Trước | Sau | Lý do |
|---|---:|---:|---|
| D1 | 4/6 | 5/6 | Có prompt người dùng, phản hồi AI, chuỗi Codex soạn prompt rồi Antigravity nhận việc; có bản đặc tả migration đối chiếu được. |
| D2 | 6/10 | 8/10 | Có người dùng chỉ lỗi UI, đổi ưu tiên, gửi log, duyệt từng AUD; AI báo sửa và chạy lại gates. |
| D3 | 3/4 | 3/4 | Bằng chứng read-only và giới hạn phạm vi rõ hơn, nhưng chưa đủ để xác nhận tuân thủ toàn bộ phiên. |
| C5, E1–E4, F1 | 21/28 | 21/28 | Transcript không thay thế demo thiết bị, CI log, backend CI hoặc kiểm thử mới. |

Các số test lịch sử trong transcript là **AI báo cáo**; chỉ dùng làm minh chứng quy trình kiểm thử, không coi là kết quả chạy lại ngày cập nhật rubric.

## Chuẩn bị review

1. Lưu log CI #2 đầy đủ, đặc biệt `expo-doctor` và pytest backend; xác nhận lại trạng thái cuối của run.
2. Demo trên điện thoại với dữ liệu mẫu: nhập tay, chụp ảnh khi Cloud AI tắt, QR sai CRC, nhập nhiều khoản, ngân sách/báo cáo.
3. Trình bày hai lịch sử Git (Flutter cũ và monorepo mới), giải thích merge `e529461` nối lịch sử nhưng không đổi snapshot source so với parent Expo; xác minh nhánh remote tại thời điểm demo.
4. Dùng [AI_SESSION_EVIDENCE.md](AI_SESSION_EVIDENCE.md) để trình bày prompt, phản hồi, review và quyết định; không gắn một transcript với commit khác khi thiếu liên kết trực tiếp.

## Bàn giao demo không sửa cấu hình

Theo `Use.md`, máy khác cần Node 24, npm, Expo Go và dependencies đã cài; chạy mobile bằng `cd mobile && npm run start` để mở QR. Backend tùy chọn cần Docker Compose, file môi trường tạo từ `backend/.env.example`, sau đó theo `backend/README.md` chạy service/migrate trên **dữ liệu demo riêng**. Không chép giá trị secret vào báo cáo. `start-expo-demo.sh` có chế độ demo theo `Use.md`, nhưng audit này không chạy script vì có thể thay đổi container và `.env`. Khi vấn đáp, phân biệt rõ luồng local chạy không cần backend; cloud sync cần token, API và dịch vụ lưu trữ. Cloud OCR async P2 và realtime/billing P3 chỉ là kế hoạch theo `README.md:29-36`.

## Câu trả lời ngắn với giảng viên

“Em dùng PRD và migration prompt để giao việc theo phase. Transcript cho thấy em đã yêu cầu AI lập kiến trúc Flutter, giao backend qua Codex→Antigravity, review lỗi giao diện và duyệt từng lỗi AUD trước khi AI sửa. Em đối chiếu lời AI với source và test còn tồn tại, không tính test lịch sử là test mới. CI run #2 qua TypeScript/ESLint/Jest nhưng Expo Doctor thất bại và thiếu log chi tiết, nên em chưa gọi pipeline xanh.”
