# Giao diện: điều hướng, Design System và hợp đồng cần giữ

Chi tiết DOM từng màn: `context/APP_CODE_MAP.md` Mục 3 và 5. Tài liệu này giữ phần ổn định.

## 1. Điều hướng 5 khu vực

| Tab | `data-view` | View | Vai trò |
|---|---|---|---|
| 🏠 Trang chủ | `home` | `#vHome` | Hôm nay cần làm gì: chào, Bắt đầu học / Học theo kế hoạch, Luyện nhanh, giáo viên |
| 📘 Học tập | `learn` | `#vLearn` | Luyện kỹ năng, Bài học AI, Kho bài |
| 📈 Tiến độ | `progress` | `#vProgress` | Tổng quan, năng lực theo kỹ năng, 7 ngày qua, Kế hoạch / Ôn tập / Hồ sơ năng lực |
| 👤 Cá nhân | `settings` | `#vSettings` | 6 trang vuốt ngang: Hồ sơ, Học tập & nhắc học, Giao diện, Dịch vụ AI (kèm quảng cáo), Dữ liệu, Trợ giúp |

Màn con (không có tab, nút ← và Back Android quay về tab đã mở nó): `lesson` (`#vLesson`), `library` (`#vLibrary`), `guide` (`#vGuide`).

- Một hệ thống điều hướng duy nhất: `UI.show(view)` / `UI.back()` trong `src/app.js`, mở cho test và WebApp qua `window.AppNav = {show, back, view}`.
- Vuốt ngang chuyển giữa 5 tab theo thứ tự trên (`setupSwipeNav()`); trang ngang bên trong (Học tập, Cá nhân) được ưu tiên, chỉ khi tới đầu/cuối mới sang tab kề. Màn con không vuốt, thanh tab dưới vẫn dùng bình thường.
- Trang Bài học AI (WebApp) cũng vuốt ngang giữa Bài học của tôi → Tạo bài học mới → Cộng đồng; bấm tab ở đầu trang vẫn dùng được.
- Một event delegation trên `#views` cho `data-tile`, `data-cmd`, `data-webapp`, `data-guide`, `data-view` (nội dung bài học `#screen` được bỏ qua).
- Bảng trượt của app thay trang web ở Cá nhân: `KeySheet` (API key), `PrivacySheet`, bảng 6000 từ, Giờ nhận từ.
- Lối mở WebApp: `ROUTES` (`src/app.js`) ↔ `ROUTE_MAP` (`tools/build.py`); thêm trang mới phải sửa cả hai.

## 2. Nút Back Android (`hardwareBack` trong `src/app.js`)

Thứ tự đóng: trang PRO → bảng trượt `#sheet` → ghi âm → ô trả lời → ảnh phóng to → WebApp (hỏi trang trước qua `window.AppBack.handle()` do trang đăng ký bằng `AppWebView.onBack(fn)`, rồi lùi trong khung `WebApp.hist`, cuối cùng mới đóng và mở lại nơi đã mở trang) → màn trước đó trong `UI.trail` (màn bài trước, bảng trượt, tab đã xem) → Trang chủ → thu nhỏ app. Nút ‹ trên thanh tiêu đề và nút ‹ của khung trang đi cùng đường này. Test: `window.__appHardwareBack()` (`tools/pending/e2e_practice.py`, `tools/pending/e2e_back_button.py`, `tools/pending/e2e_back_steps.py`).

## 3. Design System

- `src/tokens.css`: chỉ biến CSS, nạp vào app chính, mọi trang WebApp (build chèn) và 6000 từ. Màu thương hiệu indigo `#4f46e5` / violet, nền `#f5f6fb`, bề mặt trắng; tối có bộ màu thiết kế riêng; bo góc 10/14/18/22/26 px; gradient `--g-hero`, `--g-night`; `color-scheme: light dark`.
- **Không đổi giá trị token cũ** (6000 từ và WebApp dùng chung); muốn đổi giao diện app chính thì thêm biến mới và dùng trong `src/app.css`.
- `src/theme.js` (nạp trong `<head>` trước CSS): `window.AppTheme` với `mode()` auto|light|dark, `resolved()`, `set(m)`, `onChange(fn)`; lưu `localStorage['vz_theme']`, mặc định `auto`.
- Màu của app phủ lên WebApp: `bot/webapp/app-theme-live.css` (vip, voice, translator, theo Sáng/Tối), `bot/webapp/app-theme-light.css` (taobai, hoc_homnay, api-key); 6000 từ dùng `assets/css/skin.css`.
- Nút tối thiểu 48 px; icon SVG nội tuyến nét 1.8 (`<symbol id="i-…">` trong `src/index.html`, không CDN).
- Kiểm tra tương phản và kích thước nút: `python3 tools/pending/e2e_contrast.py` (sáng/tối).

## 4. Hợp đồng không được làm hỏng

- Thuộc tính điều hướng `data-view`, `data-tile`, `data-cmd`, `data-webapp`, `data-guide`; ID shell `#boot #views #tabbar #sheet #sheetCard #webapp #waFrame #toast #composer #recBar #input #btnSend #btnMic`.
- Global: `window.AppHost`, `AppGuide`, `AppNav`, `AppPro`, `AppTheme`, `AppWebView` (do `src/inpage.js` tạo cho trang WebApp), `__chat`, `__answer`, `__report`, `__appHardwareBack`.
- Gọi worker: `Server.call('dashboard' | 'insights' | 'notification_plan' | 'export_db' | 'import_db' | 'flush' | 'test_image' | 'models' | …)`.
- Quảng cáo: `Ads.block(reason)`, `onView(view)` (native chỉ hiện ở `home`), `onWebApp`, `beforeAction('nav'|'answer')`; không quảng cáo khi ghi âm, gõ, trong WebApp hay bảng trượt.
- Lưu trữ phía vỏ app: SQLite (IDBFS) của bot, IndexedDB `vozneli_chat`, localStorage `vz_gemini_keys`, `vz_name`, `vz_cloudflare`, `vz_screen`, `vz_unseen`, `vz_onboarded`, `vz_reports`, `vz_theme`, `vz_models_snapshot`.
- Màn Live (giáo viên, Hội thoại Live, Phiên dịch) theo chế độ Sáng/Tối của app qua `app-theme-live.css`.

## 5. Hạn chế đã biết

- Một số tin nhắn do `bot/commands/*.py` sinh vẫn nhắc "⚙️ Cài đặt" (màn hồ sơ gia sư, nay mở từ Cá nhân → Thay đổi hồ sơ học).
- Nội dung màn học vẫn dùng emoji do bot sinh; khung app dùng icon SVG.
- Hai nơi lưu bài AI (Bài học của tôi / Xưởng tạo bài) vẫn tách dữ liệu; đã hợp nhất điểm vào và liên kết hai chiều.
- Chưa thử trên Android thật: bàn phím với ô trả lời, Back phần cứng, safe area máy tai thỏ, thông báo, AdMob thật.
