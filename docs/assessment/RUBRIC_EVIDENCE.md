# Đối chiếu rubric cuối kỳ

Điểm dự kiến là ước lượng thận trọng theo bằng chứng truy cập được, không phải điểm giảng viên. Tổng tối đa **48**.

| Tiêu chí | Tối đa | Dự kiến | Trạng thái | Bằng chứng | Hạn chế / cải thiện |
|---|---:|---:|---|---|---|
| C5 Kiến trúc | 4 | 3 | Đạt | `README.md:38-65`; `docs/adr/001-react-native-expo-stack.md:9-28`; `backend/app/main.py:114-136` | Cần sơ đồ demo và giải thích boundary cloud/offline |
| D1 Giao việc AI | 6 | 4 | Một phần | `docs/billtracker-rn-migration-kit/MASTER_AGENT_PROMPT.md:3,21,66-78` | Thiếu transcript prompt/output từng phiên |
| D2 Review AI và sửa | 10 | 6 | Một phần | `29d2e72`, `608e22e`, `a12538c`; `AI_REVIEW_LOG.md` | Git chứng minh sửa code, chưa chứng minh chuỗi AI proposal → human review |
| D3 Kiểm soát AI | 4 | 3 | Một phần | `MASTER_AGENT_PROMPT.md:131-140`; `mobile/AGENTS.md:5-13`; `AI_CONTROL_POLICY.md` | Chính sách chưa chứng minh đã tuân thủ trong mọi phiên |
| E1 Luồng chính có code | 6 | 5 | Đạt | `mobile/app/product-snap.tsx:76-176`; `receipt-scan.tsx:88-193`; `README.md:22-36` | Chưa demo trên thiết bị trong audit |
| E2 Xử lý ca lỗi | 4 | 3 | Đạt | `29d2e72`; `mobile/src/features/transaction/domain/__tests__/vietQrParser.test.ts:77`; `multiExpenseParser.test.ts:59` | Cần demo permission/offline/invalid input |
| E3 Test theo hành vi | 6 | 5 | Đạt | `mobile/src/features/transaction/data/__tests__/repositories.test.ts:19-284`; `syncAndPrivacy.test.ts:23-277`; backend integration tests | CI doctor fail; backend CI chưa kết luận |
| E4 Kết quả đã kiểm | 4 | 2 | Một phần | CI run #2; `TEST_REPORT.md`; `PROJECT_CONTEXT.md:4` (lịch sử) | Thiếu log doctor, kết quả backend và demo thiết bị hiện tại |
| F1 Bàn giao chạy lại | 4 | 3 | Đạt | `README.md:105-145`; `Use.md:34-88,93-130`; `backend/README.md:33-59` | Chưa tái hiện máy khác trong audit |
| **Tổng** | **48** | **34** | **Dự kiến** | | |

## Chuẩn bị review

1. Lưu log CI #2 đầy đủ, đặc biệt `expo-doctor` và pytest backend; xác nhận lại trạng thái cuối của run.
2. Demo trên điện thoại với dữ liệu mẫu: nhập tay, chụp ảnh khi Cloud AI tắt, QR sai CRC, nhập nhiều khoản, ngân sách/báo cáo.
3. Trình bày hai lịch sử Git (Flutter cũ và monorepo mới), giải thích merge `e529461` chỉ ở nhánh recovery local.
4. Nếu có transcript AI thật, bổ sung prompt, phản hồi, nhận xét review và kết quả test gắn với commit; không tự tạo lại hội thoại.

## Bàn giao demo không sửa cấu hình

Theo `Use.md`, máy khác cần Node 24, npm, Expo Go và dependencies đã cài; chạy mobile bằng `cd mobile && npm run start` để mở QR. Backend tùy chọn cần Docker Compose, file môi trường tạo từ `backend/.env.example`, sau đó theo `backend/README.md` chạy service/migrate trên **dữ liệu demo riêng**. Không chép giá trị secret vào báo cáo. `start-expo-demo.sh` có chế độ demo theo `Use.md`, nhưng audit này không chạy script vì có thể thay đổi container và `.env`. Khi vấn đáp, phân biệt rõ luồng local chạy không cần backend; cloud sync cần token, API và dịch vụ lưu trữ. Cloud OCR async P2 và realtime/billing P3 chỉ là kế hoạch theo `README.md:29-36`.

## Câu trả lời ngắn với giảng viên

“Em dùng PRD và migration prompt để giao việc theo phase. AI hỗ trợ khảo sát và tạo phương án; em đối chiếu source, ADR và test. Lỗi Hermes `PRNG_DETECT` dẫn tới commit `29d2e72` thay PRNG và thêm test. Luồng camera offline được chỉnh ở `608e22e`. Em không tính các test lịch sử là test mới; CI hiện qua TypeScript/ESLint/Jest nhưng Expo Doctor còn lỗi chưa có log, nên em chưa gọi pipeline xanh.”
