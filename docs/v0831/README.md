# V0.8.3.1 – Native Back Fix

**Nghiệm thu thiết bị thật vẫn HOLD.** Bản `0.8.3.1-dev` trên `codex/v0831-native-back-fix` chờ chủ sản phẩm duyệt. Chưa merge, đồng bộ sang repo phát hành hay deploy.

Baseline [PR #46](https://github.com/Ttgiang90/hombeauty-app/pull/46), main `d5d082435d482991567cffc11558834fe2bf9208`. [TEST 49326923983](https://github.com/hombeauty-app/hombeauty-app.github.io/actions/runs/49326923983) PASS cho V0.8.3. Trên iPhone, chủ sản phẩm xác nhận nút Quay lại đã về đúng Cài đặt và hết hẫng. Vuốt cạnh từ màn con còn bỏ qua Cài đặt, về thẳng màn nghiệp vụ và bị hẫng.

## Điều tra

[Kiểm thử V0.8.3](../v083/README.md) vẫn đạt khi chạy lại `tests/workspace.cjs` trên Chromium. Để phân biệt màn mà trình duyệt chọn với màn ứng dụng vẽ sau đó, đo thêm `event.state`, `history.state`, vị trí hiện tại trong lịch sử trên Chromium, lệnh di chuyển và vị trí cuộn.

| Thao tác từ màn nghiệp vụ gốc | V0.8.3 | V0.8.3.1 |
| --- | --- | --- |
| Mở bánh răng | Thêm một mốc workspace | Thêm mốc cấp 1 |
| Mở một trong 7 màn con | Dùng chung mốc với Cài đặt | Thêm mốc cấp 2 ngay khi mở |
| Nút Quay lại từ màn con | Dựng lại menu tại cùng mốc | Gọi `go(-1)` và dựng menu, nhận một `popstate` cấp 1 để kết thúc lệnh |
| Browser Back từ màn con | `popstate` có `state = null` tại mốc gốc, ứng dụng dựng menu và `pushState` lại | Một `popstate` cấp 1, dựng menu, không gọi thêm History API |
| Browser Back tiếp | Về nghiệp vụ | Một `popstate` ở mốc gốc, về nghiệp vụ |

**V0.8.3 chỉ kiểm tra có nút về hay không.** Khi mở màn con, không có mốc lịch sử riêng để trình duyệt lùi về Cài đặt. Với nút, ứng dụng chọn đích trước. Với browser Back, trình duyệt đã chọn đích trước khi chạy `popstate`. Cả hai trình duyệt thử trên Linux vẫn vẽ đúng menu sau sự kiện ở bản cũ. Chỉ kiểm tra DOM cuối cùng sẽ bỏ sót khác biệt này. Không thấy lệnh `history.back()` thứ hai từ ứng dụng trong lượt Back thông thường từ màn con.

**Cơ chế gây lỗi trên iPhone vẫn cần xác minh.** `history.back()` tương đương lùi một mục bằng `history.go(-1)`. Điều hướng từ giao diện WebKit có [logic chọn đích riêng](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/WebBackForwardList.cpp#L641-L741), có thể bỏ qua mục JavaScript tạo khi thiếu tương tác người dùng, tùy phiên bản và ngữ cảnh. Tạo lại mốc trong `popstate` có rủi ro đó. Chưa có trace của thiết bị để xác nhận cơ chế bỏ qua, số sự kiện hoặc ảnh chuyển cảnh thực tế. Playwright và WebDriver không tái hiện được cử chỉ tương tác của Safari hay PWA iOS.

## Xử lý và phạm vi

- [Bộ điều hướng](../../js/app.js) ghi mốc khi mở menu và khi mở màn con, sau guard và trước khi thay nội dung màn cha. Chỉ lưu `workspace` và `depth`. Giữ `resume` và vị trí cuộn trong bộ nhớ. Không ghi nháp, mã khách hay dữ liệu nghiệp vụ vào lịch sử. Giữ `scrollRestoration = "manual"`, khoảng trống cảnh báo sao lưu, chờ nội dung bất đồng bộ và ngừng khôi phục khi người dùng thao tác.
- Khi trình duyệt lùi, gọi nút `data-workspace-back` một lần qua guard hiện có. Sự kiện xác nhận lệnh do ứng dụng phát ra chỉ đồng bộ cấp hiện tại. Nếu bị chặn, dùng lại mốc phía trước mà không dựng lại biểu mẫu. Nếu một lần di chuyển trong cùng tài liệu vượt quá một cấp, chỉ xử lý một nút về và điều chỉnh đến mốc tương ứng. Forward vào mốc cũ không tự mở lại biểu mẫu đã bỏ.
- Giữ một mốc nghiệp vụ cho các màn có nút về, gồm biểu mẫu thu chi, gói, hồ sơ, lịch hẹn và KPI. Nếu mở bánh răng từ KPI của Thu chi, chuỗi lùi là màn con (3) → Cài đặt (2) → KPI (1) → Thu chi (0). Danh mục mở từ biểu mẫu vẫn dùng `origin`. Khôi phục → Sao lưu dùng cùng cấp vì cả hai nút đều về Cài đặt. Giữ phạm vi quan sát nội bộ ở Khách hàng, Lịch hẹn và Báo cáo.
- Không thêm xử lý chạm, khóa cuộn, timeout, UI hoặc chức năng Trợ lý. Không đổi nghiệp vụ, DB v3/16 store, backup JSON v1/DB v2/14 nhóm. Cập nhật version trong config và manifest, cache SW `hombeauty-app-v0.8.3.1-d3-<BUILD_ID>`. Giữ nguyên định danh PWA, phạm vi, URL khởi chạy và danh sách 46 tệp.

## Kiểm thử trình duyệt Linux

| Màn con | Chromium nút | Chromium Back | WebKitGTK nút | WebKitGTK Back |
| --- | --- | --- | --- | --- |
| Danh mục dịch vụ | PASS | PASS | PASS | PASS |
| Danh mục chi phí | PASS | PASS | PASS | PASS |
| Màu sắc và nhận diện | PASS | PASS | PASS | PASS |
| Sao lưu dữ liệu | PASS | PASS | PASS | PASS |
| Xuất dữ liệu CSV | PASS | PASS | PASS | PASS |
| Khôi phục dữ liệu | PASS | PASS | PASS | PASS |
| Thùng rác | PASS | PASS | PASS | PASS |

- Chromium 156, Playwright, [kiểm thử workspace](../../tests/workspace.cjs). Mỗi đường kiểm tra cả hai lần trở về đến tab Dịch vụ của Báo cáo. Mở bằng DOM để giữ cùng vị trí menu 165 px, cuộn ngay tới 200 px. Các chuỗi chạm riêng kiểm tra bánh răng, CSV, Khôi phục → Sao lưu và KPI. Báo cáo Tài chính khôi phục 440 px và nhận cuộn tiếp. Kiểm tra chỉ mục, độ dài lịch sử không tăng qua các vòng lặp, 8 lượt ra vào nhanh, Forward, `go(-2)`, nháp hai danh mục, KPI và Ghi chi. Đối chiếu dữ liệu 16 store của TEST trước và sau vòng kiểm tra menu.
- WebKitGTK 2.52.6, MiniBrowser/WebDriver trên Linux, 447 × 612. Chạy riêng trên hai bản với Thu chi làm gốc. Độ dài history từ 2 lên 3 ở bản cũ, lên 4 ở bản mới và giữ ổn định sau 14 vòng. Bản mới trả về đúng 125 px, cuộn tiếp ngay đến 160 px. Thử Back sau 6 giây ở Sao lưu, nhảy hai cấp trong cùng tài liệu và mô phỏng từ chối rồi đồng ý bỏ nháp dịch vụ bằng hàm confirm trong bài thử. Đây là phép đo riêng ngoài CI.

## Regression

Chạy `CHROMIUM=/usr/bin/chromium npm test` từ thư mục gốc. Build 46 tệp, kiểm tra manifest và hash SW, Node 45/45 và 14 trang TEST 360/360 đạt. Các kịch bản tích hợp Playwright tính riêng, gồm điều hướng, giao diện, nghiệp vụ, offline, nâng cấp, backup, khôi phục, CSV, audit, khóa lưu và cập nhật PWA. Xem kết quả toàn bộ ở job `checks` của PR.

## Chủ sản phẩm nghiệm thu trên thiết bị TEST khi được phép triển khai

1. Ghi phiên bản iOS, Safari hoặc PWA và xác nhận app hiển thị V0.8.3.1-dev. Từ báo cáo dài đã cuộn, mở bánh răng, cuộn menu rồi vào từng màn trong bảng. Vuốt lần đầu về đúng menu, vuốt tiếp về đúng báo cáo. So với hai lần dùng nút và thử xen kẽ.
2. Chạm và cuộn ngay sau mỗi lần về. Thử hủy vuốt giữa chừng, vuốt liên tiếp và sau khi để yên, vào lại màn khác và trở về từ KPI của Thu chi. Kiểm tra cả hình lúc kéo và màn cuối, không hẫng, nhảy hai cấp hay thoát ứng dụng.
3. Dùng dữ liệu TEST, thử từ chối và đồng ý bỏ nháp với bàn phím mở, kiểm tra hộp thoại tạo khách và khóa lưu. Không áp dụng khôi phục trên dữ liệu thật. Nếu còn lỗi, ghi màn xuất phát, thứ tự chạm/vuốt, vị trí cuộn và video đã che dữ liệu.

Ứng dụng chỉ điều phối các mốc trong cùng tài liệu. Nếu trình duyệt rời tài liệu mà không gửi `popstate` cho ứng dụng, mã này không thể xử lý thay. Kết quả trên Linux chưa đủ để chốt vuốt cạnh hoặc độ mượt trên iPhone.
