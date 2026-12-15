# Hôm Beauty V0.9.6-dev · Customer Workflow

**Chờ duyệt trên source.** Nền V0.9.5.1-dev `6cda60b` đã nghiệm thu 4/4 ngày 15/12/2026.

Trong Ghi thu, Đặt lịch hoặc Bán gói, tìm khách rồi chọn tạo mới nếu cần. Chỉ bắt buộc nhập tên. Đánh dấu nhận diện nếu khách đã đăng ký, chọn kênh và nhập tên tài khoản khi khác tên khách. Gợi nhớ là một dòng riêng, tối đa 80 ký tự. Ví dụ, tìm “ban anh hung” để phân biệt hai khách tên Lan.

Chạm bút cạnh tên để sửa đúng hồ sơ. Lưu hồ sơ có hiệu lực ngay cả khi sau đó hủy nghiệp vụ. Nếu gặp thông báo hồ sơ đã thay đổi, đóng và mở lại bút để đọc bản mới trước khi nhập lại. Gói vẫn theo liên kết chủ đã lưu.

## Ảnh Chromium offline từ DB TEST

[Tạo nhanh](create.png) · [Sửa từ Ghi thu](edit.png) · [Danh sách](customers.png) · [Hồ sơ](profile.png)

## Kiểm tra dữ liệu

- IndexedDB v3, 16 kho. JSON v1, dbVersion 2, 14 kho nghiệp vụ. Không điền lại hồ sơ cũ. Gợi nhớ có trong JSON và CSV khách hàng, cần giữ tệp riêng tư.
- `tests/release.cjs` đối chiếu 16 kho qua cập nhật từ `6cda60b`, khôi phục JSON cũ, thử khôi phục JSON mới bằng bản cũ và kiểm tra Gợi nhớ sau một lần sửa tên qua service cũ. V0.9.5.1 không hiển thị, tìm kiếm hay kiểm tra giới hạn Gợi nhớ. Phép thử này không bảo đảm mọi thao tác hạ phiên bản. Giữ bản sao JSON trước khi cập nhật.
- Chờ kiểm tra iPhone thật với bàn phím, vuốt Back, cuộn và vùng an toàn. Trên tablet kiểm tra lại bố cục, thực thu chỉnh tay, số dư Gói và tệp JSON TEST.
