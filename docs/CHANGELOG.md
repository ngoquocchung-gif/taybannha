# Nhật ký thay đổi

## 23/12/2026 · Bản thử nội bộ đầu tiên của Vozneli (S01–S09)

Tách từ mã nguồn Engmio. Lịch sử của app gốc không mang sang.

- **Danh tính:** ID `vn.vozneli.spanish`, bản debug thêm `.dev`; biểu tượng và màu riêng; bỏ AdMob, Firebase, RevenueCat; một workflow chạy tay chỉ tạo APK debug và đưa lên Releases dạng pre-release.
- **Dữ liệu:** tiền tố, cơ sở dữ liệu, thư mục lưu bền và tệp `.vozbackup` riêng; kiểm tra gói trước khi ghi, lỗi thì trả lại trạng thái cũ.
- **Ngôn ngữ:** tách giao diện, giải thích, tiếng mẹ đẻ và vùng; đích học cố định là tiếng Tây Ban Nha.
- **Giao diện:** màn đầu ba bước, Hôm nay ưu tiên Ôn lỗi, thử thách nói, Luyện nhanh; bỏ luyện thi; tính năng chưa chuyển đổi bị tắt và không đóng vào app.
- **Học:** sáu chủ điểm ngữ pháp A1, hai cặp tương phản, ba bài ngoại tuyến có đóng vai rẽ nhánh, bộ chấm chung JS và Python, mã lỗi tiếng Tây Ban Nha, lịch ôn lỗi 1, 3, 7 ngày.

## Chưa xác minh

- Cài và mở APK, cài cạnh Engmio. GitHub đã build được APK debug 0.1.1, 19 MB, nhưng chưa tải về được do hết dung lượng artifact.
- Máy Android thật: giọng đọc, nhận dạng tiếng nói, quyền micro, TalkBack, xoay máy, thông báo.
- Khôi phục API key sau khi gỡ và cài lại, có và không có Google Play Services.
- Nội dung tiếng Tây Ban Nha chưa được người bản ngữ duyệt.
