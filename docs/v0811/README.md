# V0.8.1.1 · Design System Foundation

**Bản `0.8.1.1-dev`** từ `eef8f68` đã vào `main` qua [PR #41](https://github.com/Ttgiang90/hombeauty-app/pull/41) tại `3480df0`. Chủ sản phẩm đã xác nhận nghiệm thu iPhone **3/3**.

## Cách dùng

Vào **Khác → Màu giao diện**. Chọn Sáng, Tối hoặc Theo hệ thống, sau đó chọn một trong sáu màu. Mỗi lựa chọn có hiệu lực ngay. Đổi chế độ hệ thống khi đang nhập không dựng lại màn hình.

- **Màu** mặc định Olive. Bản ghi `settings.theme` vẫn theo file JSON và quy trình ghi hiện tại. Đổi màu vẫn có thể khiến bản xem trước khôi phục mất hiệu lực.
- **Chế độ** mặc định Sáng để giữ trải nghiệm V0.7. Trình duyệt lưu riêng tại `hombeauty.displayMode`. Xóa dữ liệu trình duyệt sẽ mất lựa chọn. Nếu trình duyệt từ chối ghi, ứng dụng báo rõ lựa chọn tạm thời. Khôi phục JSON giữ chế độ của trình duyệt nhận file.

## Ảnh chụp Chromium

Dữ liệu mô phỏng trong DB TEST cô lập. Điện thoại 390 × 844 CSS px và tablet 768 × 1024 CSS px.

| Sáng | Tối |
| --- | --- |
| ![Thu chi sáng](ledger-light.png) | ![Thu chi tối](ledger-dark.png) |
| ![Chọn màu sáng](settings-light.png) | ![Chọn màu tối](settings-dark.png) |
| ![Ghi chi sáng](expense-light.png) | ![Ghi chi tối](expense-dark.png) |

[Dialog có focus khi offline](dialog-dark.png) · [Bộ chọn trên tablet](tablet-dark.png)

## Bảng màu

Các cột tương ứng với biến CSS trong [themes.css](../../css/themes.css). `--primary-dark` là tên tương thích của `--primary`. Mẫu xem trước dùng cùng biến với giao diện.

### Sáng

| Theme | `--background` | `--surface` | `--surface-secondary` | `--primary` | `--primary-soft` | `--text` | `--text-secondary` | `--border` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Olive | `#f7f8f4` | `#ffffff` | `#eef1e9` | `#4e6543` | `#e5ebdf` | `#29332b` | `#535f52` | `#dce3d8` |
| Pink | `#fdf7f9` | `#ffffff` | `#f8edf1` | `#89445f` | `#f4e2e9` | `#392c32` | `#69535e` | `#ecdae2` |
| Lavender | `#f9f7fc` | `#ffffff` | `#f0ebf7` | `#655087` | `#ebe4f5` | `#352e40` | `#61566f` | `#e4ddef` |
| Blue | `#f5f9fd` | `#ffffff` | `#eaf2f9` | `#365f85` | `#e2edf7` | `#293947` | `#4d6173` | `#dae5ef` |
| Caramel | `#fcf8f3` | `#ffffff` | `#f5ede4` | `#805334` | `#f1e5d8` | `#40342a` | `#67594e` | `#eaddcf` |
| Teal | `#f4faf8` | `#ffffff` | `#e8f3f0` | `#286661` | `#dcefeb` | `#293c38` | `#495f5a` | `#d7e7e2` |

### Tối

| Theme | `--background` | `--surface` | `--surface-secondary` | `--primary` | `--primary-soft` | `--text` | `--text-secondary` | `--border` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Olive | `#141914` | `#1e251e` | `#283128` | `#b4d4a5` | `#31402f` | `#e9f1e5` | `#b9c6b5` | `#394638` |
| Pink | `#1d151a` | `#2a1f25` | `#35272f` | `#f3afca` | `#482c3a` | `#f8eaf0` | `#d6bac7` | `#503946` |
| Lavender | `#191622` | `#24202f` | `#302a3d` | `#cdb8fa` | `#3c3052` | `#f2ecfc` | `#c6bad9` | `#433b54` |
| Blue | `#121921` | `#1b2531` | `#253242` | `#a7cefa` | `#283e55` | `#e6f1ff` | `#b4c6db` | `#364860` |
| Caramel | `#1c1713` | `#28211c` | `#352c24` | `#efbf91` | `#453425` | `#faf0e6` | `#d6c1ad` | `#514033` |
| Teal | `#111b1a` | `#1a2725` | `#233532` | `#8dd9cd` | `#24443f` | `#e4f6f2` | `#b0cdc6` | `#354d48` |

### Vai trò dùng chung

| Token | Sáng | Tối |
| --- | --- | --- |
| `--on-primary` | `#ffffff` | `#16201f` |
| `--income` | `#16643f` | `#82dfab` |
| `--income-soft` | `#e4f4ea` | `#1b3b2e` |
| `--expense` | `#a12f40` | `#ffa4af` |
| `--expense-soft` | `#fbe9ec` | `#49272f` |
| `--danger` | `#a12737` | `#ff99a5` |
| `--warning` | `#81500d` | `#ffca80` |
| `--warning-soft` | `#fff1dc` | `#41301e` |
| `--on-status` | `#ffffff` | `#20191b` |
| `--focus` | `var(--primary)` | `var(--primary)` |
| `--control-border` | `#767d79` | `#929c99` |
| `--disabled` | `var(--text-secondary)` | `var(--text-secondary)` |
| `--disabled-surface` | `var(--surface-secondary)` | `var(--surface-secondary)` |
| `--scrim` | `rgb(21 25 23 / 42%)` | `rgb(9 11 13 / 65%)` |

## Kích thước và thao tác

- [base.css](../../css/base.css) giữ system font và thang khoảng cách 4, 8, 12, 16, 20, 24, 32 px. `--type-title` 20px/600, `--type-metric` 24–28px/650, `--type-body` 15px, `--type-caption` 13px, `--type-input` 16px. Số dùng `tabular-nums`.
- `--header-height` 48px, `--nav-height` 58px, cộng phần an toàn tương ứng. `--touch` 44px. `--gutter` 12–16px, tablet 24px. Khung tối đa 768px. Dưới 350px, lịch tháng và lịch hẹn thu lề riêng để đủ bảy cột 44px ở 320px.
- [components.css](../../css/components.css) và [screens.css](../../css/screens.css) dùng góc khối 12–16px, giảm bóng, chuẩn hóa nút, trường nhập, thẻ, đường phân cách, nhãn, dialog và bottom sheet. Focus có viền 2px, nút đang nhấn đổi độ sáng, điều khiển vô hiệu hóa có màu riêng. Nhãn phụ chủ yếu 12–13px. Ngoại lệ gồm số tiền trong lưới ngày 10–12px trên điện thoại và nhãn điều hướng 11px dưới 360px.
- SVG nội bộ dùng nét tròn và `currentColor`. Nút chỉ có biểu tượng giữ tên truy cập. Giữ các ký tự nằm trong nhãn văn bản hiện hành. Không thêm dependency, đổi logo, route, bố cục nghiệp vụ, định dạng tiền, Gói hoặc KPI.

## Kiểm thử kỹ thuật

Chạy `CHROMIUM=/usr/bin/chromium npm test` trên Node 24.22.3 và Chromium 156. Đặt biến `APPEARANCE_SHOTS` trỏ đến thư mục ảnh để chụp lại. Các ảnh nằm ngoài bản build.

| Phạm vi | Kết quả |
| --- | --- |
| Build và regression | 42 file production. 40/40 kiểm thử Node, 360/360 ca trong 14 bộ HTML. Các luồng Chromium hiện hành gồm PWA, cập nhật, offline, nghiệp vụ, CSV, backup, audit, rollback và restore. |
| [appearance.cjs](../../tests/appearance.cjs) | 12 tổ hợp màu trên bộ chọn, ba chế độ, đổi hệ thống hai chiều, lưu và reload offline, phím Enter, lỗi ghi bộ nhớ, focus và nội dung dialog. |
| Kích thước | Không tràn ngang ở các màn hình đã đo tại 320, 360, 375, 390, 414, 430, 768 và 1024px. Đo nút, cỡ nhập, header, navigation, lịch, báo cáo, biểu mẫu, Khác, khôi phục và dialog. Biểu đồ vẫn cuộn nội bộ. Safe area giả lập trên/dưới 47/34px và trái/phải 25px. Bottom sheet được kiểm tra riêng bằng mẫu DOM vì chưa có luồng nghiệp vụ sử dụng. |
| WCAG AA | Tỷ lệ thấp nhất của các cặp chữ/nền đã đo là 5,245:1 (ngưỡng 4,5:1), viền điều khiển và focus là 3,394:1 (ngưỡng 3:1). Đường chia trang trí dùng `--border`. Đây là phép đo token, chưa phải đánh giá toàn bộ khả năng tiếp cận. |
| Dữ liệu | Đổi chế độ và đổi hệ thống giữ nguyên 16 store DB v3. Backup JSON v1/DB v2 khớp 14 nhóm. Sau khi thay theme và khôi phục, cả 14 nhóm khớp file, Lavender trở lại và chế độ Tối của nơi nhận vẫn giữ nguyên. |

**Kiểm tra bổ sung ngoài suite.** Build lại `a32f6b1` (V0.7.5.7.1 đã nghiệm thu) trong thư mục tạm. Dùng máy chủ TEST cục bộ và luồng cập nhật của `tests/release.cjs` để nâng cấp qua Service Worker sang build `5bd8f256`. Sau tải lại ngoại tuyến, theme Pink được giữ, chế độ mặc định Sáng, cả 16 store khớp trước nâng cấp. Ghi thêm khi offline rồi khôi phục JSON từ bản cũ cũng khớp.

## File thay đổi

- Giao diện gồm `index.html`, bốn file CSS nêu trên, `js/app.js`, `js/appearance.js`, `js/icons.js` và SVG cho `js/screens/{appointments,backup,csv-export,ledger,reports,restore}.js`.
- Phiên bản và cache gồm `js/config.js`, `sw.js`, `scripts/production.json`. Không sửa logic Service Worker, DB, dịch vụ nghiệp vụ hay định dạng backup.
- Kiểm thử gồm `tests/appearance.cjs`, `tests/browser.sh`, `tests/production.mjs` và các tham chiếu phiên bản/cache trong `tests/{backup,legacy-audit,refunds,release,server,update-safety}.cjs`.
- Tài liệu gồm `MASTER_CONTEXT.md` V1.29, `TECHNICAL_SPEC.md` V1.29, `ROADMAP.md` V1.30 và báo cáo cùng tám ảnh trong `docs/v0811/`.

## Danh sách kiểm tra thực tế của V0.8.1.1

1. Trên iPhone, kiểm tra Safari và PWA ở Sáng, Tối, Theo hệ thống. Đóng mở lại khi offline. Kiểm tra màu thanh trạng thái, vùng tai thỏ và thanh Home ở cả hai hướng.
2. Thử Ghi thu, Ghi chi, tạo khách nhanh và hủy dialog với bàn phím thật. Kiểm tra cuộn tới nút cuối, zoom khi focus, thao tác một tay và VoiceOver.
3. Kiểm tra số tiền dài, chữ phóng lớn và ngày có cả thu lẫn chi. Số dài có thể xuống dòng trong lưới vì vẫn dùng định dạng hiện hành. Trên tablet, kiểm tra vùng nội dung và dialog khi xoay máy.

Chỉ chủ sản phẩm xác nhận nghiệm thu. Kết quả Chromium không thay thế kiểm tra thiết bị.
