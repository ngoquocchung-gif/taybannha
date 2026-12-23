# PROJECT_RULES.md — Quy tắc làm việc với Vozneli

Tài liệu này là hướng dẫn dành cho Claude Code. Đây không phải mã chạy của ứng dụng và không ảnh hưởng trực tiếp đến APK.

## 1. Tài liệu kiến trúc bắt buộc

Trước khi sửa chữa hoặc nâng cấp dự án, đọc theo thứ tự:

1. `context/AI_CONTEXT_CORE.md` — kiến trúc lõi, các hợp đồng tích hợp và nguyên tắc kỹ thuật.
2. `context/APP_CODE_MAP.md` — bản đồ module, đường dẫn file, luồng xử lý và hướng dẫn chọn file theo chức năng.

Nếu một trong hai tài liệu chưa tồn tại, không được giả vờ đã đọc. Hãy kiểm tra source code thực tế và báo rõ tài liệu nào đang thiếu.

## 2. Chọn file cần đọc — không đọc toàn bộ dự án theo mặc định

Khi nhận yêu cầu:

1. Phân rã yêu cầu thành chức năng, màn hình, luồng dữ liệu và kết quả mong muốn.
2. Tra `context/APP_CODE_MAP.md` để xác định nhóm file khởi đầu.
3. Nếu đang làm việc trực tiếp trong workspace, tự mở các file đó; không yêu cầu người dùng upload lại file đã có trong workspace.
4. Nếu không có quyền truy cập workspace hoặc file không hiện diện, yêu cầu người dùng cung cấp **danh sách đường dẫn cụ thể**, không yêu cầu upload toàn bộ dự án.
5. Đọc tiếp dependency, caller/callee, API, schema, cấu hình build hoặc test chỉ khi cần để xác minh luồng liên quan.
6. Chỉ mở rộng phạm vi khi có bằng chứng kỹ thuật cho thấy file bổ sung có liên quan.

Không được sửa code chỉ dựa vào tên file, bản đồ hoặc mô tả cũ mà chưa kiểm tra nội dung source thực tế.

## 3. Bảo vệ hợp đồng kiến trúc

Trước khi thay đổi, xác định tác động đến các thành phần có thể được nhiều module sử dụng, bao gồm nhưng không giới hạn:

- Giao tiếp giữa giao diện chính, Web Worker, Pyodide và Python runtime.
- API/bridge mà WebApp dùng để gọi chức năng của ứng dụng.
- Route, payload, kiểu dữ liệu, thông báo lỗi và cách xử lý bất đồng bộ.
- SQLite, schema, migration, dữ liệu người dùng hiện có và backup/restore.
- DOM ID, selector, event, global object và các điểm tích hợp giữa HTML/JavaScript.
- Cơ chế build, đóng gói, file được sinh tự động và file override.
- Tương thích Android, Capacitor, plugin, quyền và cấu hình phát hành.

Đây là các hợp đồng cần bảo toàn tính tương thích, **không phải file hoặc thành phần bất biến tuyệt đối**. Chỉ thay đổi khi yêu cầu cần thiết, đã truy vết tác động và có kế hoạch kiểm thử/migration phù hợp.

## 4. Kiểm tra file nguồn và file override

Trước khi sửa một tính năng WebApp hoặc tài nguyên được đóng gói:

- Xác định file nguồn thực sự được build sử dụng.
- Kiểm tra `tools/build.py` và các quy tắc copy/override liên quan.
- Kiểm tra có bản override cùng đường dẫn hoặc cùng chức năng trong `src/` hay không. (Từ 05/12/2026 dự án không còn lớp `src/webapp_overrides/`; nếu thêm lại cơ chế override, phải ghi vào `context/APP_CODE_MAP.md` Mục 8.3.)
- Không mặc định rằng sửa file gốc sẽ làm thay đổi nội dung cuối cùng trong APK.
- Không chỉnh sửa file build-generated hoặc vendor trừ khi yêu cầu thực sự liên quan và đã xác định quy trình tái tạo chúng.

## 5. Quy tắc sửa code

- Sửa nhỏ nhất có thể để đáp ứng yêu cầu.
- Không tự ý refactor diện rộng hoặc đổi tên API/file ngoài phạm vi.
- Không xóa logic cũ, dữ liệu, migration hoặc tương thích ngược nếu chưa đánh giá tác động.
- Không thêm dependency, dịch vụ trả phí, quyền Android hoặc cấu hình bí mật nếu chưa có lý do rõ ràng.
- Không ghi API key, token, mật khẩu hoặc dữ liệu bí mật vào source, log hay tài liệu.
- Nếu phát hiện lỗi có liên quan nhưng nằm ngoài phạm vi, báo riêng; không tự tiện sửa.
- Không viết comment/chú thích trong code (Python, JS, CSS, HTML, XML, Gradle, YAML, cấu hình); không để hàm, biến, import, file không còn được dùng. Hàm đăng ký động bằng `@router.message/@router.callback_query` không phải code chết.
- Test cắt mã theo chuỗi mốc phải dùng mốc là code, không dùng chuỗi trong comment.

## 6. Cập nhật bản đồ sau thay đổi

### Bắt buộc cập nhật `context/APP_CODE_MAP.md` khi:

- Thêm, xóa, đổi tên hoặc di chuyển file/thư mục.
- Thêm module, màn hình, chức năng hoặc luồng xử lý mới.
- Thay đổi trách nhiệm module hoặc quan hệ phụ thuộc.
- Thay đổi API/route/bridge, điểm khởi chạy, cơ chế override hoặc quy trình build.
- Thay đổi file nguồn thực tế được một chức năng sử dụng.
- Cách chọn file cần đọc cho một loại yêu cầu đã thay đổi.

### Cập nhật `context/AI_CONTEXT_CORE.md` khi:

- Kiến trúc tổng thể hoặc ranh giới thành phần thay đổi.
- Hợp đồng tích hợp, giao tiếp, runtime hoặc lưu trữ thay đổi.
- Schema/database, migration, backup/restore thay đổi theo cách ảnh hưởng kiến trúc.
- Quy trình build/triển khai hoặc nguyên tắc kỹ thuật nền tảng thay đổi.

Không cần cập nhật hai tài liệu chỉ vì sửa một lỗi nội bộ trong hàm mà không làm thay đổi cấu trúc, hợp đồng hay trách nhiệm module.

Khi cập nhật:

1. Chỉ sửa phần bị ảnh hưởng; giữ nguyên nội dung còn đúng.
2. Không bịa quan hệ phụ thuộc. Nội dung chưa kiểm chứng phải ghi `CHƯA XÁC MINH`.
3. Kiểm tra đường dẫn mới tồn tại và đường dẫn cũ đã được đánh dấu/xóa đúng.
4. Cập nhật cả các mục bản đồ chức năng và nhóm file cần đọc nếu chúng bị ảnh hưởng.
5. Không ghi trạng thái cập nhật thành công nếu chưa thực sự lưu file.

### Tài liệu lịch sử

Không tạo file nhật ký/báo cáo/danh sách thay đổi theo từng đợt ở thư mục gốc hoặc `docs/`. Tóm tắt thay đổi còn giá trị bảo trì ghi vào `docs/CHANGELOG.md`; hợp đồng và cấu trúc ghi vào `context/`; nội dung đã xử lý xong thì xóa, không lưu lại.

## 7. Kiểm thử và xác minh

Sau khi sửa:

- Chạy test phù hợp với phạm vi thay đổi.
- Nếu thay đổi Python/JavaScript, chạy kiểm tra cú pháp hoặc test tương ứng.
- Nếu thay đổi build/Android, kiểm tra build hoặc nêu rõ vì sao chưa thể build.
- Nếu thay đổi database, kiểm tra migration và khả năng giữ dữ liệu cũ; không thử nghiệm phá hủy trên dữ liệu người dùng.
- Không tuyên bố đã kiểm thử nếu chưa chạy.

## 8. Báo cáo cuối mỗi yêu cầu

Báo cáo ngắn gọn nhưng phải có:

1. File đã đọc.
2. File đã tạo/sửa/xóa/di chuyển.
3. Tóm tắt thay đổi và luồng chức năng bị ảnh hưởng.
4. Test đã chạy và kết quả thực tế.
5. `context/APP_CODE_MAP.md` có cập nhật không, lý do.
6. `context/AI_CONTEXT_CORE.md` có cập nhật không, lý do.
7. Rủi ro, giới hạn hoặc nội dung chưa xác minh.

## 9. Ưu tiên khi tài liệu và source code không khớp

Source code hiện tại là bằng chứng thực tế về trạng thái triển khai. Nếu bản đồ hoặc tài liệu lõi không khớp với source:

1. Không làm theo đường dẫn/quan hệ đã lỗi thời.
2. Kiểm tra luồng thực tế trong source và cấu hình build.
3. Nêu rõ điểm không khớp.
4. Cập nhật tài liệu liên quan sau khi xác minh.

## 10. Mục tiêu vận hành

Tiết kiệm context nhưng không bỏ qua dependency cần thiết; yêu cầu đúng file khi thiếu quyền truy cập; sửa đúng phạm vi; bảo vệ tương thích và dữ liệu; duy trì hai bản đồ luôn phản ánh kiến trúc thực tế.

## 11. Đóng gói ZIP sau mỗi lần thay đổi source code

Sau khi hoàn thành một yêu cầu có sửa, thêm, xóa hoặc di chuyển source code:

1. Cập nhật `context/APP_CODE_MAP.md` và `context/AI_CONTEXT_CORE.md` theo quy định ở trên trước khi đóng gói.
2. Tạo một file ZIP chứa toàn bộ source project ở trạng thái mới nhất, bao gồm các file code đã sửa và toàn bộ thư mục `context/`.
3. Giữ nguyên cấu trúc thư mục gốc để người dùng có thể giải nén và đưa lên GitHub.
4. Không chỉ đóng gói riêng các file đã sửa.
5. Loại trừ `.git/`, cache, file tạm, môi trường ảo, thư mục build có thể tái tạo và thông tin bí mật/credential; không loại trừ source hoặc asset cần thiết để build app. Nếu chưa chắc một thư mục có cần thiết hay không, giữ lại và ghi rõ.
6. Kiểm tra ZIP sau khi tạo: mở được, có đủ `CLAUDE.md`, `context/`, source liên quan và giữ đúng cấu trúc thư mục.
7. Đặt tên ZIP có tên dự án và dấu thời gian/phiên bản; báo đường dẫn file ZIP và tóm tắt file đã thay đổi.
8. Nếu chỉ sửa tài liệu hướng dẫn mà không thay đổi source code, vẫn xuất ZIP đầy đủ khi người dùng yêu cầu gói dự án hoặc khi nhiệm vụ đang yêu cầu tạo bản phát hành để đưa lên GitHub.

Không được tuyên bố đã tạo ZIP nếu chưa thực sự tạo và kiểm tra file. Nếu không thể tạo ZIP trong môi trường hiện tại, phải báo rõ và cung cấp danh sách file thay đổi.
