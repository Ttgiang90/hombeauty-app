# Hôm Beauty V0.9.8-dev

**Chờ duyệt source** · [PR source](https://github.com/Ttgiang90/hombeauty-app/pulls?q=is%3Apr+head%3Acodex%2Fv098-workspace) · [CI của nhánh](https://github.com/Ttgiang90/hombeauty-app/actions/workflows/backup-validation-ci.yml?query=branch%3Acodex%2Fv098-workspace)

Một PR gộp A–D trên nền [V0.9.7-dev](../v097/README.md) tại [7cab41e](https://github.com/Ttgiang90/hombeauty-app/commit/7cab41e2b36f73c466d74acd1af1f59eb58d1818). Bản nền đã phát hành TEST qua Release #41, đang chờ nghiệm thu đầy đủ. Chưa merge V0.9.8, chưa đồng bộ kho Release hay deploy. Xem SHA và lần chạy chính xác trong PR. Chỉ phát hành qua quy trình Release riêng khi chủ sản phẩm duyệt SHA đã đạt CI.

## Dùng thử và xem ảnh TEST

| Nhóm | Thao tác | Ảnh Chromium với dữ liệu giả |
| --- | --- | --- |
| A | Ở gốc, chạm biểu tượng Báo cáo hoặc Cài đặt đang sáng để trở về nơi đã mở. Ở màn con, dùng mũi tên trên cùng để lùi một cấp. Khách hàng hiển thị số kết quả cạnh ô tìm. | [Khách hàng](customers.png) · [Lịch hẹn](appointments.png) · [Gói](cards.png) · [Bán gói](sale.png) |
| B | Báo cáo có ba tab và ghi nhớ lựa chọn kỳ trên thiết bị. Chạm tâm ngắm để về hiện tại, hai cột để so sánh và biểu tượng sao chép để lấy tổng hợp. Chạm KPI ngay trên Thu chi để chọn mục tiêu cho tháng đang xem. | [Báo cáo](reports.png) · [KPI chưa đặt](kpi-empty.png) · [KPI đã đặt](kpi.png) |
| C | Vào Báo cáo → Tài chính → Sức khỏe kinh doanh. Chạm thanh trượt để lập dự toán, quy đổi chi định kỳ về tháng. Có thể xem và chép dự toán gần nhất trước tháng đang xem. Chỉ lưu khi bấm Lưu. Mở quyển sách để tra cứu offline. | [Chưa thiết lập](health-empty.png) · [Đã thiết lập](health.png) · [Cẩm nang](guide.png) |
| D | Trong Trợ lý → Thiết lập → Admin, nhập đúng tên Phím tắt, kể cả emoji và khoảng trắng. Tên cũ chỉ được gợi ý. Khi mở bài, sao chép đúng hàng Admin rồi chạm máy bay giấy cùng hàng. Bỏ trống tên để ngắt liên kết. | [Sửa Admin](admin.png) · [Bài viết với ba Admin](detail.png) |

**Trên iPhone**, Chạy thử yêu cầu chạy Phím tắt thật. Chỉ tên đã mã hóa được chuyển cho [ứng dụng Phím tắt](https://support.apple.com/guide/shortcuts/run-a-shortcut-apd624386f42/ios). Nút máy bay giấy giữ nguyên clipboard. Người dùng đăng thủ công và tiếp tục chuyển nhóm trong Phím tắt. Nếu iOS chặn hoặc tên sai, kiểm tra tên và chạy thủ công. App không nhận xác nhận iOS đã mở thành công. Đổi tên Phím tắt trên iOS thì sửa lại trường này. Đổi tên hoặc sắp xếp Admin không đổi liên kết theo ID.

## Cách tính và giới hạn

Phân tích theo tháng dương lịch. Khi kỳ Báo cáo khác tháng, thẻ chỉ dẫn đến tháng hiện tại và ghi rõ tháng. Các mốc là dự toán điều hành. KPI theo thực thu sau hoàn vẫn do chủ salon đặt riêng.

| Chỉ số | Cách đo | Ví dụ TEST |
| --- | --- | --- |
| F, r, C, A | Tổng chi cố định tháng, tỷ lệ biến đổi theo doanh thu dịch vụ, công chủ mong muốn và doanh thu dự kiến mỗi lượt | 8.000.000 đ, 15%, 7.000.000 đ, 100.000 đ |
| Biên đóng góp dự kiến | 1 − r, phần còn lại để bù chi cố định và công chủ | 85% |
| Hòa vốn vận hành dự kiến | F / (1 − r), làm tròn lên đồng | 9.411.765 đ |
| Mục tiêu doanh thu dự kiến | (F + C) / (1 − r), làm tròn lên đồng khi có C | 17.647.059 đ |
| Số lượt dự kiến | Mỗi mốc chia A rồi làm tròn lên lượt, chỉ khi A dương | 95 và 177 lượt |
| Tiến độ tham chiếu | Thực thu sau hoàn chia mốc hòa vốn dương. Chỉ giới hạn phần vẽ trong 0–100%, giữ dấu và tỷ lệ của số hiển thị | 1.700.000 đ tương ứng 18,1%. Hoàn ròng 150.000 đ tương ứng −1,6% |
| Chênh lệch thu chi | Thực thu sau hoàn trừ chi đã ghi nhận, chốt tối đa đến hôm nay | 1.700.000 − 300.000 = 1.400.000 đ |
| Bình quân thực thu mỗi lượt | Tiền gắn với lượt phục vụ trong kỳ sau hoàn theo Báo cáo Khách hàng, kể cả khoản hoàn khác kỳ, chia số lượt | 450.000 đ cho 4 lượt, bình quân 112.500 đ |
| Khách cũ theo lịch sử ghi nhận | Hồ sơ có lượt hợp lệ trong tháng và trước đầu tháng chia cho hồ sơ có lượt hợp lệ trong tháng. Đếm mỗi ID một lần đến ngày chốt. Bỏ khách lẻ, giao dịch đã xóa, bán Gói và lịch chưa phục vụ | 1/2 hồ sơ, tương ứng 50% |

Tiền nhập là đồng nguyên không âm trong giới hạn an toàn. Tính tổng và các mốc bằng BigInt. Tỷ lệ từ 0 đến 99,99%, lưu theo điểm cơ bản. Xác nhận khi F hoặc r bằng 0. Bỏ trống C sẽ ẩn mục tiêu. Tránh tính hai lần nếu công chủ đã nằm trong F. Không tự dùng bình quân lịch sử thay A. Khi thiếu dữ liệu, tháng chưa diễn ra hoặc mốc bằng 0, không suy ra phần trăm tiến độ. Ví dụ chỉ dùng để kiểm thử và giải thích, không tạo sẵn trên máy.

Bán Gói ghi nhận tiền khi bán. Lượt dùng chỉ cộng phần thu thêm. Hoàn tiền làm giảm thực thu ở kỳ hoàn. EasySalon có thể thiếu chi phí hoặc hồ sơ. Chi chưa ghi không chứng minh chi phí bằng 0. Chênh lệch chưa đủ để kết luận lợi nhuận hay xác nhận đã hòa vốn. Tỷ lệ khách cũ phụ thuộc lịch sử đã ghi, không thay đổi phân hạng. Tham khảo [công cụ SBA](https://www.sba.gov/counseling/plan-your-business/break-even-point-calculator/) và [giải thích công thức](https://legacy.sba.gov/business-guide/plan-your-business/calculate-your-startup-costs/break-even-point).

## Dữ liệu và đổi phiên bản

**Trước khi nâng bản, xuất bản sao JSON và kiểm tra tệp đã lưu ngoài ứng dụng.** Giữ riêng tư vì tệp chưa mã hóa. Dùng cùng phiên bản khi chuyển máy. Khôi phục thay toàn bộ dữ liệu sau xác nhận. Đối chiếu tiền, khách, Gói, dự toán và KPI sau khi tải lại.

- Giữ định danh, URL và scope. IndexedDB `HomBeautyApp` v3 với 16 store, JSON v1 với dbVersion 2 và 14 nhóm, Trợ lý v2. Không thêm dependency. Mỗi dự toán dùng một hàng `settings` có revision theo tháng, kiểm tra phiên, chống ghi chồng và giới hạn dung lượng sao lưu. Không tự tạo giao dịch, chi phí, KPI hay audit thu chi.
- Bản sao cũ không có dự toán vẫn đọc được. Dự toán được kiểm tra trong JSON, khôi phục và bản dự phòng. Dấu kiểm tra thay đổi tính các giá trị dự toán theo tháng tăng dần, giữ cách tính cũ khi chưa có dự toán.
- Đã thử nâng từ chính source V0.9.7 TEST với service worker và DB giả, đối chiếu cả 16 store, ghi ngoại tuyến và khôi phục JSON cũ. Chiều ngược lại, V0.9.7 đọc và xuất lại nguyên 14 nhóm của tệp TEST có dự toán. **V0.9.7 không hiển thị, kiểm tra riêng hay tính dự toán vào dấu thay đổi**. Không dùng kết quả này để bảo đảm mọi thao tác trên bản cũ an toàn. Giữ JSON của bản mới.
- Lựa chọn báo cáo và liên kết Phím tắt theo ID chỉ lưu trên thiết bị, nằm ngoài JSON. Gán lại sau đổi máy, xóa dữ liệu hoặc khôi phục thay dữ liệu. Xóa Admin không xóa Phím tắt iOS. Khi trình duyệt chặn lưu liên kết, kiểm tra thông báo lưu Admin và nhập lại liên kết sau khi có thể ghi.

## Mã nguồn và kiểm thử

| Phạm vi | Tệp chính |
| --- | --- |
| Shell và điều hướng | `index.html`, `css/workspace.css`, `css/assistant.css`, `js/app.js`, `js/icons.js` và các màn trong `js/screens/` gồm appointments, customers, cards, finance, ledger, catalog, backup, csv-export, restore |
| Báo cáo và dự toán | `js/screens/reports.js`, `js/screens/health.js`, `js/report-format.js`, `js/plan.js`, `js/services/reports.js`, `js/services/plans.js` |
| Bảo vệ dữ liệu và Phím tắt | `js/db.js`, `js/services/backup.js`, `js/services/backup-validation.js`, `js/screens/assistant.js`, `js/screens/shortcut.js` |
| Phiên bản và bộ kiểm tra | `js/config.js`, `manifest.json`, `sw.js`, `scripts/production.json`, `tests/browser.sh`, `tests/server.cjs`, `tests/plans.mjs`, `tests/health.cjs`, `tests/release.cjs` và các bài hồi quy trong `tests/` |

Chạy `git diff --check` và `npm test` với lịch sử Git đầy đủ, Node 24.22.3 và Chromium. Build kiểm tra 61 tệp production. Bộ Node có 56 bài. Các ca Chromium dùng DB TEST riêng và dữ liệu giả. Đặt `SHOTS_098=1` khi chạy `tests/health.cjs` và `tests/messages.cjs` sau build để tạo lại 12 ảnh.

- Kiểm tra sáng/tối, chiều rộng 320–430 px và tablet, vùng chạm, bàn phím, vùng an toàn, cuộn, Back, dialog, hủy nháp, chuyển giữa các biểu tượng header và khôi phục ngữ cảnh.
- Kiểm tra kỳ, so sánh, chốt ngày, nội dung sao chép và phương án thủ công, mục tiêu KPI, báo cáo có hoàn tiền và Gói. Đối chiếu các mốc ở bảng trên, tỷ lệ sát 100%, tràn số, lưu đồng thời, xóa rồi tạo lại, sao lưu, phục hồi và rollback.
- Kiểm tra ba URL Phím tắt bằng thiết bị mô phỏng, so nguyên văn mã và xuống dòng, kiểm tra clipboard, liên kết trống, sắp xếp, đổi tên, xóa, lỗi ghi, phiên cũ và tin nhắn theo ngữ cảnh. Không gọi Phím tắt thật trong TEST.

## Nghiệm thu trên iPhone

Chờ chủ sản phẩm kiểm tra trên bản TEST được duyệt. Chromium chưa xác minh được cử chỉ Safari, bàn phím iOS, việc chuyển ứng dụng hoặc hành vi của ba Phím tắt thật.

- [ ] **A** Kiểm tra header, Back và vuốt cạnh, ngày, khách, cuộn, mở lồng Báo cáo/Cài đặt, từ chối và xác nhận bỏ bản nháp.
- [ ] **B** Kiểm tra ba tab, từng loại kỳ, đối chiếu, sao chép, đặt/sửa/bỏ KPI, sang tháng mới và quay lại Thu chi.
- [ ] **C** Đối chiếu ví dụ, Cẩm nang ngoại tuyến, sao chép sang tháng sau, hủy/xóa, xác minh không thêm khoản chi hay thay đổi KPI.
- [ ] **D** Gán và chạy thử cả ba Phím tắt thật. Sao chép đúng Admin và mở máy bay giấy cùng hàng. Kiểm tra clipboard, quay lại bài, đổi tên, đổi thứ tự, thêm và xóa Admin.
