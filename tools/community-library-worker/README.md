# Thư viện bài học cộng đồng (Cloudflare Worker + R2 + D1)

Máy chủ dùng chung để người học đóng góp nội dung học do AI tạo (bài học, luyện nghe/nói/viết, ngữ pháp, quiz, hội thoại, IELTS/SAT, nghĩa 6000 từ) và người cùng ngôn ngữ tải về dùng lại thay vì tạo lại bằng AI. App không bắt buộc có máy chủ này: build không đặt `COMMUNITY_LIBRARY_URL` thì tab **Cộng đồng** báo "chưa bật" và mọi bài chỉ lưu trên máy. Khi có máy chủ, app **luôn** gửi nội dung AI đủ điều kiện (không còn bước hỏi đồng ý).

## Mỗi ngôn ngữ một thư viện riêng (từ 15/12/2026)

Mỗi bài thuộc đúng một thư viện: ngôn ngữ giải thích (`support_lang`) lúc tạo bài, lưu ở `master_lessons.source_support_lang`. Bài tiếng Việt chỉ hiện cho người học bằng tiếng Việt, bài tiếng Pháp chỉ hiện cho người học bằng tiếng Pháp… Không còn dịch bài của ngôn ngữ này sang ngôn ngữ khác: người dùng ngôn ngữ khác tự tạo bài theo ngôn ngữ cài đặt của mình.

| Dữ liệu | Khóa R2 | Bảng D1 |
|---|---|---|
| Bài gốc (nội dung tiếng Anh + giải thích bằng ngôn ngữ của thư viện) và ảnh của bài | `global/masters/{id}/v{n}/content.json`, `global/assets/{id}/{slot}/{asset_id}.{webp,jpg,png}` | `master_lessons` (`source_support_lang` = thư viện), `master_assets`, `master_search` (FTS5) |
| Audio của bài (chỉ đúng ngôn ngữ của thư viện) | `locales/{loc}/audio/{id}/{cache24}/lesson_audio.{ext}` (+ `timeline.json` nếu có) | `localized_audio` |
| Nghĩa 6000 từ theo ngôn ngữ | `locales/{loc}/vocab/{word}/v{ver}.json` | `localized_vocab` |

`search`, `/{locale}/lessons/{id}`, `manifest`, audio và `/{locale}/random` đều lọc theo thư viện; hỏi bài của thư viện khác trả `not_found`. Bảng `localized_lessons` (bản dịch cũ) chỉ còn để đọc dữ liệu lịch sử. Danh sách 40 locale lấy từ `bot/i18n/registry.json` qua `gen_locales.mjs` → `src/locales.js`; đổi registry thì chạy `node tools/community-library-worker/gen_locales.mjs` (test báo lệch).

`POST /v1/library/{locale}/random` `{type, cefr, exclude:[id…]}` trả ngẫu nhiên một bài đã xuất bản của thư viện đó chưa có trong `exclude` (tối đa 5.000 id, lọc trong Worker để không vượt giới hạn 100 tham số của D1), ưu tiên bài đã có audio, kèm `content` + `manifest`; hết bài trả `item: null`. Màn Luyện nghe dùng endpoint này.

## Audio phát âm 6000 từ – kho chung (từ 18/12/2026; một file/chủ đề từ 21/12/2026)

Khác với bài học (mỗi ngôn ngữ một thư viện), audio phát âm từ vựng là tiếng Anh thuần nên **dùng chung cho mọi ngôn ngữ giải thích**: không có trường ngôn ngữ, không tính vào ngăn `locale:*`. Mỗi file = **đủ 200 từ của một chủ đề** + một giọng (`us`/`uk`), tối đa 60 file; khóa `t{chủ đề 2 số}{us|uk}{12 ký tự đầu SHA-256 của "id1,id2,…"}`, Worker tự tính lại băm từ `word_ids` nên không gửi nhầm được. Kèm mốc thời gian từng từ (`segs` = `[[bắt đầu_ms, kết thúc_ms], …]`, đúng thứ tự, không chồng nhau) để app phát riêng một từ. Nhận `audio/ogg` (Opus, ~0,9 MB) hoặc `audio/wav`, ≤ 8 MB (`MAX_TOPIC_AUDIO_BYTES`), ≤ 15 phút. `GET /v1/library/wordaudio` trả danh sách mọi file đã có (không kèm `segs`) để app tải hết trong một lượt hỏi. Ngăn riêng `shared:word_audio` = 250 MB (`WORD_AUDIO_BUDGET_BYTES`, đổi bằng `POST /v1/admin/settings`); 60 file Opus dùng khoảng 55 MB. Khóa đã có → `duplicate` (không ghi đè).

Bảng D1 `word_audio` (migration `0003_word_audio.sql`; cột `plan_day` giữ số chủ đề với khóa `t…`), object R2 `shared/word-audio/{khóa}.{ogg|wav}`. Khóa `d…` (20 từ/ngày, WAV ≤ 3 MB) của bản app cũ vẫn được phục vụ. Tác vụ đối soát phải nhận diện tiền tố `shared/word-audio/` (`reconcile.js`), nếu không file sẽ bị coi là mồ côi và xóa sau 24 giờ.

```bash
npx wrangler d1 migrations apply eat-community-library --remote   # chỉ cần nếu chưa chạy 0003_word_audio.sql
npx wrangler deploy
```

## Hạn mức và ngân sách

- Ngân sách thư viện = `MIN(R2_LIBRARY_BUDGET_BYTES, FREE_PLAN_R2_BYTES − OTHER_R2_USAGE_BYTES − SAFETY_RESERVE_BYTES)` = `MIN(8 GB, 10 GB − R2 dùng cho việc khác − 2 GB)`. Gói miễn phí R2 tính **theo tài khoản**, không phải theo bucket: nếu tài khoản còn bucket khác, đặt `OTHER_R2_USAGE_BYTES` (biến hoặc `POST /v1/admin/settings`).
- Ngăn riêng từng ngôn ngữ (khóa quota `locale:{code}`), chứa **mọi thứ** của thư viện đó (bài, bài luyện, ảnh, audio, nghĩa từ vựng): Tiếng Việt 1 GB (`LOCALE_BUDGET_MAIN_BYTES`) · 16 ngôn ngữ đầy đủ khác 350 MB mỗi ngôn ngữ (`LOCALE_BUDGET_FULL_BYTES`) · 23 ngôn ngữ một phần 50 MB mỗi ngôn ngữ (`LOCALE_BUDGET_PARTIAL_BYTES`). Tổng 7,75 GB ≤ 8 GB, còn ≥ 2 GB dự phòng trong 10 GB miễn phí. Chỉnh riêng một ngôn ngữ: `LOCALE_CAPS` = `{"fr": 500000000}`. `GET /v1/admin/usage` cảnh báo `locale_budgets_exceed_total` nếu tổng các ngăn vượt ngân sách. Ngăn đầy thì ngôn ngữ đó báo `locale_quota_full`, các ngôn ngữ khác không bị ảnh hưởng; bài đã có vẫn tải được.
- Số bài tối đa theo CEFR tính **riêng cho từng thư viện** (khóa `count:{locale}:{type}:{cefr}`): bảng trong `src/config.js` (IELTS/SAT chỉ B1–C2). Đổi bằng `CEFR_QUOTAS_JSON`. Nghĩa từ vựng ≤ 6.000 mục mỗi ngôn ngữ.
- Đặt chỗ nguyên tử trong D1 (`reserved → uploading → uploaded → published`), trigger `library_quota_guard` chặn vượt hạn mức kể cả khi nhiều máy gửi cùng lúc. Lỗi trả mã ổn định: `quota_full`, `category_quota_full`, `level_quota_full`, `locale_quota_full`, `audio_quota_full`, `image_quota_full`, `duplicate`, `already_filled`, `slot_busy`, `invalid_content`, `invalid_locale`, `too_large`, `rate_limited`, `daily_limit`, `paused`, `upload_failed`, `not_found`, `forbidden`.
- D1: dừng ghi khi cơ sở dữ liệu vượt 350 MB (`D1_BUDGET_BYTES`) hoặc quá 80.000 lượt ghi/ngày (`D1_DAILY_WRITE_BUDGET`, gói miễn phí 100.000).
- Chống lạm dụng: mã cài đặt ngẫu nhiên (`x-install-id`, lưu dạng SHA-256 có muối `INSTALL_SALT`), giới hạn 40 lượt ghi/giờ/máy, 200/ngày/máy, 120/giờ/IP; idempotency key; ≥ 5 báo cáo thì tự ẩn.

## Cài đặt trên Cloudflare (chủ tài khoản tự làm)

Cần Node.js và tài khoản Cloudflare.

```bash
cd tools/community-library-worker
npx wrangler login
npx wrangler r2 bucket create eat-community-library
npx wrangler d1 create eat-community-library            # chép database_id in ra vào wrangler.toml (thay DIEN_DATABASE_ID_SAU_KHI_TAO)
npx wrangler d1 migrations apply eat-community-library --remote   # áp dụng mọi file migrations/*.sql còn thiếu
npx wrangler secret put INSTALL_SALT                    # chuỗi ngẫu nhiên ≥ 32 ký tự
npx wrangler secret put ADMIN_TOKEN                     # chuỗi ngẫu nhiên ≥ 32 ký tự, chỉ dùng cho /v1/admin/*
npx wrangler deploy                                     # in ra https://eat-community-library.<tên>.workers.dev
```

Kiểm tra: `https://eat-community-library.<tên>.workers.dev/health` trả `{"ok":true,"db":true,"bucket":true,"salt":true,"admin":true}`.

### Nâng cấp Worker đang chạy lên thư viện theo ngôn ngữ (migration 0002)

Worker đã deploy và có dữ liệu thì chạy theo đúng thứ tự (dữ liệu cũ được giữ):

```bash
cd tools/community-library-worker
npx wrangler d1 migrations apply eat-community-library --remote   # chạy 0002_locale_libraries.sql
npx wrangler deploy
```

`0002_locale_libraries.sql`: mỗi bài cũ vào thư viện của ngôn ngữ người tạo; bản dịch sang ngôn ngữ khác và audio của bản dịch bị gỡ (object R2 được cron đối soát xóa sau 1 ngày); tính lại dung lượng/số bài theo từng ngôn ngữ; hủy các lượt tải lên đang dở (app tự gửi lại); xóa cấu hình nhóm cũ (`GROUP_*`, `*_SOFT_CAP_*`, `*_POOL_*`, `LOCALE_CAPS` dạng cũ). Nên deploy Worker ngay sau migration và phát hành bản app mới cùng lúc: app cũ vẫn tải bài được nhưng không còn tạo được bản dịch.

Tùy chọn – tự đo dung lượng R2 của cả tài khoản (cron 6 giờ/lần ghi vào `OTHER_R2_USAGE_BYTES`): tạo API token chỉ có quyền **Account Analytics: Read**, rồi `npx wrangler secret put CF_ACCOUNT_ID` và `npx wrangler secret put CF_API_TOKEN`. Truy vấn GraphQL `r2StorageAdaptiveGroups` **CHƯA XÁC MINH** với API thật; không đặt hai secret này thì Worker chỉ dùng số tự đếm + giá trị đặt tay.

Secret chỉ nằm trên Cloudflare. Không ghi chúng vào `wrangler.toml`, mã nguồn, APK, bản sao lưu hay file ZIP; `.dev.vars` (chạy thử cục bộ) đã nằm trong `.gitignore` của thư mục này.

## Nối với app

GitHub → **Settings → Secrets and variables → Actions → Variables**: thêm `COMMUNITY_LIBRARY_URL` = `https://eat-community-library.<tên>.workers.dev` (https, không có `/` cuối). `android.yml` truyền biến này cho `tools/build.py`, build ghi `community.url` vào `app.config.json`, thêm tên miền riêng (nếu có) vào CSP và thêm dòng "Thư viện bài học cộng đồng" vào chính sách quyền riêng tư trong app. App chỉ biết địa chỉ Worker, không có token nào.

Play Console → **An toàn dữ liệu**: nội dung học do AI tạo được **gửi tự động, không tắt được** (kèm mã cài đặt ngẫu nhiên đã băm), mục đích *Chức năng ứng dụng*, mã hóa khi truyền (xem `docs/play/HUONG_DAN_CH_PLAY.md`). Bản chính sách trên web (`docs/privacy-policy.md`, website) đã cập nhật cho khớp.

## Quản trị (chỉ phía máy chủ)

Mọi lệnh cần header `Authorization: Bearer <ADMIN_TOKEN>`; app không có token này.

| Lệnh | Dùng để |
|---|---|
| `GET /v1/admin/usage` | Dung lượng và giới hạn từng ngôn ngữ, số bài mỗi thư viện, số đặt chỗ đang mở, báo cáo mở, cảnh báo ≥ 85 % |
| `GET /v1/admin/reports?status=open` | Danh sách báo cáo |
| `POST /v1/admin/moderate` `{target_type, target_id, action}` | `hide` / `restore` / `remove` (master, asset, audio, vocab, `word_audio` với `target_id` = khóa audio từ vựng); `remove` xóa object R2 và trả lại quota |
| `POST /v1/admin/settings` `{KEY: value}` | Đổi `OTHER_R2_USAGE_BYTES`, ngân sách, `LOCALE_BUDGET_MAIN_BYTES` / `LOCALE_BUDGET_FULL_BYTES` / `LOCALE_BUDGET_PARTIAL_BYTES`, `LOCALE_CAPS` (`{"locale": bytes}`), `CEFR_QUOTAS_JSON`, `PAUSED` (1 = tạm dừng nhận đóng góp) mà không cần deploy |
| `POST /v1/admin/reconcile` | Chạy đối soát ngay |

Cron 30 phút/lần: dọn đặt chỗ hết hạn (hoàn tất nếu object đã lên R2, ngược lại xóa object và trả quota), dọn idempotency/rate cũ, quét R2 từng trang để xóa object không còn được tham chiếu (cũ hơn 1 ngày), so số byte đo được với số đã đếm. Nên đối chiếu `GET /v1/admin/usage` với trang R2 trên dashboard Cloudflare định kỳ và đặt cảnh báo thanh toán (Billing → Notifications) để không vượt gói miễn phí.

## API cho app (tóm tắt)

`/v1/library/config`, `/quota` (`?locale=`), `/report`, `/upload/{reservation}` (PUT, `…/cancel`), `/blob/{asset|audio|timeline}/{id}` (ETag), `/master/publish`, `/master/search?locale=` (bắt buộc), `/master/{id}`, `…/manifest?locale=` (ETag), `…/assets`, `…/assets/reserve`, `…/assets/contribute`, `…/download`, `…/revise`, `/{locale}/quota`, `/{locale}/random`, `/{locale}/vocab`, `/{locale}/lessons/{id}`, `…/audio`, `…/audio/reserve`, `…/audio/publish`, `/wordaudio/{khóa}` (GET: `word_ids`, `segs`, `url`), `…/reserve`, `…/publish`, `/blob/wordaudio/{khóa}`. Ảnh: mỗi ô (`cover_image`, `main_illustration`, …) chỉ nhận một ảnh, ô đã có trả `already_filled`, không ghi đè; ảnh có EXIF/XMP bị từ chối (app xóa metadata trước khi gửi).

## Chạy thử cục bộ

```bash
node --no-warnings tools/test_community_worker.mjs     # Worker: thư viện theo ngôn ngữ, ngăn dung lượng, ảnh, audio, từ vựng, random, migration 0002, audio từ vựng dùng chung, đối soát, kiểm duyệt
node --no-warnings tools/test_community_client.mjs     # src/community.js ↔ Worker
python3 tools/test_community_library.py               # phía Python trong app
INSTALL_SALT=x ADMIN_TOKEN=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx node --no-warnings tools/community-library-worker/dev_server.mjs 8788
```

`dev_server.mjs`/`dev_shims.mjs` dùng `node:sqlite` và R2 trong bộ nhớ, chỉ để thử; chúng không giả lập hết giới hạn thật của Cloudflare (CPU 10 ms, 50 subrequest, 50 truy vấn D1 mỗi lần gọi).
