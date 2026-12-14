# V0.8.4 – Trợ lý Hôm Beauty

**Bản phát triển 0.8.4-dev, chờ chủ sản phẩm duyệt.** Nhánh `codex/v084-assistant` từ [PR #47](https://github.com/Ttgiang90/hombeauty-app/pull/47), `f497cf2b932526110d76357301088905a227ced8`. [TEST 49337802449](https://github.com/hombeauty-app/hombeauty-app.github.io/actions/runs/49337802449) PASS cho V0.8.3.1. Chủ sản phẩm chấp nhận cảm giác hơi hẫng khi vuốt cạnh và kết thúc đợt tinh chỉnh. Chưa xác nhận nghiệm thu 2/2 trên thiết bị.

## Xem trước

Ảnh chụp Chromium với dữ liệu giả, khung điện thoại 390 × 844 và tablet 768 × 1024. Cài mới không có sẵn tin cá nhân, bài viết, Admin hoặc dữ liệu khách trong ảnh.

| Tin nhắn cá nhân | Tin nhắn nghiệp vụ | Chỉnh sửa mẫu |
| --- | --- | --- |
| ![Tin cá nhân](personal.png) | ![Nghiệp vụ](business.png) | ![Sửa mẫu](editor.png) |

| Bài viết | Admin | Sao chép theo Admin |
| --- | --- | --- |
| ![Bài viết](posts.png) | ![Admin](admins.png) | ![Phiên bản](versions.png) |

| Lịch hẹn | Tablet · Pink tối |
| --- | --- |
| <img src="appointments.png" alt="Nút xác nhận và nhắc lịch chờ" width="350"> | <img src="tablet.png" alt="Tin nhắn trên tablet" width="440"> |

### Icon màn hình chính

![Icon 192](../../assets/icons/icon-192.png) ![Favicon](../../assets/icons/icon-32.png)

[Logo gốc](../../assets/hom-beauty.png) · [Apple 180](../../assets/icons/icon-180.png) · [Manifest 512](../../assets/icons/icon-512.png)

Logo giữ nguyên tỷ lệ và nét gốc. Mặt nạ CSS trong ứng dụng lấy màu theo theme. Icon ngoài ứng dụng dùng hồng mận trên nền hồng phấn của Pink sáng. iOS có thể giữ icon cũ trong bộ nhớ đệm hoặc trong mục đã thêm vào màn hình chính, kể cả khi ứng dụng đã cập nhật. Không có thời hạn đổi icon được bảo đảm. Giữ nguyên PWA, kiểm tra phiên bản trong Cài đặt và không xóa ứng dụng để đổi icon.

## Cách sử dụng

- Chạm biểu tượng lấp lánh cạnh bánh răng để mở Trợ lý. Hai tầng chọn tab ở trên cùng. Dấu cộng và sắp xếp cuộn theo danh sách. Dùng mũi tên lên, xuống rồi lưu thứ tự.
- Cá nhân cho sao chép ngay hoặc mở mẫu để sửa. Chạm emoji để đổi. Nghiệp vụ có hai mẫu liên kết cố định. Chèn trường tại con trỏ, kiểm tra bản minh họa, lưu bằng thanh cuối màn hình. Dành một dòng riêng cho dịch vụ để tự bỏ cả dòng nếu lịch không có dịch vụ.
- Dấu ✓ trên lịch chờ sao chép xác nhận, chuông sao chép tin nhắc. Chạm nội dung vẫn mở chi tiết. Dữ liệu được đọc lại từ lịch đã lưu, gồm hồ sơ hoặc tên nhập trực tiếp và các dịch vụ dự kiến. Giữ nguyên thông báo sau lưu và sao chép Gói.
- Trong Group, tạo Admin và mã nếu cần, sau đó nhập từng bài gốc một lần. Chọn bài, chạm sao chép cho Admin, dùng Phím tắt bên ngoài rồi quay lại cùng bài khi phiên còn hoạt động. Mã đứng trước bài và cách một dòng trống. Không mã thì sao chép nguyên văn. Đổi mã một lần áp dụng cho tất cả bài.
- Ứng dụng không gửi tin, đăng bài, đánh dấu, đặt giờ, phát thông báo hay lưu ảnh. Ý tưởng nhắc việc cá nhân trên iPhone để sau, chưa chọn giải pháp.

## Lưu trữ và an toàn

Giữ IndexedDB HomBeautyApp v3, 16 store, JSON v1/DB v2, 14 nhóm. Một hàng `settings.assistant` có phiên bản, lưu bốn mảng theo thứ tự. Chỉ ghi sau thao tác lưu, không tạo lại mục đã xóa. Thiết bị chỉ nhớ lựa chọn tab bằng localStorage. [Chi tiết cấu trúc và giới hạn](../../TECHNICAL_SPEC.md#513-settings).

Mỗi lần ghi so revision của cả kho trong transaction có khóa phiên, qua bộ đo C6. Nếu hai cửa sổ cùng sửa, cửa sổ lưu sau phải sao chép bản nháp và mở lại kho. Việc đo và kiểm tra áp dụng cho toàn kho nên thời gian xử lý sẽ tăng theo dung lượng. Cảnh báo ở 80% của 64 MiB UTF-8, 2 triệu nút hoặc độ sâu 64. Không tự xóa dữ liệu khi vượt giới hạn.

Biên nhận tính thêm nội dung và thứ tự Trợ lý khi có, giữ nguyên đầu vào băm của sổ cũ khi chưa có kho. JSON vẫn chứa toàn bộ settings. Khôi phục file trước V0.8.4 **thay thế toàn bộ sổ**, đưa Trợ lý về mặc định. Xuất bản hiện tại trước khi khôi phục. Bản dự phòng nội bộ chỉ giữ một lần gần nhất. Không chia sẻ file chứa dữ liệu thật.

## Kiểm tra kỹ thuật

- `npm test` xây dựng 53 tệp từ allowlist, kiểm tra SHA-256, CSP, định danh PWA, icon, cấu hình và chạy các bộ Node, HTML, Playwright. 48/48 ca Node và 360/360 ca thuộc 14 bộ HTML. Không cộng các luồng Playwright vào hai số này.
- [Mô hình](../../tests/assistant.mjs) kiểm tra cấu trúc, ID, trường động, biểu tượng, thứ tự, giới hạn, mã và biên nhận. [Giao diện](../../tests/assistant.cjs) kiểm tra năm lối vào, nháp, thao tác với kho, sao chép, sửa lịch, chuyển tab trình duyệt và mở lại offline. Chạy với `SHOT=1` riêng cho tệp này để tạo lại ảnh.
- [An toàn và bố cục](../../tests/assistant-storage.cjs) kiểm tra 12 bảng màu với tên dài ở 320, 375, 430, 768 và 1024 px, thanh cố định, vùng chạm, safe area và độ lệch bàn phím mô phỏng. Kiểm tra văn bản giống HTML, xung đột hai cửa sổ, biên nhận, file sai có checksum hợp lệ, khôi phục, snapshot, lỗi đọc lại, rollback và phiên cũ. [Kiểm tra C6](../../tests/recovery.cjs) thử ghi Trợ lý khi sổ đã đủ 64 MiB.
- [Nâng cấp](../../tests/release.cjs) dựng worker từ mã tại PR #47 và đối chiếu cả 16 store. Regression bao gồm Thu chi, Khách hàng, Gói, Lịch hẹn, KPI, Báo cáo, cài đặt, CSV, backup, restore và cập nhật ngoại tuyến.
- Playwright kiểm tra nội dung ClipboardItem và giả lập từ chối clipboard. Thử riêng trên Chromium headless 320 × 568 đã ghi và đọc lại đúng tin nhắc lịch và tin tiếng Việt có emoji, khoảng trắng, xuống dòng. Chưa xác minh quyền clipboard của iOS, bàn phím thật, cử chỉ cạnh, việc iOS giữ phiên khi chuyển ứng dụng, bộ nhớ thiết bị và icon của PWA đã cài.

## Nghiệm thu rút gọn sau khi được phép triển khai TEST

1. Trên PWA iPhone hiện có, kiểm tra phiên bản, logo, tên dài và hai nút đầu trang. Từ lịch tuần hoặc báo cáo đã cuộn, mở Trợ lý và quay lại. Kiểm tra dọc, ngang và sáng, tối trên tablet.
2. Tạo hai tin cá nhân, đổi emoji, sắp xếp, dán vào Ghi chú. Thử giữ bản nháp khi quay lại, kiểm tra bàn phím và nút Lưu, mở lại ngoại tuyến.
3. Sửa mẫu, chèn tên, xem trước. Sao chép ✓ và chuông từ danh sách và chi tiết lịch chờ có và không có dịch vụ. Sửa giờ rồi kiểm tra lại, xác nhận trạng thái không đổi và lịch hoàn thành hoặc hủy không có nút.
4. Tạo bài và hai Admin có mã, không mã. Dán lần lượt qua ứng dụng khác, quay lại đúng bài. Đổi mã rồi xóa Admin, xác nhận bài gốc còn nguyên.
5. Xuất và kiểm tra JSON TEST. Đổi một mẫu, kiểm tra cảnh báo. Khôi phục trên thiết bị TEST độc lập, đối chiếu bốn kho và số liệu nghiệp vụ. Giữ nguyên PWA đang ghi dữ liệu.
