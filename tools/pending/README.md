# Test của tính năng đang tắt

Các tệp ở đây đến từ app gốc và kiểm tra tính năng chưa chuyển sang tiếng Tây Ban Nha. CI không chạy chúng. Khi một bước bật lại tính năng: đổi dữ liệu mẫu và khẳng định sang tiếng Tây Ban Nha, chuyển tệp về `tools/`, thêm vào `tools/test_all.sh` nếu không cần trình duyệt, rồi xóa dòng tương ứng.

| Bước | Tệp |
|---|---|
| S10, S12 bài AI và audio | `e2e_lesson.py`, `e2e_image.py`, `e2e_warehouse_audio.py`, `browser_test_lesson_pager.js`, `browser_test_single_audio.js` |
| S13 bốn kỹ năng | `e2e_practice.py`, `e2e_speaking_menu.py`, `e2e_back_button.py`, `browser_test_listening_cloud.js` |
| S14 giáo viên và Live | `e2e_teacher_grammar.py`, `e2e_teacher_lesson.py`, `e2e_teacher_tools.py`, `e2e_teacher_voice.py`, `test_live_lesson_plan.py`, `test_teacher_grammar_live.py`, `test_language_context_prompts.py` |
| S15 phiên dịch | phần phiên dịch trong `e2e_page_races.py` và `e2e_live_pro.py` |
| S16, S17 từ vựng | `test_v6_l10n.py`, `e2e_v6_list_audio.py`, `webcheck.py` |
| S18 cộng đồng | `e2e_community.py` |
| S19 Free, PRO, quảng cáo | `e2e_ads.py`, `e2e_ads_open.py`, `e2e_ads_pro_cycle.py`, `e2e_rewarded_sessions.py`, `e2e_live_pro.py`, `e2e_pro_exploits.py`, `e2e_key_video.py` |
| S20 nghề nghiệp | `test_career_english.py` |
| S21 thêm ngôn ngữ | `e2e_language.py`, `e2e_lang_scan.py`, `e2e_rtl.py` |
| S24 rà soát toàn app | `e2e.py`, `e2e_back_steps.py`, `e2e_contrast.py`, `e2e_learning_hub.py`, `e2e_noauth.py`, `e2e_offline.py`, `e2e_page_races.py`, `e2e_sheets.py`, `e2e_swipe_nav.py`, `e2e_ux.py`, `crawl.py`, `measure.py`, `measure_boot.py` |
| S26 phát hành | `e2e_play.py` |

`e2e_backup.py`: luồng chính đã có trong `tools/e2e_vozneli.py`; phần còn lại (audio kèm gói, nhập `.db`) mở lại ở S12.
