# Bắt đầu sử dụng bộ tài liệu migration BillTracker

Bộ tài liệu này hướng dẫn AI coding agent chuyển mobile app từ Flutter sang React Native, đồng thời giữ lại backend FastAPI đang có.

## Các file trong bộ tài liệu

| File | Dùng để làm gì |
|---|---|
| `PRD.md` | Product + technical requirements cho cả mobile frontend và FastAPI backend; có acceptance criteria, API, data, privacy, test và roadmap |
| `AGENTS.md` | Luật bắt buộc cho coding agent: kiến trúc, bảo mật, Git, skill discovery, test và handover |
| `MASTER_AGENT_PROMPT.md` | Prompt chính để giao nhiệm vụ migration cho Antigravity/Codex/Claude Code/OpenCode hoặc agent tương đương |
| `PROJECT_CONTEXT_RN_MIGRATION.md` | Context tổng hợp: hệ thống hiện tại, API, tính năng, lỗi đã biết, kiến trúc đích và những điểm chưa xác minh |
| `handover-brief-context.md` | Bộ nhớ làm việc bền vững; agent phải cập nhật sau từng step và trước khi compaction/restart |

## Cách đưa vào repository

1. Giải nén bộ tài liệu vào thư mục gốc BillTracker.
2. Đặt `AGENTS.md`, `PRD.md`, `PROJECT_CONTEXT_RN_MIGRATION.md`, `handover-brief-context.md` và `MASTER_AGENT_PROMPT.md` tại root.
3. **Không ghi đè `PROJECT_CONTEXT.md` cũ.** File cũ mô tả Flutter baseline và vẫn cần cho migration.
4. Mở coding agent tại repository root, bảo đảm agent đọc được các file trên.
5. Dán nội dung `MASTER_AGENT_PROMPT.md` làm nhiệm vụ đầu tiên.

## Cách vận hành agent

- Lượt chạy đầu tiên chỉ thực hiện **Phase 0 — Discovery & baseline**. Agent phải khảo sát Git, source, tests, database path, app identifiers, media paths, skills và dependency compatibility. Chưa được scaffold React Native hoặc sửa backend hàng loạt.
- Sau khi Phase 0 hoàn tất, đọc `docs/migration/phase-0-discovery.md` và review các ADR/đề xuất trước khi cho agent tiếp tục.
- Các lượt sau, yêu cầu agent tiếp tục từ `handover-brief-context.md`, thực hiện milestone kế tiếp trong PRD. Agent không cần làm lại những bước đã hoàn tất nếu không có bằng chứng cần thiết.
- Nếu agent compaction hoặc hết context, mở context mới tại cùng repository và yêu cầu đọc `AGENTS.md`, `PRD.md`, `PROJECT_CONTEXT_RN_MIGRATION.md` và `handover-brief-context.md`, rồi tiếp tục từ mục **Next action**.
- Sau mỗi milestone, kiểm tra diff, test/build report và handover trước khi chuyển bước.

Prompt tiếp tục ngắn gọn có thể dùng:

```text
Read AGENTS.md, PRD.md, PROJECT_CONTEXT_RN_MIGRATION.md and handover-brief-context.md in full. Verify the working tree, then resume from the exact Next action in the handover. Complete only the next bounded milestone from PRD.md, use relevant installed agent skills, run and report the required tests, and update handover-brief-context.md before ending. Do not redo completed work or delete the legacy Flutter app.
```

## Quyết định kỹ thuật quan trọng

- Đích đề xuất: Expo SDK 58 + React Native 0.88 + TypeScript strict, dùng Expo Development Build để tích hợp native ML Kit. Đây là baseline được kiểm tra theo nguồn chính thức tại ngày 26/11/2026; agent vẫn phải xác nhận package compatibility khi bắt đầu.
- `/backend` vẫn là backend canonical. Không xây backend mới bằng Node.js.
- Flutter được giữ nguyên làm nguồn tham chiếu cho đến khi RN parity, data migration và release gate được chấp nhận.
- Agent phải kiểm tra database filename/path, Android application ID, iOS bundle ID và tình trạng dữ liệu người dùng trước khi thiết kế importer.
- Các ML Kit packages trong PRD là ứng viên cần spike, không phải dependency đã được xác nhận tương thích.

