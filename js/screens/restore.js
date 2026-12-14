import { icon } from "../icons.js";
import { CONFIG } from "../config.js";
import { RecoveryError, prepareRestore, recoveryStatus, createRecoveryBackup } from "../services/restore.js";

const formatTime = value => new Date(value).toLocaleString(CONFIG.LOCALE,{timeZone:CONFIG.TIMEZONE});
const labels = {customers:"Khách hàng",serviceGroups:"Nhóm dịch vụ",services:"Dịch vụ",serviceVariants:"Phân loại",transactions:"Giao dịch",transactionItems:"Chi tiết giao dịch",expenseCategories:"Danh mục chi phí",expenses:"Chi phí",cards:"Gói",cardUsages:"Lịch sử dùng gói",appointments:"Lịch hẹn",monthlyGoals:"Mục tiêu tháng",settings:"Cài đặt",auditLogs:"Nhật ký"};
function download(file) {
  const link = document.createElement("a");
  link.download = file.name;
  link.href = URL.createObjectURL(file);
  document.body.append(link);
  try { link.click(); }
  finally { link.remove(); setTimeout(() => URL.revokeObjectURL(link.href),60000); }
}

export function renderRestore(main) {
  main.innerHTML = `
    <section class="screen" data-restore>
      <div class="screen-heading">
        <h2 class="screen-title">Khôi phục dữ liệu</h2>
        <button class="icon-button" data-workspace-back data-route="more" aria-label="Quay lại">${icon("back")}</button>
      </div>
      <div class="card backup-panel">
        <strong class="backup-warning">Khôi phục sẽ thay thế toàn bộ dữ liệu hiện tại, không gộp dữ liệu.</strong>
        <p>Trước khi khôi phục, nên sao lưu dữ liệu hiện tại ra iCloud Drive và đóng các cửa sổ Hôm Beauty khác.</p>
        <button class="btn btn-secondary" data-route="backup">Sao lưu dữ liệu hiện tại</button>
        <button class="btn btn-primary" type="button" data-choose>Chọn file khôi phục</button>
        <input type="file" accept=".json,application/json" hidden>
        <div aria-live="polite" data-preview></div>
        <div data-confirm hidden>
          <label><input type="checkbox" data-agree> Tôi hiểu dữ liệu hiện tại sẽ bị thay thế.</label>
          <button class="btn btn-primary" data-apply disabled>Khôi phục toàn bộ dữ liệu</button>
          <button class="btn btn-secondary" data-cancel>Hủy khôi phục</button>
        </div>
        <p role="status" data-message></p>
        <button class="btn btn-primary" data-reload hidden>Tải lại ứng dụng</button>
      </div>
      <div class="card backup-panel">
        <strong>Bản dự phòng trước khôi phục</strong>
        <p data-recovery-status>Đang kiểm tra…</p>
        <p>Chỉ giữ một bản gần nhất trước lần khôi phục thành công. Bản nội bộ có thể mất khi xóa dữ liệu ứng dụng. Hãy xuất ra Tệp nếu cần giữ.</p>
        <button class="btn btn-secondary" data-export disabled>Xuất bản dự phòng</button>
        <p role="status" data-export-status></p>
      </div>
    </section>`;
  const panel = main.querySelector("[data-restore]");
  const q = selector => panel.querySelector(selector);
  const input = q('input[type="file"]'), preview = q("[data-preview]"), message = q("[data-message]");
  const choose = q("[data-choose]"), confirmation = q("[data-confirm]"), agree = q("[data-agree]");
  const apply = q("[data-apply]"), reload = q("[data-reload]"), cancel = q("[data-cancel]");
  const exportButton = q("[data-export]"), exportStatus = q("[data-export-status]");
  let token = 0, prepared = null, busy = false, restored = false, recoveryFile = null;
  const add = value => { const p=document.createElement("p"); p.textContent=value; preview.append(p); };
  function clear() {
    prepared = null; agree.checked = false; apply.disabled = true;
    confirmation.hidden = true; preview.replaceChildren();
  }
  function reset() { ++token; clear(); input.value=""; message.textContent=""; }
  async function refreshRecovery() {
    try {
      const status = await recoveryStatus();
      q("[data-recovery-status]").textContent = status ? "Tạo lúc: "+formatTime(status.createdAt) : "Chưa có bản dự phòng.";
      exportButton.disabled = !status || busy || restored;
    } catch { q("[data-recovery-status]").textContent="Không đọc được bản dự phòng."; }
  }
  refreshRecovery();
  choose.onclick = () => { if (!busy && !restored) { reset(); input.click(); } };
  input.onchange = async () => {
    if (busy || restored) return;
    const id=++token, file=input.files?.[0];
    clear(); message.textContent="";
    if (!file) return;
    message.textContent="Đang kiểm tra file và dữ liệu hiện tại…";
    const fresh = () => id===token && panel.isConnected;
    try {
      const plan=await prepareRestore(file);
      if (!fresh()) return;
      prepared=plan;
      message.textContent="File hợp lệ. Chưa thay đổi dữ liệu.";
      add("File: "+file.name);
      for (const warning of plan.info.warnings) add("Cảnh báo: " + warning);
      add("Thời điểm chụp: "+formatTime(plan.info.exportedAt));
      add("Phiên bản: "+plan.info.appVersion+" · Backup: "+plan.info.backupVersion+" · DB: "+plan.info.dbVersion);
      add("Số bản ghi hiện tại → trong file (gồm lịch sử đã xóa):");
      for (const [name,count] of Object.entries(plan.info.counts)) add(labels[name]+": "+plan.currentCounts[name]+" → "+count);
      if (!plan.changed) {
        message.textContent="Không có thay đổi. Dữ liệu và bản dự phòng được giữ nguyên.";
        return;
      }
      if (plan.replacesSnapshot) {
        add("Bản dự phòng trước đó sẽ bị thay thế. Có thể xuất ra Tệp bằng nút bên dưới trước khi xác nhận.");
        recoveryFile=null;
        exportButton.textContent="Xuất bản dự phòng";
        await refreshRecovery();
        if (!fresh()) return;
      }
      confirmation.hidden=false;
    } catch (error) {
      if (fresh()) message.textContent=error instanceof RecoveryError ? error.message : "Không thể kiểm tra file. File không hợp lệ hoặc không đọc được dữ liệu hiện tại. Chưa thay đổi dữ liệu.";
    }
  };
  agree.onchange = () => { apply.disabled = !prepared || !agree.checked || busy; };
  cancel.onclick = () => { if (!busy) { reset(); message.textContent="Đã hủy. Dữ liệu không thay đổi."; } };
  apply.onclick = async () => {
    if (!prepared || !agree.checked || busy || restored) return;
    if (!window.confirm(prepared.replacesSnapshot ? "Thay toàn bộ dữ liệu và ghi đè bản dự phòng trước đó?" : "Thay thế toàn bộ dữ liệu hiện tại bằng file đã chọn? Bản dự phòng nội bộ sẽ được tạo trước khi ghi.")) return;
    const plan=prepared;
    busy=true;
    for (const control of [choose,apply,cancel,agree,exportButton]) control.disabled=true;
    message.textContent="Đang khôi phục. Không đóng ứng dụng.";
    try {
      await plan.apply();
      restored=true;
      clear();
      message.textContent="Khôi phục thành công. Đã kiểm tra dữ liệu và lưu bản dự phòng. Hãy tải lại ứng dụng.";
      reload.hidden=false;
    } catch (error) {
      clear();
      const detail=error?.message;
      message.textContent=typeof detail==="string" && /^(Phiên dữ liệu|Không đủ dung lượng|Bản dự phòng đã thay đổi|Dữ liệu đã thay đổi|Dữ liệu kiểm tra sau ghi|Không xác nhận được bản dự phòng)/.test(detail)
        ? detail : "Khôi phục thất bại. Không ghi nhận khôi phục; vui lòng kiểm tra lại và thử lại.";
    } finally {
      busy=false;
      if (!restored) {
        for (const control of [choose,cancel,agree]) control.disabled=false;
        await refreshRecovery();
      }
    }
  };
  reload.onclick = () => window.location.reload();
  exportButton.onclick = async () => {
    if (busy || restored) return;
    busy=true; exportButton.disabled=true; choose.disabled=true; apply.disabled=true;
    try {
      if (!recoveryFile) {
        recoveryFile=await createRecoveryBackup();
        exportButton.textContent="Lưu file dự phòng";
        exportStatus.textContent=recoveryFile.name;
        return;
      }
      if (navigator.share && navigator.canShare?.({files:[recoveryFile]})) {
        try { await navigator.share({files:[recoveryFile]}); }
        catch (error) { if (error.name==="AbortError") return; else download(recoveryFile); }
      } else download(recoveryFile);
      recoveryFile=null; exportButton.textContent="Xuất bản dự phòng";
      exportStatus.textContent="Đã yêu cầu xuất file. Kiểm tra file trong Tệp; chưa xác minh nơi lưu.";
    } catch {
      recoveryFile=null; exportButton.textContent="Xuất bản dự phòng";
      exportStatus.textContent="Không thể xuất bản dự phòng.";
    } finally {
      busy=false; exportButton.disabled=false; choose.disabled=false;
      apply.disabled=!prepared || !agree.checked;
    }
  };
  return () => !busy && !restored;
}
