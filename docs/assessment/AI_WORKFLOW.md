# Quy trình giao việc AI và bằng chứng

[AI_SESSION_EVIDENCE.md](AI_SESSION_EVIDENCE.md) bổ sung transcript gốc cho workflow đã mô tả trong `docs/billtracker-rn-migration-kit/MASTER_AGENT_PROMPT.md`. Tài liệu prompt là **thiết kế quy trình**; các phiên dưới đây cho thấy người dùng thực sự giao việc và AI phản hồi. Mã phiên và thời gian UTC+7 có trong báo cáo nguồn.

| Bước | Prompt / hành động người dùng | Phản hồi và kết quả có thể đối chiếu |
|---|---|---|
| Xác định yêu cầu và chia phase | Antigravity Flutter 09/09, `AG-F idx=0`: đọc PRD/skill; lập kiến trúc, package, data model và roadmap trước; dừng trước khi viết code | `idx=11` trình kế hoạch Feature-First/Clean Architecture. `idx=13` nói đã được phê duyệt, nhưng transcript không có thông điệp phê duyệt độc lập ở giữa. Không coi lời AI là bằng chứng duyệt. |
| Giao việc backend qua hai agent | Codex 12/09: người dùng yêu cầu PRD backend và prompt cho Antigravity; `AG-B idx=0` chứa prompt P1 Cloud Backup & Sync | `PRD_BACKEND.md` và `backend/` tồn tại; Antigravity `idx=202` báo hoàn thành. Cặp prompt Codex → Antigravity xác minh được, chất lượng từng test cần nguồn riêng. |
| Quyết định nền tảng | Codex 03/11: người dùng cân nhắc Flutter → React Native, Expo CLI, OCR và trường hợp bỏ OCR | AI phân tích Expo Development Build/Expo Go. Antigravity 05/12 `AG-M 8d2d8d64 idx=0,87` ghi quyết định sau này về Expo Go và script `--go`; `mobile/package.json` khớp quyết định đó. |
| Chuyển kiến thức Flutter sang RN | Antigravity 27/11 `AG-M f1552b44 idx=0`: đọc source Flutter và tạo hai đặc tả design/navigation/screens | `idx=110` báo xuất file; `docs/rn_migration/01_DESIGN_SYSTEM_AND_NAV.md` và `02_SCREENS_AND_COMPONENTS.md` tồn tại. |
| Thực thi và review migration kit | OpenCode 26–27/11 `OC ses_de74b... seq=4,1691`, Codex 26/11, Antigravity 28/11 `AG-M c4a36954 idx=0,14` | Người dùng yêu cầu đọc docs, đối chiếu code, tiếp tục triển khai. Antigravity `idx=387` báo bắt đầu tsc/ESLint/Jest; đây chưa phải kết quả pass. |
| Audit, duyệt sửa, kiểm thử lại | Antigravity 05/12 `AG-M 8d2d8d64 idx=148,281,282,413` | AI báo audit chỉ đọc; người dùng chọn chính xác AUD được sửa; AI báo chạy lại backend/mobile gates. Test AUD-01 hiện có trong source. Số test là kết quả AI ghi trong transcript, chưa chạy lại trong đợt bổ sung bằng chứng. |

Ba mốc review Git trước đây (`29d2e72`, `608e22e`, `a12538c`) vẫn hữu ích để xem diff, nhưng commit author không xác định ai viết từng dòng. Transcript mới cung cấp bằng chứng giao việc và review ở **các case khác**; không ghép tùy tiện một cuộc chat với commit không có liên kết trực tiếp.
