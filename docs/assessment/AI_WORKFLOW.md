# Quy trình giao việc AI và bằng chứng

`docs/billtracker-rn-migration-kit/MASTER_AGENT_PROMPT.md:3,21,66-78,91-98,131-155` là prompt giao việc có thể kiểm chứng: yêu cầu đọc PRD/context/AGENTS, chia phase, lập baseline, thêm test, chạy typecheck/lint/test, cập nhật handover và không tuyên bố test chưa chạy. `docs/billtracker-rn-migration-kit/AGENTS.md` và `.agents/skills/` bổ sung ràng buộc theo lĩnh vực. `docs/adr/001-react-native-expo-stack.md:9-28` ghi quyết định kiến trúc. Đây là bằng chứng **thiết kế workflow**, không chứng minh prompt đã được dùng nguyên văn trong từng phiên.

Quy trình có thể trình bày: (1) người phát triển nêu mục tiêu/tiêu chí chấp nhận theo PRD; (2) AI khảo sát source và baseline; (3) người phát triển review diff, đối chiếu ADR, API, quyền riêng tư; (4) chạy test phù hợp; (5) ghi commit và handover; (6) chỉ công bố kết quả đã xác minh. Từng bước là quy trình thể hiện trong prompt, còn việc thực thi lịch sử từng phiên chưa có transcript.

Ba mốc review cụ thể qua Git: `29d2e72` có sửa ID và test; `608e22e` sửa luồng offline; `a12538c` chỉnh demo. Không khẳng định AI là tác giả code chỉ từ commit author.
