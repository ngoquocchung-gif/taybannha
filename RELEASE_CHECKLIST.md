# Trước khi phát hành

Làm từ trên xuống. Phần A tới C cần xong trước khi gửi bản đầu tiên lên Google Play. Quy định trích trong tệp này được đọc lại ngày 23/12/2026; Google có thể đổi, nên xem lại trước khi gửi.

Không gửi khóa ký, mật khẩu hay `google-services.json` cho ai, kể cả qua chat.

## A. Chuẩn bị một lần

### Tên và mã

- [ ] Đã tra nhãn hiệu **Sudmio** trên WIPO Global Brand Database, EUIPO, USPTO và Cục Sở hữu trí tuệ Việt Nam (nhóm 9 và 41), và tìm tên trên App Store, Google Play. Trùng thì dừng lại, đổi tên trước khi phát hành
- [ ] Chốt `APP_ID`. Mặc định `com.sudokulogic.app`. **Sau khi tải bản đầu tiên lên thì không đổi được nữa**

### Khóa ký

- [ ] Tạo khóa tải lên và giữ hai bản sao ở hai nơi. Cách tạo trên máy có Java: `keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`
- [ ] GitHub → **Settings → Secrets and variables → Actions → New repository secret**, tạo đủ bốn: `UPLOAD_KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`
- [ ] Lượt build mới ra tệp `sudmio-sudoku.aab`, **không** có đuôi `-thu-nghiem`; Summary ghi `analyze: DAT`, `test: DAT` và mức API nhắm tới từ 36

### AdMob

- [ ] Các đơn vị "Trước khi phát hành" trong `ADMOB_SETUP.md` đã tạo và điền vào `config/admob.json`
- [ ] **Privacy & messaging:** đã xuất bản thông báo cho châu Âu (EEA, Vương quốc Anh, Thụy Sĩ) và cho các bang của Mỹ. Chính sách trỏ tới `https://ngoquocchung-gif.github.io/sudmio/privacy/`
- [ ] Hồ sơ thanh toán AdMob đã điền
- [ ] `app-ads.txt` tại `https://ngoquocchung-gif.github.io/app-ads.txt`. Tệp đã đăng và mã nhà xuất bản khớp với `config/admob.json` (kiểm tra 23/12/2026). Việc còn lại: trong Play Console, ô **Website** phải là `https://ngoquocchung-gif.github.io`

### Firebase

- [ ] Secret `GOOGLE_SERVICES_JSON`; tham số `ads_enabled` đã xuất bản
- [ ] Đổi `ads_enabled` từ `true` sang `false` khi app đang mở: banner biến mất

### Premium (có thể để bản sau)

- [ ] Muốn bán ngay: làm theo `BILLING_SETUP.md`, điền `REMOVE_ADS_PRODUCT_ID`. Chưa làm thì mục Premium tự ẩn và app vẫn phát hành được

## B. Kiểm thử trên điện thoại thật

Đăng ký điện thoại làm thiết bị thử nghiệm AdMob trước. Quảng cáo phải có chữ **Test Ad**. Không bấm quảng cáo thật.

- [ ] Nâng cấp từ bản 1.0: còn ván đang chơi, còn thống kê, còn quyền gỡ quảng cáo
- [ ] Bật chế độ máy bay: mở app, chơi ván mới, thử thách, hành trình
- [ ] Biểu tượng và màn hình khởi động ở chế độ sáng, tối, biểu tượng theo chủ đề (Android 13+)
- [ ] Xoay ngang khi đang chơi; khóa màn hình; nhận cuộc gọi; chuyển ứng dụng nhiều lần
- [ ] Buộc dừng app giữa ván rồi mở lại: số, ghi chú, đồng hồ, Hoàn tác vẫn đúng
- [ ] Cỡ chữ hệ thống lớn nhất và TalkBack: chọn ô, nhập số, nghe đúng hàng cột
- [ ] Âm thanh không ngắt nhạc đang phát
- [ ] Quảng cáo thưởng: xem hết, đóng sớm, mất mạng, bấm Hủy khi đang tải
- [ ] Xen kẽ hiện sau ăn mừng, trước màn kết quả; không hiện khi bấm Câu đố tiếp theo, Về trang chủ, Back
- [ ] Banner khung chính không đổi khi chuyển tab; không che nút, không dính thanh điều hướng
- [ ] Đặt `ads_enabled` là `true` khi đang giải đố: biểu mẫu đồng ý không bật lên giữa ván
- [ ] Hết gợi ý khi tắt mạng: nhận 1 gợi ý cứu trợ có lời giải thích
- [ ] Ván đầu có hướng dẫn: đi hết và bỏ qua giữa chừng
- [ ] Bật nhắc chơi, đặt giờ sau vài phút, thoát app: thông báo tới (có thể trễ vài phút), bấm vào thì mở app; khởi động lại máy vẫn còn lịch
- [ ] Cài đặt: mở được chính sách, điều khoản đúng ngôn ngữ và ứng dụng email
- [ ] Chia sẻ kết quả: ảnh hiện đúng trong ứng dụng nhận
- [ ] Firebase → Crashlytics đã nhận app (trang không còn ở trạng thái chờ)
- [ ] Nếu bán Premium: mua khi đang mở app thì banner biến mất ngay, và các bước trong `BILLING_SETUP.md`
- [ ] Đo thời gian mở lạnh trên máy tầm trung (mục tiêu dưới 2 giây): `adb shell am start -W com.sudokulogic.app/com.example.sudoku_app.MainActivity`, hoặc xem Android vitals sau khi phát hành
- [ ] Đo khung hình và bộ nhớ bằng Flutter DevTools ở chế độ profile, chơi liên tiếp 10 ván

## C. Play Console

### Trang cửa hàng

- [ ] **Grow → Store presence → Main store listing:** chép từ `STORE_LISTING.md`. Ngôn ngữ mặc định là tiếng Anh, bảy ngôn ngữ còn lại thêm ở **Manage translations**
- [ ] Biểu tượng `branding/play_store_512.png`; ảnh bìa và tám ảnh theo từng ngôn ngữ trong gói `sudmio-anh-google-play.zip`
- [ ] Loại ứng dụng **Game**, thể loại **Puzzle**. Email hỗ trợ và website như trên
- [ ] Người bản ngữ đọc lại bản dịch, ưu tiên thị trường chính. Chưa bản nào ngoài tiếng Việt được duyệt

### Nội dung ứng dụng (Policy → App content)

| Mục | Trả lời |
| --- | --- |
| Privacy policy | `https://ngoquocchung-gif.github.io/sudmio/privacy/` |
| Ads | Có quảng cáo |
| App access | Dùng được toàn bộ, không cần đăng nhập |
| Target audience | 13–15, 16–17, 18 trở lên. **Không** chọn nhóm dưới 13. Khi được hỏi app có thể thu hút trẻ em ngoài ý muốn không, trả lời đúng theo nội dung trang cửa hàng |
| Content rating | Điền bảng câu hỏi loại Game: không bạo lực, không cờ bạc, không trò chuyện giữa người chơi, không chia sẻ vị trí. Mua hàng: chọn Có khi đã bán Premium |
| Advertising ID | Có dùng. Mục đích: **Advertising or marketing** và **Analytics**, và **Fraud prevention, security, and compliance** |
| News, Health, Financial features, Government | Không |
| Data safety | Bảng bên dưới |

### Data safety

Lập từ các thư viện app thật sự dùng: AdMob, Firebase Analytics, Crashlytics, Remote Config, Installations. Đối chiếu với tài liệu của Google ([AdMob](https://developers.google.com/admob/android/privacy/play-data-disclosure), [Firebase](https://firebase.google.com/docs/android/play-data-disclosure), [cách khai](https://support.google.com/googleplay/android-developer/answer/10787469)). Bạn là người chịu trách nhiệm với câu trả lời, nên đọc lại trước khi gửi.

Câu hỏi chung: có thu thập hoặc chia sẻ dữ liệu: **Có**. Mã hóa khi truyền: **Có**. Có tài khoản người dùng: **Không**. Có cách yêu cầu xóa dữ liệu: **Có**, qua email hỗ trợ như chính sách đã ghi; chỉ chọn nếu bạn sẽ trả lời các thư đó.

| Loại dữ liệu trong biểu mẫu | Thu thập | Chia sẻ | Mục đích | Do |
| --- | --- | --- | --- | --- |
| Location → Approximate location | Có | Có | Advertising, Analytics, Fraud prevention | Suy ra từ địa chỉ IP: AdMob, Analytics |
| App activity → App interactions | Có | Có | Advertising, Analytics, Fraud prevention | AdMob, Analytics |
| App activity → Other actions | Có | Không | Analytics | Chế độ chơi, độ khó, kết quả, chuỗi ngày: Analytics |
| App info and performance → Crash logs | Có | Có | Analytics, Advertising, Fraud prevention | Crashlytics, AdMob |
| App info and performance → Diagnostics | Có | Có | Analytics, Advertising, Fraud prevention | AdMob, Crashlytics |
| Device or other IDs | Có | Có | Advertising, Analytics, Fraud prevention, App functionality | Mã quảng cáo, mã phiên bản cài đặt: AdMob, Firebase |
| Financial info → Purchase history | Chỉ khi bán Premium | Không | Analytics | Sự kiện mua hàng gửi tới Analytics |

- Xử lý tạm thời (ephemeral): **Không** với mọi dòng.
- Bắt buộc hay tùy chọn: chọn **Required** cho các dòng có AdMob, vì người chơi không có công tắc tắt hẳn ở mọi khu vực. "Other actions" chọn **Optional** được vì tắt được bằng "Gửi dữ liệu sử dụng" trong Cài đặt.
- Không khai: tên, email, danh bạ, ảnh, vị trí chính xác. App không thu thập. Ván chơi và cài đặt nằm trên máy.
- Thêm SDK mới, kể cả mạng quảng cáo qua mediation, thì sửa bảng này và chính sách **trước** khi phát hành.

### Mức API

- [ ] App mới và bản cập nhật phải nhắm API 36 trở lên từ 31/08/2026. App đang đặt 36 và `tool/check_apk.py` kiểm tra APK ở mỗi lần build

## D. Các chặng phát hành

1. **Thử nghiệm nội bộ (Internal testing):** tải AAB lên, thêm email của bạn, cài từ Google Play. Làm lại phần B, vì bản từ Play được ký khác bản cài tay.
2. **Thử nghiệm kín (Closed testing):** **bắt buộc** nếu tài khoản cá nhân tạo sau 13/11/2023. Cần ít nhất 12 người tham gia **liên tục 14 ngày**. Người rời đi rồi vào lại bị tính lại từ đầu, nên mời khoảng 20 người. Chỉ mời người thật sẽ chơi, ghi lại góp ý của họ vì Google sẽ hỏi. Không nhờ họ bấm quảng cáo.
3. **Xin phát hành chính thức:** **Dashboard → Apply for production**, trả lời ba phần: về đợt thử nghiệm, về game, về mức sẵn sàng. Google thường trả lời trong 7 ngày.
4. **Bản chính thức đầu tiên:** Google **không** cho phát hành theo tỷ lệ ở lần đầu. Thay vào đó, ở **Production → Countries/regions** chỉ chọn 1 tới 3 nước trong đợt đầu, theo dõi khoảng một tuần, rồi thêm nước.
5. **Các bản cập nhật sau:** 5% → 20% → 50% → 100%. Mỗi bước chờ ít nhất 2 ngày và xem bảng dưới.

| Xem ở đâu | Đi tiếp khi | Dừng khi |
| --- | --- | --- |
| Play Console → Android vitals | Văng app và treo app không có cảnh báo | Có cảnh báo, hoặc cao hơn hẳn bản trước |
| Firebase → Crashlytics | Không có lỗi mới xảy ra với nhiều người | Một lỗi mới lặp lại nhiều |
| AdMob → Policy center | Trống | Có mục mới |
| Đánh giá trên Play | Không có than phiền mới lặp lại | Nhiều người báo mất dữ liệu hoặc không chơi được |

Dừng: **Production → Releases → Manage rollout → Halt rollout**. Người đã cập nhật vẫn giữ bản đó, nên phải ra bản sửa có số phiên bản cao hơn. Lỗi do quảng cáo thì đặt `ads_enabled` là `false` trước, không cần ra bản mới.

## E. Ngay sau khi có trên Google Play

- [ ] AdMob → **Apps → Sudmio → App settings:** liên kết với trang trên Google Play. App mới chỉ được phân phối quảng cáo hạn chế cho tới khi `app-ads.txt` được xác minh và Google duyệt xong
- [ ] AdMob → **Linked services:** liên kết Firebase
- [ ] Thêm đường dẫn Google Play vào trang web, mục Sudmio
- [ ] Trên bản tải từ Play, thắng ván thứ năm và xem lời mời đánh giá. Google có thể không hiện, đó không phải lỗi
- [ ] Sau vài tuần ổn định, đọc phần `ADS_DEFAULT_ENABLED` trong `ADMOB_SETUP.md`
- [ ] Khi đủ người, bắt đầu `EXPERIMENTS.md`. Chưa đủ thì giữ mặc định
