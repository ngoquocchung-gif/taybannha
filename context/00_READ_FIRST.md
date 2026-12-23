# CONTEXT — ĐỌC VÀ NẠP TRƯỚC KHI BẮT ĐẦU DỰ ÁN

Thư mục `context/` chứa các tài liệu nền tảng dành cho AI coding assistant. Khi bắt đầu một project mới hoặc một phiên làm việc mới không có project memory, hãy nạp/đọc toàn bộ các file trong thư mục này trước khi yêu cầu sửa code. Sau đó mới cung cấp các file source cụ thể theo chức năng.

## Thứ tự đọc bắt buộc

1. `context/00_READ_FIRST.md` — mục đích và thứ tự sử dụng bộ context.
2. `context/PROJECT_RULES.md` — quy tắc làm việc, chọn file, cập nhật tài liệu và đóng gói ZIP.
3. `context/AI_CONTEXT_CORE.md` — kiến trúc lõi và các hợp đồng tích hợp.
4. `context/APP_CODE_MAP.md` — bản đồ chức năng, module, dependency và danh sách file cần đọc theo yêu cầu.

## Cách dùng khi bắt đầu project

- **Claude Code trong workspace:** mở dự án tại thư mục gốc. File `CLAUDE.md` ở root sẽ tự nạp các tài liệu trong `context/` bằng cú pháp import của Claude Code.
- **Chat/AI không có quyền truy cập workspace:** upload bộ `context/` trước (có thể upload `Vozneli_CONTEXT_UPLOAD.zip`), sau đó chỉ upload các file source mà bản đồ chỉ định.
- **Không upload toàn bộ source code theo mặc định.** Dùng `APP_CODE_MAP.md` để chọn file theo tính năng; yêu cầu thêm dependency khi có bằng chứng cần thiết.

## Phạm vi

Các file trong `context/` là hướng dẫn cho AI và bản đồ nội bộ dự án, không phải source code chạy trong APK. Các hướng dẫn sử dụng app, chính sách quyền riêng tư và tài liệu phát hành dành cho người dùng vẫn nằm trong `docs/` để giữ nguyên đường dẫn và liên kết hiện có.

## Quy tắc duy trì

Khi thay đổi cấu trúc hoặc hợp đồng kỹ thuật, Claude phải cập nhật tài liệu tương ứng trong `context/`. Không tự suy diễn quan hệ chưa kiểm chứng; ghi `CHƯA XÁC MINH` khi cần. Sau các thay đổi source code, giao ZIP các tệp thay đổi theo mục 11 của `PROJECT_RULES.md`.
