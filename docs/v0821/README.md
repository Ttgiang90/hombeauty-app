# V0.8.2.1 · Core Workspace

Bản review `0.8.2.1-dev` dựa trên [PR #42](https://github.com/Ttgiang90/hombeauty-app/pull/42) tại `50e716486084a249e10a0487a5f1b07a805226c9`. Chủ sản phẩm đã nghiệm thu V0.8.1.2 trên iPhone **3/3**, chính thức hoàn thành V0.8.1. V0.8.2.1 chờ review và nghiệm thu trên thiết bị.

## Đối chiếu trước và sau

Ảnh chụp bằng Chromium ở 390 × 844 CSS px, safe area trên 47 px và dưới 34 px. Cùng dữ liệu TEST giả lập ngày 18/11/2026. Tháng 11 bắt đầu vào Chủ nhật và kết thúc vào thứ Hai của tuần thứ sáu. Ô ngày 14 hiển thị 1,26M. Bộ chọn dịch vụ vẫn ghi đủ 1.256.789 ₫. Ngày trong ô nhập dùng định dạng gốc của trình duyệt.

| Trước · V0.8.1.2 | Sau · V0.8.2.1 |
| --- | --- |
| ![Thu chi trước](before-ledger.png) | ![Thu chi sau](after-ledger.png) |
| ![Ghi thu trước](before-income.png) | ![Ghi thu sau](after-income.png) |
| ![Ghi chi trước](before-expense.png) | ![Ghi chi sau](after-expense.png) |

| Màn hình thấp | Chế độ tối | Nhận diện |
| --- | --- | --- |
| ![Thu chi 320 × 568](after-compact.png) | ![Thu chi tối](after-dark.png) | ![Xem trước tên và kiểu chữ](after-identity.png) |

Tablet từ 760 px đặt lịch bên trái, giao dịch ngày bên phải. Biểu mẫu chia hai cột.

![Thu chi trên tablet ngang](after-tablet.png)

## Lịch sáu hàng tuần

[Kiểm thử tự động](../../tests/workspace.cjs) đặt hôm nay theo múi giờ Việt Nam, ghi cả thu và chi trong mỗi hàng tuần, có hoàn tiền, giao dịch tương lai và KPI. Đo ở vị trí cuộn 0. Khoảng dư là mép trên thanh ghi nhanh trừ mép dưới khối lịch, làm tròn đến 0,1 CSS px. Cả chế độ sáng và tối cho cùng kết quả.

| Viewport | Safe area trên / dưới | Khoảng dư |
| --- | --- | ---: |
| 320 × 568 | 20 / 0 | 8,9 px |
| 375 × 667 | 20 / 0 | 17,8 px |
| 375 × 812 | 44 / 34 | 29,8 px |
| 390 × 844 | 47 / 34 | 47,2 px |
| 430 × 932 | 59 / 34 | 81,9 px |
| 768 × 1024 | 24 / 20 | 157,5 px |
| 1024 × 768 | 24 / 20 | 14,4 px |

Cả bảy viewport hiển thị đủ lịch trong điều kiện trên. Vùng chạm ngày và các nút chính từ 44 × 44 px. Với điện thoại cao tối đa 610 px, giao diện dùng nhãn “Ròng hôm nay”, đặt bộ chuyển tháng cùng hàng và ẩn KPI. Số tiền rất lớn có thể xuống dòng. Khi có nhiều cảnh báo hoặc vùng hiển thị bị thu hẹp, có thể cần cuộn để xem hết lịch. Kiểm tra riêng số tiền 9.007.199.254.740.991 ₫ ở 320 px xác nhận chi tiết đủ số và trang không tràn ngang.

## Đường đi và dữ liệu

- Tab mặc định là Thu chi. Ghi thu và Ghi chi lấy ngày chọn. Lịch hẹn → Đặt lịch dùng ngày của lịch tuần. Khác → Thao tác nhanh giữ bốn đường cũ. Ghi thu từ menu này mặc định khách lẻ và hôm nay.
- Trong Ghi thu, tìm khách hoặc tạo hồ sơ, duyệt nhóm dịch vụ, thêm nhiều dòng, chỉnh giá, số lượng, thực thu và ghi chú. Bán thẻ và sử dụng thẻ mở quy trình hiện có. Khi chuyển màn hình, xác nhận bỏ phần chưa lưu nếu có. Ngày và khách được chuyển sang màn hình tiếp theo và giữ khi quay lại. Lịch hẹn vẫn có luồng dùng thẻ của chủ khác.
- Khác → Giao diện → Nhận diện áp dụng ngay. Tên trống trở về Hôm Beauty. Tên dài rút gọn bằng dấu ba chấm. Khôi phục mặc định chỉ đặt lại nhóm này. Khi không ghi được localStorage, thay đổi có hiệu lực đến lần tải lại.
- Tái sử dụng KPI tháng từ Báo cáo. Doanh thu hôm nay trừ hoàn tiền theo ngày kinh doanh, độc lập với tháng xem. Chỉ làm tròn K/M trong ô lịch. Số thực dùng để lưu, tính tổng, báo cáo và phân bổ giữ nguyên.
- Build qua `scripts/production.json` gồm 46 file. Cache `hombeauty-app-v0.8.2.1-d3-<BUILD_ID>`. Giữ nguyên manifest ứng dụng, logo, IndexedDB v3/16 store và JSON v1/DB v2/14 nhóm. Không có migration hay nghiệp vụ gói mới.

## Kiểm tra trên thiết bị sau review

1. Trên iPhone, thử một tay với tháng sáu hàng tuần. Chọn ngày khác, đổi tháng và đối chiếu doanh thu hôm nay. Kiểm tra nút ghi mở đúng ngày, bàn phím số và vị trí lưu khi cuộn đến ghi chú.
2. Từ hồ sơ và lịch hẹn, nhập thử, vuốt cạnh trái rồi hủy bỏ thao tác rời màn hình. Kiểm tra bản nháp còn nguyên. Thử lại bằng nút Quay lại. Kiểm tra một lần lưu khi chạm nhanh hai lần.
3. Đổi nhận diện, thử sáng và tối, đóng mở lại khi ngoại tuyến. Kiểm tra tên hiển thị không lan sang backup. Trên MagicPad, xoay dọc và ngang, xem lịch cùng giao dịch.

Chromium mô phỏng safe area và thay đổi Visual Viewport khi bàn phím mở. Back được kiểm tra qua History API. Chưa xác nhận cử chỉ Safari/PWA, bàn phím iOS hoặc thao tác một tay trên thiết bị thật.
