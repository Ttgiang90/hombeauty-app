# V0.8.1.2 · Brand, Money & Soft Color

Bản review `0.8.1.2-dev` kế thừa [PR #41](https://github.com/Ttgiang90/hombeauty-app/pull/41) tại `3480df0`. Chủ sản phẩm đã nghiệm thu **V0.8.1.1 trên iPhone 3/3**. V0.8.1.2 chưa nghiệm thu trên thiết bị thật.

## So sánh trên điện thoại

Ảnh từ Chromium, dữ liệu mô phỏng trong DB TEST cục bộ. Màn hình 390 × 844 CSS px trừ khi ghi khác.

| Trước · V0.8.1.1 | Sau · V0.8.1.2 |
| --- | --- |
| ![Thu chi trước](../v0811/ledger-light.png) | ![Thu chi sau](ledger-light.png) |
| ![Chọn màu trước](../v0811/settings-light.png) | ![Chọn màu sau](settings-light.png) |
| ![Ghi chi trước](../v0811/expense-light.png) | ![Ghi chi sau](expense-light.png) |

| Olive | Pink | Lavender |
| --- | --- | --- |
| ![Olive](ledger-light.png) | ![Pink](ledger-pink.png) | ![Lavender](ledger-lavender.png) |
| **Blue** | **Caramel** | **Teal** |
| ![Blue](ledger-blue.png) | ![Caramel](ledger-caramel.png) | ![Teal](ledger-teal.png) |

Đối chiếu chế độ Tối qua [Thu chi](ledger-dark.png), [Ghi chi](expense-dark.png), [chọn màu](settings-dark.png), [dialog offline](dialog-dark.png) và [tablet 768 × 1024](tablet-dark.png).

## Bảng màu sáng

[Mã màu CSS](../../css/themes.css) giữ `--primary` cho chữ chức năng, focus và logo. Nền nút chính, nút thêm, ngày hôm nay và các mẫu màu chuyển sang `--accent`. Chữ trên nền này chuyển từ trắng sang `--on-accent` theo `--text`. Các trạng thái chọn dùng thêm viền đậm. Chế độ Tối tiếp tục dùng cặp màu cũ `--primary` và `--on-primary`.

| Theme | Nhấn trước → sau | Chữ trên nền nhấn mới | Tương phản | Nền nhấn nhẹ trước → sau | Nền phụ trước → sau |
| --- | --- | --- | ---: | --- | --- |
| Olive | `#4e6543` → `#c6dcbc` | `#29332b` | 8,96:1 | `#e5ebdf` → `#eff5eb` | `#eef1e9` → `#f3f6ef` |
| Pink | `#89445f` → `#f2c6d7` | `#392c32` | 8,75:1 | `#f4e2e9` → `#fbeef3` | `#f8edf1` → `#fcf3f6` |
| Lavender | `#655087` → `#dacbef` | `#352e40` | 8,52:1 | `#ebe4f5` → `#f4effb` | `#f0ebf7` → `#f6f2fb` |
| Blue | `#365f85` → `#bedcf4` | `#293947` | 8,32:1 | `#e2edf7` → `#ebf5fd` | `#eaf2f9` → `#f0f7fc` |
| Caramel | `#805334` → `#f0d2b6` | `#40342a` | 8,38:1 | `#f1e5d8` → `#faf0e5` | `#f5ede4` → `#faf3eb` |
| Teal | `#286661` → `#b5e2da` | `#293c38` | 8,26:1 | `#dcefeb` → `#e8f7f4` | `#e8f3f0` → `#eff8f6` |

| Vai trò | Chữ trước → sau | Nền trước → sau |
| --- | --- | --- |
| Thu | `#16643f` → `#367358` | `#e4f4ea` → `#edf8f2` |
| Chi | `#a12f40` → `#a34858` | `#fbe9ec` → `#fdf0f2` |

Các cặp màu được đo trên 12 tổ hợp đều đạt ngưỡng WCAG AA. Tỷ lệ thấp nhất là 4,956:1 cho chữ (ngưỡng 4,5:1) và 3,732:1 cho viền điều khiển và focus (ngưỡng 3:1). Phạm vi đo giới hạn ở các cặp trong [kiểm thử giao diện](../../tests/appearance.cjs).

## Logo và số tiền

- Dùng nguyên [PNG trong suốt 1764 × 1760](../../assets/hom-beauty.png) do chủ sản phẩm cung cấp. [Mặt nạ CSS](../../css/components.css) giữ tỷ lệ gốc và đổi màu theo theme. Khung 48 × 36px chứa phần nét cao khoảng 35px. Header vẫn 48px cộng safe area. Dưới 360px, giảm khoảng cách và cỡ chữ cạnh logo. Không đổi app icon và splash screen.
- [Ô nhập dùng chung](../../js/money.js) định dạng khi nhập, sửa hoặc dán. Dữ liệu sai không được lưu. Giá trị trống khác 0. Hạn mức số nguyên an toàn là 9.007.199.254.740.991 đồng. Ô lượng, lượt, thứ tự, số điện thoại giữ nguyên.
- Lịch tháng, danh mục và giá trong bộ chọn dùng 50K, 150K, 800K, 1M, 1,25M, 1,5M khi chính xác. Lịch không hiện tiền ở ngày không có giao dịch. Tổng, chi tiết, hồ sơ và báo cáo giữ số đầy đủ. Phân bổ doanh thu giữ nguyên.

**Cần quyết định khi tối ưu lịch.** Khoản 1.250.001 đồng không thể biểu diễn chính xác bằng M với hai chữ số thập phân. Ở 320px và 390px, ô ngày xuống hai dòng, có thể tách chữ số cuối. Ở 768px, số này vừa một dòng. Không cắt bớt hoặc làm tròn.

| Nhập tiền offline | Lịch 320px | Lịch 390px |
| --- | --- | --- |
| ![Ghi chi](expense-input.png) | ![Lịch 320](long-320.png) | ![Lịch 390](long-390.png) |

## Kiểm thử

**Đạt toàn bộ regression** với 44/44 kiểm thử Node, 360/360 ca của 14 bộ HTML và các luồng Playwright trong [browser.sh](../../tests/browser.sh), gồm cài PWA, cập nhật, offline, nghiệp vụ, backup, audit, rollback, khôi phục và CSV.

- Chạy `CHROMIUM=/usr/bin/chromium APPEARANCE_SHOTS=docs/v0812 npm test` với Node 24.22.3, Chromium 156. [Manifest production](../../scripts/production.json) gồm 44 file, có PNG và module tiền. Ảnh review nằm ngoài build.
- [Kiểm thử số](../../tests/money.mjs) và [luồng nhập trên Chromium](../../tests/money-ui.cjs) bao gồm xóa cạnh dấu chấm, sửa giữa chuỗi, clipboard, lỗi, số lớn, giá trị tương đương khi hủy, lưu khoản chi, danh mục, thực thu và phân bổ. Sửa ghi chú giữ nguyên tổng 2.500.000, thực thu và phân bổ 2.350.000. Các bộ thẻ, hoàn tiền, hồ sơ, lịch hẹn và KPI kiểm tra lại số hiển thị và dữ liệu nghiệp vụ.
- Kiểm tra logo bằng SHA-256 của file gốc, màu, kích thước, giải mã khi offline và xử lý cập nhật thiếu PNG. Đo bố cục từ 320 đến 1024px, giả lập safe area trên/dưới 47/34px và trái/phải 25px.
- Kiểm tra bổ sung ngoài suite bằng cách build lại `3480df0` và dùng luồng nâng cấp của [release.cjs](../../tests/release.cjs) trên cùng origin cục bộ. Từ build `5bd8f256` sang `a17bcab5`, toàn bộ 16 store khớp sau cập nhật, ghi offline và khôi phục file cũ thành công. Giữ IndexedDB v3 và backup JSON v1/DB v2/14 nhóm.
- Khi nghiệm thu iPhone, kiểm tra độ rõ của logo trên Safari và PWA, tương phản khi dùng ngoài trời, bàn phím số, dán, con trỏ và cuộn khi sửa giao dịch. Kiểm thử tự động chưa xác nhận hành vi bàn phím iOS thật.
