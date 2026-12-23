# Sudmio

Trò chơi Sudoku viết bằng Flutter cho Android: 6 độ khó xếp theo kỹ thuật giải, thử thách hằng ngày, hành trình 300 màn, sự kiện tuần, gợi ý có giải thích, 36 thành tích, 9 chủ đề, 15 ngôn ngữ. Chơi ngoại tuyến hoàn toàn, không cần đăng nhập, không có máy chủ.

> **Trạng thái:** bộ test đạt trên Flutter 3.41.9; APK đã build trên GitHub Actions và chạy trên điện thoại thật. Xem `TEST_REPORT.md` để biết phần nào đã kiểm tra và phần nào chưa. Kết quả GitHub Actions là căn cứ chính.

## Build bằng GitHub Actions

Đẩy mã lên nhánh `main`. Workflow `.github/workflows/android.yml` tự tạo thư mục `android/`, chạy các tệp `tool/prepare*.mjs`, phân tích, kiểm thử, build APK và AAB rồi đưa vào Releases.

- Chưa có khóa ký: lỗi analyze/test chỉ cảnh báo, bản build có đuôi `-thu-nghiem`.
- Đã có khóa ký: lỗi analyze, test hoặc cấu hình quảng cáo sai sẽ **chặn** bản phát hành.

Đầu phần Summary có mục `ket-qua`: `analyze` và `test` phải ghi `DAT`. Bản thử nghiệm vẫn build khi test lỗi, nên chỉ nhìn dấu xanh là chưa đủ.

### Tên app

Tên, nhãn dưới biểu tượng và tên tệp khai báo ở một nơi: `config/brand.json`. `tool/prepare_branding.mjs` áp dụng vào Android và sinh `lib/core/brand.dart`. `site` và `email` trong cùng tệp là địa chỉ trang chính sách, điều khoản và thư hỗ trợ. Đổi xong, chạy lại script này rồi mới chạy test. Tên gói Dart `sudoku_app`, các khóa lưu trữ `sudoku.*` và `APP_ID` không đổi theo tên.

### Variables và Secrets

| Loại | Tên | Bắt buộc | Ý nghĩa |
| --- | --- | --- | --- |
| Variable | `APP_ID` | Trước khi lên Play | applicationId, không đổi sau khi phát hành |
| Variable | `APP_FILE` | Không | Ghi đè tên tệp APK/AAB trong `config/brand.json` |
| Variable | `ADMOB_APP_ID` | Không | Ghi đè App ID trong `config/admob.json` |
| Secret | `GOOGLE_SERVICES_JSON` | Khi có quảng cáo | Nội dung `google-services.json`, dùng cho công tắc `ads_enabled` |
| Secret | `DART_DEFINES_JSON` | Khi bán Premium | JSON chứa các khóa dưới đây |
| Secret | `UPLOAD_KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD` | Để ký bản phát hành | Đủ cả 4 hoặc không có cái nào |

Mã quảng cáo thật khai báo trong `config/admob.json`. Khóa trong `DART_DEFINES_JSON` (đều tùy chọn):

| Khóa | Dùng cho |
| --- | --- |
| `ADMOB_BANNER_ID`, `ADMOB_REWARDED_ID`, `ADMOB_INTERSTITIAL_ID` | Mã chung theo định dạng |
| `ADMOB_BANNER_SHELL_ID`, `ADMOB_BANNER_RESULT_ID`, `ADMOB_BANNER_GAME_ID` | Mã riêng từng banner |
| `ADMOB_REWARDED_HINT_ID`, `ADMOB_REWARDED_CONTINUE_ID`, `ADMOB_REWARDED_DAILY_ID`, `ADMOB_REWARDED_THEME_ID`, `ADMOB_REWARDED_DOUBLE_ID`, `ADMOB_REWARDED_STREAK_ID` | Mã riêng từng phần thưởng |
| `ADMOB_INTERSTITIAL_COMPLETE_ID` | Xen kẽ sau khi giải xong |
| `ADMOB_APP_OPEN_ID` | Quảng cáo mở app, đang tắt |
| `ADS_DEFAULT_ENABLED` | `"true"` để có quảng cáo cả khi chưa từng nhận cấu hình Firebase, mặc định `"false"` |
| `REMOVE_ADS_PRODUCT_ID` | Sản phẩm Premium mua một lần |
| `GAME_BANNER_ENABLED` | `"true"` để thử banner trên bàn chơi, mặc định tắt |

Hướng dẫn chi tiết: [ADMOB_SETUP.md](ADMOB_SETUP.md), [BILLING_SETUP.md](BILLING_SETUP.md), [FIREBASE_SETUP.md](FIREBASE_SETUP.md), [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md), [STORE_LISTING.md](STORE_LISTING.md), [METRICS.md](METRICS.md), [EXPERIMENTS.md](EXPERIMENTS.md).

## Chạy trên máy

Cần Flutter 3.41 trở lên.

```sh
flutter create --platforms=android --project-name sudoku_app --org com.example .
rm -f test/widget_test.dart
node tool/prepare_branding.mjs
flutter pub get
flutter gen-l10n
flutter analyze
flutter test
flutter run
```

Thêm AdMob App ID thử nghiệm vào `android/app/src/main/AndroidManifest.xml` trước khi mở app, nếu không SDK quảng cáo sẽ đóng app ngay khi khởi động (workflow tự làm bước này):

```xml
<meta-data
    android:name="com.google.android.gms.ads.APPLICATION_ID"
    android:value="ca-app-pub-3940256099942544~3347511713"/>
```

Bản debug luôn dùng mã quảng cáo thử nghiệm của Google, bất kể cấu hình.

## Cấu trúc

| Thư mục | Nội dung |
| --- | --- |
| `lib/app` | Khởi tạo dịch vụ, MaterialApp, chọn ngôn ngữ |
| `lib/core` | Chủ đề, ngày tháng, ghép chuỗi dịch |
| `lib/game` | Thuần Dart: luật chơi, bộ giải, sinh đề, gợi ý, bộ đề đóng gói |
| `lib/data` | Lưu trữ, migration, thống kê, thành tích |
| `lib/services` | Quảng cáo, mua hàng, phân tích, cấu hình từ xa, âm thanh |
| `lib/features` | Từng màn hình |
| `branding` | Biểu tượng nguồn SVG, icon Google Play 512, tài nguyên Android |

`AdGateway`, `StoreGateway`, `AnalyticsService`, `RemoteConfigSource` và `SoundPlayer` là các giao diện; test thay bằng bản giả trong `test/fakes.dart`.

## Độ khó

Bộ giải trong `sudoku_solver.dart` giải đề bằng kỹ thuật dễ nhất có thể ở mỗi bước. Kỹ thuật khó nhất phải dùng quyết định mức:

| Mức | Kỹ thuật khó nhất |
| --- | --- |
| Nhập môn, Dễ | Naked/Hidden Single (Nhập môn có từ 41 ô cho sẵn) |
| Trung bình | Locked Candidates |
| Khó | Naked Pair, Hidden Pair, Naked Triple |
| Chuyên gia | X-Wing |
| Bậc thầy | XY-Wing, Swordfish |

## Bản dịch

Chuỗi nằm ở `lib/l10n/app_*.arb`, tệp mẫu là `app_en.arb`. Mã `app_localizations*.dart` được sinh tự động, không sửa tay. Thêm ngôn ngữ: tạo tệp ARB đủ khóa và thêm tên vào `languageNames` trong `lib/core/l10n_ext.dart`.

## Giấy phép tài nguyên

Xem [ASSET_LICENSES.md](ASSET_LICENSES.md). Đổi biểu tượng: sửa `branding/icons/icons.json` hoặc `DOTS` trong `branding/tools/build_assets.py` rồi chạy script đó.
