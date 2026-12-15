# Hôm Beauty V0.9.5-dev · Minimal Soft Luxury

Bản phát triển dựa trên V0.9.4-dev đã nghiệm thu 4/4 ngày 15/12/2026, commit `0a9567d2c12c9ec7268deac28b387a75654c53f3`. Chưa phát hành.

## Thao tác chính

| Nhóm | Nội dung cần xem |
| --- | --- |
| A | Ô ngày dùng bộ chọn gốc của trình duyệt. Ghi chú tùy chọn giữ nguyên nội dung khi gấp lại. Các màn chi tiết dùng chung vị trí quay lại và nhóm hành động. |
| B | Tên, dấu nhận diện do chủ salon chọn và hạng hiển thị cùng nhau. Chọn nhiều kênh chăm sóc, mở lịch sử mới nhất và quay về hồ sơ. Xem [ngưỡng hạng](../../README.md). |
| C | Xem giao dịch và dòng dịch vụ trước khi sửa. Quyền sửa, hoàn, xóa phụ thuộc liên kết còn hiệu lực. Giao dịch Gói có luồng riêng. |
| D | Ghi thu hiển thị tối đa sáu dịch vụ thường dùng. Chạm chọn để thấy tên đầy đủ và sửa số lượng, đơn giá. Khi chỉnh tay, chọn Dùng tổng giá dịch vụ để trở lại tự động. |
| E | Thanh tiến độ thể hiện số lượt đã dùng. Lịch sử tính số dư từ đầu theo ngày trước khi hiển thị mới nhất trước. Ẩn số dư từng lượt trùng ngày hoặc thiếu căn cứ về trình tự. |
| F | Dấu chấm chỉ ngày có hẹn hợp lệ. Mở phần nhập tên để đặt lịch cho khách chưa có hồ sơ. |
| G | Chọn tháng, xem khoảng thực tế và bật so sánh kỳ trước. Mục Cách tính và phân hạng giải thích cơ cấu năm nhóm. Tỷ trọng không xác định hiển thị dấu gạch. Không vẽ thanh cho tỷ trọng âm hoặc trên 100%. Dữ liệu cũ EasySalon có thể thiếu chi phí. |
| H | Trợ lý → Thiết lập → Nghiệp vụ → Thông báo Gói cho phép chèn biến, xem trước, lưu và khôi phục mặc định. Sao chép ở chi tiết Gói đọc lại dữ liệu hiện hành, bổ sung cảnh báo khóa khi mẫu thiếu trạng thái. Nếu trình duyệt chặn clipboard, chọn và sao chép nội dung thủ công. |
| I | Không thay danh mục mặc định, giá, công thức tài chính, định danh PWA, phạm vi dịch vụ hay địa chỉ ứng dụng. |

## An toàn khi cập nhật

1. Trước khi cập nhật, chủ salon xuất JSON trên máy đang vận hành và kiểm tra tệp đã nằm ngoài app. Giữ riêng tệp gốc. Không đưa tệp thật vào mã nguồn, kiểm thử hoặc ảnh.
2. Cập nhật mọi cửa sổ trên cùng địa chỉ. IndexedDB v3 giữ 16 kho. JSON v1 giữ `dbVersion: 2`. Có thể nhập JSON từ V0.9.0-rc.1, V0.9.1-dev và V0.9.4-dev.
3. Thư viện Trợ lý v1 trong dữ liệu cũ giữ nguyên khi đọc. Ứng dụng bổ sung mẫu Gói trong bộ nhớ. Lần lưu Trợ lý sẽ ghi v2, bao gồm hai mẫu lịch và mẫu Gói. Nội dung mới tham gia kiểm tra dung lượng, digest, checksum, xuất và khôi phục. Các phiên bản chỉ hiểu thư viện v1 sẽ từ chối v2. Tránh mở lại bằng bản cũ hoặc nhập ngược JSON mới. Tệp trước cập nhật không chứa các thay đổi sau đó.
4. **Chưa ghi nhận lần xuất bản sao lưu** cho biết thiếu biên nhận `lastBackupAt` trong dữ liệu hiện hành. Tệp JSON được tạo trước khi chia sẻ thành công hoặc xác nhận đã tải và lưu. Tệp đầu tiên có thể thiếu biên nhận, tệp sau có thể chứa biên nhận cũ. Khi khôi phục thay dữ liệu, biên nhận đi theo tệp. Không thể dùng nhãn này để kết luận về tệp đã lưu bên ngoài. Không ghi thêm mốc thời gian khi đọc hay chuyển dữ liệu.

## Kiểm thử J

Chạy `npm ci --ignore-scripts`, cài Chromium cho Playwright rồi chạy `npm test` với lịch sử Git đầy đủ. Khi dùng trình duyệt hệ thống, đặt `CHROMIUM` tới tệp thực thi. Các bài thử chạy trên DB TEST và dữ liệu giả.

- `tests/reports.mjs`, `tests/customer-reports.cjs` và `tests/soft-luxury.cjs` đối chiếu mốc lượt, chi ròng, cờ cũ, hoàn tiền, Gói, so sánh và sao chép.
- `tests/release.cjs` chạy bản cũ từ Git, cập nhật cache có kiểm soát, so sánh 16 kho, mở lại ngoại tuyến, kiểm tra JSON và khôi phục. Các bài sao lưu và phục hồi kiểm tra tệp sai, ghi đồng thời, rollback và hạn mức.
- `tests/assistant.mjs`, `tests/card-ui.cjs` và `tests/soft-luxury.cjs` kiểm tra mẫu mặc định và tùy chỉnh, khóa thẻ sau khi mở chi tiết, lịch sử, sao chép, khôi phục và thao tác từ hồ sơ.
- Chromium mô phỏng màn hình 320–430 và 768–1024 px, sáu theme sáng/tối. **Cần nghiệm thu trên iPhone và MagicPad thật** cho bàn phím, safe area, bộ chọn ngày giờ, vuốt quay lại, sao chép, chia sẻ JSON và cập nhật PWA khi cài trên màn hình chính. Chỉ dùng dữ liệu TEST cho nghiệm thu.

## Ảnh Chromium với dữ liệu TEST

| Khách hàng | Hồ sơ | Sửa hồ sơ |
| --- | --- | --- |
| ![Danh sách](customers-390.png) | ![Hồ sơ](profile-390.png) | ![Kênh chăm sóc](edit-390.png) |

| Thu chi | Chi tiết | Sửa khoản thu |
| --- | --- | --- |
| ![Thu chi](ledger.png) | ![Chi tiết](transaction.png) | ![Sửa](edit-income.png) |

| Ghi thu | Gói | Thông báo Gói |
| --- | --- | --- |
| ![Ghi thu](income-390.png) | ![Gói](package.png) | ![Mẫu](notice.png) |

| Đặt lịch | Báo cáo |
| --- | --- |
| ![Đặt lịch](booking.png) | ![Báo cáo](report.png) |

![Ghi thu ở chiều rộng 768 px](income-768.png)
