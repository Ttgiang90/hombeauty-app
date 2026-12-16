# Hôm Beauty V0.9.7-dev · Trợ lý thực dụng

**Đã phát hành TEST qua Release #41** từ [PR #56](https://github.com/Ttgiang90/hombeauty-app/pull/56) tại `7cab41e`. Chủ sản phẩm đã thử Phím tắt trên iPhone, chưa xác nhận đủ 4/4. Nền V0.9.6-dev `17b5527` đã nghiệm thu 4/4. Chỉ dùng DB TEST và dữ liệu giả.

## Đăng bài bằng Phím tắt iPhone

Chạm thanh trượt bên phải **Bài viết | Tin nhắn**. Tạo sẵn phím tắt trong ứng dụng Phím tắt của Apple. Nhập chính xác tên, kể cả dấu và khoảng trắng, bật rồi chọn **Chạy thử**. Thao tác này yêu cầu iOS chạy phím tắt thật. Hãy dùng phím tắt an toàn với dữ liệu giả khi thử.

Mở bài, chạm sao chép cạnh đúng Admin rồi chọn **Mở phím tắt đăng bài**. Có mã quảng cáo thì mã nằm ở dòng đầu. App chỉ gửi [tên Phím tắt cho iOS](https://support.apple.com/guide/shortcuts/run-a-shortcut-apd624386f42/ios), giữ nguyên clipboard và không tự đăng. Nếu iOS chặn hoặc tên sai, mở ứng dụng Phím tắt và chạy thủ công. Cấu hình nằm trên thiết bị này. Cần nhập lại khi đổi máy hoặc xóa dữ liệu trình duyệt.

## Soạn tin và kiểm tra trước khi gửi

- Chạm **Tên khách** trong editor cá nhân rồi lưu mẫu. Từ Trợ lý, chạm sao chép và tìm khách theo tên, SĐT hoặc gợi nhớ. Đối chiếu khi trùng tên. Mẫu thường vẫn sao chép ngay.
- Từ hồ sơ, chọn **Tin nhắn** rồi chọn mẫu. Có thể sửa riêng bản xem trước. Đóng hoặc Back sẽ bỏ phần sửa này.
- Trong chi tiết lịch chờ, chọn **Tin nhắn** rồi chọn xác nhận hoặc nhắc lịch. Trong Gói, chọn **Tin nhắn** để xem số lượt, lịch sử và thông báo khóa theo mẫu. Các nút sao chép nhanh vẫn dùng trực tiếp.
- Nếu dữ liệu đổi, đóng và mở lại để kiểm tra. Khi trình duyệt chặn clipboard, chọn nội dung trong ô chỉ đọc và sao chép thủ công. Tự chọn kênh và gửi.

## Ảnh Chromium · TEST

[Bài viết](posts.png) · [Chi tiết theo Admin](detail.png) · [Tin nhắn](messages.png) · [Thiết lập](setup.png) · [Phím tắt và Nghiệp vụ](shortcut.png)

[Chi tiết lịch](appointment-detail.png) · [Xác nhận lịch](appointment.png) · [Thông báo Gói](card.png) · [Tin từ hồ sơ](profile.png)

## Dữ liệu và kiểm thử

**Sao lưu JSON trước khi nâng bản.** Giữ tệp riêng tư ngoài ứng dụng. IndexedDB v3 vẫn có 16 store, JSON v1 với dbVersion 2 có 14 nhóm, thư viện Trợ lý v2. Nội dung cũ giữ nguyên khi đọc. **V0.9.6 và các bản cũ có thể sao chép nguyên chữ `{tên khách}` trong tin cá nhân.** Kiểm tra trước khi gửi, kể cả sau khi khôi phục.

Chạy `npm test` với Chromium và lịch sử Git đầy đủ. `tests/release.cjs` dựng lại V0.9.6 từ Git, đối chiếu 16 store qua cập nhật và khôi phục JSON cũ. `tests/messages.cjs` so snapshot trước và sau đọc, sửa tạm, copy và đổi cấu hình. Kiểm tra URL bằng thiết bị giả lập ở lệnh điều hướng. Để chụp lại ảnh sau build, chạy `MESSAGE_SHOTS=1 node tests/messages.cjs` với biến `CHROMIUM` trỏ đến trình duyệt kiểm thử.

## Chờ nghiệm thu iPhone thật sau khi duyệt TEST

1. Kiểm tra màn gọn, bàn phím, cuộn, Back và vuốt cạnh khi có bản nháp.
2. Nhập tên Phím tắt thật, kiểm tra mã Admin và clipboard, mở Phím tắt rồi quay lại đúng bài trong PWA. Thử cả trường hợp sai tên.
3. Đối chiếu preview và sao chép lịch, Gói, kể cả Gói khóa.
4. Dùng mẫu có tên từ hồ sơ và Trợ lý. Kiểm tra mẫu thường vẫn sao chép một chạm.
