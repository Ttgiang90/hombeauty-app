const assert = require("node:assert/strict");

module.exports = async function csv(page) {
  const snapshot = () => page.evaluate(async () => {
    const { getAll, getStoreNames } = await import("/js/db.js");
    return Promise.all(getStoreNames().map(getAll));
  });
  await page.evaluate(async () => {
    const { openDB } = await import("/js/db.js");
    const { createCsv, tables, csvName } = await import("/js/services/csv-export.js");
    const db = await openDB();
    if (db.name !== "HomBeautyRefundTEST" || navigator.onLine) throw Error("TEST offline only");
    if (csvName("cards", new Date("2026-12-31T17:00:01Z")) !== "hombeauty-cards-20270101-000001.csv")
      throw Error("Vietnam time");
    const write = records => new Promise((resolve, reject) => {
      const tx = db.transaction(Object.keys(records), "readwrite");
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      for (const [name, rows] of Object.entries(records)) {
        const store = tx.objectStore(name);
        store.clear();
        rows.forEach(row => store.put(row));
      }
    });
    await write(Object.fromEntries(Object.keys(tables).map(key => [key, []])));
    for (const table of Object.keys(tables)) {
      const { file, count } = await createCsv(table);
      if (count || !/^"ID",[^\r\n]+\r\n$/.test(await file.text())) throw Error(table);
    }
    const deletedAt = "2026-01-01T00:00:00Z";
    const sale = { id: "sale", type: "card_sale", customerId: "c", receivedAmount: 100001 };
    const line = { id: "detail", transactionId: "sale", groupNameSnapshot: "Nhóm cũ",
      serviceNameSnapshot: "Gội cũ", allocatedRevenue: 100001 };
    const data = {
      transactions: [sale, { id: "use", type: "service", customerId: "c", isVisit: true,
        cardId: "card", cardUsageId: "u", receivedAmount: 0 },
        { id: "refund", type: "refund", relatedTransactionId: "paid", receivedAmount: 12345 },
        { id: "paid", type: "service", receivedAmount: 50000, isVisit: true }],
      transactionItems: [line, { ...line, id: "old", deletedAt },
        { ...line, transactionId: "use", id: "covered", cardUsageId: "u", allocatedRevenue: 0 }],
      cards: [{ id: "card", saleTransactionId: "sale", serviceNameSnapshot: "Gội cũ" }],
      cardUsages: [{ id: "u", transactionId: "use", cardId: "card", sessionsUsed: 2 }],
      expenses: [{ id: "e", categoryNameSnapshot: "Chi cũ", amount: 34567, deletedAt }],
      customers: [{ id: "c", phone: "00123", name: 'Á 😊, "B"\nC',
        channels: [{type:"zalo",accountName:"@cmd"}], note: " \t\u0001\u200b=cmd" },
        { id: "+cmd", name: "\r\n-cmd", phone: " +cmd" }],
      settings: [{key:"lastBackupAt",value:deletedAt}]
    };
    await write(data);
    // Queue an atomic edit immediately behind the export transaction.
    let edit;
    const result = await createCsv("transactionItems", () => ({
      transaction(stores, mode) {
        if (mode !== "readonly" || edit) throw Error("Expected one readonly transaction");
        const tx = db.transaction(stores, mode);
        edit = write({ transactions: [{ ...sale, customerId: "changed" }],
          transactionItems: [{ ...line, serviceNameSnapshot: "changed" }] });
        return tx;
      }
    }));
    await edit;
    const text = await result.file.text();
    if (!text.includes('"c"') || !text.includes("Gội cũ") || text.includes("changed")) throw Error("Torn read");
    await write(data);
  });
  const before = await snapshot();
  const csv = await page.evaluate(async () => {
    const { createCsv, tables } = await import("/js/services/csv-export.js");
    const output = {};
    for (const table of Object.keys(tables)) {
      const { file, count } = await createCsv(table);
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.slice(0,3).join() !== "239,187,191" || !count) throw Error(table);
      output[table] = await file.text();
    }
    return output;
  });
  assert.match(csv.customers, /"Á 😊, ""B""\nC","00123"/);
  for (const value of ["@cmd", " \t\u0001\u200b=cmd", "+cmd", "\r\n-cmd", " +cmd"])
    assert.ok(csv.customers.includes('"' + "'" + value + '"'));
  assert.match(csv.transactions, /"refund".*"Hoàn tiền".*"paid".*,12345,-12345,0,/);
  assert.match(csv.transactions, /"sale".*"Bán thẻ".*"card".*,100001,100001,0,/);
  assert.match(csv.transactions, /"use".*"Dịch vụ".*"card","u".*,0,0,1,/);
  assert.match(csv.transactionItems, /"old","sale".*"Lưu trữ sau chỉnh sửa".*"Đã xóa"/);
  assert.match(csv.transactionItems, /"detail","sale".*"Hiện hành".*Nhóm cũ.*Gội cũ/);
  assert.match(csv.expenses, /Chi cũ",34567.*Đã xóa.*2026-01-01/);
  assert.match(csv.cards, /"card","sale".*Nhóm cũ.*Gội cũ/);
  assert.match(csv.cardUsages, /"u","use".*"c".*"card".*Nhóm cũ.*,2,/);
  assert.doesNotMatch(csv.cards + csv.cardUsages, /100001/);
  await page.click('.bottom-nav [data-route=more]');
  await page.click('main [data-route=csv]');
  const button = label => page.getByRole("button", {name:label, exact:true}).click();
  await page.selectOption("#csv-table", "customers");
  await button("Tạo file CSV");
  await page.getByText(/2 bản ghi · hombeauty-customers-\d{8}-\d{6}.csv/).waitFor();
  await page.setViewportSize({width:320,height:700});
  for (const theme of ["olive","pink","lavender","blue","caramel","teal"]) {
    assert.ok(await page.evaluate(theme => {
      document.documentElement.dataset.theme = theme;
      return document.documentElement.scrollWidth <= innerWidth;
    }, theme));
  }
  const [download] = await Promise.all([page.waitForEvent("download"), button("Tải xuống")]);
  assert.equal(require("node:fs").readFileSync(await download.path(),"utf8"), "\uFEFF" + csv.customers);
  await page.evaluate(() => {
    window.calls = 0;
    navigator.canShare = ({files}) => files[0].name.endsWith(".csv");
    navigator.share = async () => {
      window.calls++;
      await new Promise(resolve => setTimeout(resolve, 100));
      if (window.calls === 1) throw new DOMException("cancel", "AbortError");
      if (window.calls === 2) throw Error("failure");
    };
  });
  await button("Tạo file CSV");
  await page.getByRole("button",{name:"Chia sẻ",exact:true}).evaluate(b => { b.click(); b.click(); });
  await page.getByText("Đã hủy chia sẻ.").waitFor();
  await button("Tạo file CSV");
  await button("Chia sẻ");
  await page.getByText(/Không thể chia sẻ/).waitFor();
  await button("Hủy");
  await button("Tạo file CSV");
  await button("Chia sẻ");
  await page.getByText(/Đã kết thúc chia sẻ/).waitFor();
  assert.equal(await page.evaluate(() => window.calls), 3);
  assert.deepEqual(await snapshot(), before);
  console.log("CSV offline, update 073, snapshot, six tables, share and download OK");
};
