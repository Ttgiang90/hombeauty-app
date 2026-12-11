# HÔM BEAUTY – DEVELOPMENT ROADMAP V1.0

Ngày: 12/12/2026
Repository: hombeauty-app
Mục tiêu phát hành: V1.0

Tài liệu tham chiếu:
- MASTER_CONTEXT.md
- TECHNICAL_SPEC.md

## 1. NGUYÊN TẮC TRIỂN KHAI

- Phát triển từng module.
- Kiểm thử trước khi chuyển module tiếp theo.
- Ưu tiên tính toàn vẹn dữ liệu.
- Không đánh đổi an toàn để lấy tốc độ.
- Không mở rộng phạm vi tùy tiện.
- Không lập trình cứng bảng giá.
- Không sử dụng dữ liệu khách hàng thật để thử nghiệm.
- Bảo toàn dữ liệu khi cập nhật.
- Ưu tiên trải nghiệm trên iPhone.
- Giảm số thao tác thủ công khi triển khai.
- Duy trì tài liệu cùng mã nguồn.
- Chỉ đánh dấu hoàn thành khi có kết quả kiểm thử.

## 2. GIAI ĐOẠN ĐÃ HOÀN THÀNH

### Khảo sát và thiết kế

- [x] Khảo sát EasySalon.
- [x] Khảo sát Sổ thu chi.
- [x] Xác định mục tiêu sản phẩm.
- [x] Xác định phạm vi quản lý.
- [x] Thống nhất 12 quy tắc nghiệp vụ.
- [x] Thống nhất thiết kế tổng thể.
- [x] Thống nhất điều hướng.
- [x] Thống nhất sáu theme.

### POC 01

- [x] GitHub Pages.
- [x] Cài đặt PWA trên iPhone.
- [x] IndexedDB.
- [x] Hoạt động ngoại tuyến.
- [x] Ghi dữ liệu ngoại tuyến.
- [x] Duy trì dữ liệu khi đóng mở.
- [x] Cập nhật không mất dữ liệu.
- [x] Xuất JSON.
- [x] Lưu file trên iCloud Drive.
- [x] Khôi phục dữ liệu.
- [x] Kiểm tra dữ liệu sau khôi phục.

POC 01 V0.3 được giữ nguyên.
Không sử dụng POC để vận hành chính thức.

### Chuẩn bị dự án chính thức

- [x] Tạo repository hombeauty-app.
- [x] Tạo README.md.
- [x] Tạo MASTER_CONTEXT.md.
- [x] Tạo TECHNICAL_SPEC.md.
- [ ] Hoàn tất lưu ROADMAP.md.

## 3. MILESTONE 01 – V0.1

### FOUNDATION

Mục tiêu:
Xây dựng bộ khung ứng dụng chính thức.

Công việc:
- [ ] Khởi tạo cấu trúc mã nguồn.
- [ ] Xây dựng app shell.
- [ ] Thiết lập CSS cơ sở.
- [ ] Thiết lập sáu theme.
- [ ] Xây dựng thanh điều hướng.
- [ ] Xây dựng hệ thống chuyển màn hình.
- [ ] Khởi tạo IndexedDB riêng.
- [ ] Khởi tạo schema và index.
- [ ] Xây dựng module kiểm tra dữ liệu.
- [ ] Xây dựng module xử lý ngày và tiền.
- [ ] Xây dựng hệ thống migration.
- [ ] Thiết lập manifest.
- [ ] Thiết lập Service Worker.
- [ ] Tạo icon ứng dụng.
- [ ] Triển khai GitHub Pages.

Tiêu chí nghiệm thu:
- Mở được trên iPhone.
- Cài được dưới dạng PWA.
- Điều hướng hoạt động.
- Đổi theme và lưu lựa chọn.
- Database khởi tạo thành công.
- Mở được khi ngoại tuyến.
- Không ảnh hưởng dữ liệu POC.
- Không phát sinh lỗi nghiêm trọng.

## 4. MILESTONE 02 – V0.2

### CORE FINANCE

Mục tiêu:
Hoàn thành cuốn sổ thu chi cơ bản.

Công việc:
- [ ] Danh mục nhóm dịch vụ.
- [ ] Danh mục dịch vụ.
- [ ] Phân loại và đơn giá.
- [ ] Danh mục chi phí.
- [ ] Giao diện chọn dịch vụ.
- [ ] Ghi thu.
- [ ] Ghi chi.
- [ ] Chỉnh giá và số lượng.
- [ ] Chỉnh trực tiếp thực thu.
- [ ] Phân bổ doanh thu.
- [ ] Lịch tháng.
- [ ] Tổng thu và tổng chi.
- [ ] Chênh lệch thu chi.
- [ ] Chi tiết giao dịch từng ngày.
- [ ] Sửa giao dịch.
- [ ] Xóa mềm.
- [ ] Thùng rác.
- [ ] Khôi phục giao dịch.
- [ ] Audit log.

Tiêu chí nghiệm thu:
- Nhập thu chi nhanh và dễ hiểu.
- Chọn được nhiều dịch vụ.
- Tổng tiền tính chính xác.
- Phân bổ khớp thực thu.
- Lịch tháng hiển thị đúng.
- Thay đổi giá không ảnh hưởng lịch sử.
- Sửa và xóa cập nhật đúng số liệu.
- Không tạo giao dịch trùng.
- Dữ liệu tồn tại sau khi đóng mở app.

## 5. MILESTONE 03 – V0.3

### CUSTOMER NOTEBOOK

Mục tiêu:
Hoàn thành sổ tay chăm sóc khách hàng.

Công việc:
- [ ] Tạo hồ sơ khách hàng.
- [ ] Sửa hồ sơ khách hàng.
- [ ] Đánh dấu khách quen.
- [ ] Ghi chú chung.
- [ ] Quản lý nhiều kênh chăm sóc.
- [ ] Tên tài khoản riêng từng kênh.
- [ ] Tìm kiếm có dấu và không dấu.
- [ ] Tìm kiếm theo SĐT.
- [ ] Bộ lọc khách hàng.
- [ ] Sắp xếp danh sách.
- [ ] Liên kết giao dịch với khách.
- [ ] Giao dịch khách lẻ.
- [ ] Gắn khách vào giao dịch cũ.
- [ ] Lịch sử dịch vụ.
- [ ] Ghi chú kỹ thuật từng lần.
- [ ] Tổng chi tiêu.
- [ ] Tổng lượt đến.
- [ ] Lần đầu và lần gần nhất.
- [ ] Ghi thu trực tiếp từ hồ sơ.

Tiêu chí nghiệm thu:
- Không bắt buộc số điện thoại.
- Nhận diện được khách qua nhiều kênh.
- Không tự gộp khách trùng tên.
- Lịch sử dịch vụ đầy đủ.
- Tổng chi tiêu chính xác.
- Không tính trùng lượt khách.
- Khách lẻ không tạo hồ sơ giả.

## 6. MILESTONE 04 – V0.4

### SERVICE CARDS

Mục tiêu:
Quản lý thẻ dịch vụ trả trước.

Công việc:
- [ ] Bán thẻ.
- [ ] Số lượt mua tùy chỉnh.
- [ ] Số lượt tặng tùy chỉnh.
- [ ] Thời hạn tùy chọn.
- [ ] Sử dụng thẻ.
- [ ] Sử dụng kèm dịch vụ phát sinh.
- [ ] Hiển thị số lượt còn lại.
- [ ] Lịch sử sử dụng.
- [ ] Sao chép thông tin gửi khách.
- [ ] Danh sách khách còn thẻ.
- [ ] Nhập thẻ chuyển tiếp.
- [ ] Xóa và khôi phục lượt sử dụng.
- [ ] Kiểm soát thẻ hết lượt.
- [ ] Kiểm soát thẻ hết hạn.
- [ ] Hoàn tiền và hủy thẻ.

Điều kiện:
Xác nhận nghiệp vụ hoàn tiền,
hủy thẻ và các trường hợp liên quan
trước khi triển khai chức năng tương ứng.

Tiêu chí nghiệm thu:
- Hỗ trợ thẻ 10+1 và số lượt tùy chỉnh.
- Doanh thu ghi nhận tại ngày bán.
- Không ghi doanh thu lần hai khi dùng.
- Không có số lượt âm.
- Không mất lượt khi giao dịch lỗi.
- Thẻ chuyển tiếp không tạo doanh thu giả.
- Sửa, xóa và khôi phục nhất quán.

## 7. MILESTONE 05 – V0.5

### APPOINTMENTS

Mục tiêu:
Hoàn thành sổ lịch hẹn đơn giản.

Công việc:
- [ ] Lịch tuần.
- [ ] Danh sách lịch hẹn theo ngày.
- [ ] Tạo lịch hẹn.
- [ ] Sửa lịch hẹn.
- [ ] Đổi ngày và giờ.
- [ ] Hủy lịch.
- [ ] Đặt lịch từ hồ sơ khách.
- [ ] Tạo giao dịch từ lịch hẹn.
- [ ] Hoàn thành lịch tự động.
- [ ] Xử lý giao dịch liên kết bị xóa.

Tiêu chí nghiệm thu:
- Đặt lịch nhanh.
- Nhận diện rõ ngày có hẹn.
- Không cần khai báo thời lượng.
- Không tính doanh thu khi đặt lịch.
- Không tạo giao dịch trùng.
- Trạng thái lịch hẹn chính xác.

## 8. MILESTONE 06 – V0.6

### BUSINESS REPORTS

Mục tiêu:
Hoàn thành hệ thống báo cáo kinh doanh.

Công việc:
- [ ] Báo cáo tài chính.
- [ ] Thực thu từng ngày.
- [ ] Biểu đồ thực thu.
- [ ] Bình quân doanh thu/ngày.
- [ ] Bình quân ngày có doanh thu.
- [ ] Ngày doanh thu cao nhất.
- [ ] Ngày doanh thu thấp nhất.
- [ ] Số ngày không có doanh thu.
- [ ] Báo cáo nhóm dịch vụ.
- [ ] Báo cáo dịch vụ chi tiết.
- [ ] Tỷ trọng doanh thu.
- [ ] Số lượt thực hiện dịch vụ.
- [ ] Báo cáo lượt khách.
- [ ] Khách mới và khách quay lại.
- [ ] Khách lẻ chưa xác định.
- [ ] Thực thu bình quân/lượt.
- [ ] KPI doanh thu tháng.
- [ ] Tiến độ KPI.
- [ ] Mức cần đạt mỗi ngày còn lại.
- [ ] Bộ lọc thời gian.
- [ ] So sánh kỳ trước.
- [ ] Sao chép báo cáo cho ChatGPT.

Tiêu chí nghiệm thu:
- Báo cáo khớp giao dịch gốc.
- Không tính trùng doanh thu thẻ.
- Không tính trùng lượt khách.
- KPI tính chính xác.
- Không gọi chênh lệch thu chi là lợi nhuận.
- Báo cáo sao chép không chứa dữ liệu
  nhận diện khách hàng.

## 9. MILESTONE 07 – V0.7

### DATA SAFETY

Mục tiêu:
Hoàn thiện bảo vệ và chuyển đổi dữ liệu.

Lưu ý:
Cơ chế bảo toàn dữ liệu được xây dựng
ngay từ Foundation.
Không đợi đến milestone này mới xử lý.

Công việc:
- [ ] Xuất JSON đầy đủ.
- [ ] Lưu file bên ngoài ứng dụng.
- [ ] Kiểm tra checksum.
- [ ] Kiểm tra cấu trúc backup.
- [ ] Kiểm tra liên kết dữ liệu.
- [ ] Kiểm tra phiên bản backup.
- [ ] Snapshot trước khôi phục.
- [ ] Khôi phục nguyên tử.
- [ ] Xử lý khôi phục thất bại.
- [ ] Nhắc sao lưu sau 7 ngày.
- [ ] Xuất CSV.
- [ ] Kiểm thử migration.
- [ ] Kiểm thử cập nhật PWA.
- [ ] Kiểm thử cài đặt mới.
- [ ] Kiểm thử khôi phục trên thiết bị khác.
- [ ] Đánh giá bảo mật origin.
- [ ] Đánh giá bảo vệ file sao lưu.
- [ ] Kiểm tra dữ liệu đầu vào.

Tiêu chí nghiệm thu:
- Khôi phục đúng dữ liệu đã xuất.
- File lỗi không làm hỏng dữ liệu.
- Cập nhật không làm mất dữ liệu.
- Không ghi đè dữ liệu khi kiểm tra lỗi.
- Không phụ thuộc thiết bị ban đầu
  nếu có bản sao lưu hợp lệ.
- Không đưa dữ liệu thật lên GitHub.

## 10. MILESTONE 08 – V0.8

### UI REFINEMENT

Mục tiêu:
Hoàn thiện trải nghiệm sử dụng thực tế.

Công việc:
- [ ] Rà soát toàn bộ giao diện.
- [ ] Tinh chỉnh khoảng cách.
- [ ] Tinh chỉnh typography.
- [ ] Tinh chỉnh biểu tượng.
- [ ] Kiểm tra sáu theme.
- [ ] Kiểm tra độ tương phản.
- [ ] Kiểm tra bàn phím iPhone.
- [ ] Kiểm tra safe-area.
- [ ] Kiểm tra thao tác một tay.
- [ ] Kiểm tra màn hình nhỏ.
- [ ] Kiểm tra màn hình lớn.
- [ ] Kiểm tra trạng thái dữ liệu rỗng.
- [ ] Kiểm tra danh sách dài.
- [ ] Giảm thao tác thừa.
- [ ] Tối ưu tốc độ.
- [ ] Hoàn thiện thông báo lỗi.

Tiêu chí nghiệm thu:
- Đơn giản và dễ thương.
- Không gây rối mắt.
- Không có thao tác thừa rõ rệt.
- Nhập giao dịch thuận tiện.
- Giao diện nhất quán.
- Chủ dự án xác nhận phù hợp.

## 11. MILESTONE 09 – V0.9

### RELEASE CANDIDATE

Mục tiêu:
Chuẩn bị phiên bản ứng viên phát hành.

Công việc:
- [ ] Kiểm thử tích hợp toàn bộ module.
- [ ] Kiểm thử các trường hợp bất thường.
- [ ] Đối chiếu báo cáo và giao dịch.
- [ ] Kiểm thử hoàn tiền.
- [ ] Kiểm thử sửa và xóa liên kết.
- [ ] Kiểm thử ngoại tuyến dài hơn.
- [ ] Kiểm thử cập nhật phiên bản.
- [ ] Kiểm thử khôi phục hoàn chỉnh.
- [ ] Hoàn tất đánh giá bảo mật.
- [ ] Giải quyết các vấn đề kỹ thuật mở.
- [ ] Sửa lỗi nghiêm trọng.
- [ ] Hoàn thiện hướng dẫn sử dụng.
- [ ] Hoàn thiện hướng dẫn sao lưu.
- [ ] Hoàn thiện hướng dẫn chuyển thiết bị.

Chỉ chuyển sang vận hành song song
khi các kiểm thử an toàn dữ liệu
và bảo mật cần thiết đã đạt.

## 12. VẬN HÀNH SONG SONG

- [ ] Sao lưu dữ liệu EasySalon nếu khả thi.
- [ ] Tạo danh mục dịch vụ thực tế.
- [ ] Tạo danh mục chi phí.
- [ ] Nhập khách hàng khi phát sinh.
- [ ] Nhập thẻ cũ còn lượt.
- [ ] Ghi nhận giao dịch thực tế.
- [ ] Đối chiếu thu chi hằng ngày.
- [ ] Đối chiếu lượt sử dụng thẻ.
- [ ] Đối chiếu báo cáo.
- [ ] Thực hiện sao lưu định kỳ.
- [ ] Ghi nhận lỗi và bất tiện.
- [ ] Sửa lỗi phát sinh.
- [ ] Đánh giá khả năng thay thế EasySalon.

Không bắt buộc nhập lịch sử cũ.

Thời gian vận hành song song
do chủ dự án xác nhận sau.

Không ngừng EasySalon chỉ vì
ứng dụng mới đã mở và chạy được.

## 13. MILESTONE 10 – V1.0

### OFFICIAL RELEASE

Điều kiện phát hành:
- [ ] Hoàn thành phạm vi Master Context.
- [ ] Hoàn thành kiểm thử bắt buộc.
- [ ] Không còn lỗi nghiêm trọng đã biết.
- [ ] Không có sai lệch doanh thu.
- [ ] Không có sai lệch lượt thẻ.
- [ ] Sao lưu và khôi phục đạt yêu cầu.
- [ ] Migration đạt yêu cầu.
- [ ] Bảo mật đạt yêu cầu.
- [ ] Vận hành song song đạt yêu cầu.
- [ ] Chủ dự án xác nhận chính thức.

Sau phát hành:
- Gắn tag V1.0.
- Lưu bản mã nguồn ổn định.
- Cập nhật README.
- Cập nhật tài liệu.
- Duy trì lịch sử thay đổi.
- Tiếp tục sao lưu dữ liệu định kỳ.

## 14. QUY TRÌNH MỖI PHIÊN BẢN

1. Xác định phạm vi.
2. Kiểm tra tài liệu hiện hành.
3. Viết mã nguồn.
4. Kiểm thử kỹ thuật.
5. Triển khai phiên bản thử nghiệm.
6. Kiểm thử trực tiếp trên iPhone.
7. Ghi nhận lỗi.
8. Sửa lỗi.
9. Kiểm thử lại.
10. Cập nhật tài liệu.
11. Xác nhận hoàn thành.
12. Chuyển milestone tiếp theo.

Không đánh dấu hoàn thành
chỉ vì đã viết xong mã nguồn.

## 15. PHÂN CÔNG

### Chủ dự án

- Xác nhận nghiệp vụ.
- Thực hiện thao tác GitHub khi cần.
- Kiểm thử trên iPhone.
- Đánh giá trải nghiệm thực tế.
- Báo lỗi và xác nhận kết quả.
- Quyết định phát hành chính thức.

### Trợ lý AI

- Phân tích nghiệp vụ.
- Thiết kế kiến trúc.
- Viết và rà soát mã nguồn.
- Xây dựng kịch bản kiểm thử.
- Hướng dẫn triển khai.
- Phân tích lỗi.
- Đề xuất phương án sửa.
- Duy trì tài liệu.
- Theo dõi tiến độ.
- Không tự ý thay đổi quyết định đã chốt.

## 16. TRẠNG THÁI HIỆN TẠI

Giai đoạn:
Hoàn thiện tài liệu nền tảng.

Milestone tiếp theo:
V0.1 – Foundation.

Chưa có mã nguồn ứng dụng chính thức.

Chưa đủ điều kiện nhập dữ liệu thật.

Không cam kết ngày phát hành
khi chưa có kết quả triển khai và kiểm thử.

Các mốc phiên bản là kế hoạch phát triển,
có thể điều chỉnh thứ tự kỹ thuật
nếu cần bảo đảm tính toàn vẹn dữ liệu.

END OF DEVELOPMENT ROADMAP V1.0
