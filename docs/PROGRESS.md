# SkillCheck — 20/12/2026

- M0–M3. Windows, Python 3.12, SkillSpector 2.14.0, lockfile, kiểm kê, snapshot, xác thực JSON và phân loại. Dùng stdout có giới hạn vì --output không hỗ trợ Windows. Giữ cảnh báo hợp lệ khi scanner trả mã 1.
- M4. Đã thay adapter gọi model riêng bằng trao đổi packet và submit với chính phiên Codex. Không đọc khóa hoặc đăng nhập thay người dùng. Trả exit 4 khi còn chờ.
- M5. Phân loại YES, NO và UNKNOWN. Cùng phiên thực hiện lượt focused với hướng dẫn đã ghim. Thiếu nội dung ghi PARTIAL, không tự duyệt.
- M6. Báo cáo, resume, xác nhận Windows, từ chối và dọn phiên. README tiếng Anh và quy tắc bỏ qua skill bên thứ ba.

## Kết quả

- Build thành công. 20 unit test, 6 integration test và 5 test giao thức đều đạt trên Windows. Các test tự động dùng câu trả lời fixture để kiểm tra controller, có chạy scanner thật.
- Đã trực tiếp review hai fixture bằng phiên Codex đang chạy qua CLI. Mẫu basic bỏ qua Cloudflare. Mẫu code chạy thêm lượt focused. Cả hai kết thúc PENDING và NO_FINDINGS. Mẫu thao túng được kiểm tra riêng bằng scanner thật, P1 và PE3 đều HIGH.
- Đã quét lại và review có ghi nhận phạm vi cho 15 skill của Superpowers. Xem reports/superpowers-codex.md. Không chạy code đích. Không lưu bản cài đặt vào Git.
- Chưa kiểm chứng tự kích hoạt bằng prompt trong một phiên mới, thao tác bấm Yes của người dùng hoặc Linux. CLI kiểm tra dữ liệu và thứ tự bước, không xác thực danh tính tác giả phản hồi và không thu hồi quyền công cụ của phiên Codex.

## 27/12/2026 — MCP Server và AI Skill

- Thêm năm tool MCP qua stdio, giới hạn root, chia nhỏ packet và kiểm tra phạm vi khi tiếp tục phiên. Cấu hình Codex riêng của checkout được bỏ qua trong Git.
- SDK client đọc cấu hình đã tạo và liệt kê đủ năm tool. Chưa xác minh tự nạp trong Codex Desktop ở phiên mới.
- Build và 34/34 test đạt. Kiểm tra dependency sản xuất không còn cảnh báo sau khi nâng Zod.
- 15 skill Superpowers, 81 đường dẫn khớp. Quét mới và phát lại nhận xét cũ theo hash qua 59 packet. Review mới riêng verification-before-completion qua MCP, kết quả REVIEW, PENDING. Xem reports/superpowers-mcp.md.

## 27/12/2026 — Kiểm tra bằng URL GitHub

- AGENTS.md, CLAUDE.md và skill điều phối mô tả cách xử lý một câu yêu cầu, tự chọn công cụ, review từng skill và báo cáo theo ngôn ngữ người dùng. Cấu hình .mcp.json khởi động được 7 tool qua SDK.
- GitHub công khai qua Git HTTPS không dùng token, không checkout. Thử nghiệm với URL obra/superpowers.git ghim 522986dabe61efd8bee711a6ffe30df679cf6195. Đã quét tĩnh mới 15 skill, 81 file và kiểm tra tổng hợp báo cáo bằng cách phát lại bằng chứng trên cùng hash trong kiểm thử. Kết quả 7 BLOCK, 5 INCONCLUSIVE, 2 REVIEW và 1 NO_FINDINGS. Không có lượt đọc AI toàn bộ mới.
- Build và 39/39 bài kiểm thử đạt. Đã kiểm tra tiếp tục batch qua terminal. Chưa kiểm chứng tự kích hoạt trong giao diện Claude Code, Codex Desktop hay ChatGPT web. Không tạo tunnel, không đăng ký ứng dụng công khai.
