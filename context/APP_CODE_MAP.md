# VOZNELI — APP CODE MAP FOR AI / CLAUDE CODE

> **Vozneli tách từ mã nguồn Engmio (23/12/2026).** Mục 0 mô tả phần đang chạy và là phần ưu tiên. Các mục sau giữ mô tả của app gốc cho phần khung dùng chung và cho tính năng đang tắt, đã đổi khóa lưu trữ và đường dẫn. Mọi câu nói "dạy tiếng Anh" ở phần tính năng đang tắt là hiện trạng cần chuyển ở bước tương ứng, không phải yêu cầu của Vozneli.

## 0A. BẢN ĐỒ PHẦN ĐANG CHẠY CỦA VOZNELI

| Chức năng | Đọc trước | Test |
|---|---|---|
| Tên, ID, biểu tượng, cờ tính năng | `bot/product.json`, `bot/system/product.py`, `tools/build.py`, `tools/make_icons.py`, `android/app/build.gradle`, `capacitor.config.json` | `test_identity.py`, `test_commercial_config.py` |
| Màn đầu, Hôm nay, Học tập, Tiến độ, Cá nhân | `src/index.html`, `src/app.js`, `src/app.css`, `src/tokens.css` | `test_ux.mjs`, `e2e_vozneli.py` |
| Ngôn ngữ giao diện, giải thích, vùng | `bot/i18n/registry.json`, `src/i18n.js`, `bot/system/language.py`, `bot/system/i18n.py`, `src/inpage.js` | `test_language_context.py`, `test_i18n.py`, `test_i18n.mjs` |
| Ngữ pháp và bảng động từ | `bot/content/es/grammar.json`, `bot/content/es/verbs.json`, `bot/webapp/grammar.html`, `bot/webapp/grammar.js`; phòng giáo viên đọc cùng dữ liệu qua `bot/webapp/teacher_grammar.js` | `test_es_content.py` |
| Bài học ngoại tuyến | `bot/content/es/lessons/`, `bot/webapp/leccion.html`, `bot/webapp/leccion.js`, `bot/webapp/lesson_view.js` | `test_es_content.py`, `test_lesson_progress.js` |
| Ô bài tập dùng chung | `bot/webapp/es_ui.js`, `bot/webapp/es_ui.css` | `e2e_vozneli.py` |
| Chấm câu | `bot/content/es/grading.json`, `bot/content/es/bank.json`, `bot/webapp/es_grader.js`, `bot/system/es_grader.py`, `tools/es_grade_cli.cjs` | `test_es_grader.py`, `test_error_taxonomy.py` |
| Ôn lỗi, thử thách nói, luyện nhanh | `bot/webapp/practica.html`, `bot/webapp/practice_es.js`, `bot/system/error_review.py`, `bot/system/clock.py` | `test_error_review.py` |
| Kế hoạch, điểm từng kỹ năng, gợi ý | `bot/system/learning_hub.py`, `bot/system/learning_hub_web.py`, `bot/webapp/learning_events.js` | `test_learning_hub.py` |
| Giọng đọc và nhận dạng của máy | `src/inpage.js`, `android/app/src/main/java/vn/vozneli/spanish/` | `test_ux.mjs`, `test_packaging.py` |
| Sao lưu, khôi phục, lưu bền key | `src/backup_pack.js`, `src/persist.js`, `src/app.js`, `bot/system/backup.py`, `android/app/src/main/res/xml/` | `test_backup_pack.mjs`, `test_persist.mjs`, `e2e_vozneli.py` |
| Hướng dẫn, quyền riêng tư, điều khoản | `src/guide.js`, `src/privacy.html`, `src/terms.html` | `test_i18n.py` |
| Build APK debug | `.github/workflows/android.yml`, `tools/build.py`, `android/` | `test_packaging.py` |

Route đang mở: `/webapp/leccion?id=…`, `/webapp/grammar`, `/webapp/practica?mode=review|speak|quick` (thêm `&goal=`, `&skill=`).

### Kiểm thử

```bash
npm ci
STRICT_PATCHES=1 python3 tools/build.py bot
bash tools/test_all.sh
python3 tools/e2e_vozneli.py
```

`test_all.sh` không cần trình duyệt, mạng hay key. `e2e_vozneli.py` cần Playwright và Chromium, chặn mọi địa chỉ ngoài máy. Test của tính năng đang tắt nằm ở `tools/pending/`, không chạy trong CI; bảng bước mở lại ở `tools/pending/README.md`.


> **Vai trò của tài liệu:** Bản đồ điều hướng mã nguồn để AI xác định đúng khu vực, đúng luồng phụ thuộc và yêu cầu người dùng cung cấp đúng các file cần thiết trước khi sửa. Tài liệu này không thay thế source code, không phải đặc tả bất biến, và không cho phép AI sửa dựa trên suy đoán.
>
> **Ngôn ngữ tài liệu:** Tiếng Việt; tên file, API, symbol giữ nguyên như source.

---

## 0. CHỈ DẪN BẮT BUỘC CHO CLAUDE CODE

### 0.1. Đọc tài liệu đúng thứ tự

Khi nhận bất kỳ yêu cầu sửa chữa/nâng cấp nào:

1. Đọc `context/AI_CONTEXT_CORE.md` để nắm kiến trúc và các hợp đồng tích hợp cốt lõi.
2. Đọc `context/APP_CODE_MAP.md` (tài liệu này) để định vị chức năng và chọn nhóm file.
3. Phân loại yêu cầu vào một hoặc nhiều nhóm trong **Mục 7 — Bản đồ chọn file theo chức năng**.
4. Kiểm tra tên file/đường dẫn thực tế trong workspace hiện tại. Bản đồ chỉ là snapshot; không được giả định mọi file vẫn tồn tại hoặc chưa đổi.
5. Đọc **nhóm file tối thiểu** trước. Sau đó lần theo import, API, DOM ID, event, database, bridge và quy tắc copy của build để xác định dependency thực tế.
6. Chỉ mở rộng phạm vi khi có bằng chứng cụ thể: import trực tiếp, gọi hàm, endpoint, selector DOM, schema, build-copy, test thất bại hoặc dữ liệu được chia sẻ.
7. Không yêu cầu người dùng upload toàn bộ source code. Nếu Claude Code có quyền đọc workspace, tự mở các file cần thiết. Nếu không có quyền truy cập file, yêu cầu người dùng upload **danh sách file cụ thể** ở cột “Cần yêu cầu upload”. Chỉ yêu cầu bổ sung khi đã xem các file đầu tiên và phát hiện dependency còn thiếu.

### 0.2. Quy tắc chọn file và yêu cầu upload

- **Không đoán nội dung file từ tên file.** Mở file thật trước khi kết luận.
- **Không yêu cầu upload cả thư mục** khi một số file cụ thể là đủ.
- Khi yêu cầu upload, ghi rõ đường dẫn tương đối từ thư mục gốc dự án, ví dụ `bot/system/tts.py`; không nói chung chung “upload thư mục bot”.
- Chia yêu cầu thành `Bắt buộc` và `Chỉ khi cần đối chiếu`. Không yêu cầu tất cả file dự phòng ngay từ đầu.
- Nếu source code không có trong workspace và file chưa được upload, **dừng trước khi sửa**; yêu cầu đúng file còn thiếu. Không tự viết lại module từ mô tả hoặc dùng bản code cũ trong trí nhớ.
- Nếu user chỉ yêu cầu phân tích/đề xuất, không sửa code thì chỉ yêu cầu file cần đọc, không yêu cầu các file test/build không liên quan.

### 0.3. Phạm vi sửa đổi an toàn

- Giữ tương thích với API, dữ liệu cũ, tên cột SQLite, DOM ID đang được JS/test dùng, `data-*` điều hướng, `Server.call(...)`, message protocol của Worker, `window.AppWebView`, đường dẫn WebApp và luồng build.
- Không đổi tên/xóa bảng hoặc cột cơ sở dữ liệu chỉ để “làm sạch”. Nếu bắt buộc thay đổi, phải có migration tương thích và kiểm tra backup/restore.
- Không sửa trực tiếp `www/` như source chính. `www/` là đầu ra được tạo bởi `tools/build.py` (nếu có mặt trong workspace); sửa source ở `src/`, `bot/`, `pyshims/`, rồi build lại.
- Không sửa `vendor/pyodide/` hoặc dependency native nếu chưa chứng minh lỗi nằm ở đó.
- Không đưa API key, token, keystore, mật khẩu hoặc dữ liệu cá nhân vào context/log/commit.

### 0.4. Báo cáo sau mỗi yêu cầu

Claude cần báo:

1. File đã đọc (đường dẫn đầy đủ).
2. File đã sửa và lý do.
3. Luồng xử lý đã truy vết.
4. Hợp đồng dữ liệu/API/DOM nào được giữ nguyên hoặc phải thay đổi.
5. Test đã chạy, kết quả và phần chưa test được.
6. Có cần cập nhật `AI_CONTEXT_CORE.md` hoặc `APP_CODE_MAP.md` không.

---

## 1. TỔNG QUAN CẤU TRÚC HỆ THỐNG

Ứng dụng là **Android Capacitor WebView + JavaScript UI + Web Worker + Pyodide (Python/WebAssembly) + SQLite trên thiết bị**. Phần lớn nghiệp vụ gia sư viết bằng Python. Không có backend VPS bắt buộc trong kiến trúc của snapshot này.

```text
ANDROID APP (Capacitor)
└── WebView
    ├── src/index.html              Khung UI, DOM và các điểm móc
    ├── src/app.js                  Điều hướng, chat, màn học, cài đặt, iframe
    ├── src/app.css + tokens.css    Giao diện app chính
    ├── src/pretty.js               Render message/keyboard thành UI bài học
    ├── src/guide.js                Nội dung hướng dẫn
    ├── src/ads.js                  AdMob và quy tắc chặn quảng cáo
    ├── src/inpage.js               Bridge cho WebApp iframe: window.AppWebView
    ├── src/backup_pack.js          Sao lưu đầy đủ .vozbackup (ZIP), đo/dọn IndexedDB (EatBackup)
    ├── src/persist.js              Giữ key, nội dung học dạng chữ, bộ đếm lượt qua lần gỡ/cài lại app (AppPersist, thư mục vz_persist)
    ├── models.json                 Hạt giống bộ chọn model Gemini (chép từ bot/models.json)
    └── src/worker.js               Worker quản lý Pyodide, HTTP/API, lưu bền
        ├── vendor/pyodide/*        Pyodide/WASM và wheel (chỉ các file trong PYODIDE_FILES)
        └── bot.zip                 Được tạo bởi tools/build.py (không còn dữ liệu 6000 từ)
            ├── bot/commands/*      Router/handler các tính năng học
            ├── bot/system/*        Nghiệp vụ, AI, SQLite, TTS, Live, 6000 từ
            ├── bot/webapp/*        HTML/JS/CSS và dữ liệu WebApp
            └── shims/*             pyshims: app_runtime + compatibility layers
```

### 1.1. Luồng khởi động

```text
src/app.js
  └─ tạo Worker('worker.js')
       └─ src/worker.js: boot()
            ├─ fetch bot.zip (bắt đầu ngay, song song với loadPyodide)
            ├─ loadPyodide() từ vendor/pyodide/
            ├─ loadPackage(sqlite3, requests)   ← song song với mount IDBFS /app/bot/data + syncfs(true)
            │    (pillow nạp lười: app_runtime.ensure_pillow() khi tạo ảnh; ssl/libopenssl không nạp)
            ├─ giải nén bot.zip vào /app (sau khi dữ liệu đã nạp)
            ├─ registerJsModule('appbridge')
            ├─ import app_runtime
            ├─ app_runtime.boot(meta)  meta: tz_offset, build, www (gốc URL để đọc dữ liệu 6000 từ qua HTTP)
            │    ├─ nạp biến môi trường và sys.path
            │    ├─ apply patches cho môi trường app (gồm _v6_reader, bản AI async)
            │    ├─ khởi tạo schema của learner/billing/teacher_memory/vocab6000
            │    ├─ nạp cache model registry + apply_to_config (không chặn boot)
            │    ├─ tạo Transport, Dispatcher và API routes
            │    └─ đánh dấu runtime ready
            ├─ syncfs(false) → post {type:'ready', info, ms}
            └─ app_runtime.start_background() sau ready + 8 s (BACKGROUND_DELAY_MS)
```

Mỗi message `progress` có thêm `ms`; `src/app.js` log `[boot] step N / ready: X ms`. Worker chết sau ready (`onerror`/`fatal`) → app tự tạo Worker mới tối đa 2 lần/10 phút, lần 3 hiện sheet "Khởi động lại".

**Khi sửa khởi động, dữ liệu lưu bền hoặc lỗi app không ready:** tối thiểu đọc `src/app.js`, `src/worker.js`, `pyshims/app_runtime.py`, `tools/build.py`; chỉ đọc `vendor/pyodide/` nếu log chỉ ra lỗi runtime/package/WASM.

### 1.2. Hai luồng xử lý chính

**A. Chat / màn học dùng Python commands**

```text
Người dùng bấm tile/nút hoặc gửi text/voice
  → src/app.js (Chat.tile / command / press / sendText / sendVoice)
  → Server gửi Worker message type='update'
  → src/worker.js handle(update)
  → app_runtime.handle_update()
  → appchat Dispatcher / Router
  → bot/commands/<feature>.py
  → bot/system/<service>.py
  → SQLite qua bot/system/learner.py hoặc service DB riêng
  → Transport lưu app_messages và gửi message về Worker/UI
  → src/app.js + src/pretty.js render
```

**B. WebApp trong iframe gọi API Python nội bộ**

```text
src/app.js WebApp.open(url)
  → ROUTES đổi logical URL thành file HTML trong /webapp
  → iframe tải trang WebApp
  → tools/build.py đã chèn src/inpage.js và CSS/theme cần thiết
  → src/inpage.js tạo window.AppWebView và intercept fetch('/api/...')
  → Worker message type='http'
  → app_runtime.handle_http() / _handle_http()
  → route được đăng ký từ system.live_webapp.add_routes(app)
  → handler trong live_webapp.py / vocab6000_web.py / vocab6000_smart_web.py
  → dữ liệu SQLite hoặc file dữ liệu tĩnh
  → response trả về iframe
```

### 1.3. Các vùng lưu dữ liệu

| Nơi lưu | Dùng cho | File/điểm cần đọc khi thay đổi |
|---|---|---|
| SQLite `/app/bot/data/` (IDBFS) | Hồ sơ học, tiến độ, từ vựng, bài học, session, lịch sử, 6000 từ, job tạo bài và các bảng service | `src/worker.js`, `pyshims/app_runtime.py`, `bot/system/learner.py` và module sở hữu bảng cụ thể |
| IndexedDB `vozneli_chat` (v1, store `msgs`) | Lưu kho bài/chat UI phía app | `src/app.js` (`Store`) |
| IndexedDB `vozneli_lessons` (v3, store `audio`/`lessons`, keyPath `jobId`) | Bài học AI của WebApp (nội dung + ảnh) và audio bài (`audioBlob` một file + `audioTimeline`; bài cũ `viBlob/enBlob`) | `hoc_homnay.html`, `taobai.html` (`store`), `src/backup_pack.js` (sao lưu, đo, dọn audio cũ) |
| IndexedDB `vozneli_vocab` (v1, store `kv`) | Dữ liệu 6000 từ phía WebApp | `bot/webapp/vocab6000/*`, `src/backup_pack.js` |
| SQLite bảng `learning_*` | Learning Hub: `learning_activity_events` (event học chung, chống trùng), `learning_module_state` (ảnh chụp tiến độ Ngữ pháp WebApp), `learning_plans`/`learning_plan_tasks`/`learning_plan_settings` (Kế hoạch hôm nay) | `bot/system/learning_hub.py` (schema tạo trong `learner.init_db()`) |
| `localStorage` | Gemini keys, Cloudflare settings, tên, trạng thái màn hình/onboarding và một số tuỳ chọn app; `vz_models_snapshot` (bản sao bộ chọn model, không chứa key), `vz_ai_usage_js` (đếm lượt gọi AI từ WebApp, 14 ngày); `vz_learning_events_pending_v1` (hàng chờ gửi lại event học của WebApp) | `src/app.js` (khối `LS`, `appKeys`, `renderSettings`, `onboarding`, `Models`, `AIUsageJS`) |
| Thư mục `vz_persist/` trong thư mục dữ liệu app (`Filesystem` `DATA` = `getFilesDir()`): `keys.json`, `quota.json`, `content.vozbackup` (không audio, ≤ 18 MB) | Bản chụp để Google Android Auto Backup giữ qua gỡ/cài lại; app tự khôi phục khi mở lần đầu (`restorePersisted()`) | `src/persist.js`, `src/app.js` (`pushKeys`, `persistContent`, `restorePersisted`, `applyBackup`), `src/premium.js` (`saveQuota`, `adoptQuota`), `android/app/src/main/res/xml/backup_rules.xml`, `data_extraction_rules.xml` |
| Tệp `.vozbackup` (ZIP do người dùng xuất) | Sao lưu đầy đủ: `manifest.json`, `vozneli.db`, `idb/*.json` + `blobs/…`, `localStorage.json` (trừ key/token) | `src/backup_pack.js`, `src/app.js` (`exportFull`, import), `pyshims/app_runtime.py` (`import_db` an toàn) |
| JSON files trong `bot/webapp/vocab6000/data/` | Từ vựng, topic, plan, dialogues, expressions, quiz và smart data của 6000 từ | Các module `bot/webapp/vocab6000/modules/*` và API 6000 từ |
| File assets/job | WAV/ảnh/bài AI được lưu trên thiết bị | `bot/system/lesson_factory.py`, `bot/system/vip_lesson.py`, `bot/system/backup.py` |

**Cảnh báo tương thích:** README ghi rõ một số tên cột/nguồn có chữ `telegram` là tên cũ nhưng phải giữ để tương thích dữ liệu/backup; không tự ý đổi tên.

---

## 2. THƯ MỤC VÀ VAI TRÒ

### 2.1. Source chính

| Đường dẫn | Vai trò | Nguyên tắc đọc |
|---|---|---|
| `src/` | App shell, UI, worker, bridge, ads, token màu `tokens.css` | Đọc khi sửa giao diện chính, luồng WebView, bridge, native integration |
| `bot/commands/` | Các Router/handler cho chức năng học kiểu chat | Đọc module command tương ứng với feature |
| `bot/system/` | Nghiệp vụ dùng chung, AI, DB, TTS, giáo viên Live, lesson, 6000 từ | Đọc module chịu trách nhiệm dữ liệu/logic liên quan |
| `bot/webapp/` | Các WebApp HTML/JS/CSS và dữ liệu | Đọc trang đang chạy và các script trực tiếp được trang nạp |
| `pyshims/` | Runtime app, appchat, aiohttp shim và compatibility modules cho Pyodide | Đọc khi sửa lớp tích hợp Python/Pyodide, router, dispatcher hoặc transport |
| `tools/` | Build, kiểm tra, test E2E, sinh icon/assets | Đọc đúng script build/test liên quan |
| `android/` | Android native/Gradle/resources/manifest | Chỉ mở khi lỗi hoặc yêu cầu liên quan native/plugin/permission/build Android |
| `.github/workflows/` | CI build Android, signing workflow | Chỉ mở khi sửa pipeline hoặc phát hành |
| `vendor/pyodide/` | Runtime Pyodide + wheel WASM | Không đọc mặc định; mở khi lỗi runtime/dependency |
| `docs/` | README, hướng dẫn, audit, báo cáo UI, Play Store, chính sách | Dùng làm tài liệu bổ trợ; source code thực tế vẫn là căn cứ cuối cùng |

### 2.2. File app shell chính

| File | Vai trò / khu vực trong file | Cần đọc khi |
|---|---|---|
| `src/index.html` | DOM app; các vùng `#vHome`, `#vLearn`, `#vTutor`, `#vProgress`, `#vSettings`, `#vLesson`, `#vLibrary`, `#vGuide`, composer, tabbar, sheet, iframe | Sửa cấu trúc màn hình, selector, DOM ID, accessibility, điều hướng |
| `src/app.js` | `Server`, `Store`, `Chat`, `Lesson`, `Answer`, `Data`, `Home`, `Hubs`, `Progress`, `Library`, `UI`, `WebApp`, `Bridge`, `Report`, `Notify`, Settings, onboarding, recorder và boot | Hầu hết thay đổi hành vi app shell; khi chỉ sửa feature Python vẫn phải đọc đoạn call path liên quan |
| `src/app.css` | CSS cho app shell và component giao diện | Sửa giao diện app chính |
| `src/tokens.css` | Design tokens sáng/tối, màu, spacing, typography, radius, shadow | Sửa palette/theme hoặc đồng bộ theme giữa app/WebApp |
| `src/pretty.js` | Chuyển message/HTML/Markdown + inline keyboard thành thẻ bài học và hành động | Sửa cách hiển thị phản hồi gia sư, nút, audio/image/lesson card |
| `src/guide.js` | Nội dung hướng dẫn app | Sửa nội dung trợ giúp/hướng dẫn |
| `src/ads.js` | AdMob: banner, interstitial, rewarded, app-open/native slot, block theo trạng thái. Vòng đời: `start` → `boot` (khởi tạo một lần) → `activate` (chuẩn bị mọi định dạng); `setPremium(true)` → `teardown`; banner chạy tuần tự qua `bannerOp`; khóa toàn màn hình chung `fsBusy()`/`lastFsAt()` (`ads_last_fs_end`); Native chiếm Trang chủ thì ẩn banner (`nativeOwnsHome`); video thưởng `showRewarded(purpose)` → `{status, token}` (chỉ `rewarded` khi có xác nhận phần thưởng + quảng cáo đã đóng; không tải được video → mã `nv_…` cho vào học), `redeem(token)` một lần, `rewardSupported()`; không còn "tắt quảng cáo 2 giờ" (`adFree()` = PRO, dọn `ads_free_until` cũ) | Sửa quảng cáo hoặc xung đột quảng cáo với thao tác |
| `src/inpage.js` | Bridge và fetch API cho WebApp iframe, `window.AppWebView` (gồm `models`, `usage`, `friendlyError`, `showAlert/showConfirm/showPopup` dùng sheet của app qua `AppHost.dialog`, `session.status/ensure(feature)` → `AppHost.sessionStatus/ensureSession` (video thưởng), `openKeyVideo()` → `AppHost.openKeyVideo`); shim `speechSynthesis` → plugin `TextToSpeech`, tiếng Anh chọn giọng nữ/nam theo `utterance.gender`, không có thì luân phiên | Sửa WebApp API, session/headers, fetch, file/blob/audio bridge, giọng đọc máy |
| `src/persist.js` | `window.AppPersist` (key/bộ đếm ghi thêm vào Block Store qua plugin `PersistStore`, đăng ký ở `MainActivity`; repo GitHub phải có `PersistStorePlugin.java`, thiếu thì build lỗi): ghi/đọc `vz_persist/{keys.json,quota.json,content.vozbackup}` bằng `Filesystem` (ghi file tạm rồi đổi tên), chỉ ghi sau `arm()` (chờ bước khôi phục xong để không đè bản cũ bằng dữ liệu rỗng), chặn gói > 18 MB, tối thiểu 20 phút/lần; chỉ chạy trong app Android | Sửa việc giữ dữ liệu sau gỡ/cài lại, thêm dữ liệu cần giữ |
| `src/backup_pack.js` | `window.EatBackup`: ZIP/CRC32 thuần JS, `pack/unpack` `.vozbackup`, `dumpDb/restoreDb` IndexedDB, lọc key bí mật; `idbUsage`, `previewPruneAudio`, `pruneAudio` (chỉ store `audio`) | Sửa sao lưu/khôi phục, đo dung lượng, dọn audio bài cũ |
| `src/word_audio.js` | `window.AppWordAudio`: audio 200 từ/chủ đề của 6000 từ – IndexedDB `vozneli_word_audio`, tải mọi file có sẵn khi vào mục Từ vựng, tạo bằng một lượt TTS khi học chủ đề (chia đôi nếu đọc sót), nén Ogg Opus, gửi kho chung, cắt đoạn của một từ để phát |
| `src/premium.js` | `window.AppPro`: gói PRO – bản miễn phí không giới hạn số buổi khi `freeLimit`/`freeInterp` = 0 (`unlimited()`, mặc định), mỗi buổi `free*Min` = 4 phút; đếm lượt (`vz_pro_quota_v1`) chỉ khi đặt > 0, trạng thái gói (`vz_pro_state_v1`), `beforeApi/afterApi` (gọi từ `AppHost.apiFetch`), trang PRO toàn màn hình `#proWall` (`.pw*`), huy hiệu `[data-pro-badge]`/dải `[data-pro-strip]` (`paintBadges`), thanh toán Google Play qua plugin RevenueCat `Purchases` (chỉ khi có plugin + `app.config.json → pro.rcKey`; gói `m12`/`m3`), hẹn giờ hết hạn `scheduleExpiry`/`recheck`, `Ads.setPremium`; ticket video thưởng `Tickets` (`vz_pro_tickets_v1`, loại `teacher`/`voice`, `ready→reserved→used`, đặt chỗ ở `beforeApi`, dùng/hoàn ở `afterApi`/`/end`), API `AppPro.tickets.{required,available,grant}` | Sửa gói PRO, lượt miễn phí, trang trả phí, thanh toán |
| `src/premium.js`, `src/app.js`, `src/inpage.js`, `src/index.html` (phần **Career English**) | `premium.js`: `LOCKED.career_english`, `const CAREER = 'career_english'`, `careerApi(url)` (so khớp theo đoạn đường dẫn sau khi giải mã), `jsonCareerLocked()`, cổng trong `beforeApi` đặt TRƯỚC `if (method !== 'POST') return null;`, `status().careerLocked`. `app.js`: `careerBlocked(path)` (`WebApp.open`/`onLoad`/`mapWebAppUrl`), `LH_MODULE.career_english`, `ROUTES`, lớp dự phòng 402 trong `AppHost.apiFetch`. `inpage.js`: banner thiếu API key cho `career_english.html`. `index.html`: thẻ `data-webapp="/webapp/career-english"` + `data-pro-badge="career_english"` ở tab Học (không thêm tab thứ 6) | Sửa khóa PRO Career English, thẻ ở tab Học, chặn mở trang/API (Mục 7.27) |
| `src/i18n.js` | `window.AppI18n`: registry 40 ngôn ngữ, nạp catalog `i18n/<locale>/app.json` theo chuỗi fallback, `t()`/`fmt`/`plural`, lưu `vz_lang` (một **ngôn ngữ sử dụng**: `lang()`, `setLang()`; `ui()`/`support()`/`native()` luôn trả cùng mã; `migrate()` gộp dữ liệu cũ ba ngôn ngữ một lần), `apply()` cho `data-i18n`, `lang/dir` RTL | Thêm/sửa chuỗi giao diện, đổi ngôn ngữ, RTL, định dạng ngày/số |
| `src/worker.js` | Protocol Worker, Pyodide boot, IDBFS persistence, HTTP, calls, native bridge, Live one-shot | Sửa runtime, lưu DB, call worker, HTTP, voice one-shot |
| `src/privacy.html` | Mẫu chính sách quyền riêng tư; chữ lấy từ khóa `priv.*` (`data-i18n`, `data-i18n-html`); build điền chỗ trống → `www/privacy.html`. Cá nhân hiện nội dung trong bảng trượt `DocSheet` (đọc file này), file vẫn là trang công khai | Sửa nội dung/chính sách hiển thị trong app |

### 2.3. Python shim/runtime

| File | Vai trò | Cần đọc khi |
|---|---|---|
| `pyshims/app_runtime.py` | Cầu nối chính; patch môi trường; Transport; Dispatcher; boot; API router; handle_update; handle_http; background loops (gồm `model-registry`); dashboard/insights; import/export DB (`import_db` kiểm tra + bản `preimport` + khôi phục khi lỗi); API key và Cloudflare test; `ensure_pillow`; bản AI async (`_install_async_ai`, `pyfetch`); `models_snapshot/models_refresh/models_report`, `ai_usage`, `storage_info`, `profile_settings`/`set_profile` (Cá nhân đổi hồ sơ học, `PROFILE_CHOICES`) | Sửa bất kỳ hợp đồng UI ↔ Python, Worker ↔ Python, routing, message transport, boot, background |
| `pyshims/app_runtime.py` (phần `_install_async_ai`, **Career English**) | `synthesize_lesson(plan, language=None, _skip=())` bản async của `tts.synthesize_lesson` (đăng ký trong `table`): một request TTS mỗi nhóm lượt thoại, thất bại không tự gửi lại (`tts.TTSOnceError`), tự bỏ model không có gói miễn phí tối đa 4 lần. Trong Pyodide, AI/TTS chỉ chạy khi gọi qua `await asyncio.to_thread(...)` | Audio bài Career English không phát được trong app, lỗi TTS trên Pyodide (Mục 7.27) |
| `pyshims/appchat/` | Mô phỏng thư viện hội thoại: Bot/Dispatcher/Router/filters/types/exceptions | Sửa loại message, markup, filter, callback, command dispatch |
| `pyshims/aiohttp/web.py` | Tập con `aiohttp.web` cho route/API handler chạy trong Pyodide | Sửa cách đăng ký/dispatch HTTP, request/response/file response |
| `pyshims/dotenv/` | Đọc `.env` trong runtime | Chỉ khi lỗi config/environment |
| `pyshims/imageio_ffmpeg/` | Shim nhỏ cho môi trường Pyodide | Chỉ khi module audio gọi tới và lỗi đúng shim này |

---

## 3. BẢN ĐỒ APP SHELL — GIAO DIỆN VÀ ĐIỀU HƯỚNG

### 3.1. Các màn chính

| Màn | DOM / route | Bố cục (trên → dưới) | Logic chính |
|---|---|---|---|
| Trang chủ | `#vHome`, `data-view="home"` | Khối gradient `.hero` (lời chào `#hello`/`#today`, `#levelBadge`; không còn chip chuỗi ngày/từ đã học và nút `#ctaToday`) → `#keyWarn` (`.keyban[data-keyban=home]`, chỉ hiện khi chưa có key) → (chỉ khi có) `#ctaReview`/`#inbox` (không còn thẻ "Tiếp tục học" – đã bỏ 17/12/2026, đừng thêm lại) → **Luyện nhanh** `.quick .tile` (4: Từ vựng `[data-vhub]` · Luyện nói · **Luyện nghe** · Bài học AI; ô Từ vựng mở bảng Từ vựng) → `.teacher-card` (nền đêm, có huy hiệu PRO `[data-pro-badge=teacher]`) → `#nativeSlot`; 6000 từ vào từ ô Từ vựng ở Luyện nhanh | `Home` trong `src/app.js`; dữ liệu qua `Data` và `Server.call('dashboard'/'insights')`. `#ctaReview` hiện tổng mục đến hạn mọi module và mở sheet Ôn tập tổng hợp (`data-lp=review`, bỏ `data-cmd`) |
| Học tập | `#vLearn`, `data-view="learn"` | Thanh tab `nav#learnTabs.jump` (2 nút `data-slide="lSkills|lAi"`) → `#learnKeyWarn` (khi chưa có key) → vùng vuốt NGANG (không còn thẻ "Đang học dở") `#learnPager.hpager` (CSS scroll-snap, mỗi trang `.hpage` rộng 100%): trang **Luyện kỹ năng** `#lSkills` (`.skills.five`, lưới 6 cột: 3 ô trên + 2 ô rộng dưới: Ngữ pháp `data-webapp="/webapp/grammar"`, Luyện nghe, Luyện nói, Luyện viết, Kiểm tra – 4 ô `data-tile="menu:*"` mở TRANG RIÊNG qua `SKILL_PAGES`, không còn menu chat; không có ô `menu:vocab`) → trang **Bài học AI** `#lAi` (`.ai-grid` 2 ô: Bài học của tôi `?tab=mine`, Tạo bài mới `?tab=create`). Không còn mục Kho bài `#lLib`, ô Thư viện bài và ô Xưởng tạo bài. | `Hubs.refreshLearn()` (chỉ còn `AppPro.paintBadges()`); `Hubs.vocabSheet()` + `Hubs.vocabStat()` (bảng Từ vựng `.vh-*`: 3 số liệu, 3 bước Ôn từ đến hạn `#/review` · Học từ mới `#/learn` · Dùng từ cùng gia sư `Chat.tile('menu:vocab')`, công cụ Mindmap `#/mindmap` · 30 chủ đề `#/topics` · Công cụ luyện `#/more` · Từ hôm nay `Chat.command('/tumoi')`) mở từ ô `[data-vhub]` ở Trang chủ; dữ liệu `Data.dash.v6` |
| Tiến độ | `#vProgress`, `data-view="progress"` | `Progress.render()` vẽ: `.pg-card.pg-hero` **Tổng quan** (3 KPI + trình độ → mục tiêu) → thẻ chỉ số phụ → `#pgHub` (`LearnHub.fillProgress`: **Kế hoạch hôm nay**, **Ôn tập tổng hợp**, **Hồ sơ năng lực (theo bằng chứng)** + nút Báo cáo tuần/tháng; lỗi API chỉ hiện thẻ "Thử lại", phần cũ vẫn đúng) → **7 ngày qua** → **Năng lực theo kỹ năng** → **Điểm cần cải thiện** → **Lộ trình 6000 từ** | `Progress`, `LearnHub` trong `src/app.js`; `dashboard()` và `insights()` trong `app_runtime.py`; `/api/learning/overview|plan|review|report` |
| Cá nhân | `#vSettings`, `data-view="settings"` | `renderSettings()` vẽ thanh tab `nav#setTabs.jump[role=tablist]` (6 nút `data-slide="sProfile|sLearn|sLook|sAi|sData|sHelp"`, đứng yên ở đầu màn, nút đang xem tự cuộn vào giữa) → vùng vuốt NGANG `#setPager.hpager.spager` (CSS scroll-snap; mỗi trang `section.hpage.spage` rộng 100% và tự cuộn DỌC riêng; `#vSettings` không còn tự cuộn dọc, từ 15/12/2026): trang **Hồ sơ** `#sProfile` = `.prof-head` (gradient) → thẻ PRO `.pro-card#fPro[data-pro]` (`proCardHtml()`) → Hồ sơ (`#fName` + `#fSave`, danh sách `.pf-row` chạm-để-đổi `#pfLevel #pfTarget #pfGoal #pfTeacher #pfCorrection #pfSupport` → `pickProfile()` mở sheet → `Prof.set()` → RPC `set_profile`; không còn mở màn chat `menu:settings`) → trang **Học tập & nhắc học** `#sLearn` (`#fV6Set`, `#pfDaily`, `#fRemind`, công tắc `#fReviewRemind #fAutoAudio #fShowTrans` → `set_profile`, `#fNotif`) → trang **Giao diện** `#sLook` (`#fLang` **Ngôn ngữ sử dụng** – một lựa chọn cho toàn app, mở thẳng danh sách ngôn ngữ `LangSheet.open`; `#fTheme` sáng/tối) → trang **Dịch vụ AI** `#sAi` (`.ai-status`, `#fKeys`, `.btn2` `#fKeyCheck #fKeyHow`, dòng gợi ý `.key-tip` nạp nhiều key, `#fKeyRes`, `div#fCfBox.subcard.cf-box` (luôn mở, đầu khung `.sc-head`; từ 17/12/2026 không còn gập) chứa `#fCfTok #fCfAcc #fCfTest #fCfSave #fCfHow #fCfRes` (`#fCfHow` mở mục Hướng dẫn `image`), `details#fUsageBox`; không còn hiện tên model Gemini; mục Quảng cáo `#fAdFree #fPrivacy`, khi bật, nằm cuối trang này) → trang **Dữ liệu** `#sData` (`#fStorageBox #fExport #fImport #fFile #fReport #fPolicy #fClearChat`) → trang **Trợ giúp** `#sHelp` (`.help-grid` `#fStart #fGuide #fKeyGuide #fFaq` + `.app-info`) | `renderSettings()`, `Prof`, `PF`, `pickProfile()` trong `src/app.js`; `profile_settings`/`set_profile` trong `pyshims/app_runtime.py` + `src/worker.js`; mở lại tab → `Prof.load()` đọc lại CSDL (đổi trong chat cũng hiện đúng). `AppHost.cloudflareHelp('settings')` chuyển sang trang `#sAi` (`renderSettings.go`), mở `#fCfBox` rồi cuộn tới `#fCfTok`. Mỗi lần vẽ lại, `renderSettings()` giữ trang đang xem và vị trí cuộn từng trang; vào lại tab Cá nhân (`UI.show` đặt `renderSettings.reset`) thì về trang Hồ sơ |
| Bài học đang học | `#vLesson` | `#lessonKeyWarn` (khi chưa có key) → `#screen` | `Chat`/`Lesson` trong `src/app.js`; `src/pretty.js` render message |
| Kho bài đã học | `#vLibrary` | `.lib-top` dính trên cùng (`#libSearch #libChips #libDays`) → `#libList` | `Library`/`Store` trong `src/app.js`; IndexedDB |
| Hướng dẫn | `#vGuide` | Không đổi cấu trúc (chữ đường đi cập nhật theo bố cục mới) | `src/guide.js`, `renderGuide()` trong `src/app.js` |

**Thông báo chưa có API key:** mọi phần tử `[data-keyban="home|learn|tutor|lesson"]` được `renderKeyBanners()` (`src/app.js`, gần `appKeys()`) vẽ bằng `keyBannerHtml()`: dòng tiêu đề bấm được `.kb-head` (`data-kb="toggle"`), mặc định thu gọn; mở rộng (`.keyban.open`) mới hiện `.kb-body` gồm 1 câu lý do, 2 nút cạnh nhau `data-kb="enter|studio"` (`KeySheet.open()` / mở `AISTUDIO_URL` bằng `openExternal`) và nút `data-kb="video"` chiếm cả hàng bên dưới (`KeyVideo.open()`); hướng dẫn chi tiết nằm ở trang hướng dẫn mục `key` (Cá nhân → Lấy API key). Thẻ lỗi key của Gia sư AI (`app.lesson.nhap_api_key_cach_lay_key`, `.pe-studio`) và Cá nhân → Dịch vụ AI (`#fKeyStudio`) cũng dùng nút mở Google AI Studio. Gọi lại ở `UI.show()`, `Home.refresh()`, `pushKeys()` và sự kiện `storage`; có key → `hidden`. CSS `.keyban` trong `src/app.css` (cạnh `.notice`). Popup `KeySheet` chỉ có ô dán/nhập key (`.ks-form`: nút Dán, `#ksInput`, nút Lưu key) + thanh tiến độ 0/3; khi đã có key thì thêm danh sách key.

**Design System:** `src/tokens.css` giữ nguyên mọi giá trị cũ (6000 từ và WebApp dùng chung), chỉ **thêm** biến: `--k-streak`, `--r-2xl`, `--sh-soft`, `--sh-lift`, `--g-hero` (gradient indigo → tím cho khối nổi bật), `--g-night` (nền đêm cho giáo viên/Live), `--c-on-hero*`, `--c-hero-*`. `src/app.css` viết lại phần 1–4 (thành phần, khung app, từng màn) và mục 10 (màn hình lớn/nhỏ); phần 5–9 (màn học `pretty.js`, trả lời/ghi âm, lớp phủ, Hướng dẫn, báo cáo/quảng cáo) giữ nguyên class, chỉ chỉnh bo góc/bóng.

### 3.2. Điều hướng

- Một hệ thống điều hướng trong `src/app.js`: `UI.show(view, dir, onExit)`, `UI.lesson(page, onExit, up)`, `UI.tab(view)`, `UI.back()`, lịch sử `UI.trail`. Back về đúng nơi vừa đứng (bảng trượt đã mở bài, màn bài trước, Kho bài đang tìm, mục Hướng dẫn đang đọc, tab Cá nhân, tab đã xem trước đó). Quy tắc đầy đủ: AI_CONTEXT_CORE 4.3b. Test: `tools/pending/e2e_back_steps.py`.
- `window.AppNav = {show, back, view}` để WebApp/test gọi.
- **Back trong WebApp:** `hardwareBack()` → `WebApp.back()` hỏi `frame.AppBack.handle()` trước (trang đăng ký `AppWebView.onBack(fn)`, `fn` trả `true` nếu đã tự lùi); chỉ khi trang trả `false` mới lùi `WebApp.hist` hoặc đóng WebApp. Các trang kỹ năng (`speaking|listening|writing|quiz`) đăng ký qua `PX.onBack` và gọi `leave()` lùi từng bước. Test: `window.__appHardwareBack()` (`tools/pending/e2e_practice.py`, `tools/pending/e2e_back_button.py`).
- **`SKILL_PAGES` (`src/app.js`):** bảng `callback_data → [url, tiêu đề]`; thêm kỹ năng mới dạng trang riêng = thêm 1 dòng ở đây + `ROUTES` + `ROUTE_MAP` trong `tools/build.py`.
- Tab sáng khi ở màn con = tab gốc gần nhất trong `UI.trail`; không có thì `SUB_OF` (`lesson`/`library` → `learn`, `guide` → `settings`).
- Event delegation trên `#views` dựa trên `data-tile`, `data-cmd`, `data-webapp`, `data-guide`, `data-view`, `data-vhub` (bảng Từ vựng) và `data-pro` (trang PRO; phần tử con có `data-pro` nằm trong nút khác được ưu tiên vì `closest()`, nên huy hiệu `[data-pro-badge]` trong thẻ tính năng **không** được gắn `data-pro`: chạm bất kỳ đâu trên thẻ là vào tính năng; chỉ dải `[data-pro-strip]`, thẻ PRO ở Cá nhân và nút tắt quảng cáo dẫn tới trang PRO). Huy hiệu khi không giới hạn số cuộc gọi dùng lớp `.pro-badge.free` (dòng chữ thông tin, không phải dạng nút).
- Trang vuốt ngang dùng chung `wirePager(pager, bar)` (`src/app.js`): nút `[data-slide]` của thanh tab → `scrollTo` theo `clientWidth` (đảo chiều khi `direction:rtl`), tab đang sáng đồng bộ theo vị trí cuộn (tạm khóa đến khi cuộn tới đúng trang khi bấm tab), thanh tab dài tự cuộn nút đang xem vào giữa; trả về `{go, goId}`. Dùng cho Học tập (`#learnTabs`/`#learnPager`, gắn một lần trong `setupNav()`) và Cá nhân (`#setTabs`/`#setPager`, gắn lại sau mỗi lần `renderSettings()` vì DOM được vẽ lại). CSS `.hpager/.hpage` (và `.spager/.spage` cho Cá nhân) trong `src/app.css`. Không còn thanh nhảy mục `data-jump` / `syncJump` cuộn dọc.
- Vuốt ngang giữa 5 tab gốc: `setupSwipeNav()` (`src/app.js`, gọi cuối `setupNav()`) nghe `touchstart/touchmove/touchend/touchcancel` (passive) trên `#views`. Chỉ chạy khi đang ở tab gốc (`ROOTS`) và không có `#sheet`, WebApp, ảnh phóng to (`.zoom`) hay `body.typing`; bỏ qua cử chỉ bắt đầu trong 20 px sát mép màn hình (cử chỉ Back của hệ thống), trong `input/textarea/select/[contenteditable]`, thanh `.jump` và phần tử `[data-noswipe]`. Ý định ngang: |dx| > 1,5·|dy|; chốt khi |dx| ≥ 64 px hoặc vuốt nhanh (≥ 36 px, ≥ 0,5 px/ms). Vùng cuộn ngang bên trong (`.hpager`…) được ưu tiên: chỉ khi nó đang ở đầu/cuối theo hướng vuốt (đọc lúc chạm) thì cử chỉ mới sang tab kề (Học tập trang cuối → Gia sư AI, Cá nhân trang đầu → Tiến độ…). RTL đảo chiều theo `direction`. Lúc kéo, trang gốc dịch theo ngón tay (hệ số 0,35, tối đa 90 px) và hoàn về nếu không chốt; chốt thì `UI.show(view, dir)` (tham số `dir` tùy chọn) chạy hoạt ảnh `.sw-fwd`/`.sw-back` (tắt khi `prefers-reduced-motion`). Màn con (`lesson`, `library`, `guide`) không vuốt.
- `src/index.html` chứa `data-*` và ID; `src/app.js` là nơi bind/catch events.
- Bảng trượt (`#sheet`/`#sheetCard`, `sheet()`/`closeSheet()`): một bảng tại một thời điểm; bảng mở bảng khác thì bảng cũ gọi `onClose` (RemindSheet mở từ V6Sheet → đóng thì mở lại V6Sheet). Nút Back Android đóng bảng trước (`hardwareBack()`).

**Khi sửa nút không hoạt động:** đọc cả `src/index.html` và vùng event delegation trong `src/app.js`; kiểm tra đúng thuộc tính `data-*`, không chỉ thay CSS/HTML.

### 3.3. Rendering message/bài học

| Thành phần | File | Trách nhiệm |
|---|---|---|
| Nhận message từ runtime | `src/app.js` (`Server`, `Bridge`, `Chat`) | Nhận message/keyboard/bytes và cập nhật state |
| Lưu kho chat UI | `src/app.js` (`Store`) | IndexedDB `vozneli_chat` |
| Format/sanitize | `src/app.js` | Format text, HTML/Markdown, media helpers |
| Render thẻ bài học | `src/pretty.js` | Hero/card/section/quiz/audio/image/keyboard actions |
| DOM khung bài học | `src/index.html` (`#vLesson`, `#screen`) | Nơi render kết quả |

**File set tối thiểu:** `src/app.js`, `src/pretty.js`, `src/index.html`; thêm `src/app.css` khi lỗi giao diện.

---

## 4. BẢN ĐỒ PYTHON — COMMANDS VÀ SYSTEM

### 4.1. `bot/commands/` — điểm vào người học

| File | Chức năng chính | Service/module liên quan thường cần đối chiếu |
|---|---|---|
| `bot/commands/home.py` | Start/home/menu; mở progress, Live, webapp; điểm vào các lệnh chính | `bot/commands/common.py`, `bot/system/menu.py`, `bot/system/billing.py`, `src/app.js` |
| `bot/commands/common.py` | Helper chung cho commands, VIP text/markup, safe edit, require_vip | Bất kỳ command nào dùng helper chung |
| `bot/commands/lesson.py` | Tạo/gửi bài học theo level, xử lý lựa chọn và hoàn thành bài | `lesson_engine.py`, `teacher.py`, `lesson_factory.py`, `learner.py`, `language.py`, `lesson_audio.py` |
| `bot/commands/vocab.py` | Học từ vựng thường, tạo thẻ, audio/TTS và đánh dấu kết quả | `learner.py`, `ai.py`, `tts.py`, `language.py`, `review_coach.py` |
| `bot/commands/grammar.py` | Bài ngữ pháp, tạo câu hỏi, feedback, audio | `learner.py`, `ai.py`, `tts.py`, `teacher.py` |
| `bot/commands/listening.py` | Tạo bài nghe, TTS, phát audio, câu hỏi và chấm nghe | `learner.py`, `ai.py`, `tts.py`, `lesson_audio.py`, `config.py` |
| `bot/commands/speaking.py` | Challenge nói, ghi nhận phiên nói/turn, voice feedback, picture mode | `learner.py`, `voice_coach.py`, `live_audio.py`, `live_teacher.py`, `teacher_memory.py` |
| `bot/commands/writing.py` | Challenge viết, nhận bài nộp và lưu feedback/score | `learner.py`, `ai.py`, `teacher.py`, `error_taxonomy.py` |
| `bot/commands/quiz.py` | Quiz theo chủ đề/kỹ năng, tạo question batch và session | `learner.py`, `ai.py`, `language.py` |
| `bot/commands/roleplay.py` | Chọn nhóm địa điểm/tình huống, chạy roleplay | `situations.py`, `voice_coach.py`, `tts.py`, `config.py`, `teacher.py` |
| `bot/commands/review.py` | Ôn tập đến hạn, đánh giá Again/Hard/Good/Easy, nhắc ôn | `review_coach.py`, `srs.py`, `learner.py` |
| `bot/commands/chat.py` | Hội thoại tự do, session/chat memory, prompt/TTS | `learner.py`, `ai.py`, `teacher.py`, `teacher_memory.py`, `language.py` |
| `bot/commands/settings.py` | Hồ sơ, level, goal, sửa lỗi, language, teacher, audio, notification preferences | `learner.py`, `language.py`, `review_coach.py`, `menu.py` |
| `bot/commands/vocab6000.py` | Entry/menu và gửi danh sách từ 6000 từ hàng ngày/tuần, archive, scheduled push; TTS lỗi chỉ báo bằng `c.answer(show_alert=True)` (không gửi tin chat; shim chỉ nhận lần `answer` đầu nên không trả lời callback trước khi tạo audio) | `vocab6000.py`, `tts.py`, `config.py`, `app_runtime.py` |

### 4.2. `bot/system/` — dịch vụ nghiệp vụ

| File | Trách nhiệm / dữ liệu chính | Khi cần đọc |
|---|---|---|
| `ai.py` | Gemini text/JSON/audio/conversation; `build_payload` (kẹp token, thinkingConfig), `_attempt_loop` (429 nghỉ key/cặp, key sai, trần số lần thử, lùi model 404), dùng chung sync/async qua `plan_driver` | Mọi chức năng gọi Gemini qua Python |
| `model_registry.py` | Bộ chọn model Gemini tự động mọi loại (ListModels, xếp hạng, hồ sơ newest/lite, Search ≤ 1/ngày, cache SQLite `app_model_registry`, seeds `bot/models.json`; học model không có gói miễn phí: `is_no_free_error`, `mark_not_free`, `free_first`, `free_tier` trong `models.json`) | Đổi/thêm model, lỗi model 404, model không miễn phí, chọn model theo tính năng |
| `plan_driver.py` | `drive_sync`/`drive_async` chạy "kế hoạch thử" dạng generator (một logic thử model/key cho cả đồng bộ và async) | Sửa vòng thử của `ai.py`/`tts.py` |
| `ai_usage.py` | Bảng đếm `app_ai_usage(day, feature, model, ok, fail)`, giữ 60 ngày, `summary()` | Thống kê sử dụng AI |
| `i18n.py` | `tr/ltr` đọc `bot/i18n/<locale>/bot.json` theo fallback, `set_locale(ui, support)`, `enum_label/stored_enum` (giá trị cũ tiếng Việt trong CSDL), `packed/unpack` (câu đã lưu dựng lại theo ngôn ngữ), số nhiều CLDR | Mọi câu bot/Python hiển thị cho người học |
| `config.py` | Đọc env, key pool, Cloudflare credentials, model/config flags, local user config | Lỗi cấu hình, key rotation, model list, feature flag |
| `learner.py` | SQLite chính; schema/migrations; users/students, lesson history/progress, vocab/grammar, mistakes, chat, speaking/writing, quiz bank | Bất kỳ thay đổi dữ liệu học tập hoặc dashboard |
| `teacher.py` | Xây context/prompt gia sư, quyết định kỹ năng/độ khó, đánh giá năng lực và ưu tiên học | Chất lượng/logic phản hồi gia sư, thích ứng trình độ |
| `teacher_memory.py` | Schema và bộ nhớ dài hạn, event/session, summary, taxonomy kỹ năng/trình độ | Bộ nhớ giáo viên Live, lưu session hoặc thông tin học viên |
| `menu.py` | Menu và cấu trúc nút/luồng điều hướng kiểu bot | Thay đổi callback/menu trong commands |
| `language.py` | Nguồn duy nhất về ngôn ngữ của prompt AI: `language_context(student)` (ui, support, support_name_en, mode, l1_profile…), `prompt_block()` (khối LANGUAGES chèn vào prompt), `SUPPORT_SHARE` (A1 85 → C2 0 %), hồ sơ L1 `l1_profile()` đọc `bot/i18n/l1/<code>.json`, `cause()`, `learner_phrase()`, `mode_line()`, `goal_en()/correction_en()`, `bank_key()`, `lesson/feedback/roleplay/quiz/vocab_prompt` | Mọi prompt gửi AI cần biết ngôn ngữ giải thích, chế độ hỗ trợ, đặc điểm người nói L1 |
| `middleware.py` | ChatContext middleware | Xử lý context/user ID cho command |
| `quota.py` | Context var chat ID cho quota/billing | Thay đổi quota/AI usage context |
| `billing.py` | VIP, plan, quota, orders/payment lifecycle | Billing/quota/VIP. Lưu ý runtime hiện có patch app-specific; đọc cả `app_runtime.py` |
| `review_coach.py` | Item đến hạn, reminder plan, record result, daily window | Nhắc ôn/đến hạn và tích hợp review |
| `learning_hub.py` | Learning Hub: schema `learning_*`, `record_activity` (event chung, chống trùng), adapter đọc các module, `get_review_queue` (Ôn tập tổng hợp), `build_daily_plan`/`get_daily_plan`/`update_task_status`/`sync_plan_progress` (Kế hoạch hôm nay), `get_overview`, `get_report`, `dashboard_summary` | Kế hoạch, ôn tập tổng hợp, hồ sơ năng lực, báo cáo tuần/tháng |
| `learning_hub_web.py` | Route `/api/learning/*` (không VIP), lời giải thích AI tùy chọn có fallback | API Learning Hub cho vỏ app + WebApp |
| `srs.py` | Hàm tính interval/next review | Đổi thuật toán ôn tập; đọc thêm nơi gọi/ghi lịch |
| `lesson_engine.py` | Chọn bài học daily/alternative và shared lesson (đã bỏ `LESSON_CATALOG` không ai dùng) | Chọn bài hôm nay, nội dung lesson |
| `lesson_factory.py` | Sinh bài định kỳ/cá nhân, scheduler, chống trùng, prompt bài (`_prompt`: `characters[]` + metadata từng lượt), validate lesson (`_validate`: registry nhân vật, gender/emotion/delivery bắt buộc, dựng lại `dialogue[]`), ghi audio/image assets (`_write_audio_assets`: luôn một file `lesson_main.wav` + timeline chờ căn; đã bỏ chế độ hai file `LESSON_AUDIO_MODE=legacy` cho bài mới, bài cũ hai file vẫn đọc được) | Tạo bài tự động, lịch nhắc, chất lượng bài, assets |
| `lesson_audio.py` | Script audio bài: v2 (hai file vi/en, giữ cho bài cũ) và v3 một file (`build_main_script(data, teacher)`, `prepare_main_script`, `fit_script`, `estimate_tokens`, `preflight_main_script`, `pending_timeline`; khớp `buildLessonAudioScript`/`fitScript`/`preflightSingleTts` của JS). Nhân vật + giọng: `character_registry`, `apply_character_registry`, `declared_characters`, `resolve_teacher`, `turn_style`, `voice_plan`, `voice_label`, `CHANNEL_OF` (nam S1, nữ S2), `clean_line`; biểu cảm `cue_text`, `line_cue`; `guess_gender` chỉ để cảnh báo. Khớp `characterRegistry`/`voicePlan`/`turnStyle`/`resolveTeacher` của JS | Audio trong bài học, nhân vật, giọng nam/nữ, biểu cảm |
| `tts.py` | Gemini TTS discovery/order/synthesize/convert WAV/voice; audio bài kho: `synthesize_lesson(plan)` – mỗi giọng 1 request Interactions có `speech_metadata` {style} rồi cắt theo khoảng lặng, ghép đúng thứ tự (`_lesson_steps`, `_split_by_pause`, `lesson_request`, `_check_plan`, chỉ model ≥ 3.8), không tách được thì 1 request 2 người nói; không retry/xoay/đổi dạng; `TTSOnceError.status` failed/unknown, `TTS_STATS['lesson_synthesis_requests']` | Phát âm, giọng đọc, TTS model, audio output |
| `voice_catalog.py` | Danh mục giọng Gemini: `refresh` (ListVoices `type=prebuilt`, phân trang, cache `data/voice_catalog.json` 7 ngày), `current`, `eligible` (giọng multi-speaker + gender metadata khớp), `select_pair` (ngẫu nhiên SystemRandom, tránh cặp gần đây), `validate_profile`, `public_catalog` (cho WebApp), `MULTI_SPEAKER_VOICES` (16 nam/14 nữ, registry dự phòng) | Chọn giọng nam/nữ cho audio bài học |
| `voice_coach.py` | Hướng dẫn và feedback cho speaking/roleplay | Prompt nói, phản hồi giọng nói |
| `live_audio.py` | Chuyển audio, PCM/WAV/OGG, xử lý voice một lượt | Ghi âm và gửi voice qua command |
| `live_model_registry.py` | Discovery và verify model Gemini Live | Model Live/khả năng model |
| `live_teacher.py` | Prompt và cấu hình giáo viên Live, tool declarations/policy, session setup, handle tool/end | Gặp giáo viên, Live teacher, tool call |
| `transcript_analysis.py` | Queue/phân tích transcript, validate, cập nhật lỗi và process loop | Phân tích phiên nói, lưu lỗi/đề xuất |
| `translator_history.py` | Lưu/lấy lịch sử phiên dịch và cặp ngôn ngữ | Lịch sử phiên dịch |
| `live_webapp.py` | Trang WebApp Live + API handlers cho teacher, translator, lesson AI, access/config | Hầu hết API WebApp không thuộc 6000 từ |
| `vip_lesson.py` | Job tạo bài AI, validate/reuse, save image/asset, list/delete/cleanup | Tạo bài AI, kho bài AI, trạng thái job/ảnh |
| `image.py` | Prompt/credential rotation/Cloudflare image generation | Tạo ảnh minh họa |
| `backup.py` | Backup SQLite, prune, startup/run loop | Sao lưu và phục hồi |
| `error_taxonomy.py` | Phân loại/chuẩn hóa lỗi ngôn ngữ | Tính năng phân tích lỗi, error insights |
| `situations.py` | Danh mục tình huống và địa điểm roleplay; `group_name()`, `situation_title()` dịch nhãn theo `bot.situations.*` | Tình huống/địa điểm đóng vai |
| `vocab6000.py` | Dataset access, state/progress, SM-2, favorites, quota và settings 6000 từ | Học/ôn tập/tiến độ 6000 từ và API state |
| `vocab6000_ai.py` | AI enrichment, word forms, sentence validation, conversation chat | AI cho 6000 từ, ví dụ/đối thoại/chấm câu |
| `vocab6000_l10n.py` | Nghĩa/ví dụ/tên chủ đề theo ngôn ngữ giải thích: tạo bằng AI khi cần, cache bảng `v6_l10n`, xóa cache, âm khó theo hồ sơ L1 | Nghĩa 6000 từ ngoài tiếng Việt (WebApp + chat) |
| `vocab6000_pron.py` | Phoneme/pronunciation metadata | Phát âm và phân tích âm vị 6000 từ |
| `vocab6000_smart.py` | Smart learning DB, FSRS, event/error intelligence, placement/palace/sentence logic | Các công cụ thông minh và tiến độ nâng cao 6000 từ |
| `vocab6000_web.py` | Static handler và API `/api/v6/*` cơ bản | API state/review/favorite/settings/quiz/skill/time/backup |
| `vocab6000_audio.py` | Audio 200 từ theo chủ đề: khóa file, catalog 30 chủ đề, yêu cầu đọc cả 200 từ trong một lượt (giọng + kiểu đọc Anh-Mỹ/Anh-Anh), căn từng từ theo khoảng lặng, dữ liệu tin "Nghe cả danh sách", dọn audio 20 từ/ngày cũ | `src/word_audio.js`, `bot/commands/vocab6000.py` |
| `vocab6000_audio_web.py` | API `/api/v6/topic_audio/{catalog,part,word/{word_id}}` | `src/word_audio.js`, `src/app.js` (`WordVoice`) |
| `vocab6000_smart_web.py` | API `/api/v6/s/*` cho smart tools | AI chat, events, settings, errors, placement, analytics, palace, sentence, pronunciation |
| `career_catalog.py` | Danh mục Career English: 16 ngành + `custom` (chuyên môn, vai trò, tình huống, loại tài liệu, cặp vai nhập vai), `scope` an toàn (`medical`/`financial`/`legal`/`safety`/`aviation`), `CATALOG_VERSION`, mở rộng bằng `DATA_DIR/career_catalog_extra.json` | Thêm/sửa ngành, vai trò, tình huống |
| `career_english_ai.py` | Prompt, validator, vòng gọi AI sửa lỗi tối đa 2 lần (`ask`, async), `ai_usage`, `CRITERIA` (9 tiêu chí), `ERROR_TYPES`, `SCOPE_RULES`/`SCOPE_FORBIDDEN`, `TEACHER_PERSONA` | Chất lượng/validate nội dung, chấm bài, an toàn lĩnh vực |
| `career_english.py` | Lưu trữ và nghiệp vụ Career English: bảng `career_english_*`, hồ sơ nghề, outline lộ trình, tạo bài khi mở, chấm, hoàn thành, từ vựng + ôn, lớp phủ `l10n`, kiểm tra đầu vào, nhập vai, báo cáo, ghi Learning Hub (`_hub`) | Dữ liệu/luồng học Career English |
| `career_english_audio.py` | Chọn giọng theo giới tính nhân vật, nhóm ≤ 2 người nói/request, nối WAV, `audioTimeline`, cache `DATA_DIR/career_audio/` | Audio bài Career English |
| `career_english_web.py` | Route `GET /webapp/career-english` và `/api/career-english/*`; lỗi trả `{ok:false, error, message}` dịch qua `ce.err.*`; người dùng từ `_current_user()` | API Career English |

### 4.3. `learner.py` — lưu ý database

`bot/system/learner.py` là một module lớn và là nguồn schema quan trọng. Nó chứa các bảng liên quan tới học viên, lesson, quiz, listening, speaking, writing, vocab, grammar, sessions, messages, mistakes và tiến độ. Khi sửa DB:

1. Đọc phần `init_db()` và các helper migration trong `learner.py`.
2. Đọc các hàm CRUD cụ thể đang dùng bảng đó.
3. Đọc module feature gọi các hàm này.
4. Đọc backup/export/import trong `backup.py` và `app_runtime.py` nếu có thay đổi dữ liệu persisted.
5. Kiểm tra dữ liệu cũ và migration trong test; không chỉ test DB mới.

Không tự suy luận toàn bộ schema từ tên hàm; đọc câu lệnh SQL thực tế và migration.

---

## 5. BẢN ĐỒ WEBAPP — TRANG, SCRIPT, API

### 5.1. Trang WebApp chính

| URL trong app | HTML source | JS/CSS liên quan | Backend/API chính |
|---|---|---|---|
| `/webapp/api-key` | `bot/webapp/api-key.html` | **Dự phòng** – vỏ app và các trang trong app dùng bảng trượt `KeySheet` (`AppHost.openKeys`); cả bảng lẫn trang này không có nút video; trang này chỉ còn mở khi chạy ngoài app hoặc gõ thẳng đường dẫn. Trang nhập/quản lý key; phụ thuộc `src/inpage.js` sau build. `?back=` nhận khóa cũ (`taobai`, `hoc-homnay`, `vip`) hoặc đường dẫn `/webapp/…` (không có `..`/`api-key`) + `from=<tên trang>` → nút cuối "◀️ Quay lại <tên trang>" | `pyshims/app_runtime.py` (set_keys) và localStorage/Worker key flow |
| `/webapp/voice` | `bot/webapp/voice.html` | `bot/webapp/live_teacher.js`, `bot/webapp/live_translator.js`; `bot/webapp/app-theme-live.css` (build chèn). Mở trang không quảng cáo; video thưởng ở Start/Ôn tập: `unlockAndStart()` → `AppWebView.session.ensure('voice')` → `SessionGate` (`src/app.js`) | `bot/system/live_webapp.py`, `live_teacher.py`, `teacher_memory.py`, `live_audio.py`, `transcript_analysis.py` |
| `/webapp/translator` | `bot/webapp/translator.html` | `bot/webapp/live_interpreter.js`; `bot/webapp/app-theme-live.css` (build chèn) | `live_webapp.py`, `translator_history.py` |
| `/webapp/vip` hoặc `/webapp/vip-content` | `bot/webapp/vip.html` | `live_teacher.js`, `teacher_topics.js`, `teacher_grammar.js`, `teacher_content.js`, `teacher_room.js`, `teacher_room.css` (cuộc gọi Gặp giáo viên không có phụ đề dịch; lời hai bên hiện ở `#trTranscript`) | `live_webapp.py`, `live_teacher.py`, `teacher_memory.py`, `teacher.py`, `transcript_analysis.py` |
| `/webapp/hoc-homnay` | `bot/webapp/hoc_homnay.html` | `vip_lesson_core.js`, `lesson_view.js`, `lesson_view.css` | `live_webapp.py`, `vip_lesson.py`, `lesson_factory.py`, `image.py`, `ai.py` |
| `/webapp/taobai` | `bot/webapp/taobai.html` | `vip_lesson_core.js`, `lesson_view.js`, `lesson_view.css` | `live_webapp.py`, `vip_lesson.py`, `image.py`, `ai.py` |
| `/webapp/grammar` | `bot/webapp/grammar.html` | `es_content.js` (sinh khi build), `es_grader.js`, `es_ui.js`, `es_ui.css`, `grammar.js` |
| `/webapp/leccion` | `bot/webapp/leccion.html` | `es_content.js`, `es_grader.js`, `es_ui.js`, `lesson_view.js`, `leccion.js` |
| `/webapp/practica` | `bot/webapp/practica.html` | `es_content.js`, `es_grader.js`, `es_ui.js`, `practice_es.js` |
| `/webapp/speaking` | `bot/webapp/speaking.html` | `exam_core.js`, `practice_core.js`, `speaking.js`, `exam.css`, `practice.css`, `learning_events.js` (Mục 5.6) | `/api/practice/speaking/*`, `/api/practice/tts`, `/api/practice/overview` (`bot/system/practice_web.py`) |
| `/webapp/listening` | `bot/webapp/listening.html` | như trên + `listening.js` | `/api/practice/listening/*` |
| `/webapp/writing` | `bot/webapp/writing.html` | như trên + `writing.js` | `/api/practice/writing/*` |
| `/webapp/quiz` | `bot/webapp/quiz.html` | như trên + `quiz.js` | `/api/practice/quiz/*` |
| `/webapp/career-english` | `bot/webapp/career_english.html` | `exam_core.js`, `practice_core.js`, `career_english.js`, `career_english_lesson.js`, `exam.css`, `practice.css`, `career_english.css` (Mục 5.7) | `/api/career-english/*` (`career_english_web.py`); chỉ PRO (khóa ở vỏ app) |
| `/webapp/tu6000/` | `bot/webapp/vocab6000/index.html` | Module ES trong `bot/webapp/vocab6000/modules/` (vỏ: `app.js`), CSS `assets/css/app.css` + `skin.css`, token `src/tokens.css` | API: `vocab6000_web.py`, `vocab6000_smart_web.py`, các service vocab6000 |

**Thu gọn/mở rộng hộp báo thiếu key:** vỏ app, `inpage.js` và `PX.keyBanner()` dùng chung `localStorage vz_keyban_open` (`1` = mở; mặc định thu gọn). Thêm hộp báo mới thì theo cùng khóa này, không để khung cao cố định chiếm vùng nội dung.



### 5.2. Trang Gặp giáo viên / Live / Luyện thi

- `bot/webapp/vip.html`: trang nhiều chế độ; kiểm tra query `teacher=1` hoặc `mode=teacher` để phân biệt tiêu đề/luồng. Có script giáo viên và các module phòng học/chủ đề.
- `bot/webapp/voice.html`: phòng hội thoại Live, dùng `live_teacher.js` và `live_translator.js`.
- `bot/webapp/live_teacher.js`: logic phía trình duyệt liên quan giáo viên Live, realtime/session UI.
- `bot/webapp/teacher_room.js` + `teacher_room.css`: giao diện phòng/room. Avatar cô Lily: `avatarSvg(kind)`/`paintAvatars()` gắn ảnh vào mọi `[data-ava]`: `.tr-hero`, `.tr-bar`, `.tr-say-ava`, `.tr-mini-ava` → `lily_idle.webp` (chỉ chớp mắt); `#trHalo` (`data-ava="live"`, màn cuộc gọi) → `lily_idle.webp` khi giáo viên nghe, `lily_talk.webp` (chớp mắt + mấp máy) chồng lên khi giáo viên đang nói (`.tr-halo.speaking`); bật giảm chuyển động → `lily_avatar.webp`. Ảnh sinh bằng `tools/make_icons.py`.
- `bot/webapp/teacher_topics.js`: danh sách/chủ đề/flow chọn bài/chủ đề giáo viên (khóa `td.*`; `vi/d/g/p` của nhóm, mục đặc biệt, mức và chủ đề là getter đọc `AppI18n` lúc truy cập, thiếu khóa thì giữ chuỗi tiếng Việt gốc; `r` gửi AI giữ tiếng Anh).
- Đa ngôn ngữ Hội thoại AI Live: `voice.html` gắn `data-i18n` và gọi `Lx('vl.*')`; `applyLang()` chạy lúc nạp và khi nhận `app-lang` lúc không có cuộc gọi.
- Đa ngôn ngữ Phiên dịch Live: `bot/webapp/translator.html`, `bot/webapp/live_interpreter.js` (khóa `tl.*` trong `bot/i18n/*/app.json`); test `tools/test_live_interpreter.mjs` giả lập `AppI18n` bằng `tools/i18n_stub.mjs`.
- Đa ngôn ngữ phụ đề Live và API: `bot/webapp/live_translator.js` (`lc.*`), `bot/system/live_webapp.py` (`bot.live_web.*` trong `bot/i18n/*/bot.json`).
- Đa ngôn ngữ màn Gặp giáo viên: chuỗi tĩnh của `vip.html` gắn `data-i18n` (`tc.*`, `rm.*`), chuỗi động gọi `Lx()`; `applyLang()` chạy khi nhận `app-lang`. `teacher_room.js` gọi `Lx('rm.*')`, tên giáo viên truyền qua `{t}`. `live_teacher.js` (`lt.*`) cần `window.AppI18n.t`; câu hiển thị của `bot/system/teacher.py` nằm ở `bot/i18n/<mã>/bot.json` (`bot.teacher.*`).
- `bot/webapp/teacher_grammar.js`: `window.TEACHER_GRAMMAR = { levels, topics }` – 64 chủ điểm ngữ pháp A1 → C2 (id `g-<lv>-…`, trường `lv/i/vi/en/d/f/g/p/m`: trình độ, biểu tượng, tên Việt/Anh, mô tả, cấu trúc, mục tiêu, câu ví dụ [Anh, Việt], lỗi hay gặp [sai, đúng]). Nạp trước `teacher_room.js`.
- `bot/webapp/teacher_content.js`: `window.TEACHER_CONTENT = { topics, grammar }` – nội dung tiếng Anh mở rộng cho 116 chủ đề (`p` mẫu câu, `d` hội thoại 8 câu, `q` câu hỏi, `s` tình huống) và 64 chủ điểm (`x` ví dụ, `e` bài luyện [đề, đáp án], `d`, `q`, `s`), khóa = id chủ đề. Câu lẻ trong `d` là phần giáo viên. Thêm chủ đề mới thì phải thêm nội dung ở đây (`tools/pending/test_live_lesson_plan.py` kiểm tra).
- `bot/system/live_lesson_plan.py`: giáo án 15–20 phút theo bước của kênh `teacher_live` (xem AI_CONTEXT_CORE 4.6e); đồng hồ và giữ nhịp ở `LessonPacer` trong `live_teacher.js`.
- `bot/webapp/live_translator.js`: client xử lý Live translator/voice feature được nạp trong một số trang Live.

**Chọn trình độ khi nói chuyện:** cả "Hội thoại Live" và "Gặp giáo viên" có hàng nút `A1 · A2 · B1 · B2 · C1 · C2`; tiếng Việt trong lời giáo viên giảm dần theo cấp. Không có chế độ "Tự động": mặc định luôn đang chọn trình độ hiện tại của người dùng (hồ sơ trên máy); chỉ khi người dùng chọn mức khác mới theo lựa chọn đó.

- Thang ngôn ngữ (≈ % lời giáo viên bằng **ngôn ngữ giải thích**, mặc định tiếng Việt): A1 85 · A2 65 · B1 40 · B2 20 · C1 5 · C2 0. Hai nơi giữ số liệu và **phải khớp nhau**: `language.SUPPORT_SHARE` (`bot/system/language.py`; `LIVE_VI_SHARE` trong `live_teacher.py` là tên cũ trỏ cùng dict) và trường `vi` (tên khóa cũ) của `LiveLevel.LEVELS` (`bot/webapp/live_teacher.js`). Thanh tỉ lệ `levelMix` hiện cờ 🇻🇳 khi giải thích bằng tiếng Việt, `🗣️ x% <tên bản ngữ>` cho ngôn ngữ khác, `🇬🇧 100% English` khi giải thích bằng English.
- Dữ liệu dùng chung: `window.LiveLevel` (cuối `bot/webapp/live_teacher.js`) – `get/set/user/setUser/chosen/source/hint/info/mix/LEVELS` (6 mức A1–C2, mỗi mức có `code,label,vi,name,short,hint`). Hai khóa localStorage: `vz_user_level` (`USER_KEY`, bản sao trình độ hồ sơ – ghi bởi `LiveLevel.setUser()` trong `vip.html` `access()`/tool `set_learning_level`, `voice.html` khi mở trang (đọc `/api/vip/access`) và `Prof.mirror()` trong `src/app.js`) và `vz_live_level` (`KEY`, lựa chọn riêng; chọn đúng trình độ của mình → xóa khóa này). `get()` = lựa chọn riêng ‖ trình độ người dùng ‖ `A1`, không bao giờ rỗng. Chỉ lưu trên máy, **không** đổi `students.level` trong SQLite.
- Giao diện: `voice.html` (`#lvlBox/#lvlSeg/#lvlBar/#lvlMix`, hàm `renderLevel()`; hàng chọn giáo viên `.tch`); phòng giáo viên vẽ vào mọi `.tr-lvl` bằng `renderLevels()` + `mixHtml()` trong `teacher_room.js` (trang chính trong `#trLvlFold`, giá trị `#trLvlCur`; thẻ chủ đề `#trDetailIn`; sheet chủ đề tự nhập `#trCustom`); CSS `.tr-lvl*` (`.tr-lvl-seg` 6 cột đều, `.tr-lvl-bar`, `.tr-lvl-mix`, `.tr-lvl-src` – dòng "Theo trình độ hiện tại của bạn" / "Bạn đang chọn …") cuối `teacher_room.css`; `TeacherRoom.renderLevels()` công khai để `vip.html` vẽ lại sau khi đọc hồ sơ. Nút bị khóa khi đang gọi (đổi áp dụng từ buổi sau).
- Gửi đi: `LiveTeacherClient` nhận tùy chọn `liveLevel` (hàm/chuỗi) và gộp `live_level` vào `client_context` của `POST /api/vip/teacher/live/setup`. `voice.html` và `teacherStartLive()` trong `vip.html` đều truyền `liveLevel:()=>LiveLevel.get()`.
- Máy chủ: `live_teacher.chosen_live_level()` (nhận `LIVE_LEVELS` A1–C2) + `level_rule()` (`_LEVEL_LANGUAGE_RULES`, mỗi mức có tỉ lệ, việc gì nói tiếng Việt / tiếng Anh, độ dài câu và một lượt nói mẫu) tạo khối "LEVEL AND LANGUAGE" đặt **ở cuối** system instruction, chỉ cho kênh Live (`teacher_live`, `voice_live`). `build_live_setup()` trả `opening_text = opening_text(level)` – câu "[APP] SESSION START" kèm lời nhắc tỉ lệ (`LEVEL_OPENING`). Mức chọn cũng quyết định `vad_config()` (A1/A2 chờ im lặng 1200 ms). Không nhận được `live_level` (bản app cũ…): `build_live_setup()` điền `profile_live_level(snap)` = trình độ hồ sơ (mặc định A1) nên luôn có khối LEVEL AND LANGUAGE. `APP_LEVELS` (A1–C1, tool `set_learning_level`) không đổi. Kênh chữ `teacher_text` không dùng khối này.

**Học ngữ pháp với giáo viên:** nút `#trOpenGrammar` (dưới hàng trình độ trên trang chính `vip.html?teacher=1`).

- `teacher_room.js`: `ensureGrammar()` tạo sheet `#trGrammar` (chèn trước `#trDetail` để thẻ chi tiết nổi trên), tab trình độ `#trGLv [data-glv]` (A1…C2 + "Gần đây"), tìm kiếm `#trGQ` (ưu tiên khớp nguyên cụm không dấu), lưới `#trGList [data-gid]`; `openGrammarDetail(id)` dùng chung `#trDetailIn` (cấu trúc `.tr-g-form`, lỗi hay gặp `.tr-g-mis`, câu ví dụ chạm để nghe, `.tr-lvl`) → `startCall(t)`. "Chủ đề khác" sau buổi ngữ pháp quay lại danh sách ngữ pháp. Mở thẳng: `?grammar=<id>` hoặc `?grammar=B1`. API: `TeacherRoom.openGrammar(lv)`, `TeacherRoom.openGrammarTopic(id)`.
- localStorage mới (chỉ thêm): `tr_gram_recent_v1` (8 chủ điểm gần đây), `tr_gram_lv_v1` (tab trình độ đang chọn).
- `payload(t)` với chủ điểm ngữ pháp gửi `conversation_topic = {id, title, title_vi, kind:'grammar', structure ("dòng 1 | dòng 2"), goals≤4, phrases≤6 (câu ví dụ), mistakes≤4 ("sai → đúng"), level A1…C2, category:'Grammar', custom:false}`; chủ đề trò chuyện giữ nguyên dạng cũ.
- Máy chủ: `live_teacher.topic_rule()` nhánh `kind == 'grammar'` → khối "GRAMMAR LESSON" 7 bước (khởi động → cách dùng + câu hỏi kiểm tra → cấu trúc khẳng định/phủ định/câu hỏi, phát âm, dấu hiệu → so sánh + lỗi điển hình của người nói ngôn ngữ giải thích kèm lý do (`language.cause`, L1 chưa biết → lỗi phổ biến) → luyện có kiểm soát 6–10 câu từng câu → luyện tự do → tóm tắt), ngôn ngữ giảng theo khối LEVEL AND LANGUAGE nếu có, không thì theo trình độ chủ điểm. `GRAMMAR_LEVELS = APP_LEVELS + ('C2',)` chỉ dùng cho nhãn chủ điểm; `APP_LEVELS` không đổi. Mọi giá trị từ app vẫn cắt ngắn + trong ngoặc kép (`TOPIC_MAX_STRUCTURE = 360`, `TOPIC_MAX_MISTAKES = 4`).

**Thiết kế lại phòng giáo viên + Buổi học 1–1:**

- Trang chính `#trHome` (markup trong `vip.html`): thẻ `.tr-hero` (giữ `#trHello #teacherPhase #trStLevel #trStDue #trStMastered #trStCalls`) → `#trResume` (`.tr-resume`, chỉ hiện khi `teacherState.lesson` có) → **① Chọn cách học** `.tr-modes`: hàng `.tr-mode-row` gồm `#trOpenTopics` (**"Trò chuyện với giáo viên theo chủ đề"**; `#trCtaSub` = "Gọi bằng giọng nói · N chủ đề · M tình huống đóng vai") + `#trOpenGrammar`, **bên dưới** là `#teacherStart` (thẻ chính `.tr-mode.main`, Buổi học 1–1) → **② Củng cố & đánh giá** `.tr-list .tr-row`: `#teacherReview` (+ `#trDueBadge` số mục cần ôn), `#teacherReset`, `#trOpenLevel` → **③ Chủ đề gợi ý** `#trSuggest` (`#trSeeAll`) → **④ Tiến độ & cài đặt**: `details.t-fold` (`#teacherRoadmap #teacherPlan`) + `#trLvlFold` (hàng `.tr-lvl`, giá trị đang chọn `#trLvlCur`).
- "Chọn mức học": bảng trượt `#trLevelSheet` (trong `vip.html`, `teacher_room.js` chuyển ra `body` khi bind), bên trong `#teacherUpgradeBox` giữ nguyên `[data-teacher-level]` A2…C1 và `#teacherUpgrade` (logic `teacherUpgrade()` của `vip.html` không đổi). Esc / chạm nền để đóng.
- Màn Buổi học `#trLesson`: thanh `.tr-bar` dính trên cùng (`#trLsSub` chủ đề · kỹ năng, `#trLsStep` "Bước N"), `#trLsStats` (đúng x/y, điểm TB, số bài – chỉ trong phiên trang, không lưu). Trong `.t-stage`: `#teacherFeedback` (① nhận xét bài vừa làm: `.tr-fb` điểm `.tr-score`, `.tr-fb-you`, sai → đúng `.tr-fix`) → `#teacherLesson` (lời giáo viên `.tr-say`, khối Bài học `.tr-blk` với `.tr-focus` + ví dụ `.tr-phrase[data-lsay]` chạm để nghe bằng speechSynthesis) → `#trTaskBox` (`#trTask` nhiệm vụ + gợi ý theo `task_type`, `#teacherChoices`, `#teacherAnswer`, `.teacher-actions`) → `#teacherProgress`. Bài `task_type=choice` ẩn ô viết/nút gửi; `#teacherContinue` là nút phụ "Bỏ qua" khi chưa `finished`. Khi ở màn này `body.tr-in-lesson` ẩn tiêu đề trang + `#teacherNav`.
- **Thiết kế lại màn Buổi học 1–1** – sửa lỗi ảnh giáo viên phình 440 px đè lên bài học + làm lại toàn bộ giao diện. Gốc lỗi: `paintAvatars()` chèn `<img>` vào mọi `[data-ava]`, nhưng luật cỡ ảnh cũ chỉ áp cho con của `.tr-ava` nên `.tr-say-ava` / `.tr-mini-ava` (span trần) hiện ảnh nguyên cỡ. Nay `teacher_room.css` có luật chung `[data-ava]{overflow:hidden;border-radius:50%}` + `[data-ava] img{width:100%;height:100%;object-fit:cover}` và mọi chỗ vẽ ảnh dùng `<span class="… tr-ava" data-ava>` có kích thước cố định (bong bóng 40 px, hàng đang soạn 40 px, màn giới thiệu 56 px). **Không thêm `[data-ava]` mới mà không đặt width/height cho khung.**
  - Markup `vip.html`: `.tr-bar` chỉ còn ‹ · tiêu đề (`#trLsSub`) · `#trLsStep` (bỏ ảnh thứ hai vì vỏ app đã có ảnh ở tiêu đề); màn giới thiệu `.tr-intro` có ảnh `.tr-intro-ava`, chu trình dạng đường thời gian `.tr-cycle` và nút `#trIntroGo` "Bắt đầu buổi học" (click → `#teacherStart.click()`, xử lý trong `teacher_room.js` cạnh `lessonSay`); đáp án `renderTeacherChoices()` vẽ `<span class="tr-opt-k">A</span><span>nội dung</span>`; `teacherRenderNotes/teacherShowSummary` bọc trong `.tr-note`, thông báo lỗi/thiếu key trong `.tr-note.bad`, dòng phân tích `#teacherAnalysisLine.tr-analysis` (hết style nội tuyến).
  - `teacher_room.js`: `renderSessStats()` → 3 ô `.tr-lst` (Đúng x/y · Điểm TB · Đã làm; chỉ hiện sau bài đầu); `feedbackHtml()` → `.tr-fb` có đầu thẻ tô màu theo kết quả, vòng điểm `.tr-score[data-p]` (`paintRings()` đặt `--p` bằng CSSOM), câu trả lời của bạn, sai → đúng; `lessonHtml()` → bong bóng `.tr-say .tr-bubble` + thẻ `.tr-blk` (giải thích, `.tr-focus` trọng tâm, ví dụ `.tr-phrase` có nút loa `.tr-spk`); `taskHtml()` → thẻ nhiệm vụ có chip kiểu bài + gợi ý `.tr-task-hint`; số mục là `<i class="tr-n">1|2|3</i>` (1 nhận xét → 2 bài học → 3 nhiệm vụ, hoặc 1 bài học → 2 nhiệm vụ); `typingHtml()` (đang soạn có khung chờ `.tr-skel`, đang chấm không có); thẻ lỗi `.tr-err` có `.tr-err-ico` + `#trLsRetry`; `tidyProgress()` tách `#teacherProgress` thành từng dòng `.tr-pg`.
  - CSS (`teacher_room.css`, khối "Buổi học 1–1"): thẻ dùng `--tr-card/--tr-line/--sh-1` và `color-mix` theo token `--c-*` nên đúng cả chế độ Sáng/Tối, Lily/Leo; hàng nút trong `.tr-taskbox` là flex-wrap (Gửi 100 %, 🎙️ + Bỏ qua chia hàng; `#teacherContinue.primary` khi `finished`); `#trLesson{overflow-wrap:anywhere}` chống tràn ngang.
  - Giữ nguyên hợp đồng DOM/ID mà `vip.html` và test dùng (`#trLesson .tr-bar #trLsSub #trLsStep #trLsStats .t-stage #teacherFeedback #teacherLesson #trTaskBox #trTask #teacherChoices #teacherAnswer(Label) #teacherSubmit #teacherRecord #teacherStopRecord #teacherAudio #teacherContinue #teacherProgress #trLsRetry [data-lsay]`). Không đổi API, payload, localStorage hay SQLite.
  - Test: `tools/pending/e2e_teacher_tools.py` (15: trắc nghiệm của giáo viên, tab Nói, dòng phân tích sau cuộc gọi, thông báo khi mất mạng), `tools/pending/e2e_page_races.py` (9: mở micro, Kiểm tra, danh sách bài học và cộng đồng khi lỗi mạng).
  - Test: `tools/pending/e2e_teacher_lesson.py` (32 kiểm tra; thêm: ảnh ≤ 64 px / khung 40 px, không đè bong bóng, không tràn ngang, nút bắt đầu ở màn giới thiệu, ô số liệu, vòng điểm, chữ A/B, đánh số mục, trạng thái đang soạn/đang chấm/lỗi). Lỗi 404 `/favicon.ico` của máy chủ thử là do môi trường test, không phải lỗi app.
- Hợp đồng vip.html ↔ teacher_room.js: `teacherRun()` vẫn gọi AI, lưu `teacherState` và đặt hiển thị nút như cũ, cuối khối `try` gọi `TeacherRoom.onLessonData(d, kind, evaluationInput)` (vẽ lại theo bố cục mới), trong `catch` gọi `TeacherRoom.onLessonError(kind, e)` (thẻ lỗi + nút Thử lại). `onLessonStep(kind)` hiện trạng thái "đang soạn bước" / "đang chấm bài" và xóa `#teacherProgress` đầu mỗi bước. `show()` đặt `#teacherFeedback` **trước** `#teacherLesson`. Không đổi API, payload, localStorage hay SQLite.

**Khi lỗi chỉ xuất hiện trong phòng giáo viên:** không chỉ đọc Python backend. Đọc HTML + script được include + API handler tương ứng + theme `bot/webapp/app-theme-*.css` + bridge nếu gọi API.

### 5.6. Bốn trang kỹ năng: Luyện nói / nghe / viết / Kiểm tra

- **Khung chung `practice_core.js` (`window.PX`)**: `api(method,url,body)` (lỗi → `PX.err/msg` tiếng Việt), `screen(name,title,sub)` (đóng bảng trượt, dọn timer + `URL.createObjectURL`, ẩn nút ‹ ở `home`), `onBack(fn)` (một handler duy nhất cho `AppWebView.onBack`), `busy(title,steps,note)` (màn chờ có các bước; đặt `PX.busyOn` để chặn Back), `fail(e,retry,backLabel,back)`, `keyBanner/bindKeys`, `hero/crit/hist/steps/spk/diff/markErrors/usedWords`, `recorder({max,onTick,onLevel,onAuto})` (MediaRecorder + thanh mức), `player(host,src,opts)` (tua 5 giây, tốc độ 0,75/1/1,25), `say(text)` (≤3 từ: TTS máy; dài hơn: `/api/practice/tts` có cache + dự phòng), `b64ToUrl/freeUrl/revokeUrls`, `openPage(url)` (sang trang WebApp khác, Back quay lại).
- **`speaking.js`**: màn đầu (hero điểm, 2 kiểu `[data-mode=task|picture]`, lối Gặp giáo viên  & SAT, lịch sử) → đề (`/speaking/new`) → chuẩn bị đếm ngược → ghi âm (mục tiêu giây theo trình độ `SPEAK_PLAN`) → nghe lại bản ghi → `/speaking/evaluate` → nhận xét (điểm, CEFR, so lần trước, 5 tiêu chí, WPM, lỗi đánh dấu, bản sửa diff, bản tự nhiên, phát âm). `leave()` lo Back (hủy ghi / xác nhận bỏ bản ghi / về menu).
- **`listening.js`**: chọn A1–C2 → lấy bài chưa luyện từ thư viện cộng đồng của ngôn ngữ giải thích (`/listening/cloud` → `random` → `/listening/import`, xem 7.26), hết bài hoặc lỗi → `/listening/new` (AI) → player + câu hỏi từng câu (`/listening/answer`, đáp án đúng chỉ trả về sau khi trả lời) → kết quả + transcript + từ vựng. **`writing.js`**: 5 dạng (`/writing/new`), yêu cầu tick được, đếm từ theo `WRITE_TARGET`, nháp tự lưu → `/writing/submit` (chấm lại bài đã chấm = lượt mới có `previous`; lỗi lưu vào `add_mistake`). **`quiz.js`**: 5/10/15 câu × 4 chủ đề (`/quiz/start`; đáp án có trong dữ liệu trả về nên người dùng kỹ thuật có thể xem — chấp nhận vì là tự luyện) → `/quiz/finish` (`add_session('quiz')`) + `LearningEvents` `quiz_submit`; "Làm lại câu sai" không tính điểm.
- **`bot/system/practice_web.py`**: route `GET /api/practice/overview`, `POST /api/practice/tts`, `/speaking/new|evaluate`, `/listening/new|answer|import`, `GET /listening/history|cloud`, `/writing/new|submit`, `/quiz/start|progress|finish`, `GET /library`, `POST /open`, `GET /review` (Kho bài – xem bullet bên dưới). Tái dùng `commands.speaking._new_challenge`, `commands.listening._generate`, `learner.*`, `ai.generate_json(_audio)`, `teacher_memory.record_voice_feedback`. Lỗi trả `{ok:false,error,message}` (400/404/409/422/502), thông báo tiếng Việt, không lộ chuỗi lỗi thô/khóa. Lưu ý: chấm nói yêu cầu thêm khóa `scores/highlights/next_focus` ngoài `_FEEDBACK_SCHEMA` — nếu model không trả, UI tự ẩn phần đó.
- **Hoàn thành trong Learning Hub**: vẫn dò từ bảng DB (speaking/listening/writing); deep link `tile:menu:speaking|listening|writing` đi qua `SKILL_PAGES`. Kho bài (`Store`) **không còn nhận mục mới** từ 4 kỹ năng này (trước đây mỗi lượt chat được lưu); lịch sử nằm trong màn đầu từng trang.
- **Kho bài của 4 trang (lưu & mở lại bài AI đã tạo).** Nguồn dữ liệu (không thêm bảng DB mới): `speaking_challenges` + `speaking_turns`; `listening_lessons` (+ mp3 trong DB/đĩa) + `listening_attempts`; `writing_challenges` + `writing_attempts`; **bộ Kiểm tra lưu JSON** `DATA_DIR/practice_state/quiz_sets.json` (`_qs_*`, giữ `_MAX_SETS=24` bộ gần nhất, `base` = bộ gốc để gộp các lượt làm lại); **ảnh Mô tả hình ảnh lưu đĩa** `DATA_DIR/practice_images/speaking_<id>.bin` (`_image_load/_image_save`; mở lại dùng đúng ảnh đã vẽ, không vẽ lại). Mọi thứ nằm dưới `DATA_DIR` nên `src/worker.js` (IDBFS) tự giữ qua lần mở app sau.
  - **Mục hiển thị chung** (`_lib_speaking|listening|writing|quiz` → `{skill,id,review_id,kind,title,sub,level,state new|doing|done,score,unit '/10'|'%',tries,at,progress{i,n},draft_key}`). Quy ước id: speaking = `challenge_id`; listening/writing = id lượt mới nhất (`review_id` = lượt đã hoàn thành mới nhất); quiz = id bộ mới nhất trong nhóm `base`. Lượt "làm lại" chưa làm gì **không** làm mất trạng thái `done` + điểm cũ (`done_id`).
  - `POST /api/practice/open {skill,id,mode}`: `resume` (đang dở) hoặc `redo`; trả `resumed` (true = tiếp tục đúng chỗ). Nghe: tiếp tục **không** gọi `start_listening_attempt` trên lượt `active` (hàm này đặt `current_index` về 0); làm lại tạo lượt mới từ bài đã có (`_attempt_from_lesson`). Viết: tiếp tục lượt `started`; làm lại = `start_writing_attempt` cùng đề. Quiz: tiếp tục bộ `picks` đang dở; làm lại = `_qs_create` bộ mới cùng `base` + cùng câu hỏi.
  - `GET /api/practice/review`: nói (các lượt + bản sửa), nghe (từng câu + transcript + từ vựng), viết (bài + chỗ sửa + bài mẫu), quiz (câu chọn/đáp án/giải thích) — đều đọc từ DB/JSON, KHÔNG gọi AI. `POST /api/practice/quiz/progress` lưu đáp án đang chọn sau mỗi câu.
  - **Frontend**: `practice_core.js` thêm `PX.libLoad/libOpen/libReview/libMeta/libResume/libList/libBind` (thẻ "Tiếp tục bài đang làm" + danh sách + bảng chọn Tiếp tục/Làm lại/Xem lại); CSS `.px-lib/.px-lr/.px-resume/.px-lib-acts/.px-turn` trong `practice.css`. Mỗi trang có `openItem(it, mode)` + `review(it)` và màn xem lại riêng (không hỏi xác nhận khi Back: tự lưu + toast). Luyện viết: bản nháp theo từng đề trong `localStorage` (`px_writing_draft_v2`, khóa `draft_key`).
  - Test: `tools/test_practice_web.py` (165, có 4 mục "Kho bài"), `tools/pending/e2e_practice.py` (74).

### 5.7. Trang Career English (Tiếng Anh chuyên ngành, chỉ PRO)

- `career_english.html` nạp `exam_core.js` (EX), `practice_core.js` (PX), `career_english.js`, `career_english_lesson.js` và CSS `exam.css`/`practice.css`/`career_english.css`. `career_english.js`: khởi động + kiểm tra `AppWebView.pro` (`CE.proState`, khóa khi `onChange` báo hết hạn), màn Home / Ngành / Chuyên môn / Nghề tự nhập / Hồ sơ / Tạo lộ trình / Kiểm tra đầu vào / Lộ trình / Ôn từ / Báo cáo. `career_english_lesson.js`: một bài (tab Tổng quan, Từ vựng, Mẫu câu, Hội thoại, Nghe, Đọc, Nói, Viết, Nhập vai, Kiểm tra, Hoàn thành), phát audio gộp và từng đoạn theo `audioTimeline`.
- Mọi chuỗi giao diện qua `Lx('ce.*')`/`Hx('ce.*')` (đủ 17 ngôn ngữ, không chữ Việt cứng); CSS dùng thuộc tính logic (RTL) và token màu `tokens.css` (sáng/tối/tự động, không có animation riêng); Back Android qua `PX.onBack`; không hiển thị tên model hay lỗi kỹ thuật.
- Backend: `bot/system/career_english_web.py` → `career_english.py` → `career_english_ai.py` / `career_english_audio.py` / `career_catalog.py`; model `career_*` trong `bot/models.json`.

### 5.3. Phiên dịch

- Trang: `bot/webapp/translator.html`. Chiều dịch và thiết bị nghe nằm trong `#setupMore`, mặc định thu gọn thành nút `#setupTg` hiện lựa chọn đang dùng (`#setupSum`, ghép từ nhãn các nút `aria-pressed`); nhớ bằng `localStorage vz_tl_setup_open`. Đang dịch (`body.running`) thì ẩn nút này và giữ hàng chọn loa gọn như cũ. `header.wrap` tự cuộn khi màn hình thấp để thanh micro không bị đẩy ra ngoài.
- Script: `bot/webapp/live_interpreter.js`.
- Backend: `bot/system/live_webapp.py` (translator config/history/page/script endpoints), `bot/system/translator_history.py`.
- Bridge: `src/inpage.js` và `src/worker.js` nếu request bị fail hoặc response/audio không về.
- Nếu chức năng dùng Live model, kiểm tra model setup và service/model registry liên quan; đừng nhầm `live_interpreter.js` với `live_translator.js`.

### 5.4. Bài học AI / Xưởng tạo bài

Hai giao diện tạo bài khác nhau nhưng dùng chung một số thành phần:

| Luồng | Frontend | Dịch vụ chính |
|---|---|---|
| Bài học AI (Bài học của tôi / Tạo bài học mới / Cộng đồng) | `hoc_homnay.html` | `vip_lesson_core.js`, `lesson_view.js/css` |
| Xưởng tạo bài từng bước | `taobai.html` | `vip_lesson_core.js`, `lesson_view.js/css` |
| Job, trạng thái, thư viện, ảnh, lưu bài | — | `bot/system/vip_lesson.py` |
| API endpoints và HTML serving | — | `bot/system/live_webapp.py` |
| Sinh prompt/lesson, lịch tạo lesson | — | `lesson_factory.py`, `ai.py`, `teacher.py`, có thể `image.py` |
| Tạo ảnh | Frontend gọi API | `image.py` + Cloudflare/native HTTP integration ở `app_runtime.py` |

**`hoc_homnay.html` từ 15/12/2026 chỉ còn 3 tab: "📦 Bài học của tôi" (mặc định, có `#resume`), "✨ Tạo bài học mới", "🌍 Cộng đồng". Từ 16/12/2026 ba tab là 3 trang vuốt NGANG trong `#hhPager.hpager` (CSS scroll-snap riêng của trang, không dùng `app.css`): `#view-mine`, `#view-create`, `#view-community` (đúng thứ tự tab, mỗi `section.view.hpage` rộng 100% và tự cuộn DỌC riêng; `main` cao 100% khung, `.page-head` và `.tabs` đứng yên ở trên; chế độ đọc bài `body.reading` trả `main` về chiều cao tự nhiên). `setView(v, smooth)` chỉ còn tô tab (`paintTabs`), cuộn pager tới trang (`movePager`, đảo dấu khi `direction:rtl`), rồi chạy `renderMine()/renderResume()` hoặc `Comm.show()`; bấm tab gọi `setView(v, true)` (cuộn mượt, `tabLock` giữ tab không nhấp nháy). Vuốt tay: listener `scroll` của `#hhPager` tô tab theo trang gần nhất và, sau 120 ms đứng yên, gọi `setView` nếu trang đã đổi (nên vuốt cũng vào `viewStack` cho nút Back như bấm tab). Mở trình đọc bài ẩn `#shell` làm pager mất vị trí; `setView(currentView)` của `#readerBack` đưa pager về đúng trang. Trang không còn dùng class `hide` để ẩn/hiện; test kiểm tab đang mở bằng `.tab.active`.** Danh sách ở "Bài học của tôi" và "Cộng đồng" là lưới thẻ (`.grid` 2 cột, `.tile.lc`): khung ảnh 4:3 `.lc-media` (ảnh bìa/ảnh bài trong `.ico`, không có ảnh thì emoji `iconFor` trên nền gradient `gradFor()` g0–g5), nhãn trình độ/trạng thái nổi trên ảnh (`.lc-tags`), thân thẻ `.lc-body` (tiêu đề, ngày, tiến độ, nút). Thẻ cộng đồng dựng trong `community_lib.js` (`render()`, giữ `.cl-tile`, `[data-cl]`, `.ico[data-cover]`, `data-act`), nhận thêm `gradFor` từ `mount()`. Dấu hiệu tài nguyên chỉ là biểu tượng không chữ xếp một hàng (`pills(r)`, `.cl-pills`/`.cl-pill`, `aria-label` lấy từ `cl.img_ok`/`cl.audio_ok`): 🖼️ khi có ảnh (`image_count > 0`), 🔊 khi audio đủ (`audio_status === 'complete'`); thiếu cái nào ẩn cái đó, thiếu cả hai thì không có hàng nào. Tab tạo bài: khung đầu `.mk-hero`, ô chủ đề, gợi ý chủ đề `IDEAS` (tiếng Anh, bấm để điền), nút lớn `#start`; thanh tiến độ `#progressBox` chỉ hiện khi bắt đầu tạo. Đã bỏ tab "Thư viện bài" (`#view-today`, `loadWarehouse`/`loadOwn`/`renderWarehouse`, `libTile`/`ownTile`) và nút sang Xưởng tạo bài; `?tab=today` rơi về `mine`. Bài người học tạo vẫn lưu ở IndexedDB `vozneli_lessons` store `lessons` và mở bằng `openMine()`; bài tạo ở Xưởng tạo bài (cùng store) cũng hiện ở "Bài học của tôi". Tạo xong: nút "📦 Xem trong Bài học của tôi". Trang `taobai.html` và route của nó vẫn còn nhưng không có lối vào từ giao diện. `/api/vip/lesson/library` còn ở server nhưng WebApp này không gọi nữa.

**Không gộp hai kho bài hoặc hai luồng lưu chỉ vì nhãn giao diện tương tự.** Khi sửa, truy vết endpoint và hàm save/load thực tế để biết bài đang lưu ở đâu.

### 5.5. WebApp API route groups

API routes được đăng ký bởi `live_webapp.add_routes(app)`, sau đó `app_runtime._build_routes()` thu thập các route `/api/*` để dispatch trong Pyodide.

**VIP / giáo viên / lesson / translator (`bot/system/live_webapp.py`):**

- Translator: `/api/vip/translator/config`, `/api/vip/translator/history` (GET/POST).
- VIP access/context: `/api/vip/access`, `/api/vip/learning/context`.
- Teacher live: `/api/vip/teacher/live`, `/api/vip/teacher/progress`, `/api/vip/teacher/tool`, `/api/vip/teacher/live/setup`, `/api/vip/teacher/live/end`, `/api/vip/teacher/session/analysis`, `/api/vip/teacher/instruction`.
- Lesson library: `/api/vip/lesson/library`, `/api/vip/lesson/library/{lesson_id}`, `/api/vip/lesson/library/{lesson_id}/asset/{asset}`; `POST /api/lesson/{lesson_id}/timeline` (WebApp lưu timeline đã căn cho bài kho một file, chỉ khi bài có `audio_main_path`).
- AI lesson job: `/api/vip/lesson/context`, `/api/vip/lesson/submit`, `/api/vip/lesson/status`, `/api/vip/lesson/stage`, `/api/vip/lesson/image` (POST/GET), `/api/vip/lesson/result`, `/api/vip/lesson/jobs`, `/api/vip/lesson/config`, `/api/vip/lesson/delete`.

**Learning Hub (`bot/system/learning_hub_web.py`, không VIP):** `POST /api/learning/activity`, `POST /api/learning/state`, `GET /api/learning/overview`, `GET /api/learning/review`, `GET /api/learning/report?days=7|30`, `GET|POST /api/learning/plan` (`{action: ensure|rebuild, daily_minutes}`), `POST /api/learning/plan/task`, `POST /api/learning/plan/explain`, `GET|POST /api/learning/settings`.

**Trang kỹ năng (`bot/system/practice_web.py`, không VIP):** `GET /api/practice/overview[?skill=]`, `POST /api/practice/tts`, `POST /api/practice/speaking/new|evaluate`, `POST /api/practice/listening/new|answer|import`, `GET /api/practice/listening/history|cloud`, `POST /api/practice/writing/new|submit`, `POST /api/practice/quiz/start|progress|finish`, `GET /api/practice/library`, `POST /api/practice/open`, `GET /api/practice/review` (Kho bài; chi tiết mục 5.6).

**Career English (`bot/system/career_english_web.py`, chỉ PRO – khóa ở `AppPro.beforeApi`):** GET `/api/career-english/catalog`, `catalog/l10n`, `home`, `courses`, `courses/{id}`, `lessons/{id}`, `lessons/{id}/audio`, `lessons/{id}/audio/file`, `lessons/{id}/roleplay`, `terms`, `report`; POST `catalog/l10n`, `profiles`, `profiles/{id}`, `profiles/{id}/archive|level|test|course`, `tests/{id}/submit`, `lessons/{id}/progress|submit|practice|complete|l10n|audio|roleplay`, `roleplay/{id}/turn|finish`, `reviews`. Chi tiết: `docs/CAREER_ENGLISH.md` mục 12.

**6000 từ cơ bản (`bot/system/vocab6000_web.py`):**

- `/api/v6/state` (GET), `/api/v6/review` (POST), `/api/v6/favorite` (POST), `/api/v6/settings` (GET/POST), `/api/v6/quiz` (POST), `/api/v6/skill` (POST), `/api/v6/time` (POST), `/api/v6/word/{word_id}/enrich` (GET), `/api/v6/word/{word_id}/cached` (GET), `/api/v6/backup` (GET/POST).
- Không còn route tĩnh `/webapp/tu6000*` trong Python (`app_runtime._build_routes()` chỉ lấy `/api/*`). Trang 6000 từ là file tĩnh `www/webapp/vocab6000/index.html` do `src/app.js` ROUTES và `tools/build.py` ROUTE_MAP ánh xạ. `_NO_CACHE`, `_err`, `_user` vẫn giữ vì `vocab6000_smart_web.py` import.

**6000 từ smart (`bot/system/vocab6000_smart_web.py`):**

- `/api/v6/l10n` (GET `?lang=` / POST) — cache nghĩa theo ngôn ngữ giải thích (đăng ký ở đây, service `vocab6000_l10n.py`).
- `/api/v6/s/state`, `/api/v6/s/events`, `/api/v6/s/settings`, `/api/v6/s/errors`, `/api/v6/s/placement`, `/api/v6/s/weekly`, `/api/v6/s/analytics`, `/api/v6/s/palace`, `/api/v6/s/sentence`, `/api/v6/s/elaborate/{word_id}`, `/api/v6/s/chat/start`, `/api/v6/s/chat/turn`, `/api/v6/s/chat/end`, `/api/v6/s/chat/history`, `/api/v6/s/pron`.

Khi sửa API: đọc cả frontend gọi API, file handler đăng ký route, module service được gọi và `src/inpage.js`/`pyshims/app_runtime.py` nếu lỗi nằm trên đường truyền.

---

## 6. BẢN ĐỒ 6000 TỪ — MINDMAP / HỌC TỪ / SMART LEARNING

### 6.1. Một nguồn duy nhất

Trang 6000 từ chỉ có **một lớp source**: `bot/webapp/vocab6000/`:

- `bot/webapp/vocab6000/index.html` — entry (nạp `../../tokens.css`, `assets/css/app.css`, `assets/css/skin.css`, rồi `modules/app.js`).
- `bot/webapp/vocab6000/modules/app.js` — vỏ app (thay bản gốc cũ không còn được dùng).
- `bot/webapp/vocab6000/modules/home.js`, `modules/learn.js` — Trang Hôm nay và luồng học từng từ.
- `bot/webapp/vocab6000/assets/css/skin.css` — lớp giao diện phủ trên `app.css`, dùng token của `src/tokens.css`.
- `bot/webapp/app-theme-live.css` (vip, voice, translator – theo chế độ Sáng/Tối của app), `bot/webapp/app-theme-light.css` (taobai, hoc_homnay, api-key; dùng biến tokens nên cũng theo chế độ tối) — build chèn link vào trang THEMED. `bot/webapp/app-ui.css` — lớp giao diện chung build chèn vào MỌI trang (phông chữ, bỏ tiêu đề trùng, hộp thoại = bảng trượt).

`tools/build.py` copy `bot/webapp/` → `www/webapp/`, patch URL/inpage.js, chèn token/theme; **không còn bước chép đè**. Sửa file trong `bot/webapp/` là thay đổi đi thẳng vào APK sau khi build lại.

### 6.2. Router/UI hiện hành

`modules/app.js` điều hướng theo hash (`#/dashboard`, `#/topics`, `#/mindmap`, `#/more`, `#/analytics`, `#/settings` và các trang con/công cụ). Các phần chính:

- `ICON` + `ico(name)`: bộ icon SVG nét mảnh dùng cho thanh trên và thanh tab (back, search, theme, home, book, map, grid, chart).
- `TABS`: Hôm nay · Chủ đề · Mindmap · Luyện tập · Tiến độ. Thanh tab `.bottom` kiểu thanh tab app chính (bo góc trên 22 px, ô biểu tượng `b` tô nền khi chọn, chừa `--nav-gap` 8 px dưới nhãn).
- Vuốt ngang giữa 5 tab (giống `setupSwipeNav()` của vỏ app): `setupSwipe()` (gắn một lần ở `boot`, nghe `touchstart/move/end/cancel` passive trên `document`) chỉ chạy ở màn gốc trong `ROOTS`, không chạy khi `body.searching|kb|learning|focus`, có `.modal-bg` hoặc `.gradebar`; bỏ qua cử chỉ bắt đầu trong 20 px sát mép, trong `input/textarea/select/[contenteditable]`, sơ đồ `.mm-wrap` (kéo sơ đồ) và `[data-noswipe]`; vùng cuộn ngang bên trong (`.tabs`, `.mm-tools`) được ưu tiên tới khi chạm đầu/cuối. Ý định ngang |dx| > 1,5·|dy|, chốt khi |dx| ≥ 64 px hoặc vuốt nhanh; lúc kéo `#view` dịch theo ngón tay (0,35, ≤ 90 px). Chốt → `go('#/<tab kề>')` (như bấm tab, có bước lùi) và `swipeIn()` chạy hoạt ảnh `.sw-fwd/.sw-back` (`skin.css`, tắt khi giảm chuyển động, đảo khi RTL). Màn con không vuốt.
- Chạy trong app (`embedded` = `AppWebView.inApp`, `<html class="in-app">`): không có thanh trên riêng (back/tiêu đề/đổi sáng tối); `.top.top-app` chỉ là nút tìm từ `.top-search` hiện ở màn trong `SEARCH_ON` (dashboard, topics, more – `body.with-search`); tìm kiếm mở `.searchbar` có nút Hủy `.search-x` (`toggleSearch()`); tiêu đề mỗi màn gửi lên khung bằng `setTitle()` → `AppWebView.setTitle`. Ngoài app vẫn dùng `.top` cũ.
- Lùi màn: `navStack` + `trackNav()` (hash cùng màn – cùng phần trước `?` – thay mục trên cùng, không thêm bước), `navBackStep()` (`location.replace(absHash(...))`, URL tuyệt đối), `goBack()` (= `go.back`: lùi `navStack`, hết thì `AppWebView.back()` để vỏ app đóng khung/về nơi mở, ngoài app về `#/dashboard`), `go.replace(hash)` (thay màn hiện tại, dùng cho "Học tiếp"). Module con thoát bằng `go.back()` (vd. ✕ và "Quay lại" ở `learn.js`), không gọi cứng `#/dashboard`.
- `renderTopics()`: 30 chủ đề dạng lưới ô `section.tgroup` > `.tgrid` > `a.ttile` (`topicTile()`: biểu tượng `.tt-ic`, số `.tt-no`, tên `.tt-nm`, tên tiếng Anh `.tt-en`, thanh tiến độ + `.tt-pc`), màu nhóm `TOPIC_ACC` (A–E → `--k-*`). `topicRow()` (`home.js`) vẫn dùng ở Hôm nay.
- `MORE` + `renderMore()`: trang **Luyện tập** dạng lưới ô (bàn cờ). `MORE` là mảng nhóm `[tên nhóm, ghi chú, màu nhấn var(--k-*), [[icon, tên, mô tả, href]]]`, 6 nhóm: Luyện hằng ngày, Ghi nhớ, Nghe & Phát âm, Vận dụng, Kiểm tra & Đánh giá, Cá nhân. Render `section.pgroup` > `.pgroup-head` + `.pgrid` > `a.ptile`. Thêm/bớt công cụ: sửa mảng `MORE`, route tương ứng trong `route()`.
- `renderSettings()`: **Cài đặt** chia nhóm thẻ với helper `seg()` (nút chọn phân đoạn), `setRow()` (dòng icon + tiêu đề + gợi ý + điều khiển; tùy chọn `stack`/`danger`), `setGroup()`, `pushRow()` (công tắc nhắc học + giờ). Nhóm: Hiển thị & giọng đọc; Mục tiêu học; Ôn tập thông minh; Dữ liệu & sao lưu; mục Giấy phép thu gọn. Vẫn gọi đúng API store cũ (`setPref`, `setSettings`, `setSmart`, `exportBackup`, `importBackup`, `resetLocal`, `setConsent`).
- `tidyIntro()`: chạy sau mỗi lần render; thẻ `.card` đầu trang có `h2` chữ thường được gắn class `intro`, `h2` thành `eyebrow`, bỏ emoji đầu — làm đầu trang các công cụ con gọn, đồng nhất mà không sửa từng module.
- Tiến độ (`analytics`): chèn 3 ô điều hướng (Báo cáo tuần, Bản đồ, Chỉ số) trước `renderAnalytics`.

`skin.css` (khối Hôm nay `.hero` dùng `--g-hero`/`--sh-lift`, ô `.tile`/`.ptile`/`.ttile` tô màu nhạt theo `--k`/`--acc` như ô Luyện nhanh của Trang chủ) gồm **Phần 1** – lớp dùng chung cho mọi trang con (card/intro/eyebrow, btn, chip, tabs dạng phân đoạn, select, item, stat, bar, opt, details.more, toast, modal) và **Phần 2** – màn riêng (tiles, hero, minis, wordrow, topicrow, learn, `pgroup/pgrid/ptile`, `set-group/set-row/set-ic/set-ctl/set-btns/set-note`, `.seg`, `.switch`, whero, mindmap) + media ≤520px. Tên class `.stack` đã có nghĩa khác trong `app.css` — dòng cài đặt xếp dọc dùng `.set-row.stacked`.

File chính:

- `bot/webapp/vocab6000/index.html`: entry.
- `bot/webapp/vocab6000/modules/app.js`: vỏ app hiện hành.
- `bot/webapp/vocab6000/modules/home.js`: Trang Hôm nay.
- `bot/webapp/vocab6000/modules/learn.js`: luồng học từng từ, grade Again/Hard/Good/Easy.
- `bot/webapp/vocab6000/modules/l10n.js`: nghĩa/ví dụ/tên theo ngôn ngữ giải thích (`L10n`); module nào hiện nghĩa phải đi qua đây, không đọc thẳng `meaning_vi`. Chuỗi giao diện dùng `Lx('v6.…')` (`util.js`).
- `bot/webapp/vocab6000/modules/*`: module chức năng.
- `bot/webapp/vocab6000/assets/css/app.css`: style gốc.
- `bot/webapp/vocab6000/assets/css/skin.css`: lớp giao diện mới.
- `bot/webapp/app-theme-light.css`, `app-theme-live.css`, `app-ui.css`: style phủ cho nhóm WebApp khác của app (theo chế độ Sáng/Tối của app).

### 6.3. Bản đồ module 6000 từ

| Module | Vai trò theo code/import/cách sử dụng | Khi cần mở |
|---|---|---|
| `modules/app.js` (vỏ app) | Router, shell, tabs/nav, điều hướng, mount các màn | Sửa điều hướng/tab/layout gốc |
| `modules/home.js` | Dashboard hôm nay, tiến độ nhanh, từ và topic gợi ý | Sửa Trang Hôm nay |
| `modules/learn.js` | Học từ mới/ôn tập theo phiên, phát âm, chấm nhớ | Sửa màn học từng từ |
| `modules/vocabulary.js` | Nạp index/topic/word và tra cứu từ | Sửa lookup/dataset contract |
| `modules/storage.js` | Local/API state, record/review/favorite/settings/persistence | Sửa lưu tiến độ, đồng bộ, backup hoặc cache |
| `modules/engine.js` | Logic lập phiên/engine chọn từ hoặc state học | Sửa thứ tự/chọn từ/plan; đọc call sites |
| `modules/statistics.js` | Counts, streak, topic stats, daily progress/queues | Sửa dashboard/analytics/quota học |
| `modules/spaced-repetition.js` | Status/mastery/grade labels và lịch ôn phía frontend | Sửa Again/Hard/Good/Easy, hiển thị trạng thái ôn |
| `modules/pronunciation.js` | Phát audio/pronunciation frontend | Sửa phát âm trong 6000 từ |
| `modules/audio.js` | Audio utilities | Sửa xử lý/điều khiển audio |
| `modules/search.js` | Search UI và results | Sửa tìm từ/toàn cục |
| `modules/mindmap.js` | Render/interaction Mindmap | Sửa sơ đồ tư duy/zoom/pan/layout |
| `modules/flashcards.js` | Flashcards và daily review card pools | Sửa thẻ từ/ôn tập |
| `modules/quiz.js` | Quiz/testing UI | Sửa quiz |
| `modules/listening.js` | Listening lab | Sửa bài nghe 6000 từ |
| `modules/speaking.js` | Speaking lab | Sửa luyện nói 6000 từ |
| `modules/conversation.js` | Communication practice | Sửa thực hành giao tiếp/đối thoại |
| `modules/dashboard.js` | `renderAnalytics`, `renderFavorites` | Sửa Tiến độ/Yêu thích; Trang Hôm nay nằm ở `home.js` |
| `modules/enrich.js` | Gọi/đọc dữ liệu enrichment cho từ | Sửa ví dụ/cụm bổ sung/AI enrichment |
| `modules/recall.js` | Active recall | Sửa tự nhớ lại |
| `modules/reverse.js` | Reverse mindmap | Sửa bản đồ ngược |
| `modules/semantic.js` | Semantic network | Sửa mạng ngữ nghĩa |
| `modules/palace.js` | Memory palace | Sửa cung điện trí nhớ |
| `modules/knowledge.js` | My Knowledge Map | Sửa bản đồ kiến thức cá nhân |
| `modules/contrast.js` | Contrast learning | Sửa học phân biệt/cặp dễ nhầm |
| `modules/errors.js` | Error intelligence UI | Sửa hệ thống lỗi |
| `modules/examples.js` | User's own examples | Sửa ví dụ do người học tạo |
| `modules/pronlab.js` | Pronunciation lab | Sửa phòng lab phát âm |
| `modules/plisten.js` | Progressive listening | Sửa nghe tăng dần |
| `modules/chat.js` | AI conversation UI | Sửa hội thoại AI 6000 từ |
| `modules/placement.js` | Placement test | Sửa kiểm tra đầu vào |
| `modules/session.js` | Today's session và weekly review UI | Sửa buổi học và tổng kết tuần |
| `modules/smartdash.js` | `renderInsights`, `renderChallenge` | Sửa Chỉ số thông minh/Thử thách |
| `modules/wordsmart.js` | Smart word card | Sửa thẻ từ thông minh |
| `modules/util.js` | DOM/render/helper functions dùng chung | Sửa UI helper dùng chung |
| `modules/errors.js` | Error handling/UI for learning data | Lỗi trong công cụ học thông minh |

> Bảng trên là bản đồ điều hướng theo module, không phải phân tích từng hàm. Trước khi sửa, xem import/export và API call thực tế trong module tương ứng.

### 6.4. Dữ liệu 6000 từ

`bot/webapp/vocab6000/data/` chứa JSON data, không phải source logic. Dữ liệu này **không** nằm trong `bot.zip`: build chỉ chép sang `www/webapp/vocab6000/data/`; trong app, `vocab6000._json` được thay bằng `_v6_reader` (file local nếu có, không thì `pyodide.http.open_url(<www>/webapp/vocab6000/data/<tên>)`, cache theo tên). Các nhóm chính:

- `index.json`: chỉ mục/lookup tổng.
- `topics.json`: cấu trúc chủ đề.
- `plan.json`: kế hoạch học.
- `vocabulary/topic-01.json` … `topic-30.json`: dữ liệu từ theo topic.
- `dialogues/topic-01.json` … `topic-30.json`: dữ liệu hội thoại.
- `expressions/topic-01.json` … `topic-30.json`: cụm/tổ hợp diễn đạt.
- `quizzes/topic-01.json` … `topic-30.json`: câu hỏi/quiz theo topic.
- `smart/contrast.json`, `pron.json`, `relations.json`, `visuals.json`, `smart_report.json`: dữ liệu hỗ trợ smart/phoneme/semantic/visual.
- `build_report.json`, `packs_report.json`: báo cáo build/dataset.

Khi sửa nội dung từ hoặc dữ liệu: yêu cầu các JSON topic cụ thể liên quan và `index.json`/`topics.json` khi cần; không cần upload toàn bộ 120 file data. Khi sửa engine, ưu tiên module JS/Python/API, không yêu cầu data hàng loạt.

---

## 7. BẢN ĐỒ CHỌN FILE THEO CHỨC NĂNG — DÙNG ĐỂ YÊU CẦU UPLOAD

> Đây là phần quan trọng nhất khi dùng trong chat không có quyền truy cập repo. Cột “Bắt buộc” là nhóm nhỏ nhất để bắt đầu đối chiếu. Chỉ yêu cầu nhóm “Mở rộng” sau khi đọc nhóm bắt buộc và chứng minh dependency liên quan.

### 7.1. App khởi động / màn trắng / loading / Pyodide không ready

**Bắt buộc:**
- `src/app.js`
- `src/worker.js`
- `pyshims/app_runtime.py`
- `tools/build.py`
- `capacitor.config.json`

**Mở rộng nếu log chỉ ra:** `vendor/pyodide/pyodide-lock.json`, `.github/workflows/android.yml`, `android/app/build.gradle`, `android/app/src/main/AndroidManifest.xml`.

### 7.2. Điều hướng, tab, Back Android, mở WebApp hoặc iframe

**Bắt buộc:**
- `src/index.html`
- `src/app.js`
- `src/inpage.js`
- `tools/build.py`

**Mở rộng:** `src/worker.js`, `pyshims/app_runtime.py`, trang HTML cụ thể trong `bot/webapp/`, `android/app/src/main/AndroidManifest.xml` nếu Back/lifecycle native.

### 7.3. Trang chủ / Học tập / Gia sư AI / Tiến độ / Cá nhân

**Bắt buộc:**
- `src/index.html`
- `src/app.js`
- `src/app.css`
- `src/tokens.css`

**Mở rộng theo dữ liệu:** `pyshims/app_runtime.py` (dashboard/insights/notification_plan), `bot/system/learner.py`, các command/service liên quan.

### 7.4. Kho bài đã học / lịch sử bài học / tìm kiếm / bộ lọc ngày

**Bắt buộc:**
- `src/app.js` (Store + Library)
- `src/index.html`
- `src/app.css`

**Mở rộng:** `src/pretty.js` (mở lại/render), `bot/system/learner.py` (nếu dữ liệu gốc), `tools/pending/e2e.py` (test).

### 7.5. Màn học, tin nhắn gia sư, nút bấm, câu trả lời không hiển thị đúng

**Bắt buộc:**
- `src/app.js`
- `src/pretty.js`
- `src/index.html`

**Mở rộng:** `bot/commands/<module>.py`, `pyshims/app_runtime.py` (Transport), CSS nếu lỗi style.

### 7.6. Sửa một kỹ năng học dạng chat

Chọn đúng nhóm theo yêu cầu:

| Feature | Bắt buộc | Mở rộng khi cần |
|---|---|---|
| Bài học theo trình độ / Bài hôm nay | `bot/commands/lesson.py`, `bot/system/lesson_engine.py`, `bot/system/learner.py` | `teacher.py`, `language.py`, `lesson_factory.py`, `src/pretty.js`, `src/app.js` |
| Từ vựng thường | `bot/commands/vocab.py`, `bot/system/learner.py` | `ai.py`, `tts.py`, `review_coach.py`, `src/pretty.js` |
| Ngữ pháp | `bot/commands/grammar.py`, `bot/system/learner.py` | `ai.py`, `teacher.py`, `tts.py` |
| Luyện nghe (**trang riêng**) | `bot/webapp/listening.js`, `bot/system/practice_web.py`, `bot/webapp/practice_core.js` | `bot/commands/listening.py` (`_generate`, `import_cloud`), `learner.py`, `tts.py`, `community_library.py` (hàng chờ audio), `src/community.js` (`random`), `src/app.js` (`SKILL_PAGES`) |
| Luyện nói (**trang riêng** `speaking.js` + `practice_web.py`; handler chat cũ giữ lại) | `bot/webapp/speaking.js`, `bot/system/practice_web.py`, `bot/commands/speaking.py`, `bot/system/learner.py` | `voice_coach.py`, `live_audio.py`, `live_teacher.py`, `teacher_memory.py`, `transcript_analysis.py` |
| Luyện viết (**trang riêng** `writing.js`) | `bot/webapp/writing.js`, `bot/system/practice_web.py`, `bot/commands/writing.py`, `bot/system/learner.py` | `ai.py`, `teacher.py`, `error_taxonomy.py` |
| Quiz/kiểm tra (**trang riêng** `quiz.js`) | `bot/webapp/quiz.js`, `bot/system/practice_web.py`, `bot/commands/quiz.py`, `bot/system/learner.py` | `ai.py`, `language.py` |
| Đóng vai (**không còn ô riêng**, nằm trong Gặp giáo viên → tab Tình huống; `menu:roleplay` → `SKILL_PAGES`) | `bot/commands/roleplay.py`, `bot/system/situations.py` | `voice_coach.py`, `tts.py`, `ai.py`, `teacher.py` |
| Chat tự do (**không còn ô riêng**; `menu:chat` → Gặp giáo viên tab Chat) | `bot/commands/chat.py`, `bot/system/learner.py` | `ai.py`, `teacher.py`, `teacher_memory.py`, `language.py` |
| Ôn tập nhắc lại | `bot/commands/review.py`, `bot/system/review_coach.py`, `bot/system/srs.py` | `learner.py`, `app_runtime.py`, `worker.js` |
| Hồ sơ/cài đặt học | `bot/commands/settings.py`, `bot/system/learner.py`, `bot/system/language.py` | `bot/system/menu.py`, `src/app.js` |

### 7.7. Gemini API key, model text, model rotation, lỗi quota/API

**Bắt buộc:**
- `bot/system/ai.py`
- `bot/system/model_registry.py` + `bot/models.json` (chọn model mọi loại, hồ sơ newest/lite, seeds, deprecated/legacy_until)
- `bot/system/config.py`
- `pyshims/app_runtime.py` (set_keys, tune model, patch, `models_*`, bản AI async)
- `src/app.js` (quản lý key/đẩy key xuống Worker, `Models`, `AppHost.models`, nút "Kiểm tra key" `checkGeminiKey`, bảng lỗi `friendlyGeminiError`)
- `src/worker.js` (message `keys`, call `models*`)

**Mở rộng:** `bot/system/plan_driver.py`, `bot/system/ai_usage.py`, `bot/env.example`, `tools/build.py` (scrub env, build bot.zip), `tools/test_models.py`, `tools/test_model_registry.py`, `tools/test_quota.py`, trang `bot/webapp/api-key.html` (`?back=`/`from=`), `src/inpage.js` (`AppWebView.models`, `AppWebView.keys`, `keyBanner()`, `friendlyError`, `openKeyVideo`).

**Video hướng dẫn lấy API key:** `KeyVideo` trong `src/app.js` (bảng trượt `kind='key-video'`, **đổi video chỉ sửa một dòng `const KEY_VIDEO_URL` trong `src/app.js`** (link YouTube dạng `shorts/`, `youtu.be/`, `watch?v=`), iframe `https://www.youtube.com/embed/<ID>?playsinline=1&rel=0&enablejsapi=1&origin=…` khung 9:16, chỉ tạo khi bấm; đóng/Back/Escape gỡ iframe; nhận `onError` qua postMessage của YouTube → hiện lỗi; nút mở đúng `KEY_VIDEO_URL` bằng `openExternal`), mở từ banner chưa có key của vỏ app và qua `AppHost.openKeyVideo()` từ banner trong WebApp; CSS `.kv-*` trong `src/app.css`; CSP `frame-src 'self' https://www.youtube.com` trong `src/index.html` (`tools/test_security.mjs` kiểm tra). Chuỗi `kv.*`. Test: `tools/pending/e2e_key_video.py`.

### 7.8. TTS / phát âm / giọng đọc không đúng / audio bị lỗi

**Bắt buộc cho TTS backend:**
- `bot/system/tts.py`
- `bot/system/config.py`
- `bot/commands/<feature>.py` hoặc service gọi TTS cụ thể

**Nếu frontend/voice message:**
- `src/app.js`
- `src/worker.js`
- `pyshims/app_runtime.py`

**Nếu 6000 từ:**
- `bot/webapp/vocab6000/modules/pronunciation.js`
- `bot/webapp/vocab6000/modules/audio.js`
- `bot/webapp/vocab6000/modules/learn.js` (nếu phát âm ở luồng học)
- API/Pron service 6000 từ nếu audio được tạo qua backend

**Nếu Live teacher/translator:** đọc thêm page/script tương ứng trong Mục 5; không gộp TTS thường với Live audio.

### 7.9. Ghi âm / speech recognition / gửi voice message / một lượt Gemini Live

**Bắt buộc:**
- `src/app.js` (Recorder, sendVoice)
- `src/worker.js` (liveOneShot nếu dùng)
- `pyshims/app_runtime.py` (audio conversion/handle update)
- `bot/commands/speaking.py` hoặc `listening.py` tùy luồng
- `bot/system/live_audio.py`

**Mở rộng:** `bot/system/voice_coach.py`, `bot/system/ai.py`, Android permission manifest và plugin config khi lỗi quyền/native.

### 7.10. Giáo viên AI Live / cô Lily / công cụ trong buổi học / memory

**Bắt buộc:**
- `bot/webapp/vip.html` hoặc `bot/webapp/voice.html` (đúng trang)
- `bot/webapp/live_teacher.js`
- `bot/system/live_webapp.py`
- `bot/system/live_teacher.py`
- `bot/system/teacher_memory.py`

**Mở rộng:** `bot/webapp/teacher_room.js`, `teacher_room.css`, `teacher_topics.js`, `teacher_grammar.js`, `bot/system/teacher.py`, `transcript_analysis.py`, `live_model_registry.py`, `src/inpage.js`, `pyshims/app_runtime.py`.

**Nếu yêu cầu liên quan trình độ / tỉ lệ ngôn ngữ giải thích–tiếng Anh của giáo viên Live:** `bot/system/language.py` (`SUPPORT_SHARE`, `language_context`, `prompt_block`, hồ sơ L1 `bot/i18n/l1/*.json`), `bot/system/live_teacher.py` (`LIVE_LEVELS`, `LIVE_VI_SHARE`, `_LEVEL_ENGLISH_RULES`, `LEVEL_OPENING_EN`, `_LEVEL_LANGUAGE_RULES`, `LEVEL_OPENING`, `opening_text`, `level_rule`, `build_system_instruction`, `build_live_setup`), `bot/webapp/live_teacher.js` (`LiveLevel`, tùy chọn `liveLevel`), `bot/webapp/teacher_room.js` (`renderLevels`, `mixHtml`), `bot/webapp/voice.html`, `bot/system/prompts/live_teacher_master.txt` (mục 4 "Language selection").

**Nếu yêu cầu liên quan thời lượng / nội dung / các bước của buổi học Live:** `bot/system/live_lesson_plan.py`, `bot/webapp/teacher_content.js`, `bot/webapp/live_teacher.js` (`LessonPacer`, `lessonTool`, `keepGoing`, `lessonResume`), `bot/webapp/teacher_room.js` (`lessonPayload`, `moreHtml`, `onLesson`), `bot/system/live_teacher.py` (`_with_lesson_plan`, `build_live_setup`); test `tools/pending/test_live_lesson_plan.py`, `tools/test_live_lesson_pace.mjs`.

**Nếu yêu cầu liên quan giao diện phòng giáo viên / Buổi học 1–1 (chữ):** `bot/webapp/vip.html` (markup `#panel-teacher`, `teacherRun`, `teacherStart`, `teacherUpgrade`, `renderTeacherChoices`), `bot/webapp/teacher_room.js` (`renderHome`, `onContext`, `onLessonStep`, `onLessonData`, `renderLesson`, `onLessonError`, `resumeLesson`), `bot/webapp/teacher_room.css` (`.tr-mode*`, `.tr-row`, `.tr-fb`, `.tr-blk`, `.tr-taskbox`); test `tools/pending/e2e_teacher_lesson.py`.

**Nếu yêu cầu liên quan "Học ngữ pháp với giáo viên" (A1–C2):** `bot/webapp/teacher_grammar.js` (dữ liệu chủ điểm), `bot/webapp/teacher_room.js` (`ensureGrammar`, `renderGrammar`, `openGrammarDetail`, `payload`), `bot/webapp/teacher_room.css` (`.tr-mode.gram`, `.tr-g-*`), `bot/webapp/vip.html` (`#trOpenGrammar`, thẻ script), `bot/system/live_teacher.py` (`topic_rule`, `GRAMMAR_LEVELS`); test `tools/test_es_content.py`, `tools/pending/e2e_teacher_grammar.py`, mục cuối `tools/test_pyodide.mjs`.

### 7.11. Hội thoại Live / voice room / xử lý âm thanh realtime

**Bắt buộc:**
- `bot/webapp/voice.html`
- `bot/webapp/live_teacher.js`
- `bot/system/live_webapp.py`
- `bot/system/live_teacher.py`

**Mở rộng:** `live_audio.py`, `live_model_registry.py`, `teacher_memory.py`, `transcript_analysis.py`, `src/inpage.js`, `src/worker.js`. Chọn trình độ: xem ghi chú cuối Mục 7.10.

### 7.12. Phiên dịch Live

**Bắt buộc:**
- `bot/webapp/translator.html`
- `bot/webapp/live_interpreter.js`
- `bot/system/live_webapp.py`
- `bot/system/translator_history.py`

**Mở rộng:** `src/inpage.js`, `src/worker.js`, `pyshims/app_runtime.py`, `live_model_registry.py` nếu có liên quan model.

### 7.13. Bài học AI / Học hôm nay / tạo bài / thư viện bài AI

**Bắt buộc:**
- `bot/webapp/hoc_homnay.html`
- `bot/webapp/vip_lesson_core.js`
- `bot/webapp/lesson_view.js`
- `bot/webapp/lesson_view.css`
- `bot/system/live_webapp.py`
- `bot/system/vip_lesson.py`

**Mở rộng:** `bot/system/lesson_factory.py`, `bot/system/ai.py`, `bot/system/image.py`, `pyshims/app_runtime.py` (Cloudflare/native HTTP), `tools/build.py`.

**Giao diện đọc bài – trang ngang (Horizontal Lesson Pager, `lesson_view.js/css`), thiết kế 15/12/2026:** `LessonView.render(container, lesson, opts)` dựng `.lv.lv-pg` cao cố định `--lv-h` (do `fit()` tính theo khung nhìn, sát mép trên khi khung ở đầu trang; `ResizeObserver` căn lại khi đổi chiều rộng) gồm theo thứ tự: **(1) ảnh minh họa trên cùng** `figure.lv-media#lvMedia` (con đầu tiên của `.lv-pg`, kích thước cố định theo chiều rộng `clamp(150px,56vw,300px)` – không phụ thuộc chiều cao nên không đổi khi cuộn/chuyển phần; `#lvHeroBlur` nền mờ, `#lvHeroImg` `object-fit:contain` không cắt ảnh; chưa có ảnh: `#lvHeroEmpty` với `#lvMediaArt` = biểu tượng phần đang học, `#lvHeroNote`, `#lvRetryImage`). Nổi trên ảnh: `.lv-ov` (nút quay lại `#lvBack` khi có `opts.back/onBack`, nhãn trình độ + số phút, nút ⤢ `#lvZoom`) và `figcaption.lv-status#lvStatus` (thông báo đang tạo bài, `LessonView.setStatus(text)`, nhớ qua các lần `render`) – chỉ là lớp nổi, không đẩy khung bài học; (2) `.lv-main`: `header.lv-top` (`.lv-title` 1 dòng, `.lv-sit` tình huống 1 dòng, thanh mục `nav.lv-nav[role=tablist]` nút `[data-go=<id>]`) → `#lvPager` (CSS Scroll Snap `x mandatory`, mỗi mục một `section.lv-step.lv-slide#lv-s-<id>` rộng 100 %, nội dung cuộn dọc trong `.lv-slide-in`) → `.lv-foot` (`#lvPrev`, `#lvPos` + `#lvPosName`, `#lvNext` – trang cuối là Hoàn thành). **Đã bỏ:** trang Lộ trình (`guide`, kể cả giới thiệu/mục tiêu/kế hoạch cá nhân/lời dẫn coach) – bài bắt đầu ở **Hội thoại**, 9 phần: dialogue, vocab, grammar, pron, practice, speak, write, quiz, review; khối Tiến độ (`.lv-progress/#lvPct/#lvBar`) – số phần xong vẫn tính ở `updateProgress()` (localStorage `lv_prog_<key>`, `.lv-pg[data-progress="xong/tổng/%"]`, dấu ✓ trên thanh mục); chế độ thu gọn khi cuộn (`.lv-compact`); chạm ảnh để phóng to (chỉ còn nút ⤢); hiệu ứng `transform:scale` khi phát. **Không dùng thuộc tính `data-done` trên phần tử bao** (trùng bộ chọn nút “Xong phần này”). Player audio chung `#lvPlayer` (+ hai ô audio cũ `.lv-legacy` `#lvAudioBox-en/-vi`) nằm đầu trang Hội thoại. File audio chung vẫn có lời dẫn Lộ trình ở đầu (do `buildLessonAudioScript` JS/Python sinh): `skipIntro()` tua tới đoạn đầu tiên không phải `guide-*` khi bấm “Phát toàn bài” hoặc nút play của trình phát (cần timeline). Vị trí học lưu dạng `lv_pos_<key>` = `id:<mục>`; giá trị số cũ (bản có Lộ trình) được trừ 1. Bàn phím mở khi gõ trong bài (`editing()` + chiều cao khung nhìn giảm > 120 px) thêm `.lv-typing` để tạm ẩn ảnh, đóng bàn phím ảnh trở lại. Màn hình ngang thấp (`orientation:landscape` và cao ≤ 560 px): ảnh cột trái 40 %, nội dung bên phải. `hoc_homnay.html`: khi đọc bài `body.reading` (bỏ lề `main`, ẩn `.reader-bar/.reader-status` cũ, ảnh sát mép trên bo góc dưới); `readerOpts()` truyền `back/onBack` (gọi `#readerBack` – nút Back Android vẫn dùng nó); `readerStatus()` chuyển chữ sang `View.setStatus`. `taobai.html` không truyền `back` (ảnh bo 4 góc trong thẻ). Trạng thái: `state.cur`, `state.done` (`lv_done_<key>`); đồng bộ khi vuốt (sự kiện `scroll` của `#lvPager`, `indexFromScroll`, hỗ trợ RTL) và khi bấm (`goTo`, `setCurrent`, `syncPager`, `markNav`); chỉ trang hiện tại không `inert`; phím ←/→. `bindStage()` cho vuốt ngang (pointer events, `touch-action:pan-y`) hoặc cuộn ngang trên ảnh để sang phần trước/sau (`stepBy`, hỗ trợ RTL; `state.swipedAt` tránh bấm nhầm ⤢ sau khi vuốt). Mỗi phần có màu nhận diện `--lv-acc` (gắn qua `.lv-pg[data-sec]`, `#lv-s-<id>`, `.lv-nav [data-go]`) dùng cho số thứ tự, viền trên trang, mục đang chọn. Nhãn dùng khóa có sẵn (`lv.img_alt`, `v6.mindmap.phong_to`, `app.dialog.dong`, `hh.back_list`), không thêm khóa i18n. Chú thích tình huống `.lv-sit` dùng `situationText(L)`: bài dùng danh mục → dịch theo ngôn ngữ giao diện hiện tại qua khóa `bot.situations.<nhóm>.<NN>` suy từ `situation_id` (cả bài cũ); bài AI tự chọn → `situation_label` khi trùng ngôn ngữ giao diện với `support_lang`, ngược lại `situation` (tiếng Anh). Không hiển thị thẳng `lesson.situation` của danh mục (chữ tiếng Việt gốc). Nút `[data-done]` → `markDone` (đánh dấu, sang trang kế); `finishLesson` ở trang cuối. Pager không dùng xử lý touch tùy chỉnh (chỉ khung ảnh có `bindStage`). Hợp đồng: `render`, `setImage`, `setStatus` (mới), `setAudio`, `setLessonAudio`, `playSegment`, `stopAudio`, `playAll`, `audioState`, `progress`, các ID audio (`#lvAudioLesson`, `#lvPlayer`, `#lvAudio-*`), `#lv-s-dialogue`/`#lv-s-vocab` cho công tắc che lời/nghĩa. Test: `node tools/pending/browser_test_lesson_pager.js` (49 kiểm tra: ảnh trên cùng, không còn Lộ trình/Tiến độ, ảnh và khung bài học cùng vị trí – cùng kích thước ở mọi phần và khi cuộn, thông báo nổi không đẩy khung, bàn phím, vị trí cũ, màn hình ngang, RTL, tiếng Pháp), `node tools/pending/browser_test_single_audio.js` (có kiểm tra player ở Hội thoại và “Phát toàn bài” bỏ qua lời dẫn).

**Nhân vật, giọng nam/nữ, biểu cảm (hai pipeline, cùng nguyên tắc – xem AI_CONTEXT_CORE 4.10 "Audio bài học – nhân vật và giọng đọc"):** prompt `lesson_factory._prompt` (`characters[]`; mỗi lượt `character_id, speaker, gender, emotion, delivery, text`), `vip_lesson.build_prompt` (bản VIP: `dialogue: []`, bắt buộc `characters`), kiểm tra `lesson_factory._validate` / `vip_lesson.repair_and_validate` (lý do `bad_characters`), registry + kênh + style `lesson_audio.py` ⇄ `vip_lesson_core.js` (`characterRegistry`, `buildLessonAudioScript(lesson, teacher)`, `fitScript`, `voicePlan`), danh mục/ chọn giọng `voice_catalog.py` ⇄ JS `catalogPools`/`selectVoicePair`/`validVoiceProfile` (`tts_voice_catalog` từ `live_webapp._vip_context_payload`/`vip_lesson_config`, truyền qua `createGemini({ttsVoiceCatalog})` ở `hoc_homnay.html`/`taobai.html`), request `tts.synthesize_lesson` (Kho bài, Interactions) ⇄ `createGemini().synthesizeOnce(plan)`/`ttsLessonBody` (WebApp, generateContent), lưu/thử lại `makeLessonAudio` (`pendingVoiceProfile`, `voiceProfile`, `lastTtsStatus`), hiển thị `lesson_view.js` (`.lv-cue`). Test: `tools/test_lesson_single_audio.py` (Test 1–15, 17, 18 phía Python), `tools/test_single_audio.js` (phía JS + Test 16 so Python = JS), `tools/test_audio_l10n.mjs`, `tools/pending/e2e_lesson.py`, `tools/pending/e2e_warehouse_audio.py`.

Kiểm tra lẫn giọng bài đã lưu: `vip_lesson_core.js` `checkLessonVoices` (`voiceFrames` MFCC + `fftInPlace`, `voiceModel`/`voiceScore`, `linePitch`, `wrongVoiceLines`; ngưỡng `VOICE_*`) ⇄ `lesson_view.js` `flagMixedVoices` (gọi từ `setLessonAudio` khi trang truyền `opts.audioRecord`; `hoc_homnay.html`, `taobai.html`). `LessonView.audioNote` báo lỗi thiếu key khi tạo lại mà không làm mất audio đang có. Test: `tools/test_single_audio.js`.

**Audio bài kho một file:** `bot/system/lesson_audio.py` (script v3), `bot/system/voice_catalog.py`, `bot/system/tts.py` (`synthesize_lesson`), `bot/system/lesson_factory.py` (`_write_audio_assets`), `bot/system/learner.py` (cột `audio_main_path`/`audio_timeline_json`/`audio_format`, `staged_asset_kind`, `save_shared_lesson_timeline`), `bot/system/live_webapp.py` (`_shared_main_audio`, `POST /api/lesson/{id}/timeline`), `bot/webapp/hoc_homnay.html` (`syncWarehouseAudio`), `bot/commands/lesson.py` (gửi `audio_main_path`). Test: `tools/test_lesson_single_audio.py`, `tools/pending/e2e_warehouse_audio.py`, `tools/test_single_audio.js`.

### 7.14. Xưởng tạo bài từng bước

**Bắt buộc:**
- `bot/webapp/taobai.html`
- `bot/webapp/vip_lesson_core.js`
- `bot/webapp/lesson_view.js`
- `bot/webapp/lesson_view.css`
- `bot/system/live_webapp.py`
- `bot/system/vip_lesson.py`

**Mở rộng:** `ai.py`, `image.py`, `lesson_factory.py`, `src/inpage.js`, `pyshims/app_runtime.py`, `tools/build.py`.

### 7.15. Ảnh minh họa / Cloudflare FLUX

**Bắt buộc:**
- `bot/system/image.py`
- `pyshims/app_runtime.py` (native HTTP bridge / Cloudflare config)
- `src/app.js` (key/settings/test UI nếu có)
- `src/guide.js` mục `image` (các bước lấy token + Account ID, act `cf` mở ô nhập)
- `src/worker.js` và `src/inpage.js` khi request/bytes bridge có vấn đề

**Mở rộng:** `bot/webapp/vip_lesson_core.js`, `bot/webapp/lesson_view.js`, `bot/system/live_webapp.py`, `bot/system/vip_lesson.py`, `tools/pending/e2e_image.py`.

### 7.16. 6000 từ — Home / Mindmap / học từ / review / search

| Yêu cầu | Bắt buộc |
|---|---|
| Giao diện Home / tab / routing | `bot/webapp/vocab6000/modules/app.js`, `bot/webapp/vocab6000/modules/home.js`, `bot/webapp/vocab6000/assets/css/skin.css` |
| Màn Học từ | `bot/webapp/vocab6000/modules/learn.js`, `bot/webapp/vocab6000/modules/app.js`, `bot/webapp/vocab6000/modules/storage.js`, `vocabulary.js`, `flashcards.js`, `pronunciation.js` tùy behavior |
| Mindmap | `bot/webapp/vocab6000/modules/mindmap.js`, `bot/webapp/vocab6000/assets/css/skin.css`, `src/tokens.css`; thêm router `app.js` |
| 30 chủ đề / danh sách từ | `modules/vocabulary.js`, `modules/statistics.js`, `modules/storage.js`, data topic JSON liên quan |
| Flashcards / ôn tập | `modules/flashcards.js`, `modules/spaced-repetition.js`, `modules/storage.js`, `modules/statistics.js` |
| Phát âm 6000 từ | `modules/pronunciation.js` (`Pron.speak`: từ có audio chủ đề đúng giọng → `Clips.play`, còn lại giọng máy), `src/word_audio.js`, `src/inpage.js` (`AppWebView.wordAudio`, shim giọng máy), `modules/audio.js`; thêm `learn.js` nếu từ màn học; phía Python `bot/system/vocab6000_audio.py`, `vocab6000_audio_web.py` (AI_CONTEXT_CORE 4.21b) |
| "Nghe cả danh sách" + nút 🔊 thẻ lật (Từ vựng hôm nay) | `bot/commands/vocab6000.py` (`v6:listaudio`), `bot/system/vocab6000_audio.py` (`list_meta`, `spoken`), `pyshims/appchat/types.py` + `pyshims/app_runtime.py` (`meta`), `src/pretty.js` (`wordList`), `src/app.js` (`WordVoice`, `Chat.press`), `src/word_audio.js`, `src/app.css` (`.v6grid/.v6w`) |
| Tạo / tải / gửi audio 200 từ của chủ đề | `src/word_audio.js`, `bot/system/vocab6000_audio.py`, `vocab6000_audio_web.py`, `bot/system/tts.py` (`synthesize(voice=)`, `voice_map`, `tts_timeout`), `src/community.js`, `bot/webapp/vocab6000/modules/{learn,pronunciation,app}.js`, Worker `wordaudio` |
| Search | `modules/search.js`, `modules/vocabulary.js`, `modules/util.js` |
| Dashboard / analytics | `bot/webapp/vocab6000/modules/home.js`, `bot/webapp/vocab6000/modules/app.js` (`renderAnalytics` wrapper: 3 ô Báo cáo tuần/Bản đồ/Chỉ số), `modules/dashboard.js`, `modules/statistics.js`, `modules/smartdash.js`, `modules/storage.js` |

**Khi sửa backend/API của 6000 từ:** thêm `bot/system/vocab6000.py`, `vocab6000_web.py`; nếu smart API thì thêm `vocab6000_smart.py`, `vocab6000_smart_web.py`; nếu AI thì `vocab6000_ai.py`.

### 7.17. 6000 từ — công cụ nâng cao

| Công cụ | Frontend tối thiểu | Backend/API cần đối chiếu khi có dữ liệu server |
|---|---|---|
| Active Recall | `modules/recall.js` | `vocab6000_smart_web.py`, `vocab6000_smart.py` |
| Reverse Mindmap | `modules/reverse.js`, `mindmap.js` nếu dùng layout | `vocab6000_smart_web.py`, `vocab6000_smart.py` |
| Semantic Network | `modules/semantic.js` | smart API/service và data smart liên quan |
| Memory Palace | `modules/palace.js` | `vocab6000_smart_web.py`, `vocab6000_smart.py` |
| My Knowledge Map | `modules/knowledge.js` | smart state/events API/service |
| Contrast Learning | `modules/contrast.js` | smart errors/relations data/API |
| Error Intelligence | `modules/errors.js` | `vocab6000_smart_web.py`, `vocab6000_smart.py`, `error_taxonomy.py` nếu dùng chung taxonomy |
| My Own Examples | `modules/examples.js` | smart sentence API/service nếu persist/AI validation |
| Pronunciation Lab | `modules/pronlab.js`, `modules/pronunciation.js` | `/api/v6/s/pron`, `vocab6000_smart_web.py`, `vocab6000_pron.py` |
| Progressive Listening | `modules/plisten.js`, `modules/listening.js`, `modules/audio.js` | AI/audio endpoint nếu feature gọi server |
| AI Conversation | `modules/chat.js`, `modules/conversation.js` | `/api/v6/s/chat/*`, `vocab6000_ai.py`, `vocab6000_smart_web.py` |
| Placement | `modules/placement.js` | `/api/v6/s/placement`, smart service |
| Today's Session / Weekly | `modules/session.js` | `/api/v6/s/weekly`, smart service, statistics/storage |
| Challenge / Smart dashboard | `modules/smartdash.js`, `modules/wordsmart.js` | `/api/v6/s/state`, `/events`, `/analytics`, smart service |

### 7.19. Nhắc học / notifications / background tasks

**Bắt buộc:**
- `src/app.js` (`Notify`)
- `src/worker.js`
- `pyshims/app_runtime.py` (`start_background`, `notification_plan`)
- `bot/commands/review.py`
- `bot/commands/vocab6000.py`
- `bot/system/review_coach.py`

**Mở rộng:** `bot/system/lesson_factory.py`, `bot/system/backup.py`, `android/app/src/main/AndroidManifest.xml`, plugin Local Notifications config trong `capacitor.config.json`, các test reminder nếu có.

### 7.20. Tiến độ tổng quan / thống kê / báo cáo tuần

**Bắt buộc:**
- `src/app.js` (Data/Progress)
- `pyshims/app_runtime.py` (`dashboard`, `insights`)
- `bot/system/learner.py`

**Mở rộng:** `bot/system/review_coach.py`, `bot/system/vocab6000.py`, `bot/system/vocab6000_smart.py`, commands `home.py`/`review.py`, `worker.js` (call routing), test E2E.

### 7.24. Kế hoạch hôm nay / Ôn tập tổng hợp / Hồ sơ năng lực / báo cáo (AI Learning Brain)

**Bắt buộc:**
- `bot/system/learning_hub.py`, `bot/system/learning_hub_web.py`
- `src/app.js` (`LearnHub`, `Progress`, `Home.refresh`, `Hubs.refreshLearn`), `src/index.html` (`#ctaReview`, `#pgHub`), `src/app.css` (`.lp-*` còn lại cho sheet/Tiến độ)


### 7.21. Sao lưu / khôi phục / xóa dữ liệu

**Bắt buộc:**
- `pyshims/app_runtime.py` (`export_db`, `import_db` an toàn, `storage_info`)
- `src/app.js` (`exportDb`, `exportDbOnly`, `exportFull`, import, `renderSettings`, `renderStorageBox` — Cá nhân → Dữ liệu → "Dung lượng & dữ liệu")
- `src/backup_pack.js` (định dạng `.vozbackup`, IndexedDB, `pruneAudio`)
- `src/worker.js` (call `export_db`/`import_db`/`storage_info`, IDBFS sync)
- `bot/system/learner.py` (schema/migrations)

**Mở rộng:** `bot/system/backup.py`, API backup 6000 từ (`vocab6000_web.py`), `tools/pending/e2e.py`, `tools/pending/e2e_backup.py`, `tools/pending/e2e_ux.py`, `tools/test_backup_pack.mjs`.

### 7.22. Giao diện/theme/màu sắc của WebApp

**Bắt buộc:**
- Trang HTML đang sửa (ví dụ `bot/webapp/vip.html`)
- `bot/webapp/app-theme-live.css` hoặc `bot/webapp/app-theme-light.css` đúng loại trang, và `bot/webapp/app-ui.css` (chung mọi trang)
- `src/tokens.css`
- `tools/build.py` (chèn CSS/token)

**Mở rộng:** script JS của trang và `src/app.css` nếu trang bị ảnh hưởng bởi container/iframe ngoài.

### 7.25. Ngôn ngữ giao diện / bản dịch / RTL


**Giọng đọc theo ngôn ngữ giải thích:** `bot/system/{tts,lesson_audio,voice_coach}.py`, `bot/webapp/vip_lesson_core.js` (`narration`, `transcribeHints`), `src/inpage.js` (giọng máy), `bot/webapp/live_translator.js`, `config.live_interpreter_pair`; test `tools/test_audio_l10n.mjs`.

**Bắt buộc:**
- `bot/i18n/registry.json`, `bot/i18n/vi/{app,bot}.json` (bản gốc) và catalog của ngôn ngữ đang sửa
- `src/i18n.js` (JS) hoặc `bot/system/i18n.py` (Python)
- File chứa khóa đang sửa (tìm `Lx('khóa'` / `tr('khóa'`)

**Chọn ngôn ngữ sử dụng:** lần đầu `LangSheet.first()` + `onboarding()`, về sau `LangSheet.open()` (Cá nhân → Giao diện) trong `src/app.js`; CSS `.lg-*`, khóa `app.lang.title/sub/ui_set/first_*`. Không thêm lại lựa chọn riêng cho giao diện / giải thích / mẹ đẻ (xem AI_CONTEXT_CORE 4.20).

**Mở rộng:** `src/app.js` (`LangSheet`, `Lang.sync`), `src/inpage.js` (WebApp), `tools/build.py` (`build_i18n`), `tools/test_i18n.py`, `tools/test_i18n.mjs`. Thêm khóa mới: thêm vào `vi` và `en` trước, rồi đủ 15 ngôn ngữ nhóm 1 (test bắt buộc đủ khóa).

**Ngôn ngữ giải thích trong prompt AI (GĐ4):**

- Bắt buộc: `bot/system/language.py` (`language_context`, `prompt_block`, `l1_profile`, `SUPPORT_SHARE`), hồ sơ `bot/i18n/l1/<code>.json` (17 ngôn ngữ nhóm 1; `en` = chưa biết L1, không có ghi chú L1; thư mục này bỏ qua khi chép sang `www/i18n`), và file chứa prompt đang sửa.
- Quy tắc: field JSON `*_vi` giữ tên, nội dung theo ngôn ngữ giải thích; bài mới ghi `support_lang`; câu thoại/ví dụ/bài tập tiếng Anh giữ English; CSDL vẫn lưu `goal`/`correction_mode` tiếng Việt, prompt dùng `goal_en()/correction_en()`. Thêm prompt mới: dùng `language_context()` + `prompt_block()`, không viết tên ngôn ngữ cứng.
- Test: `tools/test_language_context.py`.

**6000 từ theo ngôn ngữ (GĐ5):**

- Bắt buộc: `bot/webapp/vocab6000/modules/l10n.js`, `bot/system/vocab6000_l10n.py`, module hiển thị đang sửa.
- Mở rộng: `vocab6000_smart_web.py` (`api_l10n`), `vocab6000_ai.py`, `bot/commands/vocab6000.py` (`_gloss`, `_no_meaning`, `_localize`, `_day_chunks`), hồ sơ `bot/i18n/l1/<code>.json`.
- Quy tắc: dữ liệu `*_vi` là nguồn, chỉ đọc; không đổi ID/tiến độ; ≤20 mục mỗi lượt AI; không dịch hàng loạt 6000 từ. `tools/build.py` vá đúng chuỗi trong `modules/mindmap.js` (`const k = Math.min(1.1, …)`, `st.k = k;`).
- Test: `tools/pending/test_v6_l10n.py`.

### 7.26. Thư viện bài học cộng đồng (Cloudflare R2 + D1 + Worker)

**Bắt buộc:**
- `bot/system/community_library.py` (lọc riêng tư, `master_payload`, hàng chờ `community_items` (cột thêm `audio_status/audio_attempts/audio_next_retry`), backoff, simhash; luôn chia sẻ: `consent()` = `granted`, migration một lần `always_share_v1` đưa mục `local_only` cũ vào hàng chờ; luyện nghe: `record_listening_download`, `audio_due`/`record_audio_result` (hàng chờ audio mp3), `offer_existing_listening` (đưa bài nghe cũ lên một lần, cờ `listening_backfill_v1`), `listening_lesson_id`; `ensure_schema` nhớ theo đường dẫn DB)
- `bot/system/community_web.py` (API `/api/community/*`: state, outbox(+result), `audio_outbox`(+`/result`), enqueue, retry, downloaded, items, check, vocab/import, image; đăng ký trong `live_webapp.add_routes`; đã bỏ `consent` và `localize`)
- `src/community.js` (`window.AppCommunity`: client mạng duy nhất tới Worker, mã cài đặt, đồng bộ hàng chờ bài → rồi hàng chờ audio (`publishAudio` mp3, không timeline), `api.random(locale, type, cefr, exclude)`, ảnh bỏ EXIF, WAV 16 kHz mono; không còn `setConsent`/`publishLocalization`)
- `bot/webapp/community_lib.js` (`window.CommunityLib`: tab Cộng đồng chỉ hiện thư viện của `AppI18n.support()`, tải bài vào IndexedDB `cl_{master_id}_{locale}` (không dịch), `offerLesson` gửi kèm `lesson.support_lang`, `offerMissing` tự đưa bài cũ chưa chia sẻ (tối đa 20/lần), đóng góp ảnh/audio không hỏi, báo cáo)
- `tools/community-library-worker/` (`src/worker.js` route + `randomPick`, `src/db.js` đặt chỗ + quota `locale:{code}` / `count:{locale}:{type}:{cefr}`, `src/reconcile.js` cron đối soát, `src/config.js` ngân sách từng ngôn ngữ `localeBudget`/`localeTier`, `src/util.js` hash/simhash/riêng tư, `migrations/0001_community_library.sql` + `0002_locale_libraries.sql`, `wrangler.toml`, `README.md`)

**Luyện nghe ↔ thư viện:** `bot/webapp/listening.js` `start()` → `fromCommunity()`: `GET /api/practice/listening/cloud` (ngôn ngữ + id cộng đồng đã có trên máy) → `AppWebView.community.call('random', locale, 'listening', level, exclude)` → tải audio mp3 qua `call('blob')` → `POST /api/practice/listening/import` (`practice_web.listening_import_api` → `commands.listening.import_cloud`: lưu `listening_lessons` với `cloud_master_id` + `support_lang`, ghi mp3 + file `.profile`, tạo lượt) → học ngay. Không còn bài/lỗi mạng/bài hỏng → `POST /api/practice/listening/new` (AI) rồi `community.sync()` (bài + audio lên thư viện). `learner.py`: cột `listening_lessons.support_lang`, `cloud_master_id`; `assign_listening_support`, `link_listening_cloud`, `listening_cloud_ids`, `listening_lessons_without_cloud`; `claim_unseen_listening_lesson`/`find_similar_listening_lesson` lọc theo ngôn ngữ.

**Mở rộng:** `src/app.js` (`AppHost.community` {state, call, sync}; dòng thông tin "Chia sẻ nội dung học AI với cộng đồng" ở Cá nhân → Dữ liệu & quyền riêng tư (không còn công tắc / `CommunitySheet`), `AppCommunity.attach` trong `onReady`), `src/inpage.js` (`AppWebView.community` không còn `askConsent`), `src/index.html` (nạp `community.js` trước `premium.js`), `bot/webapp/hoc_homnay.html` (tab `data-view="community"`, `#view-community`, bộ lọc chỉ còn có audio/có ảnh/thiếu tài nguyên, huy hiệu trạng thái ở Bài học của tôi, móc `afterAudio`/`afterImage`/`offerLesson`/`offerMissing`), `bot/webapp/taobai.html` (`offerLesson`), `bot/system/lesson_factory.py` (ảnh tùy chọn, `offer_shared_lesson`), `bot/system/learner.py` (cột `cloud_*` của `shared_lessons`, `main_noimage`, cột luyện nghe ở trên), `bot/system/practice_web.py` (`offer_practice`, `listening_cloud_api`, `listening_import_api`), `bot/commands/listening.py` (`_support`, `import_cloud`, `_cloud_lesson`), `bot/system/vocab6000_l10n.py` (`offer_vocab`, `import_entries`), `src/backup_pack.js` (`app_cl_*` không sao lưu), `tools/build.py` (`community.url`, CSP, `render_privacy` (câu "luôn chia sẻ, theo ngôn ngữ"), `PY_APP_PREFIXES` có `cl.`), `.github/workflows/android.yml` (`COMMUNITY_LIBRARY_URL`), catalog `cl.*` 17 ngôn ngữ (các khóa `cl.consent_*`, `cl.banner_*`, `cl.localiz*`, `cl.not_localized`, `cl.stale`, `cl.f_mine_lang` không còn dùng).

**Quy tắc:** mỗi bài thuộc đúng một thư viện = `source_support_lang` lúc tạo; không dịch bài sang ngôn ngữ khác; mỗi ngôn ngữ một ngăn dung lượng (vi 1 GB, 16 ngôn ngữ đầy đủ 350 MB, 23 ngôn ngữ một phần 50 MB, tổng ≤ ngân sách 8 GB); nội dung AI luôn được gửi (không hỏi), dữ liệu cá nhân không bao giờ gửi (xem AI_CONTEXT_CORE 4.21); thuật toán simhash/canonical JSON phải giống nhau giữa `util.js` và `community_library.py`; đổi `bot/i18n/registry.json` thì chạy `gen_locales.mjs`; không đưa secret Cloudflare vào app; Worker đang chạy phải chạy migration D1 trước khi deploy mã mới.

**Audio 200 từ theo chủ đề của 6000 từ (kho chung, không theo ngôn ngữ):** `src/word_audio.js`, `bot/system/vocab6000_audio.py`, `vocab6000_audio_web.py`, `src/community.js` (`wordAudioIndex`, `pullWordAudio`, `publishWordAudio`; cuối `syncOnce` gọi `AppWordAudio.upload`), Worker `src/worker.js` (`topicAudioIndex`/`reserveWordAudio`/`publishWordAudio`/`wordAudioDetail`, blob `wordaudio`), `src/db.js` (`WORD_AUDIO_KEY`), `src/config.js` (`WORD_AUDIO_BUDGET_BYTES`, `MAX_WORD_AUDIO_BYTES`, `MAX_TOPIC_AUDIO_BYTES`), `src/reconcile.js` (loại `wordaudio`), `migrations/0003_word_audio.sql`. Chi tiết AI_CONTEXT_CORE 4.21b.

**Test:** `tools/test_community_worker.mjs` (thư viện theo ngôn ngữ, ngăn dung lượng, random, migration 0002, audio 20 từ dùng chung), `tools/test_community_client.mjs`, `tools/test_community_library.py`, `tools/test_practice_web.py` (mục "Luyện nghe: lấy bài từ thư viện cộng đồng"), ca thiếu ảnh trong `tools/test_lesson_single_audio.py` (đều trong `npm test`); trình duyệt: `python3 tools/pending/e2e_community.py` (tab Cộng đồng trên `hoc_homnay.html` + Worker cục bộ `dev_server.mjs`), `node tools/pending/browser_test_listening_cloud.js` (Luyện nghe lấy bài cộng đồng / AI dự phòng), cần Playwright.

### 7.27. Career English / Tiếng Anh chuyên ngành (chỉ PRO)

**Bắt buộc:**
- `docs/CAREER_ENGLISH.md`, `context/AI_CONTEXT_CORE.md` mục 4.22.
- Backend: `bot/system/career_english_web.py`, `career_english.py`, `career_english_ai.py`, `career_english_audio.py`, `career_catalog.py`; `bot/models.json` (`career_course/career_lesson/career_grade/career_l10n/career_test/career_roleplay`); `bot/system/learning_hub.py` (`SOURCE_MODULES`, `METADATA_KEYS`).
- Frontend: `bot/webapp/career_english.html`, `career_english.js`, `career_english_lesson.js`, `career_english.css`.
- Khóa PRO: `src/premium.js` (`careerApi`, `beforeApi`, `LOCKED`), `src/app.js` (`careerBlocked`, `ROUTES`, `AppHost.apiFetch`), `src/inpage.js`, `src/index.html`.
- Audio trong Pyodide: `pyshims/app_runtime.py` (`synthesize_lesson` async), `bot/system/tts.py`, `voice_catalog.py`.
- Chuỗi: `bot/i18n/<locale>/app.json` khóa `ce.*`, `ce.err.*`; `tools/build.py` (`PY_APP_PREFIXES`, `ROUTE_MAP['career-english']`).

**Thêm ngành:** thêm dict vào `INDUSTRIES` của `career_catalog.py` + khóa `ce.ind.<id>` ở 17 `app.json` + tăng `CATALOG_VERSION`; hoặc chỉ dữ liệu: `DATA_DIR/career_catalog_extra.json`.

**Test:** `python3 tools/pending/test_career_english.py`, `node --no-warnings tools/test_career_pro.mjs`, `python3 tools/test_commercial_config.py`, `python3 tools/test_i18n.py`.

## 8. FILE BUILD, ROUTING VÀ FILE DỄ SỬA NHẦM

### 8.1. `tools/build.py` là điểm đóng gói trung tâm

Script này:

- Lấy Python source từ `bot/system/`, `bot/commands/` và `pyshims/` để đóng vào `bot.zip`; thêm `bot/models.json` và `shims/app_build.json` (`APP_VERSION_NAME`, `APP_VERSION_CODE`).
- **Không** đưa data 6000 từ vào `bot.zip`; data chỉ nằm ở `www/webapp/vocab6000/data/` và được đọc lười qua HTTP.
- `write_app_config()` ghi thêm `community: {url}` từ `COMMUNITY_LIBRARY_URL` (chỉ nhận `https://`); `csp_allow_quota()` thêm tên miền riêng của Worker thư viện vào `connect-src`; `render_privacy()` thêm dòng thư viện cộng đồng khi có URL.
- Chép `src/backup_pack.js`, `src/premium.js`, `src/community.js`, `src/word_audio.js`, `models.json` và chỉ các file Pyodide trong `PYODIDE_FILES` (không có `ssl`/`libopenssl`) vào `www/`.
- `apply_patches()`: đoạn gốc không còn → WARN khi chạy tay, `PatchError` (exit 1) khi `CI=true` hoặc `STRICT_PATCHES=1`.
- Copy WebApp từ `bot/webapp/` sang output `www/webapp/` và patch URL.
- Chèn `inpage.js` vào trang HTML.
- Chèn token/theme cho một số trang.
- Scrub biến bí mật từ `bot/env.example` trước khi đưa vào APK.
- `write_app_config()` ghi `www/app.config.json` gồm `pro: {rcKey, entitlement, freeLimit, freeInterp, cycleDays, freeTeacherMin, freeSessionMin, freeInterpMin, lockExam}` từ `REVENUECAT_ANDROID_KEY`, `PRO_ENTITLEMENT`, `PRO_FREE_LIMIT`, `PRO_FREE_INTERP`, `PRO_CYCLE_DAYS`.

Khi thêm một WebApp route mới, phải xác minh đồng bộ tối thiểu:

1. `src/app.js` — danh sách `ROUTES`/`mapWebAppUrl()` (nếu mở từ app shell).
2. `tools/build.py` — `ROUTE_MAP` để đổi URL logic sang file đóng gói.
3. `bot/system/live_webapp.py` — đăng ký page/API nếu cần phục vụ động.
4. HTML source và script/CSS được include.
5. `src/inpage.js` — nếu trang gọi `/api/*` hoặc native bridge.
6. Test `tools/pending/webcheck.py`/E2E phù hợp.

### 8.2. Danh sách mapping đường dẫn được `tools/build.py` xử lý

`ROUTE_MAP` trong snapshot:

- `api-key` → `api-key.html`
- `voice` → `voice.html`
- `translator` → `translator.html`
- `taobai` → `taobai.html`
- `hoc-homnay` → `hoc_homnay.html`
- `vip-content` và `vip` → `vip.html`
- `tu6000/` và `tu6000` → `vocab6000/index.html`
- `live-translator.js` → `live_translator.js`
- `live-interpreter.js` → `live_interpreter.js`
- `live-teacher.js` → `live_teacher.js`
- `vip-lesson-core.js` → `vip_lesson_core.js`
- `lesson-view.js` → `lesson_view.js`
- `lesson-view.css` → `lesson_view.css`
- `career-english` → `career_english.html`

Không thêm/bớt mapping mà không kiểm tra string URL được sử dụng ở HTML/JS.

### 8.4. File không phải source thường xuyên

Không nạp mặc định:

- `vendor/pyodide/` (WASM, stdlib, wheels, lock file).
- `node_modules/`, Gradle cache và binary.
- Toàn bộ `bot/webapp/vocab6000/data/` nếu không sửa dataset.
- Toàn bộ ảnh/icon/splash resources nếu không sửa giao diện native.
- `package-lock.json` nếu không sửa dependency; khi sửa package thì đọc `package.json` và lockfile đúng phạm vi.
- `www/` nếu chỉ muốn sửa source; chỉ đọc output `www/` để xác minh kết quả build hoặc debug khác biệt source/output.

---

## 10. CÁC HỢP ĐỒNG TÍCH HỢP CẦN TRUY VẾT KHI CÓ LIÊN QUAN

### 10.1. Worker message protocol

`src/worker.js` nhận message types gồm:

- `boot`
- `keys`
- `update`
- `http`
- `call`
- `bridge_res`

Worker gửi các message types như:

- `progress` (có thêm `ms`), `ready` (có `ms`), `chat`, `http_res`, `update_res`, `call_res`, `bridge`, `log`, `fatal`, `models` (bản sao bộ chọn model khi registry đổi).

`Server.rpc` có timeout (mặc định `call` 60 s, `http` 180 s, `update` 300 s, API AI 300 s; xem `CALL_TIMEOUT`); hết giờ → reject, phản hồi muộn bị bỏ qua. Cầu nối `bridge` hết giờ `meta.timeout_ms + 15 s` → `{error:'timeout'}`.

Khi thêm `Server.call('some_name')`, phải kiểm tra **cả ba nơi**:

1. `src/app.js` nơi gửi call.
2. `src/worker.js` nơi switch `msg.fn`.
3. `pyshims/app_runtime.py` nơi có function được gọi.

Worker có call `notification_plan`, `dashboard`, `insights`, `export_db`, `import_db`, `flush`, `test_image`, `models`, `models_refresh`, `models_report`, `ai_usage`, `storage_info`, `profile_settings`, `set_profile` (ghi → markDirty).

### 10.2. Transport và chat message

- `app_runtime.Transport` lưu outgoing messages trong bảng `app_messages` và gửi qua `appbridge.post(...)`.
- `app_runtime.handle_update()` đưa update qua appchat dispatcher.
- `src/app.js` nhận và render; `src/pretty.js` tạo UI cho message dạng lesson.

Nếu nút callback không phản hồi, xem cả handler command và cách serialize/restore `reply_markup` trong Transport/UI.

### 10.3. API WebApp

- `src/inpage.js` là bridge WebApp → app; `fetch('/api/...')` có thể được chuyển vào Worker.
- `app_runtime._build_routes()` chỉ đăng ký route `/api/*` từ `live_webapp.add_routes(app)`.
- `FakeRequest` và `pyshims/aiohttp/web.py` là compatibility layer cho request/response.

Nếu API trả 404, phân biệt: endpoint chưa đăng ký, method không khớp, pattern path không khớp, hoặc request chưa qua inpage bridge.

### 10.4. Native HTTP / Cloudflare

Cloudflare FLUX có đoạn native HTTP path do CORS trong WebView; xử lý native bridge ở `app_runtime.py` và phần nhận bridge ở `src/app.js`/`src/worker.js`. Khi lỗi chỉ xảy ra gọi Cloudflare, không sửa prompt/lesson trước khi kiểm tra bridge, credential và HTTP response.

`nativeHttp` trong `src/app.js` chỉ cho phép `https:` tới `NATIVE_HTTP_HOSTS = ['api.cloudflare.com', 'docs.google.com']`; host khác trả `{error}` và không gửi. Thêm host mới phải sửa danh sách này + `connect-src` trong CSP `src/index.html` + `tools/test_security.mjs`.

### 10.6. CSP

`src/index.html` có thẻ CSP (`script-src 'self' 'wasm-unsafe-eval'`, `connect-src` gồm Gemini https/wss, docs.google.com, api.cloudflare.com, `object-src 'none'`). 7 trang WebApp có CSP riêng chỉ giới hạn `connect-src`/`object-src`/`base-uri`. Worker có CSP theo phản hồi `worker.js`. Thêm script ngoài, host API mới hoặc `eval` phải cập nhật CSP và `tools/test_security.mjs`; trên Android thật CSP **CHƯA XÁC MINH** (gỡ thẻ meta là quay về như cũ).

## 11. TEMPLATE YÊU CẦU FILE CỤ THỂ — CLAUDE DÙNG KHI KHÔNG ĐỌC ĐƯỢC WORKSPACE

Khi phát hiện file không sẵn có, Claude phải gửi yêu cầu dạng:

```text
Để sửa [TÊN CHỨC NĂNG], tôi chỉ cần bạn cung cấp các file sau:

BẮT BUỘC:
1. [đường dẫn tương đối 1]
2. [đường dẫn tương đối 2]
3. [đường dẫn tương đối 3]

CHỈ CẦN THÊM NẾU:
4. [đường dẫn phụ] — chỉ khi [điều kiện cụ thể].

Không cần upload toàn bộ app hoặc các thư mục không liên quan.
Sau khi đối chiếu nhóm bắt buộc, tôi sẽ xác định có cần file bổ sung hay không.
```

Claude phải điền đường dẫn từ **Mục 7** và dependency đã xác nhận; không được để placeholder trong yêu cầu gửi user.

---

## 12. KHI NÀO CẦN CẬP NHẬT BẢN ĐỒ NÀY?

Cập nhật `context/APP_CODE_MAP.md` khi có một trong các thay đổi:

- Thêm/xóa/đổi tên module hoặc thư mục source.
- Thay đổi route WebApp, API endpoint, Worker message type hoặc `Server.call`.
- Thay đổi file nào ghi đè file nào ở build (hiện không có lớp ghi đè; nếu thêm lại phải ghi vào Mục 8.3).
- Di chuyển feature sang module khác.
- Đổi cơ chế persistence/database hoặc thêm bảng/migration quan trọng.
- Thêm plugin native/permission/build workflow.
- Test suite hoặc lệnh build thay đổi.

Không cần cập nhật bản đồ chỉ vì sửa một câu chữ, prompt nội bộ hoặc CSS nhỏ không ảnh hưởng vị trí/chức năng file.

Khi cập nhật, ghi lại commit/snapshot mới và rà lại các mục 1, 5, 6, 7, 8, 9, 10 có bị ảnh hưởng không.

---

## 13. GIỚI HẠN CỦA BẢN ĐỒ

- Bản đồ được dựng từ snapshot ZIP nêu ở đầu tài liệu; repo hiện tại có thể đã thay đổi.
- Bảng chức năng là chỉ dẫn định vị. File được thực thi thực tế, import graph, route đăng ký và luồng build mới là căn cứ quyết định.
- Một chức năng có thể liên quan nhiều file hơn khi dùng chung helper, database hoặc bridge. Chỉ mở rộng khi có bằng chứng.
- Không có bản đồ tĩnh nào bảo đảm 100% mọi dependency của một bug. Claude phải đọc code, tìm call sites, và chạy test phù hợp trước khi kết luận.

**Nguyên tắc tối ưu context:** Bản đồ này + `AI_CONTEXT_CORE.md` là tài liệu định hướng cố định; source code chỉ được nạp theo từng tính năng cần sửa. Không dùng hai tài liệu này làm lý do bỏ qua việc kiểm tra source code thật.
