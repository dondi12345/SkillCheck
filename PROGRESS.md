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
