// On iOS the clipboard call itself must happen inside the tap. Supply a
// promise for the plain-text Blob while IndexedDB reads the saved records.
export async function copyText(read, toast, fallback) {
  const content = Promise.resolve().then(read);
  try {
    if (navigator.clipboard?.write && globalThis.ClipboardItem) {
      const data = content.then(text => new Blob([text], { type: "text/plain" }));
      data.catch(() => {}); // The browser may deny access before consuming it.
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": data })]);
    } else {
      const text = await content;
      await navigator.clipboard.writeText(text);
    }
    toast("Đã sao chép");
  } catch {
    if (fallback) {
      try { return fallback(await content); }
      catch (error) { return toast(error.message || "Không đọc được nội dung.", true); }
    }
    toast("Không thể sao chép. Hãy kiểm tra nội dung và quyền sao chép.", true);
  }
}
