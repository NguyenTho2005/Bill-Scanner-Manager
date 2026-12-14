# Bằng chứng phiên AI Coding Agent — BillTracker

**Phạm vi:** BillTracker Flutter cũ, workspace migration `BillSKanner` và repository Bill-Scanner-Manager/BillTracker hiện tại. Thời gian dưới đây theo **UTC+7**. Đây là trích đoạn chọn lọc từ lịch sử phiên thật, không phải hội thoại dựng lại. Dấu `[…]` chỉ phần lược bỏ. Không có token, API key, mật khẩu, nội dung dự án khác hay ảnh hóa đơn trong báo cáo.

## Cách truy lại nguồn

| Mã | Nguồn gốc chỉ đọc | Cách định vị |
|---|---|---|
| AG-F | Antigravity IDE, `$HOME/.gemini/antigravity-ide/conversations/c02d3776-6524-421b-b9bb-83ff7cf29ac9.db` | Bảng `steps`, cột `idx`; chỉ mục văn bản `conversation_summaries.db` → `conversations_fts` |
| AG-B | Antigravity IDE, `.../conversations/700e799b-0dcf-40c3-a891-4077e8e00643.db` | `steps.idx` |
| AG-M | Antigravity CLI, `$HOME/.gemini/antigravity-cli/conversations/` | Tìm file theo conversation ID ghi trong từng mục; `steps.idx` |
| OC | OpenCode, `$HOME/.local/share/opencode/opencode-main.db` | `session_v2.id` → `session_message` theo `seq`; model trong JSON `data.model.id` của message assistant |
| CX | Codex, `$HOME/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl[.zst]` | `session_meta` xác định cwd, `response_item` xác định vai trò và thời gian, `turn_context` xác định model |

Thời gian Antigravity lấy từ timestamp trong `steps.metadata`, không dùng mtime của file. Các trích dẫn là văn bản thông điệp người dùng hoặc AI; thông số test trong lời AI được ghi là **AI báo cáo** nếu không có log lệnh độc lập kèm theo. Antigravity không lưu model ở các trường đã xác minh, nên ghi **chưa xác minh**. `BillSKanner` được đưa vào vì prompt và tài liệu trong phiên gọi rõ đây là workspace migration BillTracker; không mở rộng sang dự án khác.

## D1 — Giao việc, phân tích yêu cầu và thiết kế

### 1. Prompt xây dựng Flutter ban đầu, có exit gate

- **09/09/2026 21:18:24**, Antigravity IDE, model chưa xác minh. Nguồn **AG-F**, `steps.idx=0,11,13`.
- **Người dùng:** “Bạn là Tech Lead Flutter cho dự án BillTracker. Trước khi làm bất kỳ thay đổi nào, hãy đọc đầy đủ: `PRD.md`” và bốn skill Flutter/mobile/security/AI. “Mục tiêu là xây dựng ứng dụng Flutter ‘Visual Expense Tracker & Smart Receipt Scanner’ đúng theo PRD.” Prompt quy định local-first, offline, Cloud Sync opt-in, Product Snap/Receipt OCR, người dùng sửa gợi ý AI trước khi lưu, bảo vệ ảnh/dữ liệu. Giai đoạn 1 yêu cầu kiến trúc, package, data model, roadmap và “Dừng lại chờ tôi phê duyệt; chưa viết code”; Giai đoạn 2 mới scaffold và chạy formatter, static analysis, test sau từng slice.
- **AI:** `idx=11` (21:20:41) báo cáo “đã hoàn thành Giai đoạn 1”, đề xuất *Feature-First + Clean Architecture*, data model và kế hoạch để review. `idx=13` ghi “Bạn đã phê duyệt! Tôi sẽ áp dụng các defaults […] và bắt đầu Giai đoạn 2”.
- **Kết quả kiểm được:** source Flutter cũ và lịch sử Git của nó còn trong repo hiện tại; transcript cho thấy quy trình phân tích → kế hoạch → thực hiện. Câu “đã phê duyệt” là lời AI; ở chỉ mục văn bản này không thấy một thông điệp phê duyệt riêng của người dùng giữa `idx=11` và `idx=13`, nên không dùng nó làm bằng chứng phê duyệt độc lập.

### 2. Tạo PRD backend rồi chuyển prompt cho agent triển khai

- **12/09/2026 15:58–16:33**, Codex `gpt-5.6-terra`; file CX `2026/09/12/rollout-2026-09-12T15-02-49-01a094a3-fb28-7ea3-bda1-8306c777ff85.jsonl.zst`. **16:39:09**, Antigravity IDE model chưa xác minh, **AG-B** `idx=0,202`.
- **Người dùng → Codex:** “vậy về backend, dự án của tôi còn thiếu cái gì, hãy viết PRD bổ sung thêm”; sau đó “tôi tải về local ròi bây giờ hãy viết prompt để antigravity làm theo PRD và học theo skill”.
- **Codex:** báo đã tạo `PRD_BACKEND.md`, rồi đưa prompt bắt đầu “Bạn là lead backend engineer. Hãy triển khai backend P1 ‘Cloud Backup & Sync’ […] local-first […] cloud sync là opt-in.”
- **Người dùng → Antigravity:** prompt đó xuất hiện tại **AG-B `idx=0`**. Nó chỉ định FastAPI/PostgreSQL/SQLAlchemy/Alembic, REST `/v1`, sync push/pull/bootstrap, auth/device, media private, privacy; giới hạn “Không triển khai Cloud OCR ở phase này” và “Không thay đổi code Flutter trừ khi cần […] contract cho sync”.
- **AI Antigravity:** `idx=202` báo hoàn thành thiết kế, backend và bộ test. **Kết quả kiểm được:** `backend/` và `PRD_BACKEND.md` tồn tại trong lịch sử Flutter/monorepo. Transcript chứng minh chuỗi *người dùng yêu cầu PRD → Codex soạn prompt → prompt được giao cho Antigravity*; không dùng riêng lời tổng kết AI để khẳng định mọi test đã pass.

### 3. Quyết định chuyển Flutter sang React Native Expo

- **03/11/2026 21:34–21:43**, Codex `gpt-5.6-terra`; CX `2026/11/03/rollout-2026-11-03T21-33-54-01a1a1d4-b65a-7d42-8fba-a96f6aad034b.jsonl`.
- **Người dùng:** “tôi đang muốn refactor lại dự án này từ flutter sang react native thì có ổn ko”; tiếp: “tôi đang nhấm tới sử dụng expo CLI để hiển thị trên điện thọaai vầ tôi rất can tính năng OCR”; sau cùng: “ví dụ nếu toi bỏ OCR”.
- **AI:** nhận định đây là rewrite mobile có kiểm soát, backend FastAPI có thể giữ. Với OCR native, AI đề xuất Expo Development Build; khi bỏ OCR, AI nói có thể bắt đầu bằng Expo Go.
- **Kết quả:** đây là bằng chứng người dùng chủ động cân nhắc trade-off OCR/Expo Go, chưa phải quyết định cuối cùng. Quyết định Expo Go 100% được ghi rõ hơn ở mục 10.

### 4. Đặc tả UI từ Flutter làm đầu vào migration

- **27/11/2026 21:44:43**, Antigravity CLI, model chưa xác minh; **AG-M** conversation `f1552b44-72a7-4b6e-856e-d31775329634`, `idx=0,110`.
- **Người dùng:** yêu cầu đọc `bill_tracker/lib/`, `pubspec.yaml`, `l10n.yaml`, đối chiếu PRD/context, rồi lưu hai file `docs/rn_migration/01_DESIGN_SYSTEM_AND_NAV.md` và `02_SCREENS_AND_COMPONENTS.md`, gồm design tokens lấy số chính xác, điều hướng, màn hình/component để rebuild React Native TypeScript.
- **AI:** `idx=110` báo đã tạo hai đặc tả từ mã Flutter và tài liệu; nêu file thứ nhất 321 dòng.
- **Kết quả kiểm được:** cả hai file hiện tồn tại tại [docs/rn_migration](../rn_migration/). Đây là giao việc phân tích source trước migration, không chỉ yêu cầu “viết app”.

### 5. Giao tiếp nối và review migration kit

- **26/11/2026 23:33 và 27/11/2026 00:20**, OpenCode, model assistant xác minh `deepseek-v4.1-flash-free`; **OC** session `ses_de74b7744ffeEHhHnbwz1FhrHp`, message `seq=4,1691`. **26/11/2026 17:16–17:20**, Codex `gpt-6-luna`; CX `2026/11/27/rollout-2026-11-27T00-16-20-01a218db-af57-7512-80e6-c43ff2fc585f.jsonl`.
- **Người dùng → OpenCode:** “đọc tất cả các file md ở bên trong folder docs ròi thực thi thoi”; sau đó giao cụ thể “đồng bộ tài liệu trong `docs/` với trạng thái thật của code và hoàn thiện các phần mobile đang thiếu theo PRD. Đừng chỉ viết báo cáo rồi dừng lại.”
- **Người dùng → Codex:** “quét quanh dự án này […] xem nó có đúng với cấc file markdown ở trong folder docs ko”; rồi “tạo prompt để AI agent của tôi xử lí”. **Codex:** phát hiện docs còn ghi RN chưa tạo trong khi `mobile/` đã có app Expo, và xuất prompt sửa lệch docs/code.
- **Kết quả/giới hạn:** OpenCode có transcript giao việc và một số phản hồi test, nhưng câu trả lời `seq=1679` về backend mô tả TypeORM/MongoDB không khớp kiến trúc FastAPI hiện tại. Đây là ví dụ cần review AI; không dùng câu trả lời đó như sự thật kỹ thuật. `BillSKanner` trong các phiên này là workspace migration được prompt gọi là BillTracker.

### 5a. Thực thi migration kit trong repository BillTracker

- **28/11/2026 08:15–08:41**, Antigravity CLI, model chưa xác minh; **AG-M** conversation `c4a36954-5d7e-4a1b-b52d-d2d0329881a3`, `idx=0,13,14,387`.
- **Người dùng:** “đọc các file md ở trong đường dẫn `docs\billtracker-rn-migration-kit`”; sau phản hồi tóm tắt của AI, người dùng giao “đọc hết các file md đó, và làm theo yêu cầu ở trong đó, làm liên tục ko cần dừng”.
- **AI:** `idx=13` tóm tắt sáu tài liệu và Phase 0; `idx=387` báo đã sửa hai lỗi TypeScript trong `mobile/` và bắt đầu chạy `tsc`, ESLint, Jest.
- **Kết quả/giới hạn:** đây là bằng chứng thực thi bộ prompt migration theo lượt. Ở `idx=387` kiểm thử còn đang chạy, nên không gắn nhãn pass cho các lệnh đó từ thông điệp này.

## D2 — Người dùng review, yêu cầu sửa và kiểm thử

### 6. Review giao diện Flutter và sửa nút thêm giao dịch

- **12/09/2026 14:40–14:51**, Antigravity IDE, model chưa xác minh; **AG-F** `idx=1240,1251,1252,1265`.
- **Người dùng:** “trang này bị chèn lên nhau rồi nè, hãy sửa lại đi”; tiếp: “tôi […] chỉ thấy mỗi lựa chọn nhập tay chứ ko có Product snap hay receipt OCR. Hãy để FloatingActionButton khi ấn vào hiện ra 3 lựa chọn”.
- **AI:** `idx=1251` báo xác định FAB/Scaffold gây chồng giao diện; `idx=1265` báo sửa bottom sheet và điều hướng, ghi “No issues found!”.
- **Kết quả kiểm được:** transcript có vòng phản hồi lỗi UI → AI phân tích/sửa → người dùng phát hiện tiếp luồng thiếu. Không có ảnh chụp trước/sau trong báo cáo để xác nhận hiển thị thực tế; “No issues found!” là kết luận của AI trong phiên.

### 7. Người dùng giới hạn phạm vi khi sửa luồng ảnh

- **17/09/2026 06:22–06:27**, Antigravity IDE, model chưa xác minh; **AG-F** `idx=1266,1276,1309`.
- **Người dùng:** “Giữ nguyên toàn bộ thiết kế giao diện, bố cục và logic xử lý dữ liệu hiện tại”; yêu cầu bấm chụp/quét thì mở Action Sheet chọn **chụp mới** hoặc **tải từ thư viện**, cùng pipeline preview/OCR.
- **AI:** `idx=1276` nhận ra hai màn hình tự mở camera trong `initState`; `idx=1309` báo tạo widget dùng chung `image_source_sheet.dart` và sửa hai màn hình.
- **Kết quả kiểm được:** [image_source_sheet.dart](../../bill_tracker/lib/core/widgets/image_source_sheet.dart), [product_snap_screen.dart](../../bill_tracker/lib/features/product_snap/presentation/screens/product_snap_screen.dart) và [receipt_scan_screen.dart](../../bill_tracker/lib/features/receipt_scan/presentation/screens/receipt_scan_screen.dart) hiện có lời gọi `ImageSourceSheet.show`. Đây là cặp prompt/output có thay đổi source đối chiếu được; chưa xác nhận test thiết bị thật từ nguồn này.

### 8. Người dùng gửi log test để AI sửa lỗi Flutter cũ

- **25/11/2026 12:23–12:48**, Antigravity CLI, model chưa xác minh; **AG-M** conversation `8abba34b-2f90-4cf5-b7bd-9ef52e01789e`, `idx=0,50,236,291,292,300,312`.
- **Người dùng:** ban đầu giao xuất PDF có test; sau đó đổi ưu tiên bằng “ok, vậy skip cái đó đi, làm cái này nè” và giao Household/privacy, kèm `isShared` cho từng giao dịch. Sau khi AI thực hiện, người dùng hai lần nhắc “đọc log ròi xử lí đi”, “đọc log đi”, rồi dán output `flutter analyze && flutter test` tại `idx=300,312`.
- **AI:** `idx=233` báo triển khai Household; `idx=291` nêu đã sửa ba lỗi test theo dấu vết code; `idx=299` nói không có file log mới và yêu cầu dán log.
- **Kết quả/giới hạn:** transcript chứng minh review thực tế và việc đổi phạm vi từ PDF sang Household. AI **không đọc được terminal ngoài** cho đến khi người dùng dán log; không ghi kết quả test cuối cùng là pass chỉ dựa vào các câu “đã sửa”.

### 9. Audit trước, duyệt từng lỗi, rồi mới sửa

- **05/12/2026 16:39–16:58**, Antigravity CLI, model chưa xác minh; **AG-M** conversation `8d2d8d64-63cc-4144-834b-692d5c4d113d`, `idx=148,281,282,413`.
- **Người dùng (`idx=148`):** “CHỈ ĐỌC & CHẠY KIỂM THỬ (CHƯA SỬA CODE)”, nguồn sự thật là source và output lệnh; phân biệt `PASS`/`FAIL`/`UNVERIFIED`.
- **AI (`idx=281`):** báo `backend make check` exit 0, `make test` 91 passed/91.29% coverage; `make test-pg` **UNVERIFIED** do PostgreSQL test chưa chạy; mobile `tsc`, ESLint, Jest 14 suites/50 tests và Expo Doctor 20/20. AI chỉ rõ vấn đề tiền tệ backend dùng `float()` và hai warning `act()`.
- **Người dùng (`idx=282`):** duyệt sửa **AUD-01–07, AUD-09, AUD-10 chỉ kiểm token, AUD-11–14**; tạm bỏ AUD-08, phần dedup của AUD-10, AUD-15. Chỉ định dùng `Decimal`, kiểm contract OpenAPI/client, parser `alertThresholds` và các điểm nhạy cảm khác.
- **AI (`idx=413`):** báo sau sửa `make test` 97 passed/91.71%; Jest 15 suites/58 tests, không còn warning; `make check`, `tsc`, ESLint, Expo Doctor exit 0; OpenAPI vẫn khớp. **Kết quả kiểm được:** [test_audit_regressions.py](../../backend/tests/integration/test_audit_regressions.py) có test AUD-01; các số test ở đây là log do AI tường thuật trong transcript, chưa chạy lại trong nhiệm vụ lập báo cáo. Đây là bằng chứng mạnh cho vòng **audit → người dùng chọn lỗi → AI sửa → AI chạy lại quality gates**.

## D3 — Kiểm soát AI và quyết định kỹ thuật

### 10. Chỉ đọc trước khi sửa đường chạy Expo Go

- **05/12/2026 16:25–16:33**, Antigravity CLI, model chưa xác minh; **AG-M** conversation `8d2d8d64-63cc-4144-834b-692d5c4d113d`, `idx=0,86,87,139`.
- **Người dùng (`idx=0`):** yêu cầu tìm nguyên nhân Gradle “CHỈ ĐỌC”, cấm `expo run:android`, `expo prebuild`, `gradlew`; chỉ xét `mobile/` và script/docs gốc, “Bỏ qua hoàn toàn `bill_tracker/`”.
- **AI (`idx=86`):** báo script `mobile/package.json` còn `expo run:android`/`expo run:ios` là nguyên nhân gọi native build; đưa bằng chứng file/dòng.
- **Người dùng (`idx=87`):** **sau báo cáo** mới duyệt bốn bước: đổi script sang `expo start --go`, kiểm `app.config.ts` trước khi xóa `app.json`, chỉ cập nhật bốn package patch của SDK 58, đồng bộ bốn tài liệu; không nâng major/minor ngoài danh sách.
- **AI (`idx=139`):** báo `tsc`, ESLint, Expo Doctor 20/20, `expo config --json` đã thành công; Jest còn đang chạy tại thời điểm đó. **Kết quả kiểm được:** [mobile/package.json](../../mobile/package.json) hiện có `start`, `android`, `ios` bằng `expo start --go...`. Quyết định Expo Go này đến **sau** prompt migration kit ban đầu vốn nêu Expo Development Build cho ML Kit; không trộn hai trạng thái kỹ thuật khác thời điểm.

### 11. Giới hạn agent chỉ làm tài liệu trong repo hiện tại

- **14/12/2026 21:55**, Codex `gpt-6-luna`; CX `2026/12/14/rollout-2026-12-14T21-55-52-01a2750d-8f52-7e03-9963-11ab6772121e.jsonl`.
- **Người dùng:** yêu cầu thêm 49 commit có nội dung thực tế, nhưng “Không thay đổi source code backend và frontend”, “Không thay đổi giao diện, chức năng, database hay API”, “Không thay đổi dependencies và cấu hình runtime”, “Không tạo commit rỗng”.
- **Kết quả/giới hạn:** đây là bằng chứng giới hạn phạm vi rất rõ. Lịch sử repo hiện có nhiều commit tài liệu cùng ngày; không dùng số commit làm bằng chứng chất lượng code hay mức tham gia của AI.

### 12. Audit cuối kỳ: xác nhận rủi ro kiểm thử và nguồn bằng chứng

- **14/12/2026 22:36–22:52**, Codex `gpt-6-sol`; CX `2026/12/14/rollout-2026-12-14T22-36-48-01a27533-0a16-7ad0-a6fc-76a2726f11fd.jsonl`.
- **Người dùng:** giao Git audit rồi audit theo rubric Vibe Coding, nhấn mạnh ưu tiên ổn định demo, không suy đoán; sau đó yêu cầu kiểm tra merge lịch sử Flutter.
- **AI:** ghi nhận CI mobile qua typecheck/ESLint/Jest nhưng `expo-doctor` trên CI fail và log chi tiết bị từ chối đọc (403), nên không khẳng định nguyên nhân. AI báo local Jest **16/16 suite, 61/61 test pass** trong phiên audit, phân biệt với kết quả CI. Về lịch sử Git, AI báo merge `e529461` có hai parent và tree hash trùng `origin/main` tại thời điểm audit.
- **Kết quả kiểm được:** [RUBRIC_EVIDENCE.md](RUBRIC_EVIDENCE.md), [TEST_REPORT.md](TEST_REPORT.md) và lịch sử Git chứa các tài liệu audit. Số test là kết quả phiên 14/12, không thay thế cho số test phiên 05/12; trạng thái CI có thể khác trạng thái local.

## Giới hạn bằng chứng

1. Transcript chứng minh **ai giao việc, AI đã trả lời gì, và agent nói đã chạy lệnh gì**. Chỉ một số kết quả được đối chiếu thêm với file/source còn tồn tại. Không thể quy từng dòng code cho một model chỉ bằng transcript.
2. Các nguồn lưu nhiều trạng thái cùng tên BillTracker ở các workspace khác thời điểm. `BillSKanner` là bản migration liên quan, nhưng không mặc định mọi file của nó đã vào repository hiện tại.
3. Model Codex và OpenCode nêu trên có metadata xác minh. Model Antigravity chưa xác minh. Không suy ra model từ tên ứng dụng hay thời gian.
4. Báo cáo này không chạy lại build/test và không sửa transcript hoặc source. Nó bổ sung bằng chứng phiên cho [RUBRIC_EVIDENCE.md](RUBRIC_EVIDENCE.md) và [AI_REVIEW_LOG.md](AI_REVIEW_LOG.md); các tài liệu đó phản ánh thời điểm audit trước khi tìm được lịch sử phiên.
5. Đã kiểm tra thêm dấu vết Claude Code, Kilo, Manicode, T3Code và GitHub Copilot trong các vùng lưu lịch sử người dùng. Không thấy transcript BillTracker có thể trích dẫn thêm; dấu vết Kilo/T3Code tìm được là log hoặc metadata/cache, không đủ cặp prompt–phản hồi để đưa vào bảng bằng chứng.
