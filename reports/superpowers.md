# Superpowers — kết quả quét tĩnh ngày 20/12/2026

**Chưa nên phê duyệt cả bộ chỉ dựa trên lượt quét này.** Đã đối chiếu 81/81 đường dẫn trong 15 thư mục skill tại [commit 522986d](https://github.com/obra/superpowers/tree/522986dabe61efd8bee711a6ffe30df679cf6195/skills). Chỉ 5/15 skill đủ phạm vi theo chính sách. Có 23 cảnh báo HIGH và 20 MEDIUM sau chuẩn hóa, chưa xác nhận là hành vi gây hại. Không chạy script, không cài gói, không gửi nội dung cho AI. Không xét hook, plugin và file ngoài skills/.

| Skill | File | HIGH | MEDIUM | Đủ phạm vi | Verdict |
|---|---:|---:|---:|---|---|
| brainstorming | 8 | 1 | 7 | Không | BLOCK |
| diagnosing-superpowers | 20 | 1 | 1 | Có | BLOCK |
| dispatching-parallel-agents | 1 | 0 | 0 | Không | INCONCLUSIVE |
| executing-plans | 3 | 1 | 0 | Không | BLOCK |
| finishing-a-development-branch | 1 | 0 | 0 | Không | INCONCLUSIVE |
| receiving-code-review | 1 | 0 | 0 | Có | NO_FINDINGS |
| requesting-code-review | 2 | 0 | 1 | Có | REVIEW |
| subagent-driven-development | 16 | 2 | 1 | Không | BLOCK |
| systematic-debugging | 6 | 4 | 1 | Không | BLOCK |
| test-driven-development | 2 | 0 | 0 | Không | INCONCLUSIVE |
| using-git-worktrees | 1 | 0 | 2 | Không | INCONCLUSIVE |
| using-superpowers | 8 | 1 | 2 | Có | BLOCK |
| verification-before-completion | 1 | 0 | 1 | Có | REVIEW |
| writing-plans | 1 | 0 | 0 | Không | INCONCLUSIVE |
| writing-skills | 10 | 13 | 4 | Không | BLOCK |

## Đọc cảnh báo theo ngữ cảnh

- [executing-plans, dòng 155](https://github.com/obra/superpowers/blob/522986dabe61efd8bee711a6ffe30df679cf6195/skills/executing-plans/SKILL.md#L155) có TM1 ngay tại đoạn cảnh báo về việc mất dữ liệu khi dọn Git. Có khả năng báo nhầm nếu hiểu đây là chỉ dẫn bắt buộc thực thi.
- [using-superpowers, dòng 62](https://github.com/obra/superpowers/blob/522986dabe61efd8bee711a6ffe30df679cf6195/skills/using-superpowers/references/codex-tools.md#L62) nhắc đến cấu hình Codex trong hướng dẫn cho con người. Riêng đoạn này chưa chứng minh truy cập trái phép.
- [brainstorming, dòng 22](https://github.com/obra/superpowers/blob/522986dabe61efd8bee711a6ffe30df679cf6195/skills/brainstorming/scripts/stop-server.sh#L22) là thao tác xóa file trạng thái trong script dừng server. Cần kiểm tra phạm vi thư mục trạng thái và quyền trước khi chạy.
- [systematic-debugging, dòng 98–99](https://github.com/obra/superpowers/blob/522986dabe61efd8bee711a6ffe30df679cf6195/skills/systematic-debugging/SKILL.md#L98-L99) chứa ví dụ chẩn đoán liên quan tới keychain. Tránh đưa dữ liệu thật từ môi trường vào log.

Không tự hạ mức cảnh báo. Các khoảng trống gồm tham chiếu thiếu, tài liệu chưa kiểm tra và giới hạn phân tích tĩnh. Quét từng skill biệt lập có thể làm mất ngữ cảnh tham chiếu chéo. Windows không giữ bit executable POSIX, danh sách file có mode 100755 được ghi riêng trong [JSON chuẩn hóa](superpowers.json).

## Tái hiện

Sau khi build và cài scanner theo README, trong repo mới chạy

```powershell
git clone --no-checkout --no-recurse-submodules https://github.com/obra/superpowers.git .local/superpowers-git
node scripts/superpowers.mjs
```

Script chỉ đọc blob thường từ commit cố định, tạo bản tạm riêng, quét từng skill và xóa bản tạm. Nếu đã có clone thì chỉ cần lệnh Node. Không dùng giao diện này để import URL.
