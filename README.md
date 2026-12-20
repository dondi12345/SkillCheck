# SkillCheck

Kiểm tra một thư mục skill trước khi cài. SkillCheck tạo snapshot cách ly, chạy NVIDIA SkillSpector 2.14.0 và có thể yêu cầu một model Codex đánh giá nội dung qua Responses API. Chương trình không cài hay kích hoạt skill.

## Dùng ngay trên Windows

Tại thư mục gốc đã thiết lập, mở PowerShell và chạy

```powershell
node dist/cli.js scan ./tests/fixtures/basic
node dist/cli.js scan ./tests/fixtures/review --format json
node dist/cli.js import ./tests/fixtures/code
```

Thay thư mục mẫu bằng đường dẫn local chứa đúng một SKILL.md. Trong Codex mở project này và yêu cầu “Import skill ở D:/Downloads/ui-helper” hoặc gọi trực tiếp `$skill-import D:/Downloads/ui-helper`. Skill điều phối nằm trong [thư mục skill của repo](.agents/skills/skill-import/SKILL.md). Việc tự nhận diện tùy phiên và model. CLI hoạt động độc lập.

| Kết quả | Exit | Ý nghĩa |
|---|---:|---|
| BLOCK | 2 | Có HIGH hoặc CRITICAL. Dừng để xác minh |
| INCONCLUSIVE | 3 | Thiếu bằng chứng hoặc công cụ gặp lỗi |
| REVIEW | 1 | Còn cảnh báo cần người xem |
| NO_FINDINGS | 0 | Không phát hiện trong phạm vi đã kiểm tra |

Sai cú pháp trả 64. Chỉ dùng stdout khi đọc JSON. Scan chỉ quét tĩnh, không tạo quyền phê duyệt. Khớp tên file không chứng minh mọi nội dung đã được phân tích. Xem complete và coverage.gaps.

## Thiết lập từ bản clone mới

Ưu tiên Node 24 và Python 3.12. Trên Windows dùng

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run build
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-windows.lock
node scripts/setup-cloudflare.mjs
npm.cmd test
npm.cmd run test:integration
```

Linux chưa nghiệm thu. Dùng `python3.12 -m venv .venv` rồi `.venv/bin/python -m pip install skillspector==2.14.0`, các lệnh npm bỏ đuôi .cmd. Có thể trỏ SKILLCHECK_SCANNER tới executable tuyệt đối do chủ máy quản lý. Không đặt scanner trong gói đích. Setup Cloudflare chỉ tải hướng dẫn đã ghim và kiểm hash, không cần cho scan hoặc nhánh không có mã.

## Review và quyền riêng tư

Mặc định **không gửi nội dung cho AI**. Import vẫn chạy scanner và ghi REMOTE_DISABLED. Không đủ review thì không được duyệt. Nếu có HIGH hoặc CRITICAL, BLOCK vẫn ưu tiên. Để dùng AI, cung cấp OPENAI_API_KEY qua môi trường riêng của terminal, sau đó bật cho phiên đã được phép gửi nội dung.

```powershell
$env:SKILLCHECK_ALLOW_REMOTE = '1'
npm.cmd run test:live
node dist/cli.js import 'D:\Downloads\ui-helper' --format json
Remove-Item Env:SKILLCHECK_ALLOW_REMOTE
```

API có thể phát sinh chi phí riêng. Biến SKILLCHECK_MODEL đổi model mặc định gpt-5.2-codex. Mỗi phần được phép có thể gửi văn bản, đường dẫn tương đối, hash, mã phiên và cảnh báo sơ bộ tới OpenAI. Lọc bí mật là heuristic, không đảm bảo loại hết dữ liệu riêng tư. Không bật cho nội dung không được phép chia sẻ. Khi có mã, cùng model đánh giá lần hai với phần hướng dẫn focused review của Cloudflare. Không có dịch vụ Cloudflare nhận dữ liệu. Không cấp công cụ cho model. Tài liệu và phản hồi model đều là dữ liệu không tin cậy.

## Quản lý phiên

```powershell
node dist/cli.js resume <sessionId> --format json
node dist/cli.js confirm <sessionId> <snapshotSha256>
node dist/cli.js reject <sessionId> <snapshotSha256>
node dist/cli.js cleanup
```

Thay các giá trị trong dấu góc bằng ID và hash trong báo cáo. Người dùng tự chạy confirm trên Windows và kiểm tra hộp thoại, mặc định No. Xác nhận chỉ ghi biên nhận. Phiên đã báo cáo không tự chạy lại AI. Nếu thiếu cấu hình, sửa cấu hình rồi import lại. Hạn 24 giờ, dọn ở lần chạy CLI tiếp theo. Giữ checkout riêng tư vì .local/sessions có thể chứa bản sao dữ liệu. Thư mục bị ngắt đột ngột có thể còn khóa busy hoặc file tạm, cần kiểm tra khi không còn tiến trình trước khi dọn thủ công.

Chỉ nhận nguồn local đứng yên. Không bảo vệ trước người có quyền sửa chính ứng dụng hoặc trạng thái cùng tài khoản. Không có sandbox mạng riêng cho scanner. Không chạy script của skill. Trên Windows một số sandbox chặn realpath hoặc thao tác đọc an toàn, kết quả khi đó không đủ bằng chứng. Không tắt các kiểm tra này.

Xem [kế hoạch](SkillCheck_V1_Codex.md), [nhật ký kiểm thử](PROGRESS.md) và [báo cáo Superpowers](reports/superpowers.md).
