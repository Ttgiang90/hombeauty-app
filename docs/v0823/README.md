# V0.8.2.3 · Reports, Packages & Settings

Bản `0.8.2.3-dev` kế thừa [PR #44](https://github.com/Ttgiang90/hombeauty-app/pull/44) tại `84bd6689d8eb8f14532e5f12773341661c0028bf`. Chủ sản phẩm đã chấp nhận V0.8.2.2 sau khi dùng trên iPhone tại [TEST 49267138362](https://github.com/hombeauty-app/hombeauty-app.github.io/actions/runs/49267138362).

## Đối chiếu giao diện

Chromium mô phỏng 390 × 844 CSS px, ngày nghiệp vụ 19/11/2026. Hai bản dùng cùng bộ dữ liệu giả lập trong DB TEST. Ngày trong ô nhập dùng định dạng của trình duyệt.

| Màn hình | V0.8.2.2 | V0.8.2.3 |
|---|---|---|
| Gói | ![Danh sách cũ](packages-before.png) | ![Danh sách Gói](packages-after.png) |
| Chi tiết Gói | ![Chi tiết cũ](detail-before.png) | ![Số lượt, lịch sử và thu thêm](detail-after.png) |
| Báo cáo | ![Báo cáo cũ](reports-before.png) | ![Tài chính và KPI](reports-after.png) |
| Cài đặt | ![Mục Khác](settings-before.png) | ![Cài đặt](settings-after.png) |
| Lịch hẹn | ![Dải tuần](agenda-before.png) | ![Lịch tháng sáu hàng](agenda-after.png) |

## Phạm vi và kiểm tra

- Thu chi vẫn mở đầu. Gói và Báo cáo không có thanh hành động cố định. Mở Cài đặt bằng bánh răng kể cả khi ẩn cả logo và tên. Giữ Thao tác nhanh trong Tiện ích để bảo toàn đường dẫn cũ.
- Danh sách Gói giữ từ khóa, trạng thái và vị trí cuộn. Kiểm tra lịch sử với giao dịch nâng cấp, dịch vụ ngoài gói, lượt đã xóa và nhiều lượt cùng ngày. Khi thiếu thứ tự, không gán số dư cho từng lượt cùng ngày. Khoản thu thêm là thực thu của giao dịch sử dụng trước hoàn tiền.
- Cài đặt và Báo cáo dùng chung mục tiêu tháng. Đường lũy kế xuất hiện khi có mục tiêu và chuỗi ngày bao phủ đúng phần tháng đã diễn ra. Nét đứt biểu thị mục tiêu đến cuối tháng. Kiểm tra hoàn tiền, vượt mục tiêu, tháng chưa diễn ra và ba tab khi so sánh kỳ.
- Lịch tháng thay dải tuần, chỉ đánh dấu ngày có lịch chưa hủy. Đổi tháng rồi đóng để kiểm tra ngày gốc. Chọn một ngày để kiểm tra tuần mới, trạng thái Ngày/Tuần và ngày điền sẵn khi đặt lịch.
- Chạy `npm ci`, cài Chromium của Playwright và chạy `npm test` với đầy đủ lịch sử Git. Build chỉ đóng gói 46 file production. Giữ nguyên định dạng CSV, JSON v1/DB v2/14 nhóm, DB v3/16 store và lý do khóa khôi phục đã lưu.

## Chờ nghiệm thu thiết bị

Kiểm tra Safari và PWA trên iPhone nhỏ, lớn và tablet dọc, ngang. Thử vuốt quay lại khi đang nhập, mở bàn phím, sao chép, kiểm tra vùng an toàn, cảnh báo dữ liệu và cập nhật khi offline rồi có mạng. V0.8.2.3 đang chờ duyệt, chưa đồng bộ release hay triển khai TEST.
