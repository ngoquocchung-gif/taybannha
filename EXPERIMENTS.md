# Thử nghiệm

Bốn thử nghiệm, làm **lần lượt từng cái**, theo đúng thứ tự. Chưa đủ người thì giữ mặc định: đó cũng là một quyết định đúng.

## Khi nào được bắt đầu

Cần đủ cả bốn điều:

- [ ] App đã phát hành 100% và ổn định ít nhất 2 tuần, không có bản mới đang phát dần.
- [ ] Tỷ lệ văng app trong Android vitals dưới ngưỡng cảnh báo của Google Play.
- [ ] AdMob → Policy center không có cảnh báo; `app-ads.txt` đã được xác minh.
- [ ] Số người cài mới mỗi ngày đủ để xong một thử nghiệm trong khoảng 8 tuần (xem bảng thời gian bên dưới).

## Cần bao nhiêu người

Với chỉ số dạng tỷ lệ (giữ chân, hoàn thành ván), số người **mỗi nhóm**:

```text
n = 2 × (1,96 + 0,84)² × p × (1 − p) / d²  ≈  15,7 × p × (1 − p) / d²
```

`p` là tỷ lệ hiện tại của app, `d` là mức chênh nhỏ nhất đáng quan tâm. 1,96 ứng với độ tin cậy 95%, 0,84 ứng với 80% khả năng phát hiện được chênh lệch có thật.

Các giá trị `p` dưới đây chỉ là **ví dụ để tính**, không phải số của Sudmio. Có số thật thì thay vào.

| Chỉ số | `p` ví dụ | Muốn thấy chênh `d` | Người mỗi nhóm |
| --- | --- | --- | --- |
| D1 | 30% | 3 điểm phần trăm | 3.663 |
| D1 | 30% | 2 điểm phần trăm | 8.241 |
| D7 | 10% | 2 điểm phần trăm | 3.532 |
| D7 | 10% | 1 điểm phần trăm | 14.128 |

Với doanh thu mỗi người, `n ≈ 15,7 × (độ lệch chuẩn / trung bình)² / (mức chênh tương đối)²`. Doanh thu quảng cáo lệch mạnh giữa người chơi nhiều và ít. Nếu độ lệch chuẩn gấp 3 lần trung bình (giả định), cần 3.532 người mỗi nhóm để thấy chênh 20%, và 14.128 người để thấy chênh 10%.

**Mức tối thiểu chung: 4.000 người mới mỗi nhóm, chạy ít nhất 2 tuần trọn, rồi chờ thêm 7 ngày để người vào sau cùng có đủ D7.** Dưới mức đó thì không kết luận, kể cả khi biểu đồ trông rất đẹp.

| Người cài mới mỗi ngày | Thời gian để đủ hai nhóm 4.000 |
| --- | --- |
| 50 | 160 ngày: chưa nên thử |
| 150 | khoảng 54 ngày |
| 500 | 16 ngày |

Firebase chỉ đếm người cho phép đo lường, nên số thực tế trong thử nghiệm thấp hơn số cài đặt trên Play Console.

## Cách tạo trên Firebase

1. Mở Firebase → **Remote Config**, tab **Parameters** → **Create experiment**. Ở một số tài khoản, mục này nằm trong **A/B Testing**.
2. **Targeting:** chọn app Android `com.sudokulogic.app`, thêm điều kiện phiên bản app từ bản đang phát hành trở lên. Với thử nghiệm 2, thêm điều kiện chỉ người dùng mới.
3. **Exposure:** 100% khi ít người. Khi đã có nhiều người, bắt đầu 20%.
4. **Goals:** mục tiêu chính như bảng của từng thử nghiệm. Luôn thêm D1, D7 và tỷ lệ không văng làm chỉ số bảo vệ.
5. **Variants:** nhóm gốc giữ giá trị hiện tại, chỉ thêm **một** nhóm thử. Hai nhóm bằng nhau.
6. Bắt đầu, ghi ngày vào nhật ký ở cuối tệp. Trong lúc chạy không đổi tham số khác, không phát hành bản đổi quảng cáo hay độ khó.

App lấy cấu hình mới tối đa một lần mỗi giờ. App ép mọi giá trị vào khoảng an toàn trong `ADMOB_SETUP.md`.

## Thử nghiệm 1: tần suất xen kẽ

| | |
| --- | --- |
| Câu hỏi | Giãn quảng cáo ra có giữ được nhiều người hơn, đủ để bù phần doanh thu mất đi không? |
| Tham số | `interstitial_min_seconds` |
| Nhóm gốc | 180 |
| Nhóm thử | 300 |
| Mục tiêu chính | Tổng doanh thu mỗi người trong 7 ngày đầu |
| Bảo vệ | D1, D7, số ván mỗi người, tỷ lệ không văng |
| Chọn nhóm thử khi | Doanh thu 7 ngày không thấp hơn rõ rệt **và** D7 cao hơn. Nếu chỉ hơn ở doanh thu ngày đầu thì không tính |

Thử theo hướng **ít quảng cáo hơn** trước. Hướng dày hơn (120 giây) chỉ thử sau khi đã có kết quả này và D7 ổn định.

## Thử nghiệm 2: giới hạn 3 lỗi

| | |
| --- | --- |
| Câu hỏi | Bật sẵn giới hạn 3 lỗi cho người mới có làm họ bỏ sớm không? |
| Tham số | `mistake_limit_default_new` |
| Nhóm gốc | `true` |
| Nhóm thử | `false` |
| Mục tiêu chính | D1 |
| Bảo vệ | D7, `game_completed` / `game_started`, doanh thu 7 ngày |
| Chọn nhóm thử khi | D1 hoặc D7 cao hơn rõ rệt và doanh thu 7 ngày không thấp hơn rõ rệt |

Chỉ dùng người mới. App chốt lựa chọn này một lần: lúc nhận cấu hình hoặc lúc bắt đầu ván đầu tiên, cái nào tới trước. Ai vào ván trước khi nhận cấu hình sẽ dùng `true` dù thuộc nhóm thử, nên chênh lệch đo được nhỏ hơn thực tế. Vì vậy cần nhiều người hơn: lấy **6.000 mỗi nhóm**.

## Thử nghiệm 3: gợi ý miễn phí mỗi ván

| | |
| --- | --- |
| Câu hỏi | Cho thêm gợi ý có giữ người chơi, hay chỉ làm giảm lượt xem quảng cáo thưởng? |
| Tham số | `free_hints_per_puzzle` |
| Nhóm gốc | 1 |
| Nhóm thử | 2 |
| Mục tiêu chính | Tổng doanh thu mỗi người trong 7 ngày đầu |
| Bảo vệ | D7, tỷ lệ hoàn thành ván, `reward_offer_accepted` / `reward_offer_shown` ở vị trí gợi ý |
| Chọn nhóm thử khi | D7 cao hơn rõ rệt và doanh thu 7 ngày không thấp hơn rõ rệt |

Người mới có sẵn 3 gợi ý trong ví nên khác biệt chỉ rõ từ ván thứ tư trở đi.

## Thử nghiệm 4: quảng cáo mở app

| | |
| --- | --- |
| Câu hỏi | Quảng cáo mở app thêm được bao nhiêu tiền mà không làm người chơi bỏ đi? |
| Tham số | `app_open_enabled` |
| Nhóm gốc | `false` |
| Nhóm thử | `true` |
| Mục tiêu chính | Tổng doanh thu mỗi người trong 7 ngày đầu |
| Bảo vệ | D7, số phiên mỗi người, tỷ lệ không văng, Policy center |
| Chọn nhóm thử khi | Doanh thu cao hơn rõ rệt, D7 và số phiên không giảm rõ rệt |

Làm sau cùng vì rủi ro cao nhất. Trước đó phải tạo đơn vị App open, điền `ADMOB_APP_OPEN_ID` và phát hành bản mới. Chỉ người từ phiên thứ tư trở đi mới thấy, nên phần lớn người mới không chịu ảnh hưởng: lấy **8.000 mỗi nhóm**.

## Dừng ngay khi

Mở Firebase và AdMob xem mỗi ngày trong tuần đầu, sau đó hai lần mỗi tuần.

- **D1 hoặc D7 giảm rõ rệt:** mỗi nhóm đã có ít nhất 1.000 người, và khoảng tin cậy 95% của mức chênh nằm trọn dưới 0.
- **Văng app tăng:** tỷ lệ không văng của nhóm thử thấp hơn nhóm gốc từ 0,5 điểm phần trăm, hoặc Android vitals cảnh báo. Không cần chờ đủ mẫu.
- **AdMob cảnh báo** trong Policy center hoặc qua email, hoặc CTR của một vị trí tăng vọt bất thường. Không cần chờ đủ mẫu; đặt `ads_enabled` là `false` nếu cảnh báo liên quan tới cách đặt quảng cáo.

Cách dừng: Firebase → mở thử nghiệm → **Stop experiment**. Mọi người trở về giá trị gốc ở lần app lấy cấu hình tiếp theo.

Xem số giữa chừng là để dừng khi có hại, **không** phải để tuyên bố thắng sớm. Xem nhiều lần rồi dừng đúng lúc đang đẹp là cách phổ biến nhất để kết luận sai.

## Đọc kết quả

- Không thấy khác biệt nghĩa là giữ giá trị hiện tại, không phải chạy tiếp cho tới khi thấy.
- Chọn nhóm thử thì tăng dần 25% → 50% → 100%, mỗi bước vài ngày, rồi mới bắt đầu thử nghiệm sau.
- Doanh thu trong Firebase và AdMob không khớp hoàn toàn. So hai nhóm trong **cùng một nguồn**.
- Tránh bắt đầu quanh dịp lễ lớn: giá quảng cáo và thói quen chơi đều khác thường.

## Nhật ký

| Bắt đầu | Kết thúc | Thử nghiệm | Người mỗi nhóm | Kết quả | Quyết định |
| --- | --- | --- | --- | --- | --- |
| | | | | | |
