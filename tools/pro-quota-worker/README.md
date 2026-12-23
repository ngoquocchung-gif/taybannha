# Máy chủ đếm lượt miễn phí gói PRO (Cloudflare Worker + D1)

Không có máy chủ này, lượt miễn phí chỉ lưu trên điện thoại: **gỡ app rồi cài lại** hoặc **Cài đặt → Ứng dụng → Xóa dữ liệu** là có lại lượt miễn phí. Máy chủ giữ bộ đếm theo **mã máy** (SHA-256 của Android ID; mã này không đổi khi gỡ/cài lại app, chỉ đổi khi khôi phục cài đặt gốc) và dùng **giờ máy chủ**, nên các mẹo đó hết tác dụng.

Chi phí: gói miễn phí của Cloudflare (Workers 100.000 yêu cầu/ngày, D1 100.000 dòng ghi/ngày) đủ cho hàng nghìn người dùng miễn phí mỗi ngày. Mỗi buổi Live tốn khoảng 2–3 yêu cầu.

## Cài đặt (khoảng 15 phút)

Cần Node.js và tài khoản Cloudflare (miễn phí).

```bash
cd tools/pro-quota-worker
npx wrangler login
npx wrangler d1 create eat-pro-quota          # chép database_id in ra vào wrangler.toml
npx wrangler d1 execute eat-pro-quota --remote --file=schema.sql
npx wrangler secret put APP_KEY               # nhập một chuỗi ngẫu nhiên dài, ví dụ 32 ký tự
npx wrangler deploy                           # in ra địa chỉ dạng https://eat-pro-quota.<tên>.workers.dev
```

Kiểm tra: mở `https://eat-pro-quota.<tên>.workers.dev/health` thấy `{"ok":true,...}` là chạy.

## Nối với app

GitHub → **Settings → Secrets and variables → Actions**:

| Loại | Tên | Giá trị |
|---|---|---|
| Variable | `PRO_QUOTA_URL` | `https://eat-pro-quota.<tên>.workers.dev` (không có `/` ở cuối) |
| Secret | `PRO_QUOTA_KEY` | đúng chuỗi đã nhập cho `APP_KEY` |
| Cố định trong `android.yml` | `PRO_FREE_LIMIT` / `PRO_FREE_INTERP` / `PRO_CYCLE_DAYS` | `0` / `0` / `30` – từ 14/12/2026 bản miễn phí **không giới hạn số buổi**, app không gửi lượt lên Worker; Worker chỉ cần khi đặt lại giới hạn > 0 |
| Cố định trong `android.yml` | `PRO_FREE_TEACHER_MIN` / `PRO_FREE_SESSION_MIN` / `PRO_FREE_INTERP_MIN` | `3` / `3` / `3` phút mỗi buổi miễn phí |

`FREE_LIMIT`, `FREE_INTERP` và `CYCLE_DAYS` trong `wrangler.toml` phải khớp `PRO_FREE_LIMIT` / `PRO_FREE_INTERP` / `PRO_CYCLE_DAYS` của app (đã chốt: giáo viên 5 lượt + Hội thoại Live 5 lượt + Phiên dịch Live 2 lượt, mỗi chu kỳ 30 ngày kể từ lượt dùng đầu tiên; `tools/test_commercial_config.py` báo lỗi nếu lệch). Worker thiếu biến cũng mặc định 5/2/30.

**Đã triển khai Worker với `FREE_LIMIT = "10"`?** Sửa `wrangler.toml` (đã là `"5"` trong bản này) rồi `npx wrangler deploy`. Không cần xóa dữ liệu: lượt đã dùng giữ nguyên, người đã dùng ≥ 5 lượt trong chu kỳ hiện tại hết lượt tới chu kỳ sau (không reset hàng loạt).

**Giới hạn thời gian:** Worker chỉ đếm lượt và ghi giờ máy chủ lúc bắt đầu buổi (`pro_sessions.created_at`). Buổi Live chạy thẳng từ điện thoại tới AI của Google bằng API key của người dùng nên Worker không thể dừng buổi; giới hạn 3 phút do app (`SessionTimer` trong `src/premium.js`) thực hiện.

**Đã cài máy chủ bản cũ (chưa có cột `interp`)?** Chạy một lần để thêm cột đếm Phiên dịch Live: `npx wrangler d1 execute eat-pro-quota --remote --command "ALTER TABLE pro_quota ADD COLUMN interp INTEGER NOT NULL DEFAULT 0;"`, sửa `CYCLE_DAYS` → `30`, thêm `FREE_INTERP = "2"` trong `wrangler.toml` rồi `npx wrangler deploy`. Dùng tên miền riêng thay cho `*.workers.dev` cũng được: `tools/build.py` tự thêm tên miền đó vào CSP của app.

Bản app cần có plugin gốc `DeviceIdentity` (`android/app/src/main/java/vn/englishcoach/aitutor/DeviceIdentityPlugin.java`, đăng ký trong `MainActivity.java`) – đã có sẵn trong mã nguồn.

## Việc phải làm trên Play Console khi bật máy chủ

- **An toàn dữ liệu**: khai thêm *Mã thiết bị hoặc mã khác* (Device or other IDs) – thu thập, **không chia sẻ**, mục đích **Ngăn chặn gian lận, bảo mật và tuân thủ**; mã hóa khi truyền (HTTPS).
- Chính sách quyền riêng tư trong app tự thêm dòng "Máy chủ đếm lượt miễn phí" khi build có `PRO_QUOTA_URL`. Bản chính sách trên web (`docs/play/website/privacy-policy.html`) bạn cần tự cập nhật cho khớp.

## Chạy thử trên máy

```bash
APP_KEY=testkey node --no-warnings tools/pro-quota-worker/dev_server.mjs 8787
node --no-warnings tools/test_pro_worker.mjs     # 16 tình huống phía máy chủ
python3 tools/e2e_pro_exploits.py                # 21 tình huống lách luật, app + máy chủ
```

## Cách hoạt động (tóm tắt)

- App gọi `status` khi mở và ngay trước mỗi buổi Live miễn phí; số của máy chủ là chuẩn.
- Buổi bắt đầu được → `consume` (gửi lại cùng mã buổi không bị trừ 2 lần; trừ có điều kiện nên bấm nhiều buổi cùng lúc cũng không vượt hạn mức).
- Buổi hỏng (dưới 60 giây, chưa nói câu nào) → `refund`, tối đa 3 lần mỗi chu kỳ, chỉ trong 10 phút sau khi bắt đầu.
- Máy chủ không trả lời: nếu lần cài này đã đối chiếu thành công trong 2 ngày qua thì vẫn cho học bằng số trên máy và gửi bù sau; nếu chưa (ví dụ chặn tên miền rồi cài lại app) thì chưa cho buổi miễn phí.
- Giới hạn tần suất: 60 yêu cầu / 10 phút / máy (`RATE_MAX`).
