# Báo cáo kiểm thử

Cập nhật 23/12/2026, chạy trực tiếp với Flutter 3.41.9:

- Mã trước khi sửa: analyze không có lỗi, test đạt 123/123. Test từng lỗi ở màn kết quả nay đã đạt.
- Mã sau giai đoạn 1: analyze không có lỗi, test đạt 126/126.
- Chạy thử các bước tạo `android/`, đặt khóa ký (khóa giả), nâng Gradle, áp dụng tên và mã AdMob: đạt ở cả hai kiểu ký.
- `tool/check_apk.py`: thử với dữ liệu aapt2 giả lập, chưa thử với APK thật.
- GitHub Actions: lượt đầu bị tắt máy giữa chừng khi build APK. Sau khi giới hạn bộ nhớ Gradle, APK đã cài và chạy trên điện thoại Samsung.
- Mã sau giai đoạn 2: analyze không có lỗi, test đạt 138/138.
- `tool/prepare_firebase.mjs`: thử với cấu hình giả trên thư mục `android/` thật, chạy hai lần liên tiếp vẫn đúng. **Chưa build** với hai plugin Firebase.
- Sự kiện `difficulty_selected`, `game_started`, `game_abandoned` đã hiện trong Firebase Realtime từ điện thoại thật.
- Mã sau giai đoạn 3: analyze không có lỗi, test đạt 147/147. Đã xem ảnh dựng từ mã Flutter cho 9 màn ở nền sáng, nền tối, chữ 1,3 lần và chủ đề cũ, kích thước 360×800.
- Giao diện giai đoạn 3 đã chạy trên điện thoại Samsung: trang chủ, thử thách, bàn chơi.
- Mã sau giai đoạn 4: analyze không có lỗi, test đạt 207/207. Quảng cáo trong test là SDK giả. Đã xem ảnh dựng từ mã Flutter cho 5 màn có chỗ quảng cáo.
- Bản giai đoạn 4 đã chạy trên điện thoại. Lỗi dải trắng thừa trên thanh điều hướng đã tái hiện bằng test và sửa; test đạt 208/208.
- Mã sau giai đoạn 5: analyze không có lỗi, test đạt 254/254. Thông báo, đánh giá và mở liên kết trong test là bản giả.
- `tool/prepare_notifications.mjs`: thử trên thư mục `android/` thật ở cả hai kiểu ký, chạy hai lần vẫn đúng. **Chưa build** với thư viện thông báo.
- Mã sau giai đoạn 6: analyze không có lỗi, test đạt 306/306.
- 790 đề đóng gói đã đếm nghiệm lại bằng một bộ giải độc lập viết bằng C: tất cả đúng một nghiệm, không đề nào trùng nhau.
- Đo trên máy tính ở chế độ gỡ lỗi, chỉ để so trước và sau, **không phải** tốc độ trên điện thoại: tìm ván đang dở khi có 300 ván lưu từ 50 ms xuống 3 ms; mở tab Hành trình từ 127 ms xuống 87 ms.
- Mã sau giai đoạn 7: analyze không có lỗi, test đạt 307/307. Test mới bắt lỗi nút đóng gợi ý bị ngắt giữa chữ, chạy ở 15 ngôn ngữ × 3 kích thước.
- Nội dung trang Google Play: script kiểm tra độ dài, từ không được dùng và chữ cấm ở bản tiếng Nhật, 8 ngôn ngữ đều đạt. 64 ảnh dựng từ mã giao diện với dữ liệu mẫu, đúng 1080×1920, không nền trong suốt.
- `app-ads.txt` và trang chính sách trên website mở được ngày 23/12/2026; mã nhà xuất bản khớp với `config/admob.json`.
- **Chưa kiểm tra**: thời gian mở lạnh và độ mượt trên điện thoại; thông báo, hộp đánh giá, ảnh chia sẻ trên điện thoại; quảng cáo thử nghiệm và cỡ banner thật trên điện thoại; độ mượt của hoạt ảnh; Crashlytics nhận báo cáo, đọc lựa chọn từ biểu mẫu UMP thật.

## Đã kiểm tra

| Nội dung | Cách kiểm tra | Kết quả |
| --- | --- | --- |
| Bộ giải suy luận | Dịch máy móc `sudoku_solver.dart` sang JavaScript, chạy bằng Node, đối chiếu đáp án | 413.235 phép loại trừ, 0 sai |
| Bộ đề hành trình và dự phòng | Đếm nghiệm và phân loại lại 280 đề | Tất cả một nghiệm, đúng mức |
| Thử thách hằng ngày | Tính 731 ngày của 2026 và 2027 | 731 đề khác nhau, đúng mức |
| Biến đổi đối xứng | 1.200 phép biến đổi | Giữ nguyên một nghiệm và độ khó |
| Gợi ý | Giải trọn 48 đề ở 6 mức chỉ bằng gợi ý | Luôn đúng, chuỗi dài nhất 5 bước |
| Cú pháp Dart | Phân tích 66 tệp bằng tree-sitter | Không có lỗi (trừ 7 dòng `library;` mà bộ phân tích không hỗ trợ) |
| Import, tham số hàm, khóa dịch | Script đối chiếu chéo, khoảng 700 lời gọi | Không lệch |
| Bản dịch | Phân tích ICU 3.615 chuỗi, đối chiếu biến với tiếng Anh | Không lỗi |
| Độ tương phản | Tính theo công thức WCAG cho 15 bảng màu | Đạt mức đặt ra |
| Workflow, script build | Kiểm tra cú pháp bash; chạy thử script với cấu hình đúng, sai, thiếu | Chặn và cho qua đúng |
| Biểu tượng | Dựng hình với mặt nạ tròn, bo góc, vuông | Không bị cắt |

## Test tự động

| Tệp | Phạm vi |
| --- | --- |
| `sudoku_engine_test.dart` | Luật chơi, ghi chú, hoàn tác/làm lại, mở ô, đọc dữ liệu bản 1 |
| `puzzle_content_test.dart` | Toàn bộ đề đóng gói, thử thách ngày, sinh đề, gợi ý, tìm lỗi |
| `storage_test.dart` | Migration, dữ liệu hỏng, nhiều chế độ, chống ghi trùng, chuỗi ngày, năm nhuận |
| `ads_test.dart` | Công tắc `ads_enabled`, thiếu mã, no fill, treo mạng, callback trùng/trễ, hết hạn, tần suất, đồng ý, Premium |
| `ads_flow_test.dart` | Trên giao diện thật với SDK giả: vị trí xen kẽ, kết quả lưu trước, Next/Home/Back, banner bốn tab, 8 kích thước × 3 cỡ chữ có banner, ví gợi ý, cứu trợ, nhân đôi quà, giữ chuỗi, giới hạn lỗi người mới, quảng cáo mở app |
| `premium_test.dart` | Mua, chờ, hủy, lỗi, khôi phục, trùng, ngoại tuyến, hoàn tiền |
| `game_controller_test.dart` | Nhập số, gợi ý, phần thưởng, giới hạn lỗi, đồng hồ, ghi nhận kết quả |
| `analytics_test.dart` | Cổng đồng ý, công tắc Cài đặt, thuộc tính người chơi, lý do bỏ qua xen kẽ, tên sự kiện |
| `brand_test.dart` | Tên app khớp `config/brand.json`, tiếng Nhật không dùng 数独 |
| `brand_ui_test.dart` | Huy hiệu ổn định, mặc định cho người mới và người cũ, chơi tiếp mọi chế độ, ăn mừng rồi mới tới kết quả |
| `content_test.dart` | Hành trình 300 màn mở đúng chỗ ở 9 mức tiến độ × 4 kích thước, sự kiện tuần, quà, tìm ván đang dở |
| `retention_test.dart` | Hướng dẫn trên bàn ở 8 kích thước × 3 cỡ chữ, bước tiếp theo, lịch nhắc chơi, đánh giá, Bỏ quảng cáo, liên kết theo 15 ngôn ngữ, ảnh chia sẻ |
| `ui_test.dart` | 8 kích thước × 3 cỡ chữ, 15 ngôn ngữ, luồng chơi, vị trí banner, tương phản |

## Chưa kiểm tra

- Quảng cáo, mua hàng, âm thanh, rung, TalkBack trên thiết bị.
- Hiệu năng: chưa đo, không có số liệu để công bố.
- Bản dịch chưa có người bản ngữ duyệt.
