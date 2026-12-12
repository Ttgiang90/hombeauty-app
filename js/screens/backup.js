import { validateBackup } from "../services/backup-validation.js";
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
        <strong>Kiểm tra bản sao</strong>
        <p>Chọn file từ Tệp hoặc iCloud Drive. Ứng dụng chỉ đọc trên thiết bị, tối đa 16 MiB.</p>
        <input type="file" hidden>
        <button class="btn btn-secondary" data-validate>Kiểm tra file sao lưu</button>
        <div data-result aria-live="polite" hidden></div>
      </div>
      <div class="card backup-panel">
        <strong>Lưu vào iCloud Drive</strong>
        <p>Tạo file, chọn Chia sẻ → Lưu vào Tệp → iCloud Drive → Lưu. Nếu tải xuống, hãy chuyển file từ mục Tải về sang iCloud Drive.</p>
        <p>Kiểm tra file trong Tệp. Ứng dụng không xác minh được nơi lưu hoặc đồng bộ iCloud.</p>
        <strong class="backup-warning">File chứa dữ liệu cá nhân và chưa được mã hóa. Chỉ lưu ở nơi riêng tư.</strong>
      </div>
    </section>`;
  setupValidation(main);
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

function setupValidation(main) {
  const picker = main.querySelector('input[type="file"]');
  const result = main.querySelector("[data-result]");
  let selection = 0;
  main.querySelector("[data-validate]").onclick = () => picker.click();
  picker.oncancel = () => {
    selection++;
    result.hidden = true;
    result.replaceChildren();
  };
  picker.onchange = async () => {
    const file = picker.files[0];
    picker.value = "";
    if (!file) return picker.oncancel();
    const token = ++selection;
    result.hidden = false;
    result.textContent = "Đang kiểm tra…";
    const info = await validateBackup(file);
    if (token !== selection || !result.isConnected) return;
    const title = document.createElement("strong");
    result.replaceChildren(title);
    if (!info.ok) {
      title.className = "backup-warning";
      title.textContent = "Không thể xác nhận file";
      const reason = document.createElement("p");
      reason.textContent = info.message;
      result.append(reason);
      return;
    }
    title.className = "text-primary";
    title.textContent = "File hợp lệ theo các quy tắc kiểm tra hiện tại. Chưa thực hiện khôi phục dữ liệu.";
    const date = new Date(info.exportedAt).toLocaleString(CONFIG.LOCALE, { timeZone: CONFIG.TIMEZONE });
    for (const line of [file.name, "Xuất lúc " + date, "Ứng dụng " + info.appVersion + " · Sao lưu v" + info.backupVersion]) {
      const p = document.createElement("p");
      p.textContent = line;
      result.append(p);
    }
    const counts = document.createElement("dl");
    for (const [label, count] of info.counts) {
      const key = document.createElement("dt");
      const value = document.createElement("dd");
      key.textContent = label;
      value.textContent = count.toLocaleString(CONFIG.LOCALE);
      counts.append(key, value);
    }
    result.append(counts);
  };
}
