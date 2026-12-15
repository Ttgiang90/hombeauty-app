# Hôm Beauty · 0.9.4-dev

Ứng dụng cho một chủ salon. Chỉ dùng dữ liệu TEST trong đợt nghiệm thu này.

- **Hằng ngày** — Chọn ngày, ghi thu hoặc chi và kiểm tra số tiền trước khi lưu. Khi khách dùng Gói, chọn đúng khách và Gói, ghi lượt rồi kiểm tra số dư. Cuối ngày đối chiếu Báo cáo với giao dịch, khoản hoàn và tiền thực nhận.
- **Sao lưu** — Cuối ngày và trước khi cập nhật, vào Cài đặt → Sao lưu dữ liệu → Tạo bản sao lưu JSON. Kiểm tra tệp đã lưu ngoài ứng dụng. Giữ riêng tư vì JSON chưa mã hóa. CSV không dùng để khôi phục.
- **Chuyển máy** — Ngừng ghi trên máy cũ, xuất JSON mới nhất. Trên máy mới mở cùng địa chỉ, dùng cùng phiên bản và sao lưu trước nếu có dữ liệu. Vào Cài đặt → Khôi phục dữ liệu → Chọn file khôi phục. Kiểm tra bản xem trước rồi xác nhận **thay toàn bộ dữ liệu**. Tải lại, so khách, tiền và lượt Gói với máy cũ. Giữ máy cũ và tệp gốc đến khi khớp.

## V0.9.4-dev

- **A · Gói** — Mở chi tiết để vô hiệu hóa hoặc mở khóa thẻ. Thẻ khóa ở tab Ngừng / Hết. Vẫn có thể sửa sai hoặc xóa lịch sử, không thể dùng thêm lượt hay khôi phục lượt dùng khi đang khóa. Mở khóa giữ nguyên thời hạn, số lượt và doanh thu.
- **B · Khách hàng** — Chưa phục vụ thì chưa xếp hạng tự động. Lượt đầu là khách mới, từ lượt hai là khách quay lại. Khách quen khi đã phục vụ và đạt 1.000.000 đ chi ròng hoặc 5 lượt. Dấu thủ công luôn ưu tiên. Tiền bán gói tính một lần, lượt dùng chỉ cộng thực thu phát sinh. Trừ hoàn tiền và bỏ qua giao dịch xóa hoặc ở tương lai. Báo cáo tính hạng theo từng lượt, quy tiền hoàn về lượt gốc.
- **Nhận diện** — Chủ salon tự đánh dấu trong Sửa hồ sơ. Ứng dụng chỉ lưu xác nhận, không đọc ghi chú để suy đoán, không thu ảnh hay mẫu sinh trắc học.
- **C · Ghi thu** — Tối đa 6 lựa chọn theo số giao dịch phục vụ có dịch vụ đó trong 30 ngày tính đến hôm nay. Lặp lại lấy dịch vụ và số lượng từ lần thường gần nhất theo giá hiện hành. Xem thông báo nếu có dịch vụ đã ngừng. Kiểm tra thực thu chỉnh tay và bấm Lưu khoản thu khi hoàn tất.
- **Nâng cấp** — Giữ IndexedDB 3, JSON v1 với dbVersion 2, đọc được JSON 0.9.0-rc.1 và 0.9.1-dev. Các trường boolean tùy chọn `cards.locked` và `customers.faceRegistered` mặc định tắt khi thiếu. Cập nhật mọi cửa sổ trước khi khóa thẻ vì bản cũ chưa có cơ chế chặn sử dụng.

Xem [tiêu chí và nghiệm thu](ROADMAP.md#11-milestone-09--v09).
