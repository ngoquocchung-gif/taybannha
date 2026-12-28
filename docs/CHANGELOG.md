# Nhật ký thay đổi

## 23/12/2026 · Bản thử nội bộ đầu tiên của Vozneli (S01–S09)

Tách từ mã nguồn Engmio. Lịch sử của app gốc không mang sang.

- **Danh tính:** ID `vn.vozneli.spanish`, bản debug thêm `.dev`; biểu tượng và màu riêng; bỏ AdMob, Firebase, RevenueCat; một workflow chạy tay chỉ tạo APK debug và đưa lên Releases dạng pre-release.
- **Dữ liệu:** tiền tố, cơ sở dữ liệu, thư mục lưu bền và tệp `.vozbackup` riêng; kiểm tra gói trước khi ghi, lỗi thì trả lại trạng thái cũ.
- **Ngôn ngữ:** tách giao diện, giải thích, tiếng mẹ đẻ và vùng; đích học cố định là tiếng Tây Ban Nha.
- **Giao diện:** màn đầu ba bước, Hôm nay ưu tiên Ôn lỗi, thử thách nói, Luyện nhanh; bỏ luyện thi; tính năng chưa chuyển đổi bị tắt và không đóng vào app.
- **Học:** sáu chủ điểm ngữ pháp A1, hai cặp tương phản, ba bài ngoại tuyến có đóng vai rẽ nhánh, bộ chấm chung JS và Python, mã lỗi tiếng Tây Ban Nha, lịch ôn lỗi 1, 3, 7 ngày.

## 23/12/2026 · Tạo bài bằng AI (S10)

- Trang Tạo bài mới: chủ đề hoặc gợi ý, trình độ, một lượt AI mỗi lần bấm, hủy được, tiếp tục được. Bài lưu trên máy, học lại không cần mạng hay key.
- Bài AI dùng cùng khuôn với bài có sẵn và được kiểm tra ngôn ngữ, vùng, trình độ, nhân vật, câu hỏi trước khi lưu.
- Viết lại lời giải thích sang ngôn ngữ khác, giữ nguyên hội thoại và tiến độ.
- Bỏ Xưởng tạo bài, trang Bài học AI cũ và bộ sinh bài tiếng Anh. Cập nhật chính sách quyền riêng tư, điều khoản, hướng dẫn.

## 23/12/2026 · Giọng đọc, bốn kỹ năng, giáo viên, phiên dịch (S11–S15)

- **Giọng đọc của bài (S11, S12):** tạo giọng cho bài AI theo từng nhân vật và vùng, một lần rồi lưu trên máy; phát theo câu, chữ sáng theo giọng, dừng khi rời trang.
- **Bốn kỹ năng (S13):** trang Nghe, nói, đọc ngoại tuyến; luyện nói, nghe, viết, trắc nghiệm với AI bằng tiếng Tây Ban Nha. Seseo và yeísmo được chấp nhận. Giọng đọc và nhận dạng đi theo vùng, thiếu giọng thì báo.
- **Giáo viên (S14):** trang gọi mới thay phòng giáo viên và trang Hội thoại cũ; sửa một lỗi mỗi lượt; 4 phút mỗi cuộc, không giới hạn số cuộc; nối lại không mất thời gian; hỏi trước khi lưu, không lưu thì giáo viên không có công cụ ghi nhớ.
- **Phiên dịch (S15):** trang mới, mặc định ngôn ngữ người học và tiếng Tây Ban Nha; đổi chiều giữa cuộc gọi; tắt là đóng hẳn micro; nghe lại đúng âm thanh đã dịch; đối chiếu giờ và con số; lịch sử tắt sẵn, xóa được.
- **Sửa lỗi:** nút micro không chạy sau khi bấm Nói lại; các ô ở Học tập trống chữ khi mở app lần hai; cặp ngôn ngữ gần nhau (Bồ Đào Nha, Tây Ban Nha) bị bỏ nhầm câu dịch.
- **Bỏ:** `vip.html`, `voice.html`, `translator.html`, `teacher_room.*`, `teacher_topics.js`, `teacher_content.js`, `teacher_grammar.js`, `live_translator.js`, bài học viết với giáo viên và kho bài chia sẻ cũ.

## 23/12/2026 · Từ vựng, cộng đồng, PRO, nghề nghiệp (S16–S20)

- **Từ vựng (S16, S17):** 200 từ theo ngày thay kho 6.000 từ tiếng Anh; học, ôn theo lịch, bản đồ, luyện nghe và viết; audio theo ngày, vùng, giọng, chỉ tạo khi bấm.
- **Cộng đồng (S18):** chia sẻ bài học và audio từ vựng, mặc định riêng tư, rút lại được; một bản gốc tiếng Tây Ban Nha, lời giảng tách theo ngôn ngữ. Bỏ chia sẻ bài nghe, nói, viết, trắc nghiệm. Ẩn khi chưa có máy chủ.
- **Free và PRO (S19):** không giới hạn số cuộc gọi, tối đa 4 phút mỗi cuộc, xem video trước mỗi cuộc; bỏ bộ đếm và máy chủ đếm lượt. Bản nội bộ dùng video giả lập và có công tắc Dùng thử PRO.
- **Nghề nghiệp (S20):** chín tình huống khách sạn, nhà hàng, chăm sóc khách hàng; luyện usted, đóng vai, xử lý sự cố có chấm bốn phần, ôn câu sai, lịch sử đọc được khi hết PRO. Bỏ khóa học tiếng Anh chuyên ngành cũ.
- **Sửa lỗi:** gọi giáo viên trong vài giây đầu sau khi mở app thì không được mời xem video; app chặn địa chỉ thư viện workers.dev; tạo audio từ vựng trả lỗi máy chủ.

## 23/12/2026 · Ngôn ngữ, lộ trình A1–C2, thêm từ vựng (S21–S23)

- **Ngôn ngữ (S21):** mở thêm tiếng Tây Ban Nha, Pháp, Bồ Đào Nha (Brazil) cho giao diện, lời giải thích và nội dung học, cùng tiếng Việt và Anh. 35 ngôn ngữ còn lại chưa mở vì chưa dịch đủ.
- **Lộ trình (S22):** trang mới cho A1 đến C2, mỗi trình độ sáu mục tiêu, mười hai tình huống, một bài đọc hoặc nghe, một nhiệm vụ mới có đáp án mẫu và ví dụ chưa đạt; bài tìm trình độ; ôn lỗi.
- **Từ vựng (S23):** thêm chủ đề Du lịch và đi lại (200 mục A2), tổng 400 mục trong 20 ngày. Danh sách ngày và sơ đồ chia theo chủ đề. Có công cụ kiểm tra từng lô; mục đã phát hành không đổi ID hay ngày. Kế hoạch 6.000 mục chưa xong.
- **Sửa lỗi:** câu đúng như "no me gusta trabajar los sábados" bị báo sai số; mã gói audio từ vựng chỉ nhận tới ngày 99; chính tả số nhiều "países".

## 23/12/2026 · Rà soát, kiểm thử, chuẩn bị phát hành (S24–S27)

- **Sửa lỗi mất dữ liệu (S24):** bản sao lưu báo thành công dù thiếu kho bài; câu hỏi trước khi khôi phục nói "gộp thêm" trong khi dữ liệu bị thay; bản tự lưu cũ bị ghi đè khi khôi phục sau cài lại không đọc được, nay hỏi Thử lại, Để sau, Bỏ bản cũ.
- **Sửa lỗi phát sai:** chạm hai bài liền nhau thì giọng bài trước gắn vào bài sau; chạm hai câu liền nhau thì đọc chồng; kết quả chấm bài nghe về muộn ghi vào bài đang mở.
- **Sửa lỗi khác:** đang ôn cho công việc mà rời app rồi quay lại thì mất câu đang gõ; lời nhắc AI vẽ tranh và giải thích kế hoạch còn nói dạy tiếng Anh; gọi giáo viên lúc mất mạng lại báo AI quá tải; nút Xem video lấy key không làm gì (đã bỏ); báo cáo AI nói "đã ghi nhận" dù chưa có nơi nhận.
- **Kiểm thử (S25):** `e2e_audit.py`, `e2e_device.py`, `measure.py`, `check_apk.py`. Workflow kiểm APK trước khi đưa lên Releases.
- **Phát hành (S26):** `docs/RELEASE.md`, `store/`, `release_check.py`; bản công khai dừng build khi thiếu cấu hình, tự ẩn lộ trình chưa duyệt. Chính sách nói rõ lịch sử phiên dịch có trong bản sao lưu Google, nội dung gửi khi tạo audio từ vựng và giải thích kế hoạch. Bỏ hai ảnh động giáo viên không dùng (1,7 MB).

## 23/12/2026 · Từ vựng nấu ăn và nhà hàng (S23)

- Thêm chủ đề Nấu ăn và nhà hàng: 200 mục A2, năm ngôn ngữ, ghi khác biệt Mexico và Tây Ban Nha. Tổng 600 mục trong 30 ngày; ID và ngày của 400 mục cũ giữ nguyên.
- `gen_vocab.py`: số nhiều của từ tận cùng -ú (`menús`) và động từ -ír (`freír`).

## 23/12/2026 · Từ vựng nhà cửa và việc nhà (S23)

- Thêm chủ đề Nhà cửa và việc nhà: 200 mục A2, năm ngôn ngữ, có động từ phản thân của sinh hoạt hằng ngày. Tổng 800 mục trong 40 ngày; ID và ngày của 600 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng sức khỏe và cơ thể (S23)

- Thêm chủ đề Sức khỏe và cơ thể: 200 mục A2, năm ngôn ngữ. Tổng 1000 mục trong 50 ngày; ID và ngày của 800 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng công việc và văn phòng (S23)

- Thêm chủ đề Công việc và văn phòng: 200 mục A2, năm ngôn ngữ. Tổng 1200 mục trong 60 ngày; ID và ngày của 1000 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng trường học và học tập (S23)

- Thêm chủ đề Trường học và học tập: 200 mục A2, năm ngôn ngữ. Tổng 1400 mục trong 70 ngày; ID và ngày của 1200 mục cũ giữ nguyên.
- `gen_vocab.py` tự thêm dấu cho số nhiều kiểu `examen` → `exámenes`.

## 24/12/2026 · Từ vựng mua sắm và quần áo (S23)

- Thêm chủ đề Mua sắm và quần áo: 200 mục A2, năm ngôn ngữ. Tổng 1600 mục trong 80 ngày; ID và ngày của 1400 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng thời gian rảnh (S23)

- Thêm chủ đề Thời gian rảnh: 200 mục A2, năm ngôn ngữ. Tổng 1800 mục trong 90 ngày; ID và ngày của 1600 mục cũ giữ nguyên.

## 24/12/2026 · Tách dữ liệu từ vựng theo chủ đề

- `vocab.json` chỉ còn mục lục; nội dung ở `vocab/<chủ đề>.json`. Trang Từ vựng nạp từng chủ đề khi cần, app khởi động chỉ đọc mục lục.
- Nội dung, ID, ngày học và mã gói âm thanh không đổi, tiến độ và giọng đã tạo giữ nguyên.
- Mô phỏng 6.000 mục, CPU chậm 6 lần: nạp và dựng danh sách từ khoảng 1.000 ms còn khoảng 45 ms.

## 24/12/2026 · Từ vựng công nghệ và internet (S23)

- Thêm chủ đề Công nghệ và internet: 200 mục B1, năm ngôn ngữ. Tổng 2000 mục trong 100 ngày; ID và ngày của 1800 mục cũ giữ nguyên.
- `gen_vocab.py`: số nhiều từ mượn (`robots`, `blogs`), giống cái của tính từ đuôi -dor, `st=-` để bỏ trọng âm của từ đọc theo tiếng Anh, chặn tính từ khác nhau giữa hai vùng.
- Sửa ba mục cũ: `pícnic` viết có dấu; `acogedor`, `trabajador` có thêm dạng giống cái.

## 24/12/2026 · Từ vựng cảm xúc và tính cách (S23)

- Thêm chủ đề Cảm xúc và tính cách: 200 mục B1, năm ngôn ngữ. Tổng 2200 mục trong 110 ngày; ID và ngày của 2000 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng quan hệ và gia đình (S23)

- Thêm chủ đề Quan hệ và gia đình: 200 mục B1, năm ngôn ngữ. Tổng 2400 mục trong 120 ngày; ID và ngày của 2200 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng tiền bạc và ngân hàng (S23)

- Thêm chủ đề Tiền bạc và ngân hàng: 200 mục B1, năm ngôn ngữ. Tổng 2600 mục trong 130 ngày; ID và ngày của 2400 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng thuê nhà và thủ tục (S23)

- Thêm chủ đề Thuê nhà và thủ tục: 200 mục B1, năm ngôn ngữ. Tổng 2800 mục trong 140 ngày; ID và ngày của 2600 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng thể thao (S23)

- Thêm chủ đề Thể thao: 200 mục B1, năm ngôn ngữ. Tổng 3000 mục trong 150 ngày; ID và ngày của 2800 mục cũ giữ nguyên.
- `tools/gen_vocab.py`: số nhiều của từ như campeón, león bỏ đúng dấu nhấn. Không mục cũ nào đổi.

## 24/12/2026 · Từ vựng thiên nhiên và động vật (S23)

- Thêm chủ đề Thiên nhiên và động vật: 200 mục B1, năm ngôn ngữ. Tổng 3200 mục trong 160 ngày; ID và ngày của 3000 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng môi trường (S23)

- Thêm chủ đề Môi trường: 200 mục B1, năm ngôn ngữ. Tổng 3400 mục trong 170 ngày; ID và ngày của 3200 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng tin tức và truyền thông (S23)

- Thêm chủ đề Tin tức và truyền thông: 200 mục B1, năm ngôn ngữ. Tổng 3600 mục trong 180 ngày; ID và ngày của 3400 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng xin việc và phỏng vấn (S23)

- Thêm chủ đề Xin việc và phỏng vấn: 200 mục B1, năm ngôn ngữ. Tổng 3800 mục trong 190 ngày; ID và ngày của 3600 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng văn hóa và lễ hội (S23)

- Thêm chủ đề Văn hóa và lễ hội: 200 mục B1, năm ngôn ngữ. Tổng 4000 mục trong 200 ngày; ID và ngày của 3800 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng nêu ý kiến và tranh luận (S23)

- Thêm chủ đề Nêu ý kiến và tranh luận: 200 mục B2, năm ngôn ngữ. Tổng 4200 mục trong 210 ngày; ID và ngày của 4000 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng kinh doanh (S23)

- Thêm chủ đề Kinh doanh: 200 mục B2, năm ngôn ngữ. Tổng 4400 mục trong 220 ngày; ID và ngày của 4200 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng khoa học (S23)

- Thêm chủ đề Khoa học: 200 mục B2, năm ngôn ngữ. Tổng 4600 mục trong 230 ngày; ID và ngày của 4400 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng xã hội (S23)

- Thêm chủ đề Xã hội: 200 mục B2, năm ngôn ngữ. Tổng 4800 mục trong 240 ngày; ID và ngày của 4600 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng nghệ thuật và văn học (S23)

- Thêm chủ đề Nghệ thuật và văn học: 200 mục B2, năm ngôn ngữ. Tổng 5000 mục trong 250 ngày; ID và ngày của 4800 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng pháp luật và chính trị (S23)

- Thêm chủ đề Pháp luật và chính trị: 200 mục B2, năm ngôn ngữ. Tổng 5200 mục trong 260 ngày; ID và ngày của 5000 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng học thuật (S23)

- Thêm chủ đề Học thuật: 200 mục C1, năm ngôn ngữ. Tổng 5400 mục trong 270 ngày; ID và ngày của 5200 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng thành ngữ thường gặp (S23)

- Thêm chủ đề Thành ngữ thường gặp: 200 mục C1, năm ngôn ngữ. Tổng 5600 mục trong 280 ngày; ID và ngày của 5400 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng sắc thái và giọng điệu (S23)

- Thêm chủ đề Sắc thái và giọng điệu: 200 mục C1, năm ngôn ngữ. Tổng 5800 mục trong 290 ngày; ID và ngày của 5600 mục cũ giữ nguyên.

## 24/12/2026 · Từ vựng diễn đạt chính xác (S23)

- Thêm chủ đề Diễn đạt chính xác: 200 mục C2, năm ngôn ngữ. Tổng 6000 mục trong 300 ngày; ID và ngày của 5800 mục cũ giữ nguyên.

## 24/12/2026 · Trang giấy phép mã nguồn mở

- Cá nhân → Dữ liệu có mục Giấy phép mã nguồn mở: tên, phiên bản, nơi lấy mã nguồn và toàn văn giấy phép. Thêm thư viện mà chưa khai trong `tools/licenses/components.json` thì build dừng.
- Rà toàn bộ nội dung bằng từ điển và quy tắc giống, số, dấu câu: sửa ba câu tiếng Tây Ban Nha; 11 cụm từ có ghi chú chủ yếu dùng ở Tây Ban Nha.

## 24/12/2026 · Lộ trình ở bản công khai

- Lộ trình A1–C2 hiện ở bản công khai, có lời báo nội dung soạn với trợ giúp của AI và chưa có giáo viên duyệt. Sáu nút trình độ nằm một hàng, bỏ nhãn "Chưa học", sửa khoảng cách thẻ ở Học tập.

## 24/12/2026 · Chuẩn bị 12 ngôn ngữ mới

- Dịch đủ giao diện, trợ giảng và nội dung bài học sang Đức, Ý, Nhật, Hàn, Trung giản thể, Trung phồn thể, Indonesia, Thái, Thổ Nhĩ Kỳ, Nga, Ả Rập, Hindi; bỏ chuỗi còn sót của app dạy tiếng Anh. Từ vựng mới dịch chủ đề Đời sống hằng ngày (200 trên 6.000 mục), nên cả 12 ngôn ngữ vẫn chưa mở.
- Bản dịch từ vựng nằm ở tệp riêng cho từng ngôn ngữ và chỉ nạp khi dùng. Tạo câu hỏi từ vựng nhanh hơn.

## 25/12/2026 · Mở 12 ngôn ngữ mới

- Dịch đủ 6.000 mục từ vựng (nghĩa, câu ví dụ, ghi chú) sang Đức, Ý, Nhật, Hàn, Trung giản thể, Trung phồn thể, Indonesia, Thái, Thổ Nhĩ Kỳ, Nga, Ả Rập, Hindi. Giao diện và lời giải thích nay mở 17 ngôn ngữ; tiếng Ả Rập hiển thị từ phải sang trái.
- Chính sách quyền riêng tư bản Ả Rập ghi rõ 20 từ của ngày đã chọn.

## 25/12/2026 · Máy chủ thư viện cộng đồng

- Đưa máy chủ thư viện lên tài khoản Cloudflare riêng của Vozneli (Worker, D1, R2). Bản APK build từ GitHub hiện mục Cộng đồng.

## 28/12/2026 · Không hiện mã lỗi cho người học

- Gọi giáo viên không được: chỉ còn câu dễ hiểu (mất mạng, AI quá tải, key, hết lượt), không còn mã lỗi, tên model hay nội dung lỗi của máy chủ. Lỗi bất ngờ ở các trang con cũng dùng câu chung; chi tiết chỉ ghi vào nhật ký kỹ thuật.
- Thư viện cộng đồng: gửi ảnh hoặc giọng đọc mà mất mạng thì app nhớ lại và tự gửi tiếp; máy chủ dọn lượt gửi dở của chính máy đó sau 1 phút, của máy khác khi hết hạn 15 phút.
- Người gửi chia sẻ lại được bài đã ngừng chia sẻ; bài bị quản trị ẩn hay xóa thì không.
- Từ vựng: học lại thẻ khi chưa đến hạn không còn đẩy lịch ôn đi xa.

## 28/12/2026 · Lấy API key một chạm và hướng dẫn có hình

- Tab Gia sư AI có hộp báo thiếu key. Mọi nơi báo thiếu key có nút "Lấy API key miễn phí": mở trang Google, người dùng sao chép key rồi quay lại là app tự nhận, kiểm tra và lưu; app bị đóng giữa chừng vẫn làm tiếp. Máy không cho đọc bộ nhớ tạm thì hiện ô dán tay.
- Mục Hướng dẫn "Lấy API key" có năm bước, hình minh họa, trạng thái key và hai câu hỏi thường gặp, đủ 17 ngôn ngữ. Bỏ lời khuyên thêm key từ Gmail khác.
- Người học thấy "chìa khóa mở lớp học với giáo viên AI" thay cho "API key"; hướng dẫn nói rõ Google gọi nó là API key. Chính sách và điều khoản giữ tên API key.

## Chưa xác minh

- Tự nhận key qua plugin `KeyClipboard` trên máy Android thật.

- Bản dịch Pháp, Bồ Đào Nha, Tây Ban Nha và 12 ngôn ngữ mới chưa có người bản ngữ đọc lại. Lộ trình A1–C2 và 6000 mục từ vựng chưa có giáo viên duyệt.

- Cài và mở APK, cài cạnh Engmio. GitHub đã build, kiểm APK và đưa bản debug 0.1.15 (21 MB) lên Releases ngày 23/12/2026; chưa có kết quả thử trên máy thật.
- Tên Vozneli chưa tra cứu xong nhãn hiệu; quyền dùng ảnh Lily, Leo chưa được chủ dự án xác nhận.
- Máy Android thật: giọng đọc, nhận dạng tiếng nói, quyền micro, TalkBack, xoay máy, thông báo.
- Khôi phục API key sau khi gỡ và cài lại, có và không có Google Play Services.
- Gọi Gemini thật cho giọng đọc, luyện nói, giáo viên và phiên dịch: độ trễ, chất lượng giọng, giọng vùng, tỉ lệ dịch đúng. Mới thử với máy chủ giả.
- Tiếng vọng khi dùng loa ngoài, tai nghe Bluetooth, cuộc gọi điện thoại chen ngang trên máy thật.
- Bài do Gemini thật viết: tỉ lệ đạt kiểm tra, thời gian chờ, chất lượng. Mới thử với câu trả lời giả lập.
- Nội dung tiếng Tây Ban Nha chưa được người bản ngữ duyệt.
- Video thưởng thật, mua PRO thật, khôi phục gói: chưa có tài khoản AdMob và RevenueCat riêng của Vozneli. Mới thử với bản giả lập.
- Chia sẻ và tải bài qua máy chủ thư viện cộng đồng thật từ app trên điện thoại.
- Audio 10 từ mỗi lượt với Gemini thật: tỉ lệ tách đúng từng từ.
