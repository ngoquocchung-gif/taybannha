# Test của tính năng đang tắt

Các tệp ở đây đến từ app gốc và kiểm tra tính năng chưa chuyển sang tiếng Tây Ban Nha. CI không chạy chúng. Khi một bước bật lại tính năng: đổi dữ liệu mẫu và khẳng định sang tiếng Tây Ban Nha, chuyển tệp về `tools/`, thêm vào `tools/test_all.sh` nếu không cần trình duyệt, rồi xóa dòng tương ứng.

| Bước | Tệp |
|---|---|
| S16, S17 từ vựng | `test_v6_l10n.py`, `e2e_v6_list_audio.py`, `webcheck.py` |
| S18 cộng đồng | `e2e_community.py`, `browser_test_listening_cloud.js` |
| S19 Free, PRO, quảng cáo | `e2e_ads.py`, `e2e_ads_open.py`, `e2e_ads_pro_cycle.py`, `e2e_rewarded_sessions.py`, `e2e_live_pro.py`, `e2e_pro_exploits.py`, `e2e_key_video.py` |
| S20 nghề nghiệp | `test_career_english.py` |
| S21 thêm ngôn ngữ | `test_language_context_prompts.py`, `e2e_language.py`, `e2e_lang_scan.py`, `e2e_rtl.py` |
| S24 rà soát toàn app | `e2e.py`, `e2e_back_steps.py`, `e2e_contrast.py`, `e2e_learning_hub.py`, `e2e_noauth.py`, `e2e_offline.py`, `e2e_page_races.py`, `e2e_sheets.py`, `e2e_swipe_nav.py`, `e2e_ux.py`, `crawl.py`, `measure.py`, `measure_boot.py` |
| S26 phát hành | `e2e_play.py` |

`e2e_backup.py`: luồng chính đã có trong `tools/e2e_vozneli.py`; phần còn lại (audio kèm gói, nhập `.db`) mở lại ở S24.

Test của S11 đến S15 đã xóa vì trang chúng kiểm tra không còn (`vip.html`, `voice.html`, kho bài chia sẻ, luyện thi). Phần tương đương: `test_lesson_voice.mjs`, `test_lesson_audio.py`, `e2e_ai_lesson.py` (giọng đọc); `test_practice_web.py`, `e2e_skills.py` (bốn kỹ năng); `test_live_teacher.py`, `test_live_call.mjs`, `test_interpreter_calls.mjs`, `test_interpreter_history.py`, `e2e_live.py` (giáo viên, phiên dịch). `e2e_live_pro.py` và `e2e_rewarded_sessions.py` còn trỏ tới trang phiên dịch cũ, đổi sang `/webapp/interprete` khi mở lại.
