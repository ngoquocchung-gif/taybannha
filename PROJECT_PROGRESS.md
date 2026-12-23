# Tiến trình nâng cấp Sudmio

| Giai đoạn | Trạng thái |
| --- | --- |
| 0. Đọc mã, xác nhận hiện trạng | Xong, xem `GIAI_DOAN_0.md` |
| 1. Nâng phiên bản, dọn tệp cũ, sửa build | Xong. APK đã cài và chạy trên điện thoại ngày 23/12/2026 |
| 2. Đo lường | Xong. Sự kiện đã hiện trong Firebase ngày 23/12/2026 |
| 3. Thương hiệu và giao diện | Xong. Đã xem trên điện thoại ngày 23/12/2026. Hướng dẫn trực tiếp trên bàn và ảnh chia sẻ làm ở giai đoạn 5 |
| 4. Quảng cáo | Xong mã. **Chờ xem quảng cáo thử nghiệm trên điện thoại** |
| 5. Giữ chân | Xong mã. **Chờ chạy trên điện thoại**, nhất là thông báo. Trang chính sách và điều khoản nằm ở kho website, thư mục `apps/sudmio` |
| 6. Nội dung và hiệu năng | Xong mã. **Chưa đo trên điện thoại** |
| 7. Phát hành | Xong phần chuẩn bị. Việc còn lại do chủ dự án làm, theo `RELEASE_CHECKLIST.md` |

## Quyết định kỹ thuật

- **SharedPreferences thay SQLite.** Toàn bộ thành quả nằm trong một khóa JSON và được ghi một lần, nên không cần transaction. Lịch sử giới hạn 100 ván.
- **Bộ đề đóng gói.** Đề Chuyên gia và Bậc thầy hiếm (khoảng 2 trên 1.000 lần sinh), nên app thử sinh tối đa 1,2 giây rồi dùng đề dự phòng đã kiểm tra, biến đổi đối xứng để không lặp.
- **`dailyPackV1` và `journeyPackV1` không được sửa** sau khi phát hành. Test khóa mã của hai ngày để phát hiện thay đổi. Muốn đổi nội dung thì thêm bản 2.
- **Bộ sinh số riêng** (`StableRandom`) cho thử thách ngày vì `Random(seed)` của Dart không cam kết ổn định giữa các phiên bản.
- **Firebase khởi tạo bằng `--dart-define`**, không dùng plugin Gradle `google-services`, vì thư mục `android/` được sinh lại mỗi lần build. Thiếu cấu hình thì app không gọi Firebase.
- **Phím số cao 50 đến 60dp nhưng rộng khoảng 30 đến 40dp** trên điện thoại vì đặt đủ 9 phím một hàng.
- **`tool/prepare*.mjs`** là điểm mở rộng có sẵn của workflow AppPilot, nên biểu tượng và kiểm tra cấu hình vẫn chạy nếu bot thay `android.yml`. Riêng việc chặn khi analyze/test lỗi nằm trong `android.yml` và sẽ mất nếu bot ghi đè tệp đó.
- **Flutter 3.41.9** là bản cuối dùng Android Gradle Plugin 8, khớp với `tool/android_versions.py`. Từ 3.44 phải chuyển sang AGP 9; để lại sau khi app đã chạy ổn định. Giới hạn này giữ Firebase ở dòng 4.x và Billing Library ở bản 8 (Google Play nhận đến 31/08/2027).
- **Bộ đề mới** nằm ở `puzzle_bank_v2.dart`, sinh bằng `tool/generate_packs.dart` và đã kiểm tra thêm bằng một bộ giải độc lập. `journeyPackV1`, `journeyPackV2`, `weeklyPackV1` không được sửa sau khi phát hành; test khóa mã đề để phát hiện thay đổi.
- **Độ khó chương 6 tới 15** dễ lại rồi khó dần, mỗi chương chia bốn đợt, vì chương 5 đã gần chạm mức khó nhất.
- **Sự kiện tuần** tính theo ngày trên máy, bắt đầu thứ Hai. Ván dở của tuần cũ vẫn chơi tiếp được và tính cho tuần đó.
- **Thông báo** đặt từng lượt cho 7 ngày tới và đặt lại mỗi lần mở app, thay vì lịch lặp vô hạn: nhờ vậy bỏ qua được ngày đã chơi và không nhắc mãi người đã bỏ app. Dùng lịch không chính xác nên có thể đến trễ.
- **Quà gợi ý** ghi cùng một lần với kết quả ván rồi mới chuyển vào ví bằng mã giao dịch, nên app tắt giữa chừng không mất và không cộng đôi.
- **Giới hạn xen kẽ theo ngày** tính trong 24 giờ gần nhất, không theo ngày lịch, để chỉnh đồng hồ qua nửa đêm không mở thêm lượt.
- **Thuật toán huy hiệu** (`lib/core/badge.dart`) không được đổi sau khi phát hành: huy hiệu không lưu mà tính lại từ đề. Có test giữ kết quả.
- **Người mới hay cũ** xét ngay đầu `loadLocal`, trước khi dịch vụ nào ghi dữ liệu.
- **Tên app** chỉ nằm ở `config/brand.json`. `prepare_branding.mjs` đặt lại nhãn Android nên tên vẫn đúng nếu bot thay `android.yml`.
