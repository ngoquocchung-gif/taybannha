# Test của tính năng đang tắt

Các tệp ở đây đến từ app gốc và kiểm tra tính năng chưa chuyển sang tiếng Tây Ban Nha. CI không chạy chúng. Khi một bước bật lại tính năng: đổi dữ liệu mẫu và khẳng định sang tiếng Tây Ban Nha, chuyển tệp về `tools/`, thêm vào `tools/test_all.sh` nếu không cần trình duyệt, rồi xóa dòng tương ứng.

| Bước | Tệp |
|---|---|
| S21 thêm ngôn ngữ | `test_language_context_prompts.py`, `e2e_lang_scan.py`, `e2e_rtl.py` (cho các ngôn ngữ mở sau, gồm chữ viết từ phải sang) |
| Mở lại khi bật `chat` hoặc viết lại màn liên quan | `e2e.py`, `e2e_back_steps.py`, `e2e_learning_hub.py`, `e2e_noauth.py`, `e2e_sheets.py`, `e2e_ux.py`, `crawl.py` |
| S26 phát hành | `e2e_play.py` |

`e2e_backup.py`: luồng chính đã có trong `tools/e2e_vozneli.py`; bản sao lưu thiếu dữ liệu và bản tự lưu không đọc được có trong `tools/e2e_audit.py`; phần còn lại (audio kèm gói, nhập `.db`) chưa chuyển.

Test của từ vựng 6.000 từ (S16, S17) đã xóa cùng kho từ cũ. Phần tương đương: `test_words.py`, `test_word_client.mjs`, `e2e_words.py`.

Test của S11 đến S15 đã xóa vì trang chúng kiểm tra không còn (`vip.html`, `voice.html`, kho bài chia sẻ, luyện thi). Phần tương đương: `test_lesson_voice.mjs`, `test_lesson_audio.py`, `e2e_ai_lesson.py` (giọng đọc); `test_practice_web.py`, `e2e_skills.py` (bốn kỹ năng); `test_live_teacher.py`, `test_live_call.mjs`, `test_interpreter_calls.mjs`, `test_interpreter_history.py`, `e2e_live.py` (giáo viên, phiên dịch).

Test của S19, S20 đã xóa vì API đếm lượt và khóa học tiếng Anh chuyên ngành không còn. Phần tương đương: `test_rewarded_sessions.mjs`, `test_pro_billing.mjs`, `test_ads_switch.mjs`, `test_career.py`, `e2e_pro.py`.

Test của S24, S25 đã thay: `e2e_contrast.py`, `e2e_swipe_nav.py` → `tools/e2e_device.py`; `e2e_page_races.py` → `tools/e2e_audit.py`, `tools/e2e_live.py`; `e2e_offline.py` → `tools/e2e_vozneli.py`, `tools/e2e_language.py`; `measure.py`, `measure_boot.py` → `tools/measure.py`.
