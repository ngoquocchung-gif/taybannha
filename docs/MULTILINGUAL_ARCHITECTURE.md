# Kiến trúc đa ngôn ngữ — Vozneli

Tài liệu tổng quan cho người bảo trì. Hợp đồng chi tiết từng khóa, từng file nằm ở `context/AI_CONTEXT_CORE.md` mục 4.20 và `context/APP_CODE_MAP.md`; khi hai nơi khác nhau, source code là chuẩn.

## 1. Các loại ngôn ngữ

| Khái niệm | Ý nghĩa | Lưu ở đâu |
|---|---|---|
| Ngôn ngữ đích | Luôn là tiếng Tây Ban Nha, vùng `es-MX` hoặc `es-ES` | `bot/i18n/registry.json → target` |
| Ngôn ngữ giải thích | Tách khỏi ngôn ngữ giao diện: vi, en hoặc es | xem `context/AI_CONTEXT_CORE.md` mục 0.3 |

Ở Vozneli ngôn ngữ giao diện (`ui`), ngôn ngữ giải thích (`support`) và tiếng mẹ đẻ (`native`) là ba trường riêng. Đổi trường nào cũng không đổi nội dung tiếng Tây Ban Nha của bài học. Phần dưới về 6000 từ, Career English, thư viện và phiên dịch mô tả tính năng đang tắt, còn theo app gốc cho tới bước chuyển đổi tương ứng.

## 2. Ngôn ngữ hỗ trợ

- **17 ngôn ngữ đầy đủ:** vi, en, es, pt-BR, fr, de, it, ja, ko, zh-Hans, zh-Hant, id, th, tr, ru, ar, hi. Có đủ mọi khóa `app.json` + `bot.json` và hồ sơ người học `l1/<code>.json`.
- **23 ngôn ngữ một phần:** pt-PT, nl, pl, uk, he, fa, ur, bn, ms, fil, sw, ro, el, cs, sv, da, no, fi, hu, bg, hr, sr, sk. Chỉ có bộ lõi 41 chuỗi; phần còn lại theo `fallback` (pt-PT → pt-BR → en, còn lại → en). Bảng chọn ngôn ngữ ghi "bản dịch một phần". AI vẫn giải thích bằng đúng ngôn ngữ đó.
- Không bao giờ fallback về tiếng Việt. RTL: ar, he, fa, ur.
- Nhận ngôn ngữ máy: `navigator.languages` theo thứ tự; zh-TW/HK/MO → zh-Hant, iw → he, nb/nn → no.

## 3. Luồng dữ liệu

```
bot/i18n/registry.json, <locale>/app.json, <locale>/bot.json, l1/*.json
        │  tools/build.py build_i18n()
        ├──► www/i18n/**            (JS: src/i18n.js → window.AppI18n)
        └──► bot.zip bot/i18n/**    (Python: bot/system/i18n.py; app.json chỉ giữ PY_APP_PREFIXES, l1 chỉ ở đây)

src/i18n.js ── chọn ngôn ngữ ── Lang.sync() ── Server.call('set_locale', null, {ui, support}) ──► worker.js ──► app_runtime.set_locale ──► i18n.set_locale + SQLite
     │
     └── src/inpage.js: trang WebApp dùng window.parent.AppI18n, nhận sự kiện app-lang
```

- JS: mỗi file có `const Lx = (k, v) => window.AppI18n.t(k, v)`; hằng dạng mảng/object dùng chuỗi `'@@khóa'` + `Lx.map(...)` (dịch lười). `<html lang dir>` cập nhật khi đổi ngôn ngữ, không cần khởi động lại.
- Python: `i18n.tr(key, **vars)`; `ltr()` cho hằng cấp module. Giá trị enum cũ tiếng Việt trong CSDL (`goal`, `correction_mode`) giữ nguyên, chỉ dịch khi hiển thị (`enum_label`).
- Số nhiều theo CLDR: một khóa có thể là object `{one, few, many, other…}`.

## 4. AI theo ngôn ngữ giải thích

- Một hàm duy nhất `language.language_context(student)` cấp ngôn ngữ cho mọi prompt; khối chung `language.prompt_block()`.
- Hồ sơ người học theo tiếng mẹ đẻ `bot/i18n/l1/<code>.json` (lỗi giao thoa, âm khó, xưng hô). Ngôn ngữ nhóm 2 dùng hồ sơ chung, không mượn hồ sơ `vi`.
- Tên field JSON `*_vi` (`meaning_vi`, `explanation_vi`…) là **tên lịch sử**: giữ nguyên để bài cũ và bản sao lưu vẫn mở được; nội dung viết bằng ngôn ngữ giải thích. Bài mới có thêm `support_lang`; bài cũ không có trường này được hiểu là `vi`.
- Giọng đọc của máy: câu học dùng `es-MX` hoặc `es-ES`, thiếu thì lùi sang `es-US`, giọng `es` khác, không dùng giọng tiếng Anh; lời giải thích đọc theo `support`.
- Phiên dịch mặc định `{support}` ↔ tiếng Tây Ban Nha theo vùng; nếu `support` là `es`, người học chọn ngôn ngữ còn lại trước khi gọi.

## 5. 6000 từ

- `vi` dùng thẳng dữ liệu có sẵn trong `bot/webapp/vocab6000/data/`, không gọi AI. Dữ liệu gốc chỉ đọc.
- Ngôn ngữ khác: `bot/system/vocab6000_l10n.py` tạo nghĩa/ví dụ/tên chủ đề bằng Gemini khi mở nhóm từ (≤ 20 mục mỗi lượt, `VOCAB6000_L10N_PER_HOUR`), cache SQLite `v6_l10n`. API `/api/v6/l10n`; WebApp `modules/l10n.js`.
- Không có key hoặc offline: từ, IPA, ví dụ tiếng Anh vẫn dùng được; tên chủ đề hiện tiếng Anh, nghĩa hiện "chưa có nghĩa". Không hiện tiếng Việt thay thế. Tiến độ và SRS không phụ thuộc ngôn ngữ.

## 5b. Thư viện bài học cộng đồng theo ngôn ngữ giải thích

- Thư viện (`tools/community-library-worker/`) lưu **một bản gốc** mỗi bài (nội dung tiếng Anh + phần giải thích theo ngôn ngữ của người đóng góp) và **phân vùng theo `support_lang`**, tức ngôn ngữ sử dụng của người đóng góp: bản bản địa hóa (`locales/{support_lang}/lessons/...`), audio (`locales/{support_lang}/audio/...`) và nghĩa 6000 từ (`locales/{support_lang}/vocab/...`). Danh sách locale lấy từ `bot/i18n/registry.json`; không có bản theo ngôn ngữ của người học thì không lùi về tiếng Việt.
- Bản bản địa hóa là overlay: chỉ các chuỗi dưới khóa `*_vi` (tên lịch sử của "ngôn ngữ giải thích") được viết lại; nội dung tiếng Anh, đáp án, IPA giữ nguyên (máy chủ từ chối overlay sửa trường khác). AI viết lại như giáo viên bản ngữ của `support_lang`, không dịch từng chữ và không đi qua ngôn ngữ trung gian (`community_library.localize`); bản được kiểm tra đủ chuỗi, đúng hệ chữ, không lẫn tiếng Việt, không chép nguyên bản gốc.
- Audio được tạo từ bản đã bản địa hóa và dùng lại cho người cùng `support_lang` khi trùng script, cặp giọng và model TTS.
- Chi tiết: `context/AI_CONTEXT_CORE.md` 4.21.

## 5c. Career English (Tiếng Anh chuyên ngành)

- Giao diện `ce.*` (trang), `ce.err.*` (thông báo lỗi của máy chủ cục bộ, Python đọc qua `i18n.tr(..., _ns='app')` nên `ce.err.` nằm trong `PY_APP_PREFIXES` của `tools/build.py`), `premium.*career_english*`, `app.routes.career_english`, `inpage.common.career_english*`: đủ 17 ngôn ngữ nhóm 1. Nhóm 2 giữ fallback hiện có.
- Nội dung bài luôn là tiếng Anh. Phần giải thích theo `support` là **lớp phủ** (`l10n`) tạo khi cần, cache theo `ngôn ngữ + content_version + content_hash` (bảng `career_english_localizations`); `support = en` thì không tạo; không lùi về tiếng Việt. Danh mục ngành/chuyên môn/vai trò dịch qua `/api/career-english/catalog/l10n`, cache theo `catalog_version()`; ngành thêm bằng dữ liệu chưa có khóa `ce.ind.*` thì hiện tên tiếng Anh trong danh mục.
- Chi tiết: `docs/CAREER_ENGLISH.md` mục 8. Kiểm thử: `tools/pending/test_career_english.py` (mọi khóa `ce.*` mà trang dùng, kể cả các họ khóa động, có bản dịch ở 17 ngôn ngữ; JS/HTML/CSS không còn chữ Việt cứng).

## 6. Nâng cấp từ bản cũ và sao lưu

- Người dùng cũ (đã có `vz_onboarded`) không phải onboarding lại. Chưa có `vz_lang` thì coi như chưa chọn: tự theo điện thoại; máy tiếng Việt vẫn thấy tiếng Việt như cũ, máy ngôn ngữ khác thấy hộp báo một lần (`LangSheet.upgradeNotice()` trong `src/app.js`, khóa `app.lang.upgrade_*`) để giữ ngôn ngữ mới hoặc chọn lại. Mặc định `'vi'` cũ trong SQLite không được coi là lựa chọn. `vz_lang` kiểu cũ (`ui`, `support`, `native` riêng) được gộp một lần: lấy giá trị đã chọn tay đầu tiên theo thứ tự `ui` → `native` → `support`.
- `vz_lang` nằm trong localStorage nên tự vào `.vozbackup`; ngôn ngữ trong `vozneli.db` cũng đi theo bản sao lưu. API key không bao giờ nằm trong bản sao lưu.

## 7. Thêm hoặc sửa bản dịch

1. Thêm khóa vào `bot/i18n/vi/<ns>.json` (bản gốc) và đủ 16 ngôn ngữ nhóm 1 còn lại.
2. Giữ nguyên placeholder `{x}`, thẻ HTML, số cặp `**`, nhãn nút `[[...]]` (phải trùng nhãn giao diện của chính ngôn ngữ đó). Khóa gắn `data-i18n` là chữ thuần, không viết `&amp;`.
3. Tên riêng giữ Latin: Vozneli, Lily, Leo, AI Live, Speaking Coach. Câu thoại tiếng Anh giữ English.
4. Không gửi nội dung ra dịch vụ dịch máy bên ngoài.
5. Python cần khóa `app` mới ngoài `PY_APP_PREFIXES` thì thêm tiền tố trong `tools/build.py`.
6. Chạy `python3 tools/test_i18n.py` và `node tools/test_i18n.mjs`.

Thêm một ngôn ngữ đầy đủ: thêm vào `registry.json` (`status: full`, `voice`, `spoken`), tạo `bot/i18n/<code>/app.json` + `bot.json` đủ khóa, `bot/i18n/l1/<code>.json`, rồi chạy test trên.

## 8. Kiểm thử

| Lệnh | Nội dung |
|---|---|
| `python3 tools/test_i18n.py` | Catalog đủ khóa, placeholder/thẻ/`[[...]]`/`**` khớp, `tr()`/fallback/enum |
| `node tools/test_i18n.mjs` | Một ngôn ngữ sử dụng cho toàn app, gộp dữ liệu cũ, nhận ngôn ngữ máy, giữ lựa chọn tay, fallback, RTL |
| `python3 tools/test_language_context.py` | Prompt AI theo ngôn ngữ giải thích |
| `python3 tools/pending/test_v6_l10n.py` | Nghĩa 6000 từ theo ngôn ngữ, cache, offline |
| `python3 tools/pending/test_career_english.py` | Career English: khóa `ce.*` đủ 17 ngôn ngữ, họ khóa động, thông báo lỗi theo ngôn ngữ giao diện, không chữ Việt cứng |
| `python3 tools/test_rtl.py` | Giọng đọc theo ngôn ngữ; CSS logical cho RTL |
| `python3 tools/test_community_library.py`, `node --no-warnings tools/test_community_worker.mjs` | Thư viện cộng đồng: overlay theo `support_lang`, kiểm tra hệ chữ/lẫn tiếng Việt, phân vùng locale |

Tải catalog: mỗi `app.json` 380–680 KB, parse 3–5 ms, fetch cục bộ ≤ 17 ms (đo trên Chromium headless, chưa đo trên Android thật).

## 9. Giới hạn hiện tại

- Bản dịch do Claude viết, chưa có người bản ngữ duyệt; nên nhờ rà ít nhất es, pt-BR, ja, ko, de, fr trước khi phát hành rộng.
- Tên tình huống nhập vai và đề Mô tả hình ảnh đã có đủ 17 ngôn ngữ; giá trị lưu trong CSDL/kho bài vẫn là tiếng Việt gốc (chỉ dịch lúc hiển thị). Đề Mô tả hình ảnh cũ không thuộc 16 cảnh có sẵn vẫn hiện tiếng Anh.
- Giá PRO theo tiền tệ vùng chỉ có khi Google Play trả giá (trên máy thật); ngoài cửa hàng app hiện giá gốc VND.
- Chưa xem RTL, chữ dài và font CJK/Thai/Devanagari trên Android thật (nhất là Android 8–9).
