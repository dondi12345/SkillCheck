# SkillCheck V1 — Kế hoạch đã hiệu chỉnh

## Mục tiêu và giới hạn

Nhận một thư mục local đứng yên có SKILL.md ở gốc. Cách ly, kiểm kê, quét tĩnh, review nội dung, phân loại và chờ người dùng. Không cài, chạy, giải nén hoặc tự nạp skill. Import local giữ phạm vi một thư mục. Hai công cụ MCP skillcheck_github và skillcheck_next hỗ trợ URL gốc GitHub công khai, ghim HEAD, duyệt từng skill và tổng hợp báo cáo. Không checkout hay phân tích toàn bộ repo.

## M0 và M0.5 — Kiểm chứng nền tảng

- Windows là nền tảng nghiệm thu chính. Dùng Node 24, TypeScript strict ESM, Zod, node:test và venv Python 3.12. Hỗ trợ lệnh CLI trên Node 20.17 hiện có. Khóa npm và dependency Python cho Windows.
- Kiểm tra SkillSpector 2.14.0 trên mẫu vô hại và mẫu văn bản P1, PE3. Windows không hỗ trợ ghi --output an toàn nên nhận JSON qua stdout có giới hạn. Giữ phát hiện hợp lệ cả khi scanner trả mã 1. Nếu sandbox chặn mở file an toàn, không hạ yêu cầu kiểm tra.
- Kiểm tra riêng khả năng gọi skill bằng prompt tiếng Việt, phiên Codex thật cho nhánh YES và NO, và giao diện phê duyệt. Không coi mock là xác nhận tích hợp thật. Khi chưa đủ bằng chứng, không chấp nhận phê duyệt.
- Chính phiên Codex hiện tại điều phối và review. Import và resume thông báo AWAITING_CODEX khi cần nhận định. Packet chỉ trả dữ liệu đã lọc, submit nhận JSON qua stdin. CLI không gọi model riêng. Giới hạn tool của reviewer là quy ước làm việc, không phải sandbox độc lập.

## M1 — Chính sách

Áp dụng theo thứ tự. HIGH hoặc CRITICAL hợp lệ luôn BLOCK (exit 2), kể cả khi thiếu dữ liệu. Thiếu bằng chứng, lỗi hoặc schema lạ là INCONCLUSIVE (3). Còn phát hiện là REVIEW (1). Đủ phạm vi và không phát hiện là NO_FINDINGS (0). Sai cú pháp trả 64. Không suy ra an toàn từ điểm hay exit code. Quyết định tách khỏi verdict.

## M2 — Intake và cách ly

- Tối đa 200 file, 600 entry, 12 cấp, 1.000.000 byte/file và 5 MiB tổng. Không theo symlink hoặc junction, từ chối hardlink, tên nguy hiểm, trùng tên sau chuẩn hóa, skill lồng và thư mục tự nạp đã biết.
- Kiểm tra danh tính và kích thước file trước, trong và sau sao chép. Hash SHA-256 manifest sắp theo đường dẫn tương đối, cờ thực thi POSIX, hash nội dung và số byte. So sánh nguồn với snapshot trước review và trước phê duyệt. Windows không giữ bit executable của Git nên xét cả shebang, phần mở rộng và nội dung.
- Phiên nằm ở .local/sessions trong bản checkout riêng tư. Cập nhật bằng rename, khóa độc quyền từng phiên, hết hạn 24 giờ. Dọn khi lệnh tiếp theo chạy hoặc cleanup. Không dịch vụ nền. Giả định tài khoản, repo, cấu hình, scanner và thư mục trạng thái đáng tin cậy. Không cam kết chống tiến trình độc hại cùng tài khoản, mọi loại reparse point hoặc nguồn đang bị sửa đồng thời.

## M3 — Scanner

Dùng executable tuyệt đối ngoài nguồn, argv riêng, không shell, không stdin, CWD riêng và danh sách biến môi trường tối thiểu. Timeout 90 giây, stdout 10 MiB, stderr 1 MiB. Không ghi raw report. Kiểm tra version, chế độ, trạng thái, số file, kích thước, đường dẫn, ledger, exclusions, suppressed và từng issue. Phân biệt file khớp với file đã phân tích đủ. Không đảm bảo chặn mạng ở cấp OS.

## M4 và M5 — Review có giới hạn

- Luôn thử AI sau quét kể cả khi không có issue. Chỉ đọc packet trong phiên được người dùng cho phép. Chặn cả file nếu nghi có bí mật, nhị phân hoặc không đọc được. Lọc heuristic không phát hiện được mọi bí mật. Không đưa nguồn riêng tư chưa được phép vào cuộc trò chuyện.
- Chia mỗi phần tối đa 6.000 đơn vị UTF-16, tối đa bốn phần/yêu cầu và 192.000 byte nội dung mỗi lượt review. Đây là ngân sách byte bảo thủ thay cho đếm token chính xác. Tối đa 40 phát hiện sơ bộ trong prompt và 65.536 byte JSON mỗi lần submit. Phần thiếu được ghi nhận, không được duyệt.
- Xác thực sessionId, snapshotSha256, stage, packetId, ID từng phần, file và dòng, lưu nhãn phiên, mục đích, gaps, phạm vi, nguồn và mức cao nhất. Schema submit không nhận quyết định. Chỉ ghi các phần đã đọc trọn, yêu cầu gaps cho phần còn thiếu. Xem schema trong src/review.ts và src/policy.ts.
- YES khi có bằng chứng thực thi từ manifest, nội dung, scanner hoặc AI. Chạy lượt review thứ hai với nguyên tắc focused review đã kiểm hash từ Cloudflare. Đây là cùng model với hướng dẫn khác. NO chỉ khi đủ bằng chứng, ghi SKIPPED_NO_CODE. UNKNOWN ngăn phê duyệt. Không chạy workflow full audit.
- Cloudflare security-audit-skill ghim ff8913ca900023b4b50b7d0db54fb9c321d7d29f. Chỉ lấy phần Require a boundary and result từ SKILL.md, không chạy script đi kèm.

## M6 — Báo cáo và quyết định

Luồng QUARANTINED → SCANNED (AWAITING_CODEX trong lúc chờ) → PENDING → CLOSED. Resume đọc lại báo cáo đã hoàn tất. Khi có lỗi review, tạo phiên mới sau khi khắc phục. Chỉ duyệt REVIEW hoặc NO_FINDINGS đầy đủ có reviewer thật, qua hộp thoại Windows mặc định No. Từ chối sai hash, sai phiên và quyết định lặp. Hết hạn hoặc thay đổi làm mất hiệu lực. Xóa snapshot và giữ biên nhận tối thiểu. Linux chưa hỗ trợ xác nhận. Hộp thoại không xác thực danh tính cấp hệ điều hành.

## Nghiệm thu

Chạy npm ci, npm run build, npm test, npm run test:integration. Chạy npm run test:handoff để kiểm tra giao thức bằng phản hồi fixture. Thử prompt tự nhiên, gọi rõ skill, không tạo phiên cho câu hỏi lý thuyết. Kiểm tra các nhánh quyết định, JSON sai, thiếu file, lỗi scanner, timeout, hủy, thay nội dung, Unicode, liên kết, chạy song song và cleanup. Báo riêng những bước chưa xác minh trong PROGRESS.md.
