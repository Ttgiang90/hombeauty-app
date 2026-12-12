import { CONFIG } from "../config.js";
import { getById, updateRecord } from "../db.js";
import { backupStatus, createBackup } from "../services/backup.js";

let busy = false;

export async function showBackupStatus(target, time) {
  try {
    const value = (await getById("settings", "lastBackupAt"))?.value;
    target.textContent = backupStatus(value);
    if (time) time.textContent = value ? new Date(value).toLocaleString(CONFIG.LOCALE,
      { timeZone: CONFIG.TIMEZONE }) : "Chưa có";
  } catch {
    target.textContent = "Không đọc được lịch sử sao lưu";
  }
}

function download(file) {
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

export function renderBackup(main) {
  main.innerHTML = `
    <section class="screen">
      <div class="screen-heading">
        <h2 class="screen-title">Sao lưu dữ liệu</h2>
        <button class="icon-button" data-route="more" aria-label="Quay lại">‹</button>
      </div>
      <div class="card backup-panel">
        <strong class="text-primary" data-status></strong>
        <p>Lần gần nhất · <span data-time></span></p>
        <p role="status"></p>
        <button class="btn btn-primary">Tạo bản sao lưu JSON</button>
        <button class="btn btn-secondary" hidden>Hủy</button>
      </div>
      <div class="card backup-panel">
        <strong>Lưu vào iCloud Drive</strong>
        <p>Tạo file, chọn Chia sẻ → Lưu vào Tệp → iCloud Drive → Lưu. Nếu tải xuống, hãy chuyển file từ mục Tải về sang iCloud Drive.</p>
        <p>Kiểm tra file trong Tệp. Ứng dụng không xác minh được nơi lưu hoặc đồng bộ iCloud.</p>
        <strong class="backup-warning">File chứa dữ liệu cá nhân và chưa được mã hóa. Chỉ lưu ở nơi riêng tư.</strong>
      </div>
    </section>`;
  const panel = main.querySelector(".backup-panel");
  const [action, cancel] = panel.querySelectorAll("button");
  const message = panel.querySelector("[role=status]");
  const refresh = () => showBackupStatus(panel.querySelector("[data-status]"), panel.querySelector("[data-time]"));
  refresh();
  const initial = action.textContent;
  let file, step;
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
  cancel.onclick = () => reset("Đã hủy ghi nhận sao lưu.");
  reset("");
  action.onclick = async () => {
    if (busy) return;
    busy = action.disabled = cancel.disabled = true;
    let exported = false;
    try {
      if (step === "create") {
        message.textContent = "Đang tạo file…";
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
        set("confirm", "Tôi đã lưu file", "Chỉ xác nhận sau khi kiểm tra file trong Tệp.");
        return;
      }
      // Call share on a fresh tap, before any asynchronous work.
      if (step === "share") await navigator.share({ files: [file] });
      exported = true;
      const value = new Date().toISOString();
      await updateRecord("settings", { key: "lastBackupAt", value, updatedAt: value });
      reset("Đã ghi nhận lần xuất file.");
      await refresh();
    } catch (error) {
      if (exported) reset("Đã xuất file nhưng không ghi được thời điểm sao lưu.");
      else if (error.name === "AbortError") reset("Đã hủy chia sẻ.");
      else if (file && step !== "download") set("download", "Tải file JSON", "Không thể chia sẻ. Bạn có thể tải file.");
      else reset("Không thể tạo hoặc tải file. Vui lòng thử lại.");
    } finally {
      busy = action.disabled = cancel.disabled = false;
    }
  };
}
