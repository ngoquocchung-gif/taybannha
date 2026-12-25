# Chuẩn bị phát hành Vozneli

Trạng thái 23/12/2026: **chưa sẵn sàng phát hành**, chỉ dùng cho thử nội bộ. `python3 tools/release_check.py` in phần kiểm được bằng máy. Không ghi giá trị bí mật vào tệp này hay vào repo.

## 1. Cấu hình

| Biến khi build | Bản nội bộ | Bản công khai | Tình trạng |
|---|---|---|---|
| `stage` trong `bot/product.json` | `internal` | `public` | Đang là `internal` |
| `DEVELOPER_NAME`, `CONTACT_EMAIL` | Hiện chữ giữ chỗ trong chính sách | Bắt buộc | Thiếu, chủ dự án cung cấp |
| `REPORT_FORM_ID`, `REPORT_FORM_ENTRY` | Báo cáo chỉ lưu trên máy, app nói rõ điều này | Bắt buộc | Thiếu. Cần gửi thử một báo cáo và thấy nó trong Form |
| `ADMOB_REWARDED_ID` | Video giả lập | Bắt buộc | Thiếu, cần tài khoản AdMob riêng. Gradle chưa có thư viện AdMob |
| `REVENUECAT_ANDROID_KEY`, `PRO_ENTITLEMENT` | Công tắc Dùng thử PRO | Bắt buộc | Thiếu, cần gói `m3`, `m12` trên Play Console. Gradle chưa có thư viện RevenueCat |
| `ADMOB_BANNER_ID`, `ADMOB_INTERSTITIAL_ID`, `ADMOB_APP_OPEN_ID`, `ADMOB_NATIVE_ID` | Không dùng | Tùy chọn | Thiếu |
| `COMMUNITY_LIBRARY_URL` | Địa chỉ máy chủ Vozneli trong `android.yml`; để trống thì app ẩn thư viện | Tùy chọn | Máy chủ đã chạy, chưa đặt `ADMIN_TOKEN` để duyệt báo cáo |
| Khóa ký phát hành | Khóa debug | Bắt buộc | Thiếu. Giữ ngoài repo |

Bản công khai thiếu cấu hình bắt buộc thì `tools/build.py` dừng. Lộ trình A1–C2 chưa duyệt vẫn hiện ở bản công khai kèm lời báo chưa có giáo viên duyệt; đặt `showUnreviewedCourse` trong `bot/product.json` thành `false` để ẩn.

## 2. Tắt từng phần và quay lại

| Phần | Cách tắt | Dữ liệu còn lại |
|---|---|---|
| Một tính năng bất kỳ | Đặt `false` ở `features` trong `bot/product.json` rồi build | Không xóa. Bật lại thì dùng tiếp |
| Quảng cáo | `ads_enabled` trong `android/app/src/main/res/values/ads.xml`, hoặc `features.ads` | Vé đã xem video giữ trên máy |
| PRO | Bỏ `REVENUECAT_ANDROID_KEY` | Lịch sử và tiến độ công việc vẫn đọc được |
| Thư viện cộng đồng | Bỏ `COMMUNITY_LIBRARY_URL`; máy chủ dừng nhận bài khi đặt `LIBRARY_PAUSED=1` | Bài đã tải vẫn học được |
| Báo cáo AI | Bỏ `REPORT_FORM_ID` | Báo cáo chờ gửi nằm trên máy, tối đa 50 |
| Tính năng dùng Gemini | Người học xóa API key ở Cá nhân | Bài đã lưu vẫn học được |

Quay lại bản cũ: cài APK cũ đè lên không được vì số phiên bản thấp hơn. Xuất `.vozbackup`, gỡ app, cài bản cũ, nhập lại. Bản cũ từ chối gói có `format_version` hoặc `schemaVersion` cao hơn mức nó hiểu, dữ liệu trên máy giữ nguyên. Hai số này đang là 1.

## 3. Khai báo Data safety (nháp)

Google yêu cầu chủ ứng dụng tự chịu trách nhiệm về phần khai. Đối chiếu lại với mẫu hiện hành trước khi gửi.

| Dữ liệu | Rời máy khi nào | Tới đâu | Bắt buộc |
|---|---|---|---|
| Giọng nói | Luyện nói, gọi giáo viên, phiên dịch | Google Gemini, bằng key của người học | Không |
| Tên người học | Gọi giáo viên | Google Gemini | Không |
| Chữ người học viết, chủ đề, trình độ, lỗi hay gặp | Tạo bài, luyện viết, trắc nghiệm, giải thích kế hoạch | Google Gemini | Không |
| Lời mô tả hình minh họa | Tạo hình, khi có token Cloudflare | Cloudflare Workers AI | Không |
| API key, dữ liệu học | Điện thoại bật sao lưu Google | Tài khoản Google của người học | Tắt được ở điện thoại |
| Bài AI, hình, giọng đọc | Khi bấm chia sẻ hoặc bật tự chia sẻ | Máy chủ cộng đồng | Không |
| Nội dung màn hình, ghi chú | Khi bấm báo cáo | Google Form của nhà phát triển | Không |
| Mã quảng cáo, thiết bị, IP | Bản có quảng cáo | Google AdMob | Có, với bản miễn phí |
| Lịch sử mua | Khi mua PRO | Google Play, RevenueCat | Không |

Nhà phát triển không có máy chủ giữ tiến độ hay API key. Xóa dữ liệu: xóa key trong app, gỡ app, tắt hoặc xóa bản sao lưu Google. Bài đã chia sẻ: bấm Ngừng chia sẻ; sau khi cài lại app thì phải gửi email vì mã cài đặt đã mất.

## 4. Quyền sử dụng tài sản

| Tài sản | Nguồn | Giấy phép | Tình trạng |
|---|---|---|---|
| Biểu tượng, ảnh giới thiệu | `tools/make_icons.py`, `tools/store_shots.py` | Vẽ riêng cho dự án | Được dùng |
| Ảnh màn hình trong `store/shots/` | Chụp app chạy trên Chromium 360 × 640 | Của dự án | Chụp lại trên máy thật trước khi đăng |
| Ảnh giáo viên Lily, Leo (4 tệp `.webp`) | Mang từ Engmio, không có hồ sơ nguồn | Chưa rõ | **Chủ dự án xác nhận quyền, hoặc thay ảnh** |
| Bài học, ngữ pháp, từ vựng, lộ trình, tình huống công việc | Soạn cho dự án với trợ giúp của AI | Của dự án | Người bản ngữ chưa duyệt |
| Bản dịch | Soạn cho dự án với trợ giúp của AI | Của dự án | Người bản ngữ chưa duyệt |
| Phông chữ, emoji | Có sẵn trên điện thoại | Không đóng vào app | Được dùng |
| Giọng đọc | Giọng của điện thoại, hoặc Gemini với key của người học | Điều khoản của từng dịch vụ | Kiểm tra điều khoản Gemini trước khi mở chia sẻ giọng đọc |
| Pyodide, certifi | `vendor/pyodide/` | MPL-2.0 | Có ở Cá nhân → Dữ liệu → Giấy phép mã nguồn mở (`tools/licenses/`) |
| Capacitor và năm plugin, charset-normalizer, urllib3, pyodide-http | npm, `vendor/pyodide/` | MIT | Như trên |
| CPython, requests, Pillow, idna, SQLite | `vendor/pyodide/` | PSF, Apache-2.0, MIT-CMU, BSD, public domain | Như trên |

Tên Vozneli chưa tra cứu xong nhãn hiệu. Sổ kiểm tra tên nằm ngoài repo, trong Spanish_Kit.

## 5. Chủ dự án xác nhận trước khi phát hành

- Tên và mã ứng dụng `vn.vozneli.spanish`. Mã không đổi được sau lần tải đầu lên Play.
- Tên nhà phát triển, email hỗ trợ, địa chỉ web công khai của chính sách quyền riêng tư.
- Giá hai gói PRO. Giá trong `src/premium.js` chỉ là giá dự phòng mang từ app gốc.
- Quyền dùng ảnh Lily và Leo.
- Kết quả tra cứu nhãn hiệu ở từng nước phát hành.
- Độ tuổi 18 trở lên và bản khai nội dung trên Play Console.
- Người bản ngữ duyệt câu tiếng Tây Ban Nha; giáo viên duyệt C1, C2.
- Kết quả thử trên máy Android thật.

## 6. Trang cửa hàng

`store/listing.json` giữ mô tả tiếng Anh và tiếng Việt, tiêu đề ở `bot/product.json`. Số lượng bài, từ, chủ đề lấy từ dữ liệu thật khi in:

```bash
python3 tools/release_check.py --listing
python3 tools/store_shots.py
```
