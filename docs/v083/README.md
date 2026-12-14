# V0.8.3 – Final Polish

Bản `0.8.3-dev` trên `codex/v083-final-polish` chờ chủ sản phẩm phê duyệt. Kế thừa [PR #45](https://github.com/Ttgiang90/hombeauty-app/pull/45), main `f73ee32b9c459d0b05f18b5780bebe3874a1fed0`. [Run TEST 49278696756](https://github.com/hombeauty-app/hombeauty-app.github.io/actions/runs/49278696756) triển khai thành công **V0.8.2.3**. Chủ sản phẩm đã trải nghiệm trên iPhone, chưa xác nhận đầy đủ 4/4. V0.8.3 chưa triển khai, V0.8 còn mở.

## Ảnh đối chiếu

Chromium mô phỏng 390 × 844, safe area 47/34 px, cùng dữ liệu TEST và ngày nghiệp vụ 18/11/2026. Ảnh KPI cũ lấy từ Mục tiêu tháng trong Cài đặt. [Xem thêm biểu đồ lũy kế mới](cumulative-after.png).

| Màn hình | V0.8.2.3 | V0.8.3 |
| --- | --- | --- |
| Tài chính | ![Tài chính cũ](finance-before.png) | ![Tài chính mới](finance-after.png) |
| KPI | ![Mục tiêu tháng](kpi-before.png) | ![Tab KPI](kpi-after.png) |
| Thu chi | ![Thu chi cũ](ledger-before.png) | ![Lối vào KPI](ledger-after.png) |
| Cài đặt | ![Cài đặt cũ](settings-before.png) | ![Cài đặt mới](settings-after.png) |
| Thông tin ứng dụng | ![Thông tin cũ](about-before.png) | ![Thông tin mới](about-after.png) |

Chiều cao phần đầu Thu chi là 66,69 px ở cả hai ảnh. Nút KPI dùng tháng và năm đang hiển thị. Các điều kiện ẩn chỉ số cũ vẫn áp dụng. Logo trong Thông tin ứng dụng dùng trực tiếp `assets/hom-beauty.png` làm mặt nạ theo theme, độc lập với nhận diện tùy chỉnh trên header.

## Điều tra quay lại và cuộn

Đo `pushState`, `history.back`, `popstate`, `history.length`, `scrollY`, focus, `inert` và overflow. Từ Cài đặt cuộn tới 165 px, kích hoạt từng mục bằng DOM để giữ nguyên vị trí đầu vào. Thử nút Quay lại và Back của trình duyệt riêng biệt. Các màn gồm Danh mục dịch vụ, Danh mục chi phí, Giao diện, Sao lưu, CSV, Khôi phục và Thùng rác.

| Phép đo | Baseline | Sau sửa |
| --- | --- | --- |
| Mở hai danh mục, trở về bằng nút | Có thêm `back → popstate → pushState` khi đang tải | Không có lệnh history |
| Năm màn con còn lại, trở về bằng nút | Không có lệnh history | Không có lệnh history |
| Vị trí Cài đặt khi quay về | 0 px trên cả 7 đường | 165 px trên cả 7 đường, cuộn tiếp 35 px được 200 px |
| Back của trình duyệt từ màn con | Có thêm lượt đi lại ở hai danh mục | Một popstate và một lần đặt lại mốc cho Cài đặt, độ dài history không tăng |
| WebKitGTK, trở về Tài chính từ Cài đặt | Mất vị trí 400 px | Đúng 400 px khi biểu đồ dựng xong |

**Nguyên nhân đã xác định**

1. `MutationObserver` cũ theo dõi toàn bộ cây nội dung. Hai danh mục thay màn hình bằng dòng chờ trước khi có nút về. `syncHistory` tưởng đã về màn gốc nên gọi `history.back()`. Dựng xong lại phải tạo mốc mới. Hiện tượng này chỉ tái hiện ở hai danh mục trong bảy đường kiểm tra.
2. `resume` chỉ nhớ màn trước bánh răng. Đường từ màn con về Cài đặt luôn cuộn lên đầu. Với nội dung bất đồng bộ, gọi `scrollTo` khi trang còn ngắn khiến trình duyệt giới hạn vị trí.
3. Không thấy khóa cuộn tồn đọng trong phép đo. Sau khi về, focus ở body hoặc nút bánh răng, app không inert và overflow dọc của body là visible. Mô phỏng visualViewport kiểm tra độ nâng Action Dock khi có bàn phím. Chưa xác định hết tác động của bàn phím, quán tính và chuyển cảnh iOS thật.

**Cách xử lý**

- Dựng nút về của danh mục trước khi đọc IndexedDB. Đồng bộ mốc sau khi dựng khung điều hướng. Chỉ quan sát các màn tự đổi nội dung bên trong. Dùng lại nút và guard hiện hành khi nhận popstate. Chỉ dọn mốc khi thực sự về màn gốc, phân biệt lần dọn mốc với thao tác Back. Không thêm cử chỉ hay timeout.
- Lưu riêng vị trí Cài đặt. Giữ chỗ cho cảnh báo sao lưu trong lúc đọc lại dữ liệu. Chờ nội dung Thu chi và Báo cáo dựng xong, theo dõi kích thước với các màn tải từng phần, hủy khôi phục khi có thao tác mới.
- Bỏ hai đường `add` và `goals`. Giữ lối ghi thu/chi, bán gói, đặt lịch, luồng từ hồ sơ và thiết lập danh mục từ biểu mẫu.

## Kiểm thử kỹ thuật

- `CHROMIUM=/usr/bin/chromium npm test` đã đạt toàn bộ. Node đạt 45/45, 14 trang kiểm thử đạt 360/360. Các kịch bản tích hợp Playwright đạt, tính riêng. Kiểm tra 46 tệp trong manifest production, hash SW, offline, cập nhật, backup, khôi phục, CSV, audit và khóa khi lưu. Thử 12 bảng màu, chiều rộng 320–1024 px, tablet dọc/ngang, vùng chạm và safe area mô phỏng.
- [Kiểm thử điều hướng](../../tests/workspace.cjs) gồm 7 đường với 2 cách quay lại, 8 lượt vào/ra danh mục ngay trước khi đọc xong, cuộn sau khi trở về, nháp, ngày Thu chi qua biên năm và tháng KPI riêng. [Kiểm thử KPI](../../tests/kpi.cjs) gồm tạo, sửa, bỏ, các chế độ theo dõi, sao chép và rollback.
- WebKitGTK 2.52.6 trên Linux, MiniBrowser qua WebDriver, viewport 447 × 530. Đã đối chiếu hai bản, kiểm tra thêm hai lần Back sau khi để yên 6 giây, giữ tháng KPI, từ chối và đồng ý bỏ nháp. Đã dùng gói Debian cục bộ do CDN Playwright trả 403. Đây là kiểm tra trình duyệt máy tính. Chưa thử Safari hoặc PWA iOS thật.
- Giữ nguyên mã report engine và QT06. Với dữ liệu ảnh trên, 18/11 có hoàn 12.345 ₫, doanh thu tháng tới ngày 18 là 5.014.811 ₫, đạt 50,1%, còn 13 ngày tính cả hôm nay. Các giao dịch ngày 24 và 30 chưa tính vào KPI. Đường thực tế dừng ở ngày 18/30.
- So sánh từng byte văn bản sao chép hai bản khi bật so sánh kỳ trước. Cả sáu trường hợp trùng khớp gồm tháng 11/2026, tháng 10/2026, ngày 18/11, tuần chứa 16/11, năm 2026 và tháng 01/2028. Bản sao vẫn dùng KPI tháng báo cáo hoặc tháng hiện tại cho kỳ khác tháng. Tháng xem riêng ở tab KPI không thay đổi quy tắc này.
- Không đổi DB v3/16 store, JSON v1/DB v2/14 nhóm, công thức, định dạng tiền hay quy tắc bảo vệ dữ liệu.

## Nghiệm thu thiết bị thật sau khi được phép triển khai TEST

1. Trên Safari và PWA iPhone, cuộn một báo cáo dài rồi mở bánh răng. Vào lần lượt bảy màn con, luân phiên nút về và vuốt cạnh. Cuộn ngay khi trở lại, thử liên tục và sau khi để yên. Kiểm tra đúng vị trí, không nhảy hai màn hay thoát ứng dụng.
2. Sửa danh mục và KPI, từ chối bỏ nháp khi bàn phím mở. Kiểm tra hộp thoại tạo khách, khóa lúc lưu và cảnh báo cập nhật. Chỉ dùng dữ liệu TEST.
3. Chọn ngày khác tháng hiện tại trên Thu chi có mục tiêu. Chạm KPI, kiểm tra tháng/năm và trở về đúng ngày. Thử đổi kỳ Tài chính, các chế độ KPI, hoàn tiền, vượt mục tiêu, tháng tương lai và sao chép.
4. Kiểm tra bốn tab, logo và chữ Giang Truong trên iPhone nhỏ/lớn, tablet xoay ngang/dọc, sáng/tối. Kiểm tra cảnh báo sao lưu và mở lại offline. Không thực hiện khôi phục trên dữ liệu thật.
