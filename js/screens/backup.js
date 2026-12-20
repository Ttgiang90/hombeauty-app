import { icon } from "../icons.js";
import { CONFIG } from "../config.js";
import { updateRecord } from "../db.js";
import { backupStatus, businessDigest, readBackupData, createBackup, createRescue } from "../services/backup.js";
import { readBackupFile, validateBackupFile } from "../services/backup-validation.js";
import { capacityOf, checkCapacity } from "../services/backup-capacity.js";

let busy = false;

export async function showBackupStatus(target, time) {
  try {
    const data = await readBackupData();
    const receipt = data.settings.find(row => row.key === "lastBackupAt");
    const value = receipt?.value;
    let status = backupStatus(value);
    const format = date => new Date(date).toLocaleString(CONFIG.LOCALE, {timeZone:CONFIG.TIMEZONE});
    if (time) time.textContent = !value ? "Chưa có" : receipt.digest
      ? "Chụp dữ liệu " + format(value) + " · Xuất file " + format(receipt.updatedAt)
      : format(value);
    let warning;
    try { warning = checkCapacity(capacityOf(data)); }
    catch (error) {
      target.textContent = status + " · " + error.message + ". Giữ nguyên thiết bị và tải dữ liệu cứu hộ.";
      return false;
    }
    if (warning) status += " · " + warning;
    if (receipt?.digest && receipt.digest !== await businessDigest(data)) {
      status += " · Dữ liệu nghiệp vụ đã thay đổi sau khi chụp. Nên sao lưu lại.";
    }
    if (value && !receipt.digest) status += " · Mốc cũ, chưa rõ thời điểm chụp và các thay đổi sau đó.";
    target.textContent = status;
    return true;
  } catch {
    target.textContent = "Không đọc được lịch sử sao lưu";
    return false;
  }
}

export function download(file) {
  const link = document.createElement("a");
  link.download = file.name;
  link.href = URL.createObjectURL(file);
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }
}

export function storagePanel(panel, storage = navigator.storage) {
  const info = panel.querySelector("p");
  const button = panel.querySelector("button");
  async function refresh(request) {
    button.disabled = true;
    const lines = [];
    try {
      const persistent = request ? await storage.persist() : await storage?.persisted?.();
      lines.push(persistent === true ? "Đã cấp quyền lưu trữ lâu dài."
        : persistent === false ? "Chưa được cấp quyền lưu trữ lâu dài."
        : "Trình duyệt không cung cấp trạng thái lưu trữ lâu dài.");
      button.hidden = persistent === true || !storage?.persist;
    } catch {
      lines.push("Không thể kiểm tra hoặc xin quyền lưu trữ.");
    }
    try {
      const {usage, quota} = await storage?.estimate?.() ?? {};
      if (Number.isFinite(usage) && Number.isFinite(quota)) {
        const mb = bytes => (bytes / 1e6).toFixed(1);
        lines.push("Đã dùng " + mb(usage) + " MB · Hạn mức ước tính " + mb(quota) + " MB.");
      } else lines.push("Không có ước tính dung lượng.");
    } catch { lines.push("Không đọc được ước tính dung lượng."); }
    info.textContent = lines.join(" ");
    button.disabled = false;
  }
  button.onclick = () => refresh(true);
  return refresh(false);
}

export function renderBackup(main) {
  main.innerHTML = `
    <section class="screen">
      <div class="screen-heading">
        <h2 data-workspace-title>Sao lưu dữ liệu</h2>
        <button class="icon-button" data-workspace-back data-route="more" aria-label="Quay lại">${icon("back")}</button>
      </div>
      <div class="card backup-panel">
        <strong class="text-primary" data-status></strong>
        <p>Lần gần nhất · <span data-time></span></p>
        <p role="status"></p>
        <small>File chứa cả dữ liệu cửa hàng và sổ cá nhân nếu đã thiết lập. Hãy lưu ở nơi riêng tư.</small>
        <button class="btn btn-primary">Tạo bản sao lưu JSON</button>
        <button class="btn btn-secondary" hidden>Hủy</button>
        <div data-rescue hidden>
          <p class="backup-warning">Dữ liệu cứu hộ chưa mã hóa, có thể có lỗi. Lưu riêng tư để kiểm tra trên TEST. Không dùng để khôi phục trực tiếp. Giữ bản gốc và lịch sử trên máy. Có thể xuất riêng bản dự phòng ở Khôi phục dữ liệu.</p>
          <button class="btn btn-secondary">Tải dữ liệu cứu hộ</button>
        </div>
      </div>
      <div class="card backup-panel" data-validate>
        <strong>Kiểm tra file sao lưu</strong>
        <p>Chỉ đọc file để kiểm tra. Không thay đổi dữ liệu hiện tại.</p>
        <button class="btn btn-secondary" type="button" data-choose>Kiểm tra file sao lưu</button>
        <input type="file" accept=".json,application/json" hidden>
        <div aria-live="polite" data-result></div>
      </div>
      <div class="card backup-panel">
        <strong>Lưu vào iCloud Drive</strong>
        <details><summary>Xem thêm</summary>
        <p>Tạo file, chọn Chia sẻ → Lưu vào Tệp → iCloud Drive → Lưu. Nếu tải xuống, hãy chuyển file từ mục Tải về sang iCloud Drive.</p>
        <p>Kiểm tra file thực sự tồn tại trong Tệp. Ứng dụng không xác minh được việc lưu file hoặc đồng bộ iCloud.</p></details>
        <strong class="backup-warning">File chứa dữ liệu cá nhân và chưa được mã hóa. Chỉ lưu ở nơi riêng tư.</strong>
      </div>
      <div class="card backup-panel" data-storage>
        <strong>Lưu trữ trên thiết bị</strong>
        <p role="status"></p>
        <details><summary>Xem thêm</summary><small>Ước tính cho trang này không phản ánh dung lượng trống thực tế của iPhone. Dữ liệu vẫn có thể mất kể cả khi đã cấp quyền. Lưu trữ lâu dài không thay thế sao lưu.</small></details>
        <button hidden class="btn btn-secondary">Xin quyền lưu trữ lâu dài</button>
      </div>
    </section>`;
  storagePanel(main.querySelector("[data-storage]"));
  bindValidation(main.querySelector("[data-validate]"));
  const panel = main.querySelector(".backup-panel");
  const [action, cancel] = panel.querySelectorAll("button");
  const message = panel.querySelector("[role=status]");
  const rescue = panel.querySelector("[data-rescue]");
  const refresh = async () => {
    const available = await showBackupStatus(panel.querySelector("[data-status]"), panel.querySelector("[data-time]"));
    if (!available) rescue.hidden = false;
  };
  refresh();
  const initial = action.textContent;
  let file, step, exportedAt;
  function set(next, label, note) {
    step = next;
    action.textContent = label;
    message.textContent = note;
    cancel.hidden = !file;
  }
  function reset(note) {
    file = null;
    set("create", initial, note);
  }
  rescue.querySelector("button").onclick = async () => {
    if (busy) return;
    busy = true;
    try { download(await createRescue()); }
    catch { message.textContent = "Không thể xuất dữ liệu cứu hộ. Giữ nguyên dữ liệu trên thiết bị."; }
    finally { busy = false; }
  };
  cancel.onclick = () => reset("Đã hủy ghi nhận sao lưu.");
  reset("");
  action.onclick = async () => {
    if (busy) return;
    busy = action.disabled = cancel.disabled = true;
    let exported = false;
    try {
      if (step === "create") {
        message.textContent = "Đang tạo file…";
        rescue.hidden = true;
        file = await createBackup();
        if (navigator.share && navigator.canShare?.({ files: [file] })) {
          set("share", "Chia sẻ", file.name);
        } else {
          set("download", "Tải file JSON", file.name);
        }
        return;
      }
      if (step === "download") {
        download(file);
        exportedAt = new Date().toISOString();
        set("confirm", "Tôi đã lưu file", "Chỉ xác nhận sau khi kiểm tra file trong Tệp.");
        return;
      }
      // Call share on a fresh tap, before any asynchronous work.
      if (step === "share") {
        await navigator.share({ files: [file] });
        exportedAt = new Date().toISOString();
      }
      exported = true;
      const { envelope } = await readBackupFile(file);
      await updateRecord("settings", {
        key: "lastBackupAt", value: envelope.exportedAt, updatedAt: exportedAt,
        digest: await businessDigest(envelope.data)
      });
      reset("Đã ghi nhận lần xuất file.");
      await refresh();
    } catch (error) {
      if (exported) reset("Đã xuất file nhưng không ghi được thời điểm sao lưu. " + error.message);
      else if (error.name === "AbortError") reset("Đã hủy chia sẻ.");
      else if (file && step !== "download") set("download", "Tải file JSON", "Không thể chia sẻ. Bạn có thể tải file.");
      else {
        rescue.hidden = false;
        reset("Không thể tạo hoặc tải file. " + error.message);
      }
    } finally {
      busy = action.disabled = cancel.disabled = false;
    }
  };
  return () => !busy;
}

function bindValidation(panel) {
  const input = panel.querySelector('input[type="file"]');
  const result = panel.querySelector("[data-result]");
  let request = 0;
  const append = value => {
    const p = document.createElement("p");
    p.textContent = value;
    result.append(p);
  };
  panel.querySelector("[data-choose]").onclick = () => {
    ++request;
    input.value = "";
    result.replaceChildren();
    input.click();
  };
  input.onchange = async () => {
    const token = ++request;
    result.replaceChildren();
    const file = input.files?.[0];
    if (!file) return;
    append("Đang kiểm tra file…");
    const fresh = () => token === request && panel.isConnected;
    try {
      const info = await validateBackupFile(file);
      if (!fresh()) return;
      result.replaceChildren();
      append("File hợp lệ theo các quy tắc kiểm tra hiện tại. Chưa thực hiện khôi phục dữ liệu.");
      append("Tên file: " + file.name);
      for (const warning of info.warnings) append("Cảnh báo: " + warning);
      append("Thời điểm chụp: " + new Date(info.exportedAt).toLocaleString(CONFIG.LOCALE, {timeZone: CONFIG.TIMEZONE}));
      append("Phiên bản ứng dụng: " + info.appVersion + " · Backup: " + info.backupVersion + " · DB: " + info.dbVersion);
      const labels = {customers:"Khách hàng",serviceGroups:"Nhóm dịch vụ",services:"Dịch vụ",serviceVariants:"Phân loại",transactions:"Giao dịch",transactionItems:"Chi tiết giao dịch",expenseCategories:"Danh mục chi phí",expenses:"Chi phí",cards:"Gói",cardUsages:"Lịch sử dùng gói",appointments:"Lịch hẹn",monthlyGoals:"Mục tiêu tháng",settings:"Cài đặt",auditLogs:"Nhật ký"};
      for (const [key,count] of Object.entries(info.counts)) append(labels[key] + ": " + count);
    } catch (error) {
      if (!fresh()) return;
      result.replaceChildren();
      const detail = typeof error?.message === "string" &&
        /^(File|Dữ liệu|[A-Za-z]+(?: #\d+)?): /.test(error.message)
        ? error.message : "Không đọc hoặc kiểm tra được file.";
      append("File không hợp lệ. " + detail);
      append("Dữ liệu hiện tại không thay đổi.");
    }
  };
}
