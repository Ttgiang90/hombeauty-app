# HÔM BEAUTY – MASTER CONTEXT V1.0

Ngày chốt: 12/12/2026
Trạng thái: Đã thống nhất yêu cầu và thiết kế tổng thể.
Giai đoạn: Chuẩn bị lập trình.

## 1. MỤC TIÊU DỰ ÁN

Xây dựng ứng dụng quản lý kinh doanh dành riêng cho Hôm Beauty.

Định vị sản phẩm:
- Cuốn sổ tay kinh doanh điện tử.
- Đơn giản, trực quan, dễ thương.
- Lấy trải nghiệm Sổ thu chi làm tham chiếu.
- Không sao chép sự phức tạp của phần mềm quản lý salon truyền thống.
- Ưu tiên sử dụng trên iPhone.
- Có khả năng bảo trì và nâng cấp lâu dài.
- Người dùng sở hữu và kiểm soát dữ liệu.

## 2. PHẠM VI QUẢN LÝ

Bao gồm:
- Thu chi kinh doanh.
- Danh mục dịch vụ.
- Hồ sơ khách hàng.
- Lịch sử làm tóc.
- Thẻ dịch vụ trả trước.
- Lịch hẹn.
- Báo cáo kinh doanh.
- KPI doanh thu tháng.
- Sao lưu và khôi phục.
- Cá nhân hóa giao diện.

Không bao gồm:
- Quản lý sản phẩm bán lẻ.
- Quản lý tồn kho.
- Quản lý nhân viên.
- Quản lý ca làm và ghế.
- Công nợ.
- Ví tiền và tài khoản ngân hàng.
- Phân loại phương thức thanh toán.
- Số dư đầu kỳ.
- Tiền cá nhân đưa vào hoặc rút ra.
- Tích điểm và phân hạng thành viên.
- Nguồn khách hàng.
- Quản lý chương trình khuyến mại riêng.
- Tích hợp AI trực tiếp.

## 3. KIẾN TRÚC ĐÃ CHỐT

- PWA Local-first.
- HTML, CSS, JavaScript.
- IndexedDB lưu dữ liệu.
- Service Worker hỗ trợ ngoại tuyến.
- JSON phục vụ sao lưu và khôi phục.
- CSV phục vụ xuất dữ liệu.
- iCloud Drive lưu file sao lưu thủ công.
- GitHub Pages phân phối ứng dụng.
- Không sử dụng máy chủ dữ liệu riêng.
- Không đồng bộ dữ liệu tự động giữa thiết bị.
- Tách mã nguồn thành các module.
- Tách dữ liệu chính thức khỏi POC.
- Không đưa dữ liệu kinh doanh lên GitHub.

## 4. KẾT QUẢ POC 01

Repository: hombeauty-poc
Phiên bản: 0.3
Ngày hoàn thành: 12/12/2026

Đã kiểm chứng:
- Triển khai GitHub Pages.
- Cài PWA trên iPhone.
- Lưu dữ liệu bằng IndexedDB.
- Hoạt động ngoại tuyến.
- Nhập giao dịch khi ngoại tuyến.
- Duy trì dữ liệu khi đóng mở app.
- Cập nhật phiên bản không mất dữ liệu.
- Xuất file JSON.
- Lưu file trên iCloud Drive.
- Khôi phục dữ liệu từ file.
- Duy trì dữ liệu sau khôi phục.

POC được giữ nguyên làm mốc kỹ thuật.
POC chưa đủ điều kiện vận hành chính thức.

## 5. QUY TẮC NGHIỆP VỤ

### QT01. Quản lý thực thu

- Doanh thu căn cứ trên số tiền thực thu.
- Mặc định thực thu bằng tổng tiền dịch vụ.
- Cho phép chỉnh trực tiếp thực thu.
- Không bắt buộc nhập khoản giảm giá.
- Không quản lý lý do giảm giá.
- Tự động phân bổ chênh lệch theo tỷ trọng giá trị dịch vụ.
- Phân bổ chỉ phục vụ báo cáo, không đại diện cho mức giảm thực tế của từng dịch vụ.
- Tổng tiền phân bổ phải khớp thực thu.

### QT02. Thẻ dịch vụ

- Thẻ gắn với hồ sơ khách hàng.
- Ghi nhận số buổi mua và số buổi tặng.
- Tổng lượt bằng lượt mua cộng lượt tặng.
- Linh hoạt các hình thức 5+1, 10+1, 10+2...
- Không phân biệt lượt mua và lượt tặng khi sử dụng.
- Mặc định không giới hạn thời hạn.
- Cho phép đặt ngày hết hạn nếu cần.
- Ghi nhận doanh thu tại ngày bán thẻ.
- Doanh thu bán thẻ thuộc nhóm dịch vụ tương ứng.
- Sử dụng thẻ không ghi nhận doanh thu lần hai.
- Dịch vụ phát sinh ngoài thẻ ghi thu bình thường.
- Lưu lịch sử từng lần sử dụng.
- Hiển thị số lượt đã dùng và còn lại.
- Hiển thị ngày sử dụng gần nhất.
- Không cho phép số lượt còn lại âm.
- Cho phép sao chép thông tin sử dụng để gửi khách.

### QT03. Lượt khách

- Tính theo lần phục vụ thực tế.
- Nhiều dịch vụ trong một lần đến chỉ tính một lượt.
- Sử dụng thẻ tính một lượt.
- Dịch vụ miễn phí tính một lượt.
- Bảo hành kỹ thuật tính một lượt.
- Chỉ mua thẻ mà không làm dịch vụ không tính lượt.
- Cho phép giao dịch phục vụ có thực thu bằng 0.

### QT04. Sửa, xóa và hoàn tiền

- Cho phép sửa giao dịch cũ.
- Cho phép sửa ngày giao dịch.
- Cho phép bổ sung khách hàng vào giao dịch khách lẻ.
- Xác nhận trước khi xóa.
- Có lịch sử chỉnh sửa.
- Có thùng rác để khôi phục giao dịch.
- Hoàn tiền ghi giảm doanh thu tại ngày hoàn tiền thực tế.
- Xóa lượt sử dụng thẻ phải hoàn lại lượt tương ứng.
- Mọi thay đổi phải cập nhật dữ liệu liên quan.
- Không được làm sai lệch số liệu hoặc số lượt thẻ.

### QT05. Lịch hẹn

- Tích hợp từ phiên bản đầu tiên.
- Ngày và giờ hẹn.
- Khách hàng.
- Dịch vụ dự kiến.
- Ghi chú tùy chọn.
- Cho phép sửa, đổi ngày, đổi giờ và hủy.
- Tạo giao dịch trực tiếp từ lịch hẹn.
- Lưu giao dịch phục vụ thì hoàn thành lịch hẹn.
- Không ghi nhận doanh thu trước khi thực thu.
- Không tính lượt khách trước khi phục vụ.
- Không bắt buộc đặt lịch trước khi ghi thu.
- Không quản lý thời lượng dịch vụ bắt buộc.
- Không quản lý nhân viên hoặc ghế.

### QT06. KPI

- Chỉ quản lý KPI doanh thu tháng.
- Cho phép đặt và sửa mục tiêu từng tháng.
- Không bắt buộc đặt mục tiêu.
- Hiển thị doanh thu thực tế.
- Hiển thị tỷ lệ hoàn thành.
- Hiển thị số tiền còn thiếu.
- Hiển thị mức thực thu cần đạt mỗi ngày còn lại.
- Tính theo doanh thu sau hoàn tiền.
- Không quản lý KPI riêng từng dịch vụ.

### QT07. Thu chi kinh doanh

- Chỉ quản lý hoạt động kinh doanh.
- Doanh thu gồm thực thu dịch vụ và bán thẻ, sau hoàn tiền.
- Chi phí gồm khoản chi phục vụ kinh doanh.
- Chênh lệch thu chi bằng doanh thu trừ chi phí.
- Không gọi chênh lệch thu chi là lợi nhuận kế toán.
- Không quản lý số dư tiền thực tế.
- Không quản lý tài chính cá nhân.

### QT08. Danh mục chi phí

Danh mục mặc định:
1. Vật tư & hóa chất.
2. Mặt bằng & phí quản lý.
3. Điện, nước & Internet.
4. Marketing.
5. Thiết bị & dụng cụ.
6. Nhân công.
7. Vận hành.
8. Chi phí khác.

Cho phép:
- Thêm danh mục.
- Sửa tên danh mục.
- Ẩn danh mục.

Thông tin khoản chi:
- Ngày.
- Số tiền.
- Danh mục.
- Ghi chú tùy chọn.

### QT09. Danh mục dịch vụ

Cấu trúc ba cấp:
- Cấp 1: Nhóm dịch vụ.
- Cấp 2: Dịch vụ.
- Cấp 3: Phân loại và đơn giá.

Cấp 3 không bắt buộc.

Tám nhóm mặc định:
1. Gội thư giãn.
2. Cắt & tạo kiểu.
3. Uốn tóc.
4. Duỗi tóc.
5. Nhuộm tóc.
6. Chăm sóc & phục hồi.
7. Nâng cấp.
8. Chỉnh sửa tóc.

Nguyên tắc:
- Người dùng tự tạo danh mục theo menu thực tế.
- Không lập trình cứng bảng giá.
- Thêm, sửa, ẩn và sắp xếp danh mục.
- Cho phép nhiều phân loại của một dịch vụ.
- Mỗi lựa chọn có một giá mặc định hiện hành.
- Cho phép chỉnh giá và số lượng khi ghi thu.
- Nâng cấp là dịch vụ độc lập.
- Chọn nhiều dịch vụ thuộc nhiều nhóm.
- Tìm kiếm nhanh theo tên.
- Giữ nguyên tên và giá trong giao dịch lịch sử.
- Báo cáo theo nhóm, dịch vụ và phân loại.
- Không quản lý bảng giá khuyến mại riêng.

### QT10. Hồ sơ khách hàng

Thông tin thủ công:
- Tên khách hàng.
- Số điện thoại không bắt buộc.
- Đánh dấu khách quen.
- Ghi chú chung.
- Kênh chăm sóc.

Kênh chăm sóc:
- Zalo.
- Facebook.
- Điện thoại.
- Khác.
- Cho phép chọn nhiều kênh.
- Tên tài khoản riêng nếu khác tên chính.
- Không cần nhập lại nếu trùng tên chính.

Thông tin tự động:
- Tổng chi tiêu.
- Tổng lượt đến.
- Lần đến đầu tiên trên app.
- Lần đến gần nhất.
- Lịch sử dịch vụ.
- Thẻ dịch vụ và số lượt còn lại.

Nguyên tắc:
- Một khách hàng có một hồ sơ.
- Tìm kiếm theo tên chính, tên tài khoản và SĐT.
- Cho phép giao dịch không gắn khách hàng.
- Giao dịch không gắn khách hiển thị là khách lẻ.
- Không tạo hồ sơ khách lẻ dùng chung.
- Có ghi chú kỹ thuật riêng từng lần phục vụ.
- Không yêu cầu ảnh khách hàng.
- Không quản lý nguồn khách hàng.
- Không quản lý địa chỉ, giới tính và ngày sinh riêng.
- Thông tin nhận diện bổ sung lưu trong ghi chú.

### QT11. Báo cáo kinh doanh

Báo cáo tài chính:
- Doanh thu thực thu.
- Chi phí.
- Chênh lệch thu chi.
- Thực thu từng ngày.
- Thực thu bình quân/ngày.
- Thực thu bình quân/ngày có doanh thu.
- Ngày doanh thu cao nhất và thấp nhất.
- Số ngày không có doanh thu.
- KPI doanh thu tháng.

Báo cáo dịch vụ:
- Doanh thu từng nhóm.
- Doanh thu từng dịch vụ và phân loại.
- Số lượt thực hiện.
- Tỷ trọng doanh thu.

Báo cáo khách hàng:
- Tổng lượt khách.
- Lượt khách bình quân/ngày.
- Khách mới.
- Khách quay lại.
- Khách lẻ chưa xác định.
- Thực thu bình quân/lượt.

Thời gian:
- Ngày.
- Tuần.
- Tháng.
- Năm.
- Khoảng thời gian tùy chọn.
- So sánh kỳ trước.
- Kỳ hiện tại tính bình quân theo ngày đã qua, bao gồm ngày hiện tại.

Sao chép báo cáo:
- Văn bản tổng hợp dễ đọc.
- Phục vụ phân tích bằng ChatGPT.
- Không chứa thông tin nhận diện khách hàng.
- Không cần tích hợp AI.

### QT12. Sao lưu và bảo vệ dữ liệu

- Sao lưu toàn bộ dữ liệu trong một file JSON.
- Cho phép lưu file trên iCloud Drive.
- Hiển thị thời điểm sao lưu gần nhất.
- Nhắc nếu quá 7 ngày chưa sao lưu.
- Kiểm tra tính hợp lệ trước khi khôi phục.
- Xác nhận trước khi thay thế dữ liệu.
- Tạo bản sao dự phòng trước khi khôi phục.
- Cho phép xuất dữ liệu CSV.
- Có phiên bản cấu trúc dữ liệu.
- Nâng cấp không làm mất dữ liệu.
- Không phụ thuộc vào ChatGPT khi vận hành.
- Không cam kết IndexedDB lưu trữ vĩnh viễn.

## 6. THIẾT KẾ GIAO DIỆN

### 6.1. Điều hướng

Năm mục dưới cùng:
1. Thu chi.
2. Khách hàng.
3. Thêm mới (+).
4. Báo cáo.
5. Khác.

Mặc định mở màn hình Thu chi.

### 6.2. Phong cách

- Đơn giản.
- Dễ thương.
- Nhẹ nhàng.
- Tinh tế.
- Ít chữ.
- Ít thao tác.
- Ưu tiên sử dụng bằng một tay.
- Biểu tượng trực quan.
- Không sử dụng ảnh đại diện khách hàng.
- Sử dụng chữ cái đầu tên khách.

### 6.3. Màu giao diện

Sáu theme:
- Olive, mặc định.
- Hồng phấn.
- Tím lavender.
- Xanh pastel.
- Be caramel.
- Xanh ngọc.

Cho phép đổi màu trong Cài đặt.
Tiền thu luôn màu xanh.
Tiền chi luôn màu đỏ.

### 6.4. Màn hình Thu chi

- Tổng thu tháng.
- Tổng chi tháng.
- Chênh lệch thu chi.
- Lịch tháng không đường kẻ.
- Không chia ô cứng.
- Hiển thị thu chi từng ngày.
- Ngày không phát sinh để trống tiền.
- Ngày đang chọn có vòng tròn màu theme.
- Chạm ngày để xem giao dịch.
- Chuyển tháng trước và sau.
- Không đưa KPI và biểu đồ lên màn hình chính.

### 6.5. Thêm mới và Ghi thu

Nút cộng mở bốn lựa chọn:
- Ghi thu.
- Ghi chi.
- Bán thẻ.
- Đặt lịch.

Ghi thu:
- Ngày mặc định là hôm nay.
- Mặc định khách lẻ.
- Chọn khách hàng nếu cần.
- Chọn nhiều dịch vụ.
- Chỉnh giá và số lượng.
- Tự động cộng tiền.
- Chỉnh trực tiếp thực thu.
- Ghi chú kỹ thuật tùy chọn.
- Lưu giao dịch.

Chọn dịch vụ:
- Chuyển nhanh giữa các nhóm.
- Hiển thị dịch vụ và phân loại rõ ràng.
- Hạn chế thao tác mở từng cấp.
- Có tìm kiếm.
- Chọn nhiều dịch vụ.
- Hiển thị số dịch vụ đã chọn và tổng tiền.

### 6.6. Ghi chi

- Nhập số tiền.
- Chọn danh mục bằng biểu tượng.
- Ngày mặc định hôm nay.
- Ghi chú tùy chọn.
- Lưu khoản chi.

### 6.7. Danh sách khách hàng

- Tìm kiếm nhanh.
- Lọc khách quen.
- Lọc khách có thẻ.
- Lọc theo kênh chăm sóc.
- Mặc định sắp xếp lần đến gần nhất.
- Cho phép sắp xếp theo tên.
- Hiển thị tên, kênh, ghi chú ngắn.
- Hiển thị lượt đến và lần đến gần nhất.
- Hiển thị số lượt thẻ còn lại nếu có.

### 6.8. Hồ sơ khách hàng

- Thông tin nhận diện.
- Kênh chăm sóc.
- Ghi chú chung.
- Tổng chi tiêu.
- Tổng lượt đến.
- Lần đầu và lần gần nhất.
- Nút ghi thu.
- Nút đặt lịch.
- Tab Lịch sử.
- Tab Thẻ dịch vụ.
- Lịch sử mới nhất hiển thị trước.
- Sử dụng thẻ trực tiếp từ hồ sơ.

### 6.9. Báo cáo

Ba tab:
- Tài chính.
- Dịch vụ.
- Khách hàng.

Mặc định tài chính tháng hiện tại.
Có biểu đồ thực thu từng ngày.
Có tiến độ KPI.
Có chức năng sao chép báo cáo.

### 6.10. Lịch hẹn

- Lịch tuần kết hợp danh sách từng ngày.
- Ngày có hẹn đánh dấu bằng chấm nhỏ.
- Hiển thị giờ, khách hàng và dịch vụ.
- Cho phép chuyển ngày.
- Tạo giao dịch trực tiếp.
- Không chia khung giờ phức tạp.

### 6.11. Mục Khác

Quản lý:
- Lịch hẹn.
- Danh mục dịch vụ.
- Danh mục chi phí.
- Thẻ dịch vụ.

Cá nhân hóa:
- Màu giao diện.
- Mục tiêu doanh thu.

Dữ liệu và an toàn:
- Sao lưu.
- Khôi phục.
- Xuất CSV.
- Thùng rác.

Ứng dụng:
- Thông tin phiên bản.

## 7. CHUYỂN ĐỔI DỮ LIỆU

- Không bắt buộc nhập lịch sử từ EasySalon.
- Người dùng tạo khách hàng thủ công.
- Tổng chi tiêu bắt đầu từ dữ liệu mới.
- Khách quen cũ được đánh dấu thủ công.
- Không tạo giao dịch lịch sử giả.
- Cần xử lý thẻ còn lượt từ hệ thống cũ mà không ghi nhận doanh thu lần hai.
- Cách nhập thẻ chuyển tiếp sẽ được xác định trong đặc tả kỹ thuật.
- Vận hành song song trước khi chuyển chính thức.

## 8. NGUYÊN TẮC PHÁT TRIỂN

- Không tự ý thay đổi quyết định nghiệp vụ.
- Không biến đề xuất thành quyết định đã chốt.
- Không tự tạo số liệu kinh doanh.
- Không tự tạo bảng giá chính thức.
- Không thêm tính năng ngoài phạm vi nếu chưa được duyệt.
- Ưu tiên đơn giản trong thao tác.
- Đảm bảo toàn vẹn dữ liệu.
- Tách dữ liệu thật khỏi dữ liệu thử nghiệm.
- Kiểm thử từng module.
- Quản lý phiên bản rõ ràng.
- Mỗi lần cập nhật phải bảo toàn dữ liệu.
- Cập nhật tài liệu khi thay đổi quyết định.
- Chỉ sử dụng chính thức sau khi kiểm thử đạt yêu cầu.

## 9. CÁC VẤN ĐỀ KỸ THUẬT CẦN HOÀN THIỆN

- Cấu trúc database và quan hệ dữ liệu.
- Giao dịch nguyên tử giữa thu chi và thẻ.
- Quy tắc làm tròn phân bổ doanh thu.
- Phân loại khách mới và khách quay lại.
- Xử lý giao dịch chỉ bán thẻ khi tính bình quân/lượt.
- Nhập thẻ còn lượt từ hệ thống cũ.
- Hoàn tiền và hủy thẻ.
- Khôi phục giao dịch có liên kết.
- Kiểm tra file sao lưu.
- Sao lưu trước khi khôi phục.
- Nâng cấp phiên bản database.
- Kiểm thử cài đặt lại và mất thiết bị.
- Kiểm thử bảo mật và dữ liệu đầu vào.
- Kiểm thử trên iPhone thực tế.

Các nội dung này không được coi là đã hoàn thành chỉ vì có trong tài liệu.

## 10. QUẢN LÝ DỰ ÁN

Repository thử nghiệm:
hombeauty-poc

Repository chính thức:
hombeauty-app

Tài liệu nền tảng:
- MASTER_CONTEXT.md
- TECHNICAL_SPEC.md
- ROADMAP.md

Thứ tự ưu tiên:
1. Quyết định mới nhất của chủ dự án.
2. Master Context hiện hành.
3. Đặc tả kỹ thuật.
4. Lộ trình phát triển.
5. Tài liệu và phiên bản lịch sử.

Mục tiêu cuối cùng:
Một ứng dụng thực sự sử dụng được, đơn giản,
ổn định, an toàn dữ liệu và có thể duy trì lâu dài.

END OF MASTER CONTEXT V1.0
