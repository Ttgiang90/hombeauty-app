# Hôm Beauty · 0.9.7-dev

Ứng dụng cho một chủ salon. Chỉ dùng dữ liệu TEST trong đợt nghiệm thu này.

- **Hằng ngày** — Chọn ngày, ghi thu hoặc chi và kiểm tra số tiền trước khi lưu. Khi khách dùng Gói, chọn đúng khách và Gói, ghi lượt rồi kiểm tra số dư. Cuối ngày đối chiếu Báo cáo với giao dịch, khoản hoàn và tiền thực nhận.
- **Sao lưu** — Cuối ngày và trước khi cập nhật, vào Cài đặt → Sao lưu dữ liệu → Tạo bản sao lưu JSON. Kiểm tra tệp đã lưu ngoài ứng dụng. Giữ riêng tư vì JSON chưa mã hóa. CSV không dùng để khôi phục.
- **Chuyển máy** — Ngừng ghi trên máy cũ, xuất JSON mới nhất. Trên máy mới mở cùng địa chỉ, dùng cùng phiên bản và sao lưu trước nếu có dữ liệu. Vào Cài đặt → Khôi phục dữ liệu → Chọn file khôi phục. Kiểm tra bản xem trước rồi xác nhận **thay toàn bộ dữ liệu**. Tải lại, so khách, tiền và lượt Gói với máy cũ. Giữ máy cũ và tệp gốc đến khi khớp.

## [V0.9.7-dev · Trợ lý thực dụng](docs/v097/README.md) · chờ duyệt source

Trong Trợ lý, chạm biểu tượng thanh trượt để quản lý Admin, mẫu nghiệp vụ và Phím tắt đăng bài trên iPhone. Sau khi sao chép bài theo Admin, chạm **Mở phím tắt đăng bài**. Tên Phím tắt chỉ lưu trên máy này.

Chọn **Tin nhắn** trong hồ sơ, lịch chờ hoặc chi tiết Gói để xem trước. Mẫu cá nhân có `{tên khách}` sẽ hỏi khách khi sao chép từ Trợ lý. **Bản cũ có thể sao chép nguyên chữ `{tên khách}`**. Luôn đọc lại trước khi gửi.

## [V0.9.6-dev · Customer Workflow](docs/v096/README.md) · đã nghiệm thu 4/4

Tìm theo Gợi nhớ, tạo khách ngay khi phục vụ và dùng bút cạnh tên để cập nhật hồ sơ. Lưu hồ sơ độc lập với giao dịch, lịch và Gói.

## [V0.9.5.1-dev · Customer Identity Refinement](docs/v0951/README.md) · đã nghiệm thu 4/4 ngày 15/12/2026

Hồ sơ chỉ hiện biểu tượng kênh đã chọn. Dùng nút sao chép cạnh Zalo hoặc Facebook để lấy tên tài khoản, mặc định là tên khách. Trong Sao lưu dữ liệu, mở Xem thêm để xem hướng dẫn lưu vào iCloud Drive.

## V0.9.5-dev · Minimal Soft Luxury

- **Thu chi** — Mở Chi tiết để xem giao dịch. Chọn Sửa, Hoàn tiền hoặc Xóa khi được phép. Trong hồ sơ khách, chạm một lượt để xem rồi quay về lịch sử. Chạm Ghi chú để xem toàn bộ nội dung nguồn.
- **Khách hàng** — Tự động xét thân thiết từ 10 lượt hoặc 2.000.000 đ chi tiêu ròng, quen từ 5 lượt hoặc 1.000.000 đ. Mốc tiền áp dụng cả khi chưa có lượt. Nếu chưa đạt hai hạng trên, từ lượt thứ hai là quay lại, một lượt là mới, chưa có lượt thì chưa phân hạng. Dấu thủ công cũ được giữ trong dữ liệu và không tham gia xếp hạng.
- **Gói** — Bán gói chỉ cộng tiền một lần. Lượt dùng tính phần thực thu thêm. Để soạn mẫu, vào Trợ lý → Thiết lập → Nghiệp vụ → Thông báo Gói. Trong chi tiết gói, chạm Sao chép gửi khách, kiểm tra rồi tự gửi. Thẻ khóa ở tab Ngừng / Hết.
- **Nhận diện** — Chủ salon tự đánh dấu trong Sửa hồ sơ. Ứng dụng chỉ lưu xác nhận, không đọc ghi chú để suy đoán, không thu ảnh hay mẫu sinh trắc học.
- **Ghi thu** — Tối đa 6 lựa chọn theo số giao dịch phục vụ có dịch vụ đó trong 30 ngày tính đến hôm nay. Lặp lại lấy dịch vụ và số lượng từ lần thường gần nhất theo giá hiện hành. Xem thông báo nếu có dịch vụ đã ngừng. Kiểm tra thực thu chỉnh tay và bấm Lưu khoản thu khi hoàn tất.
- **Báo cáo** — Cơ cấu khách tính hạng tại từng lượt và quy tiền hoàn về lượt gốc. EasySalon có thể thiếu chi phí trước khi chuyển app. Chênh lệch thu chi chỉ phản ánh các khoản đã ghi.
- **Nâng cấp** — Đọc JSON V0.9.0-rc.1, V0.9.1-dev và V0.9.4-dev. Giữ tệp gốc trước khi cập nhật mọi cửa sổ. Sau khi lưu Trợ lý, các bản cũ có thể từ chối thư viện mới và tệp JSON chứa thư viện đó.

Xem [ảnh TEST, kiểm thử và giới hạn tương thích](docs/v095/README.md).
