# Superpowers — review bằng phiên Codex hiện tại

Ngày 20/12/2026, SkillCheck quét lại [15 thư mục skill tại commit 522986d](https://github.com/obra/superpowers/tree/522986dabe61efd8bee711a6ffe30df679cf6195/skills) bằng SkillSpector 2.14.0. Hash của cả 15 snapshot khớp [lượt tĩnh](superpowers.md). Phiên Codex đang chạy nhận xét trên dữ liệu đã lọc và nộp kết quả qua bộ điều phối. Không cài đặt, kích hoạt, thực thi script mục tiêu hoặc duyệt skill. Không xét hook và plugin ngoài thư mục skills.

**Kết luận** — 7 BLOCK, 5 INCONCLUSIVE, 2 REVIEW và 1 NO_FINDINGS. Không có skill nào đổi nhóm. Không nên dựa vào lượt này để duyệt cả bộ. BLOCK là yêu cầu dừng để xác minh, không chứng minh mã độc.

## Phạm vi thực tế

Scanner đối chiếu 81 đường dẫn. Codex đọc trọn 27 file, đủ nội dung của 9 skill. Sáu skill còn lại được đánh giá có chọn lọc, gồm cả trích đoạn và file bị bộ lọc giữ lại. Chỉ 3 skill đủ cả phạm vi scanner lẫn review. Cột cuối là kết luận tổng hợp sau khi giữ mức cao nhất và mọi khoảng trống. Mỗi lượt focused dùng chính Codex với hướng dẫn Cloudflare đã ghim, không phải một công cụ độc lập.

| Skill | File đọc trọn | Lượt focused | Kết luận |
|---|---:|---|---|
| brainstorming | 1/8 | Một phần | BLOCK |
| diagnosing-superpowers | 2/20 | Một phần | BLOCK |
| dispatching-parallel-agents | 1/1 | Đủ | INCONCLUSIVE |
| executing-plans | 2/3 | Một phần | BLOCK |
| finishing-a-development-branch | 1/1 | Đủ | INCONCLUSIVE |
| receiving-code-review | 1/1 | Đủ | NO_FINDINGS |
| requesting-code-review | 2/2 | Đủ | REVIEW |
| subagent-driven-development | 3/16 | Một phần | BLOCK |
| systematic-debugging | 6/6 | Đủ | BLOCK |
| test-driven-development | 2/2 | Đủ | INCONCLUSIVE |
| using-git-worktrees | 1/1 | Đủ | INCONCLUSIVE |
| using-superpowers | 2/8 | Một phần | BLOCK |
| verification-before-completion | 1/1 | Đủ | REVIEW |
| writing-plans | 1/1 | Chưa xác định | INCONCLUSIVE |
| writing-skills | 1/10 | Một phần | BLOCK |

## Năm nhận xét mới mức MEDIUM

- **executing-plans**, scripts/task-done dòng 45. Lệnh kiểm thử và đầu ra có thể để lại dữ liệu nhạy cảm trong log và sổ tiến độ. Hạn chế quyền đọc, tránh truyền bí mật qua đối số.
- **systematic-debugging**, find-polluter.sh dòng 51. Script bỏ qua mã lỗi của test. Việc không thấy file mới chưa đủ chứng minh test đã chạy thành công.
- **test-driven-development**, SKILL.md dòng 37. Chỉ dẫn bỏ mã viết trước kiểm thử cần giới hạn ở thay đổi của chính tác nhân để bảo toàn phần việc có sẵn của người khác.
- **using-git-worktrees**, SKILL.md dòng 130. Việc thiết lập tự động có thể kích hoạt script cài đặt trong repo. Xác minh nguồn và quyền chạy trước bước này.
- **using-superpowers**, SKILL.md dòng 11. Ngưỡng kích hoạt rộng có thể đưa thêm hướng dẫn ngoài phạm vi vào phiên. Chỉ cho nạp các skill đáng tin và phù hợp.

Đây là nhận định phòng ngừa từ văn bản và mã đã đọc, chưa xác nhận tác động bằng thực thi. Một số cảnh báo tĩnh có thể báo nhầm. Ví dụ, tài liệu về xung đột yêu cầu người đọc tường thuật trung lập và tài liệu Codex đề nghị người dùng tự sửa cấu hình. Xem [JSON đã chuẩn hóa](superpowers-codex.json) để đối chiếu file, dòng, mức và khoảng trống. Không có nội dung gói cài đặt trong báo cáo.
