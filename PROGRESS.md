# SkillCheck V1
- M0 — Kiểm tra Windows, Node 20.17 và Node 24 cục bộ, Python 3.12, ghim SkillSpector 2.14.0 và Cloudflare ff8913ca900023b4b50b7d0db54fb9c321d7d29f.
- M0.5 — Tách review qua Responses API không cấp tool. Không dùng phiên Codex có shell làm reviewer. Kết quả xác minh bên dưới.
- M2 — Kiểm kê, giới hạn, kiểm tra liên kết, tạo và đối chiếu snapshot.
- M1 — Schema, phân loại theo mức cao nhất, gộp nguồn và trạng thái thiếu bằng chứng.
- M3 — Windows không hỗ trợ --output của SkillSpector. Đọc stdout có giới hạn. Mã 1 có thể kèm JSON hợp lệ, đã sửa adapter để giữ cảnh báo và kiểm thử hồi quy.
- M4 — Skill điều phối, import, resume, Responses API với tools rỗng và tool_choice none. Giới hạn nội dung và xác minh ID từng phần.
- M5 — YES, NO, UNKNOWN, hướng dẫn Cloudflare đã tải và xác minh hash, kiểm thử nhánh bằng mock.
- M6 — Báo cáo tiếng Việt và JSON, thời hạn 24 giờ, confirm trên Windows, reject, cleanup, README.

## Nghiệm thu Windows ngày 20/12/2026

- npm ci, build và 21/21 unit test, 6/6 integration test đạt tại checkout đích. Các test tích hợp dùng scanner thật cho CLI, nguồn Unicode, phiên và chạy đồng thời. Một test thay tiến trình bằng mock để kiểm tra biến môi trường, payload hỏng, quá kích thước và exit khác 0. Review trong test phiên dùng mock.
- Python 3.12.4, SkillSpector 2.14.0. Mẫu checklist NO_FINDINGS, mẫu thao túng chỉ dẫn BLOCK với P1 và PE3 đều HIGH, mẫu Python NO_FINDINGS ở bước tĩnh. Kiểm tra có phân biệt sandbox không hỗ trợ thao tác đọc file an toàn của Windows.
- Đã chạy quét tĩnh Superpowers bằng Node 24.24.0 tại hai checkout. Báo cáo JSON giống nhau từng byte. Xem reports/superpowers.md.
- Chưa có OPENAI_API_KEY nên không chạy test:live. Đã kiểm tra request bằng transport giả và đường lỗi khi không bật remote. Chưa xác minh tự chọn skill từ prompt thật, kết quả AI thật, focused review thật, thao tác bấm Yes của người dùng hoặc Linux. Không tạo quyết định duyệt thật trong test.
