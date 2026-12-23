# Thay đổi

## Chưa phát hành

### Thương hiệu
- App mang tên Sudmio ở mọi ngôn ngữ, khai báo một nơi trong `config/brand.json`. Tệp build tên `sudmio-sudoku`.
- Tiếng Nhật dùng ナンプレ thay cho 数独. Có test chặn chữ cũ quay lại.

### Giao diện
- Giao diện mới theo ý tưởng chín chấm: mỗi chữ số có màu và họa tiết riêng, giải xong thì chín chấm khớp thành huy hiệu của đề đó.
- Biểu tượng app mới: chín chấm xếp thành chữ S. Bộ biểu tượng công cụ và font tiêu đề riêng.
- Chủ đề Mận, mặc định cho người cài mới. Người đang dùng giữ chủ đề cũ, kể cả khi chưa từng mở Cài đặt.
- Trang chủ có một nút chính và nhớ ván dở ở mọi chế độ. Bàn phím số hai hàng khi đủ chỗ.
- Lịch thử thách và Hành trình hiện huy hiệu thay cho ô vuông; huy hiệu có cả cho những ván đã thắng trước đây.
- Màn kết quả so với kỷ lục và trung bình của chính người chơi.
- Thẻ giải thích gợi ý: chữ lớn hơn. Sửa lỗi nút đóng bị ngắt giữa chữ ở tiếng Đức, Tây Ban Nha, Nhật.
- Tiếng Hàn: tiêu đề chiến thắng ngắn lại để vừa một dòng.

### Nội dung và tốc độ
- Hành trình lên 300 màn trong 15 chương. 100 màn đầu và tiến độ giữ nguyên; người đã xong 100 màn chơi tiếp từ màn 101.
- Sự kiện tuần: năm đề khó dần, mới mỗi thứ Hai, chơi ngoại tuyến, giống nhau trên mọi máy. Xong cả năm nhận 2 gợi ý và một huy hiệu tuần.
- Bốn thành tích mới: 200 và 300 màn, 600 và 900 sao.
- Hành trình mở ra ngay chỗ đang chơi và chỉ dựng các hàng gần tầm mắt.
- Trang chủ tìm ván đang dở nhanh hơn khi có nhiều ván đã lưu.

### Giữ chân
- Ván đầu tiên có hướng dẫn ngay trên bàn: chọn ô, nhập số, ghi chú, gợi ý. Bỏ qua được, không có quảng cáo. Mở lại trong Hướng dẫn chơi.
- Sau khi thắng luôn có bước tiếp theo: xong thử thách ngày thì tới màn Hành trình kế tiếp, hết Hành trình thì tới ván thường.
- Nhắc chơi hằng ngày: tối đa một thông báo mỗi ngày, bỏ qua ngày đã chơi, theo giờ hay chơi hoặc giờ tự chọn. Chỉ xin quyền sau thử thách ngày đầu tiên và sau khi người chơi đồng ý.
- Chia sẻ kết quả bằng ảnh huy hiệu, không có bàn chơi nên không lộ lời giải.
- Mời đánh giá trên Google Play từ ván thắng thứ 5, không cùng lượt với quảng cáo toàn màn hình.
- Lối vào "Bỏ quảng cáo" ở màn kết quả sau khi vừa có quảng cáo toàn màn hình, tối đa một lần mỗi ngày.
- Cài đặt có chính sách quyền riêng tư, điều khoản, liên hệ và phiên bản. Địa chỉ khai báo trong `config/brand.json`.

### Quảng cáo và gợi ý
- Xen kẽ hiện sau khi ăn mừng và trước màn kết quả, thay vì sau khi bấm "Câu đố tiếp theo". Kết quả luôn được lưu trước.
- Một banner dùng chung cho bốn tab, dưới cùng màn hình, thay cho hai banner cuối danh sách. Thêm banner ở màn kết quả.
- Ví gợi ý dùng cho mọi ván: người mới có 3, trần 20. Nhận thêm từ thử thách ngày, mỗi 15 sao Hành trình, thành tích mới và quảng cáo thưởng.
- Nút Gợi ý không còn bị mờ khi hết lượt. Không có quảng cáo để xem thì được 1 gợi ý cứu trợ mỗi ván.
- Giữ chuỗi ngày khi lỡ đúng một ngày, tối đa một lần mỗi 7 ngày. Nhân đôi quà thử thách ngày.
- Người mới cài được bật giới hạn 3 lỗi, giải thích ở lần sai đầu và tắt được tại chỗ. Người đang chơi giữ lựa chọn cũ.
- Thêm quảng cáo mở app, tắt mặc định. Banner bàn chơi dời lên mép trên, vẫn tắt mặc định.
- Biểu mẫu đồng ý không bật lên giữa ván.
- Sửa tiêu đề dài bị cắt ở màn chơi; thử thách đang dở ghi "Chơi tiếp".

### Đo lường
- Nối Firebase Analytics và Crashlytics, khởi tạo một lần và không chặn khung hình đầu.
- Chỉ đo khi được phép theo UMP. Thêm công tắc "Gửi dữ liệu sử dụng" trong Cài đặt.
- Sự kiện mới: `reward_offer_shown`, `reward_offer_accepted`, `interstitial_skipped`. Ba thuộc tính người dùng.

### Kỹ thuật
- Flutter 3.41.9, `google_mobile_ads` 9.3.0, banner thích ứng cỡ lớn.
- Mua hàng dùng Google Play Billing Library 8. Cấu hình cũ có thể lấy bản 7, Google Play không còn nhận từ 31/08/2026.
- Thêm `pubspec.lock` để mọi lượt build dùng đúng một bộ thư viện.
- `tool/check_apk.py` đọc APK vừa build và chặn bản đã ký khi target API dưới 36, sai tên hoặc sai mã ứng dụng.
- Summary ghi rõ analyze và test đạt hay lỗi.
- `tool/prepare_gradle.mjs` giới hạn bộ nhớ Gradle cho vừa máy GitHub Actions 8 GB.
- Bỏ bốn tệp của bản 1.0.

## 2.0.0

### Trò chơi
- 6 độ khó xếp theo kỹ thuật giải thay cho số ô cho sẵn. Thêm Nhập môn và Bậc thầy.
- Thử thách hằng ngày có lịch, huy chương; Hành trình 100 màn trong 5 chương.
- Gợi ý thông minh có giải thích, mở ô, tìm lỗi. Mở ô không còn âm thầm xóa số khác: app chỉ ra ô xung đột và hỏi trước.
- Làm lại, giữ lịch sử hoàn tác sau khi mở lại app, chọn số trước, nhập liên tục, điền ứng viên, ba chế độ kiểm tra lỗi, giới hạn 3 lỗi tùy chọn.
- Thống kê chi tiết, chuỗi ngày, 32 thành tích, màn kết quả, chia sẻ.

### Giao diện
- Thiết kế mới, 8 chủ đề, tối/sáng/tương phản cao, bố cục ngang và máy tính bảng.
- Font Inter đóng gói, âm thanh tự tạo, biểu tượng và màn hình khởi động mới.
- 15 ngôn ngữ, đổi được trong app.

### Quảng cáo và Premium
- Tải sẵn quảng cáo thưởng, sổ phần thưởng chống mất và chống cộng đôi, banner thích ứng, giới hạn xen kẽ được lưu qua các lần mở app.
- Giảm trần xen kẽ từ 8 xuống 5 mỗi phiên; không hiện ở phiên đầu.
- Premium gồm bỏ quảng cáo, gợi ý không giới hạn, mọi chủ đề, mọi thử thách cũ. Người mua bản 1.0 được nhận đủ.
- Đối chiếu giao dịch với Google Play mỗi lần mở.

- Công tắc `ads_enabled` qua Firebase Remote Config, mặc định tắt. Khi tắt, app không gọi UMP hay `MobileAds`.
- Mã quảng cáo thật khai báo trong `config/admob.json`.

### Hành vi thay đổi so với 1.0
- Số trùng được phép đặt lên bàn và được đánh dấu, thay vì bị từ chối.
- Ghi chú ở ô liên quan vẫn tự dọn, nay tắt được trong Cài đặt.

### Kỹ thuật
- Tách hai tệp lớn thành các module, dịch vụ thay được bằng bản giả.
- Đồng hồ không còn làm cả màn hình dựng lại mỗi giây.
- Workflow chặn bản đã ký khi analyze, test hoặc cấu hình quảng cáo lỗi.
