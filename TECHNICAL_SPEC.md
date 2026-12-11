# HÔM BEAUTY – TECHNICAL SPECIFICATION V1.0

Ngày: 12/12/2026
Tham chiếu: MASTER_CONTEXT.md V1.0
Trạng thái: Đặc tả kỹ thuật trước triển khai.
Chưa phải ứng dụng đã hoàn thành.

## 1. KIẾN TRÚC HỆ THỐNG

- Progressive Web App (PWA).
- Local-first và offline-first.
- HTML5, CSS3, Vanilla JavaScript.
- JavaScript ES Modules.
- IndexedDB.
- Service Worker.
- Web App Manifest.
- GitHub Pages.
- Không sử dụng backend.
- Không sử dụng CDN bên ngoài.
- Không tích hợp dịch vụ theo dõi người dùng.
- Không truyền dữ liệu kinh doanh ra ngoài thiết bị.
- Ưu tiên iPhone và iOS Safari.
- Responsive cho iPad và máy tính.
- Không đồng bộ tự động giữa thiết bị.

## 2. CẤU TRÚC MÃ NGUỒN

hombeauty-app/
  README.md
  MASTER_CONTEXT.md
  TECHNICAL_SPEC.md
  ROADMAP.md
  index.html
  manifest.json
  sw.js

  css/
    base.css
    themes.css
    components.css
    screens.css

  js/
    app.js
    config.js
    router.js
    db.js
    migrations.js
    utils.js
    validation.js

    services/
      transactions.js
      expenses.js
      catalog.js
      customers.js
      cards.js
      appointments.js
      reports.js
      goals.js
      backup.js
      audit.js

    screens/
      calendar.js
      income.js
      expense.js
      customers.js
      customer-detail.js
      service-picker.js
      reports.js
      appointments.js
      settings.js
      catalog.js
      cards.js
      trash.js

  assets/
    icons/

  tests/

Cấu trúc file có thể điều chỉnh khi triển khai.
Không thay đổi nghiệp vụ đã chốt.

## 3. QUẢN LÝ PHIÊN BẢN

Tách riêng:
- APP_VERSION: phiên bản ứng dụng.
- DB_VERSION: phiên bản IndexedDB.
- BACKUP_VERSION: phiên bản định dạng sao lưu.
- CACHE_VERSION: phiên bản cache ngoại tuyến.

Nguyên tắc:
- Không xóa database khi cập nhật ứng dụng.
- Không thay đổi DB_VERSION nếu không cần migration.
- Không dùng cache cũ lẫn mã nguồn mới.
- Kiểm thử migration trước khi phát hành.
- Mỗi phiên bản có nội dung thay đổi rõ ràng.
- V1.0 chỉ phát hành sau khi đạt kiểm thử.

## 4. CƠ SỞ DỮ LIỆU

Tên database đề xuất:
HomBeautyApp

Phiên bản schema khởi tạo:
1

Không sử dụng database HomBeautyPOC.

### 4.1. Quy ước dữ liệu chung

- ID duy nhất, ưu tiên crypto.randomUUID().
- Tiền tệ: VND.
- Lưu tiền dưới dạng số nguyên.
- Không dùng số thực cho phép tính tiền.
- Kiểm tra Number.isSafeInteger().
- Ngày nghiệp vụ: YYYY-MM-DD.
- Giờ lịch hẹn: HH:mm.
- Timestamp kỹ thuật: ISO 8601 UTC.
- Múi giờ nghiệp vụ: Asia/Ho_Chi_Minh.
- Không dùng ngày UTC thay cho ngày địa phương.
- Số điện thoại lưu dạng chuỗi.
- Các trường tùy chọn có thể để null.
- Không dùng tên làm khóa liên kết.
- Không lưu dữ liệu tổng hợp nếu có thể tính lại.

Các bản ghi có thể chỉnh sửa cần:
- id
- createdAt
- updatedAt

Bản ghi hỗ trợ xóa mềm có thêm:
- deletedAt

### 4.2. Object stores

Danh sách đề xuất:
1. customers
2. serviceGroups
3. services
4. serviceVariants
5. transactions
6. transactionItems
7. expenseCategories
8. expenses
9. cards
10. cardUsages
11. appointments
12. monthlyGoals
13. settings
14. auditLogs
15. restoreSnapshots

Các store bổ sung phục vụ kỹ thuật,
không làm tăng số màn hình người dùng.

## 5. DATA MODEL

### 5.1. customers

- id
- name
- phone
- isKnownCustomer
- channels
- note
- createdAt
- updatedAt
- deletedAt

channels là danh sách:
- type: zalo, facebook, phone, other
- accountName: tên tài khoản nếu khác tên chính

Không lưu tổng chi tiêu hoặc tổng lượt đến
như dữ liệu gốc.

Các chỉ số được tính từ giao dịch hợp lệ.

### 5.2. serviceGroups

- id
- name
- sortOrder
- isActive
- createdAt
- updatedAt

Khởi tạo tám nhóm theo Master Context.

### 5.3. services

- id
- groupId
- name
- defaultPrice
- sortOrder
- isActive
- createdAt
- updatedAt

### 5.4. serviceVariants

- id
- serviceId
- name
- defaultPrice
- sortOrder
- isActive
- createdAt
- updatedAt

Phân loại không bắt buộc.

Dịch vụ có thể có giá mặc định riêng
và các phân loại có đơn giá riêng.

Không bắt buộc mọi dịch vụ có phân loại.

### 5.5. transactions

- id
- customerId
- businessDate
- type
- isVisit
- subtotal
- receivedAmount
- note
- appointmentId
- relatedTransactionId
- createdAt
- updatedAt
- deletedAt

type:
- service
- card_sale
- refund

customerId có thể null.

isVisit xác định có phục vụ thực tế hay không.

receivedAmount:
- Số tiền thực thu.
- Có thể bằng 0.
- Giao dịch hoàn tiền lưu số tiền dương,
  nhưng được tính âm trong báo cáo.

relatedTransactionId:
- Liên kết giao dịch gốc khi hoàn tiền.

### 5.6. transactionItems

- id
- transactionId
- groupId
- serviceId
- variantId
- groupNameSnapshot
- serviceNameSnapshot
- variantNameSnapshot
- quantity
- unitPrice
- lineTotal
- allocatedRevenue
- cardUsageId
- createdAt
- updatedAt

Snapshot bảo toàn tên và giá lịch sử.

Thay đổi danh mục không làm thay đổi
giao dịch đã lưu.

Dịch vụ sử dụng thẻ có doanh thu bằng 0.

### 5.7. expenseCategories

- id
- name
- icon
- sortOrder
- isActive
- createdAt
- updatedAt

Khởi tạo tám danh mục theo Master Context.

### 5.8. expenses

- id
- businessDate
- categoryId
- categoryNameSnapshot
- amount
- note
- createdAt
- updatedAt
- deletedAt

### 5.9. cards

- id
- customerId
- serviceId
- variantId
- groupId
- serviceNameSnapshot
- purchasedSessions
- bonusSessions
- openingUsedSessions
- saleTransactionId
- purchaseDate
- expiryDate
- isTransferred
- status
- note
- createdAt
- updatedAt

status:
- active
- cancelled

Trạng thái hết lượt và hết hạn
được xác định từ dữ liệu hiện tại.

Không lưu số lượt còn lại như dữ liệu gốc.

### 5.10. cardUsages

- id
- cardId
- transactionId
- sessionsUsed
- businessDate
- note
- createdAt
- updatedAt
- deletedAt

### 5.11. appointments

- id
- customerId
- guestName
- businessDate
- startTime
- plannedServices
- note
- status
- transactionId
- createdAt
- updatedAt
- deletedAt

status:
- pending
- completed
- cancelled

Cho phép đặt lịch bằng tên khách
khi chưa có hồ sơ.

### 5.12. monthlyGoals

- id
- month
- targetAmount
- createdAt
- updatedAt

month có định dạng YYYY-MM.

Mỗi tháng chỉ có một mục tiêu.

### 5.13. settings

- key
- value
- updatedAt

Ví dụ:
- theme
- lastBackupAt
- firstLaunchAt
- installationId

### 5.14. auditLogs

- id
- entityType
- entityId
- action
- before
- after
- createdAt

action:
- create
- update
- delete
- restore
- refund
- cancel

Lưu lịch sử chỉnh sửa cần thiết.

Không ghi dữ liệu nhạy cảm vào console.

### 5.15. restoreSnapshots

- id
- createdAt
- reason
- payload

Lưu bản sao dữ liệu trước khi khôi phục.

Không sao lưu lồng các restoreSnapshots
vào payload của snapshot mới.

Snapshot nội bộ không thay thế
file sao lưu bên ngoài thiết bị.

## 6. INDEX VÀ LIÊN KẾT

Tạo index phù hợp cho:
- Ngày giao dịch.
- Ngày khoản chi.
- ID khách hàng.
- ID nhóm dịch vụ.
- ID dịch vụ.
- ID giao dịch.
- ID thẻ.
- Ngày lịch hẹn.
- Tháng KPI.

Quan hệ dữ liệu được kiểm tra ở tầng ứng dụng.

IndexedDB không tự thực thi foreign key.

Không xóa cứng danh mục đang được tham chiếu.

Ưu tiên ẩn hoặc vô hiệu hóa danh mục cũ.

## 7. GIAO DỊCH NGUYÊN TỬ

Các thao tác liên quan nhiều store
phải dùng chung IndexedDB transaction.

Ví dụ:
- Ghi thu và chi tiết dịch vụ.
- Bán thẻ và tạo thẻ.
- Sử dụng thẻ và ghi lịch sử.
- Xóa giao dịch và hoàn lại lượt thẻ.
- Tạo giao dịch từ lịch hẹn.
- Khôi phục giao dịch đã xóa.
- Lưu audit log tương ứng.

Nếu một bước lỗi:
- Hủy toàn bộ thao tác.
- Không lưu dữ liệu dở dang.
- Hiển thị thông báo lỗi.
- Giữ nội dung người dùng đang nhập.

Chỉ báo thành công khi transaction hoàn tất.

Chống bấm lưu nhiều lần.
Không tạo giao dịch trùng do double tap.

## 8. QUY TẮC TÍNH TIỀN

### 8.1. Tổng tiền dịch vụ

lineTotal = quantity * unitPrice

subtotal = tổng lineTotal

receivedAmount mặc định bằng subtotal.

Cho phép người dùng sửa thực thu.

Không chấp nhận số tiền âm
trong giao dịch thu thông thường.

### 8.2. Phân bổ doanh thu

Chỉ phân bổ cho các dòng dịch vụ
có giá trị tính tiền hợp lệ.

Không phân bổ tiền vào dòng dùng thẻ.

Tính tỷ trọng dựa trên lineTotal.

allocatedRevenue =
receivedAmount * lineTotal / subtotal

Làm tròn xuống từng dòng.
Phân bổ phần dư theo phần lẻ lớn nhất.
Dùng thứ tự dòng ổn định khi bằng nhau.

Tổng allocatedRevenue phải bằng receivedAmount.

Nếu subtotal bằng 0 và thực thu bằng 0:
- Tất cả phân bổ bằng 0.

Nếu subtotal bằng 0 nhưng thực thu lớn hơn 0:
- Yêu cầu bổ sung dòng dịch vụ có giá trị.
- Không chia cho 0.
- Không tự phân loại doanh thu tùy tiện.

### 8.3. Doanh thu

Doanh thu kỳ =
tổng thực thu dịch vụ
+ tổng thực thu bán thẻ
- tổng hoàn tiền.

Chỉ tính bản ghi chưa bị xóa.

### 8.4. Chi phí

Chi phí kỳ =
tổng khoản chi hợp lệ trong kỳ.

### 8.5. Chênh lệch thu chi

Chênh lệch = doanh thu - chi phí.

Không gọi đây là lợi nhuận kế toán.

## 9. THẺ DỊCH VỤ

### 9.1. Bán thẻ

Tổng lượt =
purchasedSessions + bonusSessions.

Tạo giao dịch bán thẻ và bản ghi thẻ
trong cùng một transaction.

Doanh thu thuộc nhóm dịch vụ của thẻ.

Bán thẻ không mặc định tính lượt khách.

### 9.2. Sử dụng thẻ

Đã sử dụng =
openingUsedSessions
+ tổng cardUsages hợp lệ.

Còn lại = tổng lượt - đã sử dụng.

Kiểm tra:
- Thẻ thuộc đúng khách hàng.
- Thẻ chưa bị hủy.
- Còn đủ lượt.
- Không vượt ngày hết hạn nếu có.
- Dịch vụ phù hợp với thẻ.

Tạo giao dịch phục vụ thực thu 0
nếu khách chỉ sử dụng thẻ.

Nếu có dịch vụ phát sinh:
- Ghi nhận chung một lần phục vụ.
- Chỉ thu tiền phần phát sinh.

### 9.3. Thẻ chuyển tiếp

Hỗ trợ nhập thẻ đã bán trước khi dùng app.

Ghi:
- Khách hàng.
- Dịch vụ.
- Số lượt mua.
- Số lượt tặng.
- Số lượt đã dùng trước đây.
- Ngày mua nếu biết.
- Ngày hết hạn nếu có.

Đánh dấu isTransferred.

Không tạo doanh thu bán thẻ mới.
Không tạo lịch sử phục vụ giả.

### 9.4. Bảo toàn lượt thẻ

Không cho phép số lượt âm.

Xóa lượt sử dụng:
- Xóa mềm cardUsage liên quan.
- Tự động khôi phục lượt còn lại.

Khôi phục lượt đã xóa:
- Kiểm tra lại số lượt khả dụng.
- Từ chối nếu vượt số lượt còn lại.

Không xóa giao dịch bán thẻ
khi thẻ đã có lượt sử dụng hợp lệ.

Chính sách hoàn tiền và hủy thẻ
đã sử dụng cần được xác nhận riêng
trước khi triển khai chức năng này.

## 10. KHÁCH HÀNG

### 10.1. Tìm kiếm

Hỗ trợ:
- Tên chính.
- Tên tài khoản Zalo.
- Tên tài khoản Facebook.
- Số điện thoại.

Tìm kiếm không phân biệt hoa thường.
Hỗ trợ tiếng Việt không dấu.
Chuẩn hóa khoảng trắng.

Không tự động gộp khách trùng tên.

Cảnh báo trùng thông tin nếu cần.

### 10.2. Khách lẻ

customerId = null.

Không tạo hồ sơ khách lẻ dùng chung.

Cho phép gắn khách hàng sau khi lưu.

### 10.3. Tổng chi tiêu

Tổng tiền thực thu gắn khách hàng,
bao gồm bán thẻ và trừ hoàn tiền.

Không cộng lại tiền khi dùng thẻ.

Chỉ tính dữ liệu được ghi nhận trên app.

### 10.4. Lượt đến

Đếm giao dịch có isVisit = true.

Không tính giao dịch hoàn tiền.
Không tính giao dịch chỉ mua thẻ.

Nhiều dịch vụ trong một giao dịch
chỉ tính một lượt.

### 10.5. Phân loại khách

Đề xuất kỹ thuật:
- Khách mới: lần phục vụ đầu tiên,
  chưa được đánh dấu khách quen cũ.
- Khách quay lại: có lịch sử phục vụ
  trước đó hoặc là khách quen cũ.
- Khách lẻ: chưa đủ thông tin phân loại.

Tính theo thời điểm giao dịch.

Không tự suy diễn khách lẻ là khách mới.

Cần kiểm thử và xác nhận cách xử lý
khi sửa lịch sử hoặc đánh dấu khách quen.

## 11. LỊCH HẸN

Lịch hẹn không tạo doanh thu.

Khi tạo giao dịch từ lịch hẹn:
- Điền sẵn khách hàng.
- Điền dịch vụ dự kiến nếu có.
- Cho phép chỉnh sửa trước khi lưu.

Chỉ chuyển completed sau khi
giao dịch phục vụ lưu thành công.

Không tạo nhiều giao dịch hoàn thành
cho cùng một lịch hẹn.

Nếu xóa giao dịch liên kết:
- Kiểm tra lại trạng thái lịch hẹn.
- Cho phép chuyển về pending.

## 12. SỬA, XÓA VÀ HOÀN TIỀN

### 12.1. Sửa

- Kiểm tra dữ liệu đầu vào.
- Cập nhật chi tiết liên quan.
- Tính lại phân bổ doanh thu.
- Kiểm tra ảnh hưởng tới thẻ.
- Lưu audit log.

### 12.2. Xóa mềm

Gán deletedAt.

Không tính bản ghi đã xóa vào báo cáo.

Hiển thị trong thùng rác.

Không xóa cứng dữ liệu liên kết
trong phiên bản đầu tiên.

### 12.3. Khôi phục

Kiểm tra toàn bộ liên kết.

Kiểm tra lượt thẻ.

Khôi phục đồng bộ các bản ghi liên quan.

Không khôi phục nếu gây sai lệch dữ liệu.

### 12.4. Hoàn tiền

Tạo giao dịch refund riêng.

Liên kết giao dịch gốc.

Ngày nghiệp vụ là ngày hoàn tiền thực tế.

Tổng hoàn tiền không vượt
số tiền đã thu của giao dịch gốc.

Phân bổ hoàn tiền theo doanh thu gốc.

Không tính hoàn tiền là lượt khách.

Không tự động hoàn lượt thẻ
nếu chưa xác định nghiệp vụ tương ứng.

## 13. BÁO CÁO

Tính trực tiếp từ dữ liệu hợp lệ.

Không duy trì bộ đếm doanh thu độc lập.

### 13.1. Khoảng thời gian

- Ngày.
- Tuần.
- Tháng.
- Năm.
- Tùy chọn.

Đề xuất tuần bắt đầu thứ Hai.

Ngày đầu và ngày cuối được tính bao gồm.

Không tính ngày tương lai
vào bình quân kỳ hiện tại.

### 13.2. Tài chính

- Doanh thu.
- Chi phí.
- Chênh lệch thu chi.
- Thực thu từng ngày.
- Thực thu bình quân/ngày.
- Bình quân/ngày có doanh thu dương.
- Ngày cao nhất và thấp nhất.
- Số ngày không có doanh thu.

Bình quân/ngày =
doanh thu / số ngày hợp lệ trong kỳ.

Ngày không phát sinh thu vẫn được tính
trong bình quân theo lịch.

### 13.3. Dịch vụ

Tổng hợp allocatedRevenue theo:
- Nhóm.
- Dịch vụ.
- Phân loại.

Số lượt thực hiện tính theo quantity.

Dịch vụ dùng thẻ và miễn phí
vẫn được tính số lượt thực hiện.

Bán thẻ chỉ tính doanh thu,
không tính số lượt dịch vụ thực hiện.

### 13.4. Khách hàng

- Tổng lượt phục vụ.
- Lượt khách/ngày.
- Khách mới.
- Khách quay lại.
- Khách lẻ.
- Thực thu bình quân/lượt.

Đề xuất thực thu bình quân/lượt:
Tổng thực thu gắn với lần phục vụ
chia tổng lượt phục vụ.

Không đưa giao dịch chỉ bán thẻ
vào tử số của chỉ số này.

Tránh hiểu sai chỉ số do bán thẻ trả trước.

### 13.5. KPI

Tỷ lệ hoàn thành =
doanh thu tháng / mục tiêu * 100.

Còn thiếu =
max(0, mục tiêu - doanh thu).

Cần đạt mỗi ngày =
còn thiếu / số ngày còn lại.

Số ngày còn lại bao gồm ngày hiện tại.

Nếu đã hết tháng:
- Không chia cho 0.
- Hiển thị kết quả cuối kỳ.

Nếu chưa đặt mục tiêu:
- Không hiển thị tỷ lệ giả.

### 13.6. Sao chép báo cáo

Xuất văn bản tiếng Việt.

Bao gồm:
- Khoảng thời gian.
- Chỉ số tài chính.
- KPI nếu có.
- Doanh thu theo nhóm dịch vụ.
- Chỉ số khách hàng.

Không bao gồm:
- Tên khách.
- Số điện thoại.
- Tên tài khoản mạng xã hội.
- Ghi chú cá nhân.

## 14. GIAO DIỆN

### 14.1. Nguyên tắc

- Mobile-first.
- Ưu tiên thao tác một tay.
- Hỗ trợ safe-area trên iPhone.
- Không zoom ngoài ý muốn khi nhập.
- Nút chạm tối thiểu khoảng 44px.
- Font chữ dễ đọc.
- Không sử dụng ảnh khách hàng.
- Không có quảng cáo.
- Không có animation gây cản trở.

### 14.2. Điều hướng

- Thu chi.
- Khách hàng.
- Thêm mới.
- Báo cáo.
- Khác.

Giữ thanh điều hướng dễ tiếp cận.

### 14.3. Lịch tháng

- Bảy cột, bắt đầu thứ Hai.
- Không đường kẻ.
- Ngày được chọn có vòng tròn.
- Hiển thị thu và chi riêng.
- Ngày không phát sinh để trống.
- Chạm ngày xem giao dịch.
- Chuyển tháng trước và sau.
- Hỗ trợ tháng có 4, 5 hoặc 6 tuần.
- Xử lý đúng năm nhuận.

### 14.4. Theme

Dùng CSS custom properties.

Sáu theme:
- olive
- pink
- lavender
- blue
- caramel
- teal

Olive mặc định.

Màu thu và chi giữ ý nghĩa nhất quán.

Kiểm tra độ tương phản chữ
trên tất cả theme.

Lưu theme trong settings.

### 14.5. Nhập liệu

- Ngày mặc định hôm nay.
- Có thể chỉnh ngày.
- Bàn phím số cho trường tiền.
- Định dạng tiền tiếng Việt.
- Không bắt buộc ghi chú.
- Không mất nội dung khi lưu lỗi.
- Cảnh báo khi rời form chưa lưu.

## 15. PWA VÀ OFFLINE

### 15.1. Manifest

- name: Hôm Beauty
- short_name: Hôm Beauty
- display: standalone
- start_url và scope theo repository.
- Icon riêng cho ứng dụng chính thức.
- theme_color phù hợp giao diện.

Không dùng chung định danh POC.

### 15.2. Service Worker

- Cache app shell.
- Cache toàn bộ module cần thiết.
- Hỗ trợ mở app ngoại tuyến.
- Không cache file sao lưu người dùng.
- Không cache dữ liệu khách hàng.
- Chỉ xóa cache thuộc ứng dụng này.
- Không ảnh hưởng cache của POC.

### 15.3. Cập nhật

- Phát hiện phiên bản mới.
- Thông báo cập nhật.
- Không tự tải lại khi đang nhập liệu.
- Kích hoạt phiên bản mới có kiểm soát.
- Kiểm tra đầy đủ tài nguyên trước kích hoạt.
- Không xóa IndexedDB.
- Giữ phiên bản cũ nếu cập nhật thất bại.

### 15.4. Lưu trữ

Kiểm tra khả năng persistent storage.

Yêu cầu navigator.storage.persist()
nếu môi trường hỗ trợ.

Không coi kết quả persist là bảo đảm
dữ liệu tồn tại vĩnh viễn.

Thông báo khi lưu trữ gặp lỗi.

## 16. SAO LƯU

### 16.1. Định dạng JSON

Backup envelope gồm:
- appId
- backupVersion
- dbVersion
- appVersion
- exportedAt
- data
- checksum

appId xác định đúng ứng dụng.

data chứa các store nghiệp vụ,
settings và auditLogs.

Không chứa cache Service Worker.
Không chứa snapshot lồng nhau.

Checksum SHA-256 trên payload
được tuần tự hóa theo quy tắc ổn định.

Checksum dùng phát hiện lỗi dữ liệu,
không phải chữ ký bảo mật.

### 16.2. Xuất file

Đọc các store trong snapshot nhất quán.

Tên file:
hombeauty-backup-YYYYMMDD-HHmmss.json

Hỗ trợ Web Share API nếu khả dụng.

Có phương án tải file dự phòng.

Cho phép lưu vào iCloud Drive.

Chỉ ghi nhận thời điểm xuất file thành công.

Không tuyên bố file đã đồng bộ iCloud
nếu ứng dụng không thể xác minh.

### 16.3. Nhắc sao lưu

Nhắc khi quá 7 ngày chưa xuất sao lưu.

Hiển thị trong ứng dụng.

Không phụ thuộc thông báo nền iOS.

Không làm gián đoạn giao dịch đang nhập.

## 17. KHÔI PHỤC

Quy trình:
1. Chọn file.
2. Đọc và parse JSON.
3. Kiểm tra appId.
4. Kiểm tra backupVersion.
5. Kiểm tra checksum.
6. Kiểm tra cấu trúc từng store.
7. Kiểm tra ID trùng.
8. Kiểm tra kiểu dữ liệu.
9. Kiểm tra liên kết.
10. Kiểm tra số tiền và lượt thẻ.
11. Hiển thị thông tin bản sao.
12. Yêu cầu xác nhận.
13. Tạo snapshot dữ liệu hiện tại.
14. Thay thế dữ liệu nguyên tử.
15. Kiểm tra kết quả.
16. Cập nhật giao diện.

Không khôi phục file lỗi.

Không ghi đè dữ liệu trước khi
hoàn thành kiểm tra.

Không chấp nhận phiên bản backup
mới hơn khả năng xử lý hiện tại.

Backup cũ cần migration phù hợp.

Nếu khôi phục thất bại:
- Giữ nguyên dữ liệu trước khôi phục.
- Hiển thị lỗi dễ hiểu.

Khuyến nghị xuất bản sao hiện tại
ra file bên ngoài trước khi khôi phục.

## 18. XUẤT CSV

Xuất các bảng dữ liệu phù hợp:
- Giao dịch.
- Chi tiết dịch vụ.
- Chi phí.
- Khách hàng.
- Thẻ dịch vụ.
- Lịch sử sử dụng thẻ.

UTF-8 BOM để hỗ trợ Excel.

Escape dấu phẩy, dấu ngoặc kép
và ký tự xuống dòng.

Ngăn CSV formula injection
đối với trường văn bản người dùng nhập.

Cảnh báo file CSV khách hàng
có thể chứa dữ liệu cá nhân.

CSV phục vụ phân tích và chuyển đổi.

JSON là định dạng khôi phục chính thức.

## 19. BẢO MẬT VÀ RIÊNG TƯ

- Sử dụng HTTPS.
- Không gửi dữ liệu lên GitHub.
- Không đưa dữ liệu thật vào mã nguồn.
- Không đưa file backup lên repository.
- Không nhúng API key hoặc mật khẩu.
- Không sử dụng eval.
- Không chèn dữ liệu người dùng
  trực tiếp bằng innerHTML.
- Ưu tiên textContent.
- Kiểm tra dữ liệu nhập và file backup.
- Hạn chế script bên ngoài.
- Áp dụng Content Security Policy phù hợp.
- Không ghi thông tin khách vào console.
- Không coi IndexedDB là kho mã hóa.

Lưu ý:
GitHub Pages công khai mã nguồn.

Các repository Pages cùng hostname
có thể dùng chung origin trình duyệt.

Tên database riêng chỉ tránh nhầm lẫn,
không tạo ranh giới bảo mật độc lập.

Không coi scope Service Worker
là cơ chế cách ly IndexedDB.

Cần đánh giá lại origin và mô hình
triển khai trước khi nhập dữ liệu thật.

File JSON và CSV có thể chứa dữ liệu
cá nhân, không mặc định được mã hóa.

Người dùng cần bảo vệ thiết bị
và tài khoản lưu trữ bản sao.

## 20. MIGRATION

Migration theo từng DB_VERSION.

Không dùng deleteDatabase
để nâng cấp cấu trúc.

Không xóa store cũ nếu chưa có
phương án chuyển dữ liệu an toàn.

Kiểm thử bằng bản sao dữ liệu.

Xử lý kết nối database bị blocked.

Đóng kết nối khi có versionchange.

Nếu migration thất bại:
- Không tiếp tục vận hành ghi dữ liệu.
- Hiển thị hướng dẫn xử lý.
- Không tự reset database.

## 21. KIỂM THỬ BẮT BUỘC

### 21.1. Tài chính

- Ghi thu một dịch vụ.
- Ghi thu nhiều dịch vụ.
- Thay đổi giá và số lượng.
- Chỉnh thực thu.
- Giao dịch 0 đồng.
- Phân bổ và làm tròn doanh thu.
- Ghi chi.
- Sửa và xóa.
- Hoàn tiền.
- Kiểm tra báo cáo khớp sổ thu chi.

### 21.2. Khách hàng

- Tạo khách không có SĐT.
- Tìm tên có dấu và không dấu.
- Tìm tên Zalo và Facebook.
- Khách có nhiều kênh chăm sóc.
- Gắn khách vào giao dịch cũ.
- Kiểm tra lượt đến và tổng chi tiêu.

### 21.3. Danh mục

- Tạo nhóm.
- Tạo dịch vụ.
- Tạo phân loại.
- Đổi giá.
- Đổi tên.
- Ẩn danh mục.
- Bảo toàn lịch sử.

### 21.4. Thẻ dịch vụ

- Bán thẻ 10+1.
- Bán thẻ số lượt tùy chỉnh.
- Sử dụng thẻ.
- Sử dụng kèm dịch vụ phát sinh.
- Không cộng doanh thu hai lần.
- Không sử dụng vượt lượt.
- Xóa và khôi phục lượt.
- Thẻ chuyển tiếp.
- Thẻ hết hạn.

### 21.5. Lịch hẹn

- Tạo lịch.
- Sửa lịch.
- Hủy lịch.
- Tạo giao dịch từ lịch.
- Không tạo giao dịch trùng.
- Xóa giao dịch liên kết.

### 21.6. Sao lưu

- Xuất JSON.
- Lưu file bên ngoài app.
- Khôi phục đúng dữ liệu.
- File JSON lỗi.
- File sai ứng dụng.
- File sai phiên bản.
- File thiếu liên kết.
- File sai checksum.
- Khôi phục thất bại giữa chừng.
- Kiểm tra snapshot trước khôi phục.
- Khôi phục trên bản cài đặt mới.

### 21.7. PWA

- Cài đặt trên iPhone.
- Mở app ngoại tuyến.
- Ghi dữ liệu ngoại tuyến.
- Đóng và mở lại.
- Cập nhật phiên bản.
- Migration database.
- Kiểm tra dữ liệu sau cập nhật.
- Kiểm tra bộ nhớ lưu trữ.
- Kiểm tra mất thiết bị giả lập.
- Kiểm tra khôi phục trên thiết bị khác.

### 21.8. Giao diện

- Sáu theme.
- Safe-area iPhone.
- Bàn phím nhập tiền.
- Màn hình nhỏ.
- Màn hình lớn.
- Lịch tháng và năm nhuận.
- Dữ liệu rỗng.
- Danh sách dài.
- Chống bấm lưu liên tục.
- Không mất form khi lỗi.

## 22. TIÊU CHÍ PHÁT HÀNH V1.0

- Hoàn thành phạm vi Master Context.
- Không có lỗi mất dữ liệu đã biết.
- Không có lỗi tính trùng doanh thu.
- Không có lỗi số lượt thẻ âm.
- Báo cáo khớp giao dịch gốc.
- Sao lưu và khôi phục đạt kiểm thử.
- Migration đạt kiểm thử.
- Hoạt động ngoại tuyến ổn định.
- Kiểm tra bảo mật đạt yêu cầu.
- Kiểm thử trực tiếp trên iPhone.
- Vận hành song song với EasySalon.
- Chủ dự án xác nhận đủ điều kiện sử dụng.

Không sử dụng dữ liệu kinh doanh thật
trước khi vượt qua các kiểm thử cần thiết.

## 23. VẤN ĐỀ CẦN XÁC NHẬN KHI TRIỂN KHAI

- Hoàn tiền và hủy thẻ đã sử dụng.
- Cách phân loại khách quen cũ theo thời gian.
- Xử lý nhiều thẻ trong một lần phục vụ.
- Quy tắc chi tiết khi khôi phục bản ghi liên kết.
- Chỉ số thực thu bình quân/lượt.
- Cách xử lý ngày có hoàn tiền lớn hơn thu.
- Chính sách lưu snapshot nội bộ.
- Ranh giới origin của ứng dụng chính thức.
- Phương án bảo vệ file sao lưu.
- Thời gian vận hành song song.

Đây là các vấn đề cần kiểm chứng
hoặc xác nhận trước khi phát hành.

Không mặc định là đã được chủ dự án duyệt.

END OF TECHNICAL SPECIFICATION V1.0
