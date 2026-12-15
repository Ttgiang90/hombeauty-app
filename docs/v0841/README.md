# V0.8.4.1 – Ergonomic Refinement

**0.8.4.1-dev · Chờ chủ sản phẩm duyệt.** Nhánh `codex/v0841-ergonomic-refinement` từ [PR #48](https://github.com/Ttgiang90/hombeauty-app/pull/48), `3c4a004748a03753da8c73b88ff626da15fa840d`. [TEST 49440377431](https://github.com/hombeauty-app/hombeauty-app.github.io/actions/runs/49440377431) chạy V0.8.4. Chủ sản phẩm đã trải nghiệm trên iPhone, chưa xác nhận nghiệm thu chính thức 3/3.

## Ảnh kiểm tra

Ảnh Chromium với dữ liệu TEST giả lập. Các ảnh chụp ở những bước khác nhau, gồm cả sau khi xóa mềm một khoản thu. Kích thước tính bằng CSS pixel.

| Thu chi · 390 × 844 | Giao dịch · 430 × 932 | Báo cáo từ header |
| --- | --- | --- |
| ![Thu chi hồng sáng](ledger-390.png) | ![Thu, hoàn, chi, bán và dùng Gói](daily.png) | ![Báo cáo](reports.png) |

| Trợ lý · Bài viết | Trợ lý · Tin nhắn |
| --- | --- |
| ![Bài viết](posts.png) | ![Tin nhắn](personal.png) |
| **Thiết lập · Admin** | **Thiết lập · Nghiệp vụ** |
| ![Admin](admins.png) | ![Nghiệp vụ](business.png) |

| Điện thoại nhỏ · 320 × 568 | Điện thoại lớn · 430 × 932 | Chọn Admin để sao chép |
| --- | --- | --- |
| ![Điện thoại nhỏ](ledger-320.png) | ![Điện thoại lớn](ledger-430.png) | ![Sao chép theo Admin](versions.png) |

| Tablet dọc · Tím sáng | Tablet dọc · Hồng tối |
| --- | --- |
| ![Thu chi 768 × 1024](ledger-768.png) | ![Tin nhắn 768 × 1024](tablet.png) |

![Thu chi tablet ngang 1024 × 768 · Tím tối](ledger-1024.png)

[Xem editor mẫu lịch hẹn](editor.png)

## Thay đổi kỹ thuật

- Khởi động vào Thu chi. Nút ví 48px chỉ điều hướng. Thanh dưới 66px cộng safe area, Dock lấy cùng biến chiều cao. Header 48px cộng safe area, giữ nhận diện riêng, ngày hiện tại và hai nút độc lập 44 × 44px.
- Báo cáo từ header mở Tài chính. Đi từ KPI mở đúng tháng. Khi quay lại, ứng dụng dùng ngữ cảnh màn gọi và vị trí cuộn trong bộ nhớ. Giữ cấp riêng cho form KPI và các màn Cài đặt. Trợ lý là tab gốc, có hai tầng chọn cố định. Chỉ màn con thêm mốc history.
- Đọc lựa chọn cũ theo kho đang mở. Nếu cả hai lựa chọn cũ thuộc cùng nhóm mới thì ưu tiên kho đang mở. Khi chưa có lựa chọn, mở Bài viết. Không sửa `settings.assistant` khi điều hướng. Sao chép dùng mã hiện hành và đúng một LF trước nội dung gốc. Admin không mã giữ nguyên văn. Không gửi hoặc đăng.
- Sổ ngày đếm mỗi giao dịch còn hiệu lực một lần. Bao gồm lượt Gói 0đ trong số thu. Số tiền mang dấu theo dòng tiền, 0đ trung tính. Khoản hoàn giảm doanh thu. Giữ nguyên phép tính tháng, lịch, KPI và các dịch vụ tài chính.
- Cache `hombeauty-app-v0.8.4.1-d3-<BUILD_ID>`. Vẫn 53 tệp production. Giữ DB v3, 16 store, JSON v1/DB v2 và manifest identity. Icon iPhone chưa đổi là tồn đọng. Giữ nguyên bản cài PWA.

## Quyền thao tác trên sổ ngày

| Giao dịch | Thao tác khi liên kết hợp lệ |
| --- | --- |
| Thu thường | Chi tiết để xem, sửa hoặc hoàn khi đủ điều kiện. Xóa có xác nhận. |
| Thu còn khoản hoàn | Chi tiết và lịch sử hoàn. Khóa sửa và xóa nguồn, kể cả khi hoàn khác tháng. |
| Hoàn | Chi tiết mở sửa khoản hoàn. Xóa khoản hoàn qua API kiểm tra nguồn và phân bổ. |
| Chi | Chi tiết mở sửa khoản chi. Xóa có xác nhận. |
| Dùng Gói | Chi tiết, Sửa lượt, Xem gói. Khi còn khoản hoàn, ẩn Sửa lượt. Xóa lượt chỉ qua luồng sửa lượt hiện hành. |
| Bán Gói | Xem gói qua giao dịch bán. Sửa hoặc xóa theo quyền trong Gói. |
| Thiếu hoặc sai liên kết | Ẩn thao tác không xác định được đích hoặc quyền. Giữ dòng để đối chiếu. |

Danh sách kiểm tra liên kết khi đọc. Sau xác nhận, khóa thao tác lặp và gọi `maintenance.deleteRecord(kind, id, updatedAt)`. API kiểm tra lại phiên bản và quan hệ trong transaction ghi, gồm cập nhật lịch hẹn nếu có. Chỉ sau commit mới báo thành công, đọc lại sổ, giữ ngày và khôi phục vị trí trong giới hạn còn cuộn được. Lỗi hiển thị tại màn hiện hành. Khôi phục qua **Cài đặt → Thùng rác** theo guard hiện có.

## Cuộn rồi gõ trên iPhone

Bài viết và Tin nhắn dùng chung editor, không dựng lại form, đổi con trỏ hay tự tăng chiều cao theo từng ký tự. Tin nhắn thêm nút Sao chép bên dưới, có thể làm form thêm mới dài hơn. Trước đây khoảng đệm cuối trang phụ thuộc cùng giá trị với Dock. Khi chiều cao VisualViewport giữ nguyên nhưng offset dọc tăng, khoảng đệm có thể co lại và làm thay đổi giới hạn cuộn.

Chỉ Tin nhắn dùng khoảng đệm độc lập với offset dọc, ổn định chiều cao textarea và tắt scroll anchoring tại textarea. Dock vẫn bám vùng hiển thị. Không hẹn giờ, ép cuộn hay gọi focus khi nhập. Kiểm thử mô phỏng thay đổi độ cao 310px và offset 60px với nội dung ngắn và 100 dòng. Kiểm tra chiều cao, phần tử đang focus, vị trí chèn và toàn văn ở cả hai editor, cùng giới hạn cuộn của Tin nhắn. Chromium không mô phỏng đầy đủ bàn phím tiếng Việt, tự cuộn theo con trỏ và cử chỉ Safari/PWA. Chưa kết luận nguyên nhân trên iPhone.

## Kiểm thử

Chạy `npm test` trên Node 24, Playwright và Chromium. Máy có Chromium hệ thống dùng `CHROMIUM=/usr/bin/chromium npm test`. Các bộ kiểm thử dùng DB kết thúc bằng TEST. Danh sách đầy đủ trong [browser.sh](../../tests/browser.sh) và [tests](../../tests).

- [Điều hướng](../../tests/workspace.cjs) và [giao diện](../../tests/appearance.cjs) kiểm tra 12 phối màu, 320–1024px, safe area, tên dài, lịch sáu tuần, Dock, lịch sử, bộ lọc, bản nháp và KPI.
- [Sổ ngày](../../tests/ergonomics.cjs) kiểm tra ngày rỗng, nhiều dịch vụ, Gói 0đ, số tiền lớn, tên dài, 1.000 khoản chi, hủy xác nhận, bấm lặp, lỗi audit, phiên bản cũ, khóa hoàn khác tháng, liên kết sai, khôi phục và số liệu sau ghi.
- [Trợ lý](../../tests/assistant.cjs) và [kho](../../tests/assistant-storage.cjs) kiểm tra sắp xếp, sao chép, hai mẫu lịch, xung đột revision, editor, offline và khôi phục. [Nâng cấp](../../tests/release.cjs) phục vụ bản cũ trực tiếp từ Git, gồm V0.8.4 với đủ bốn kho, so sánh cả 16 store rồi kiểm tra ghi và khôi phục ngoại tuyến.
- Các bộ còn lại bao phủ tài chính, Gói, lịch hẹn, khách hàng, báo cáo, CSV, sao lưu, khôi phục, kiểm tra toàn vẹn, nâng cấp và bảo vệ dữ liệu.

## Nghiệm thu rút gọn trên thiết bị thật

1. Mở Thu chi, chọn ngày và tháng khác. Mở KPI, Báo cáo và Cài đặt, quay lại từng cấp. Kiểm tra Dock, header, ví và cuối danh sách trên iPhone và tablet.
2. Kiểm tra bốn kho Trợ lý. Gõ, cuộn, gõ tiếp, đóng và mở lại bàn phím trong Tin nhắn và Bài viết. Thử sao chép có mã, không mã, ✓ và chuông trên lịch chờ, sao chép Gói.
3. Đối chiếu số thu, hoàn, chi và Gói 0đ. Thử hủy rồi xác nhận xóa dữ liệu TEST, khôi phục từ Thùng rác. Kiểm tra khóa khoản có hoàn, sửa lượt, xem đúng Gói và số liệu sau khi mở lại ngoại tuyến.
