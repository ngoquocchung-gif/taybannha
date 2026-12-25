# Thư viện cộng đồng của Vozneli

Máy chủ Cloudflare (Worker, D1, R2) cho người học chia sẻ bài học và audio từ vựng. App chạy đủ chức năng khi không có máy chủ này; lúc đó mọi lối vào Cộng đồng được ẩn. Đang chạy ở `https://vozneli-community-library-dev.kythuatso1.workers.dev`.

## Lưu gì

| Nội dung | Khóa |
|---|---|
| Bài học: hội thoại, câu luyện tiếng Tây Ban Nha | `es_mx_…` hoặc `es_es_…`, băm theo nội dung |
| Lời giảng của bài theo ngôn ngữ | cùng bài, mỗi ngôn ngữ một bản |
| Hình minh họa | theo bài và phiên bản |
| Giọng đọc của bài | băm lời thoại, vùng, giọng, phiên bản |
| Audio từ vựng một ngày | `d01-es-MX-<giọng>-<băm>` |

Không nhận: API key, tên người học, ghi âm, lịch sử cuộc gọi, câu trả lời, tiến độ. App lọc trước khi gửi, máy chủ kiểm tra lại.

## Triển khai

Tài khoản Cloudflare riêng của Vozneli, không dùng chung với Engmio. D1 và R2 cùng tên `vozneli-community-library-dev`. Cloudflare Workers Builds nối với nhánh `main` của repo này, chạy khi `tools/community-library-worker/*` thay đổi: thư mục gốc `/tools/community-library-worker`, lệnh triển khai `npm run release`, không có lệnh build.

`npm run release` tạo bảng còn thiếu, đưa máy chủ lên, rồi `ensure_salt.mjs` tạo `INSTALL_SALT` ngẫu nhiên nếu chưa có. Đã có thì không bao giờ thay, vì đổi chuỗi này làm mất liên kết giữa máy và bài đã chia sẻ.

`ADMIN_TOKEN` là tùy chọn. Chưa đặt thì mọi đường dẫn quản trị bị khóa. Khi cần duyệt báo cáo, chủ dự án tự đặt ở Settings → Runtime variables and secrets, loại Secret, ít nhất 24 ký tự.

`/health` phải có `db`, `bucket`, `salt` là `true`; `admin` là `true` khi đã đặt `ADMIN_TOKEN`.

Khi build app, biến môi trường `COMMUNITY_LIBRARY_URL` là địa chỉ trên. Địa chỉ phải là `https` và có chữ `vozneli`; địa chỉ khác làm build dừng để không gửi nhầm sang máy chủ của app khác.

## Thử trên máy

```bash
node --no-warnings tools/test_community_worker.mjs
python3 tools/e2e_community.py
```

Lệnh thứ hai cần Playwright và chạy máy chủ giả bằng `dev_server.mjs`.
