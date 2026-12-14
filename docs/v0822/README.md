# V0.8.2.2 · Customer & Agenda

Bản review `0.8.2.2-dev` kế thừa [PR #43](https://github.com/Ttgiang90/hombeauty-app/pull/43) tại `a6cfa6bab901f2551db1efc049f9710194f1deee`. PR #44 đã vào main tại `84bd668`. TEST 49267138362 thành công. Chủ sản phẩm chấp nhận sau trải nghiệm iPhone.

## Đối chiếu giao diện

Chromium mô phỏng 390 × 844 CSS px, cùng dữ liệu thử nghiệm trong DB TEST riêng, ngày 14/12/2026 lúc 10 giờ Việt Nam. Ảnh không chứa dữ liệu khách thật.

| Trước · V0.8.2.1 | Sau · V0.8.2.2 |
| --- | --- |
| ![Khách hàng trước](before-customers.png) | ![Khách hàng sau](after-customers.png) |
| ![Hồ sơ trước](before-profile.png) | ![Hồ sơ sau](after-profile.png) |
| ![Lịch hẹn trước](before-agenda.png) | ![Lịch hẹn sau](after-agenda.png) |
| ![Thu chi trước](before-ledger.png) | ![Thu chi sau](after-ledger.png) |

## Kiểm tra

Chạy `npm ci`, cài Chromium cho Playwright rồi chạy `npm test`. Sau khi build, `SHOT=after node tests/agenda.cjs` chụp lại giao diện hiện tại. Bộ kiểm thử dùng máy chủ localhost và dữ liệu tách khỏi DB ứng dụng. Danh sách production vẫn gồm 46 file, không đóng gói ảnh, test hay tài liệu.

### Danh sách kiểm tra trên thiết bị

1. Tìm tên và SĐT, kết hợp lọc, cuộn danh sách, mở hồ sơ rồi quay lại. Kiểm tra sao chép số và xác nhận quyền clipboard.
2. Đối chiếu chi tiêu, hoàn tiền, lượt phục vụ và thẻ. Mở Ghi thu hoặc Đặt lịch từ từng tab rồi quay lại.
3. Đổi tuần, chọn ngày, nhập giờ bất kỳ, thử trùng giờ và ghi thu từ lịch. Kiểm tra liên kết sau khi phục vụ.
4. Dùng một tay ở màn hình dọc và thử tablet ngang. Kiểm tra bàn phím thật, phần cuối nội dung, vùng an toàn, toast và cảnh báo khi offline hoặc có bản cập nhật.
