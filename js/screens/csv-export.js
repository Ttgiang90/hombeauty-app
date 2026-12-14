import { icon } from "../icons.js";
import { createCsv, tables } from "../services/csv-export.js";
import { download } from "./backup.js";

export function renderCsv(main) {
  main.innerHTML = `
    <section class="screen">
      <div class="screen-heading">
        <h2 class="screen-title">Xuất dữ liệu CSV</h2>
        <button class="icon-button" data-workspace-back data-route="more" aria-label="Quay lại">${icon("back")}</button>
      </div>
      <div class="card backup-panel">
        <label for="csv-table">Bảng dữ liệu</label>
        <select id="csv-table">${Object.entries(tables).map(([key, label]) =>
          `<option value="${key}">${label}</option>`).join("")}</select>
        <strong class="backup-warning">CSV có thể chứa thông tin cá nhân và chưa mã hóa. Chỉ chia sẻ với người tin cậy.</strong>
        <p role="status"></p>
        <button class="btn btn-primary">Tạo file CSV</button>
        <button class="btn btn-secondary" hidden>Hủy</button>
        <p>CSV dùng để phân tích. Để khôi phục, hãy dùng bản sao lưu JSON.</p>
        <p>File gồm cả bản ghi đã xóa và dòng lưu trữ. Cộng cột Thu ròng theo ngày kinh doanh. Giao dịch đã xóa vẫn giữ số tiền gốc, nhưng thu ròng bằng 0. Khoản hoàn còn hiệu lực có thu ròng âm. Không cộng thêm phân bổ dịch vụ hoặc lượt dùng gói.</p>
        <p>Excel có thể tự bỏ số 0 đầu. Khi nhập CSV, chọn kiểu Văn bản cho cột số điện thoại.</p>
      </div>
    </section>`;
  const panel = main.querySelector(".backup-panel");
  const select = panel.querySelector("select");
  const status = panel.querySelector("[role=status]");
  const [action, cancel] = panel.querySelectorAll("button");
  const initial = action.textContent;
  let file, share;
  function reset(message) {
    file = null;
    cancel.hidden = true;
    action.textContent = initial;
    status.textContent = message;
  }
  select.onchange = () => reset("");
  cancel.onclick = () => reset("Đã hủy.");
  action.onclick = async () => {
    if (action.disabled) return;
    action.disabled = select.disabled = cancel.disabled = true;
    try {
      if (!file) {
        status.textContent = "Đang tạo file…";
        const result = await createCsv(select.value);
        file = result.file;
        share = false;
        try { share = navigator.share && navigator.canShare?.({ files: [file] }); }
        catch { /* Trình duyệt không hỗ trợ chia sẻ file. */ }
        status.textContent = `${result.count} bản ghi · ${file.name}`;
        action.textContent = share ? "Chia sẻ" : "Tải xuống";
        cancel.hidden = false;
      } else if (share) {
        await navigator.share({ files: [file] });
        reset("Đã kết thúc chia sẻ. Hãy kiểm tra file đã lưu.");
      } else {
        download(file);
        reset("Đã yêu cầu tải xuống. Hãy kiểm tra file đã lưu.");
      }
    } catch (error) {
      if (error?.name === "AbortError" && file) reset("Đã hủy chia sẻ.");
      else if (file && share) {
        share = false;
        action.textContent = "Tải xuống";
        status.textContent = "Không thể chia sẻ. Bạn có thể tải file xuống.";
      } else reset("Không thể xuất CSV. Vui lòng thử lại.");
    } finally {
      action.disabled = select.disabled = cancel.disabled = false;
    }
  };
  return () => !action.disabled;
}
