const assert = require("node:assert/strict");

// Parse using an independent CSV implementation, preserving embedded CR/LF.
function parseCsv(text) {
  const json = require("node:child_process").execFileSync("python3", ["-c", `
import csv, io, json, sys
rows = csv.reader(io.StringIO(sys.stdin.buffer.read().decode("utf-8-sig"), newline=""), strict=True)
headers = next(rows)
assert len(set(headers)) == len(headers)
print(json.dumps([dict(zip(headers, row, strict=True)) for row in rows]))
`], {input: text, encoding: "utf8"});
  return JSON.parse(json);
}

module.exports = async function csv(page) {
  const snapshot = () => page.evaluate(async () => {
    const { getAll, getStoreNames } = await import("/js/db.js");
    return Promise.all(getStoreNames().map(getAll));
  });
  const attacks = ["\tcmd", "\rcmd", "\ncmd", "\t=1", "\r+1", "\n-1", "\u0000@cmd",
    "＝1", "＋1", "－1", "＠cmd", " \u001f\u200b＝1", ' =SUM(1,2)\r\n"quoted"'];
  const source = await page.evaluate(async attacks => {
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
        { id: "paid", type: "service", receivedAmount: 50000, isVisit: true },
        { id: "void", type: "service", receivedAmount: 27001, isVisit: true, deletedAt },
        { id: "voidSale", type: "card_sale", receivedAmount: 68000, deletedAt },
        { id: "voidRefund", type: "refund", relatedTransactionId: "paid", receivedAmount: 1111, deletedAt },
        { id: "outside", type: "service", receivedAmount: 100, businessDate: "2026-02-01" }
      ].map(row => ({ businessDate: "2026-01-01", ...row })),
      transactionItems: [line, { ...line, id: "old", deletedAt },
        { ...line, transactionId: "use", id: "covered", cardUsageId: "u", allocatedRevenue: 0 }],
      cards: [{ id: "card", saleTransactionId: "sale", serviceNameSnapshot: "Gội cũ" }],
      cardUsages: [{ id: "u", transactionId: "use", cardId: "card", sessionsUsed: 2 }],
      expenses: [{ id: "e", categoryNameSnapshot: "Chi cũ", amount: 34567, deletedAt }],
      customers: [{ id: "c", phone: "00123", reminder: "Bạn anh Hưng", name: 'Á 😊, "B"\nC',
        channels: [{type:"zalo",accountName:"@cmd"}], note: " \t\u0001\u200b=cmd" },
        { id: "+cmd", name: "\r\n-cmd", phone: " +cmd" },
        { id:"selected", channels:["zalo","facebook","phone","other"].map(type=>({type,accountName:""})) },
        { id:"named", channels:["zalo","facebook","phone","other"].map(type=>({type,accountName:type})) },
        ...attacks.map((note, i) => ({ id: "attack-" + i, note }))],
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
    return data.transactions;
  }, attacks);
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
  const customers = parseCsv(csv.customers);
  assert.equal(customers.length, attacks.length + 4);
  for (const [key,value] of Object.entries({Zalo:"zalo",Facebook:"facebook","Kênh điện thoại":"phone","Kênh khác":"other"})) {
    assert.equal(customers.find(r=>r.ID==="selected")[key],"Có");
    assert.equal(customers.find(r=>r.ID==="named")[key],value);
    assert.equal(customers.find(r=>r.ID==="'+cmd")[key],"");
  }
  const customer = customers.find(row => row.ID === "c");
  assert.equal(customer["Tên khách hàng"], 'Á 😊, "B"\nC');
  assert.equal(customer["Số điện thoại"], "00123");
  assert.equal(customer["Gợi nhớ"], "Bạn anh Hưng");
  assert.equal(customer.Zalo, "'@cmd");
  assert.equal(customer["Ghi chú"], "' \t\u0001\u200b=cmd");
  const unsafe = customers.find(row => row.ID === "'+cmd");
  assert.equal(unsafe["Tên khách hàng"], "'\r\n-cmd");
  assert.equal(unsafe["Số điện thoại"], "' +cmd");
  attacks.forEach((value, i) => {
    const row = customers.find(r => r.ID === "attack-" + i);
    assert.equal(row["Ghi chú"], "'" + value);
  });

  const transactions = parseCsv(csv.transactions);
  assert.equal(transactions.length, source.length);
  for (const tx of source.filter(row => row.deletedAt)) {
    const row = transactions.find(r => r.ID === tx.id);
    assert.equal(row["Số tiền gốc (VND)"], String(tx.receivedAmount));
    assert.equal(row["Thu ròng (VND)"], "0");
    assert.equal(row["Lượt đến"], "0");
    assert.equal(row["Xóa lúc"], tx.deletedAt);
  }
  const january = date => date.startsWith("2026-01-");
  const expected = source.filter(tx => january(tx.businessDate) && !tx.deletedAt)
    .reduce((sum, tx) => sum + (tx.type === "refund" ? -1 : 1) * tx.receivedAmount, 0);
  const total = transactions.filter(row => january(row["Ngày kinh doanh"]))
    .reduce((sum, row) => sum + Number(row["Thu ròng (VND)"]), 0);
  assert.equal(expected, 137656);
  assert.equal(total, expected);
  assert.match(csv.transactions, /"refund".*"Hoàn tiền".*"paid".*,12345,-12345,0,/);
  assert.match(csv.transactions, /"sale".*"Bán thẻ".*"card".*,100001,100001,0,/);
  assert.match(csv.transactions, /"use".*"Dịch vụ".*"card","u".*,0,0,1,/);
  assert.match(csv.transactionItems, /"old","sale".*"Lưu trữ sau chỉnh sửa".*"Đã xóa"/);
  assert.match(csv.transactionItems, /"detail","sale".*"Hiện hành".*Nhóm cũ.*Gội cũ/);
  assert.match(csv.expenses, /Chi cũ",34567.*Đã xóa.*2026-01-01/);
  assert.match(csv.cards, /"card","sale".*Nhóm cũ.*Gội cũ/);
  assert.match(csv.cardUsages, /"u","use".*"c".*"card".*Nhóm cũ.*,2,/);
  assert.doesNotMatch(csv.cards + csv.cardUsages, /100001/);
  await page.click('header [data-route=more]');
  await page.click('main [data-route=csv]');
  const button = label => page.getByRole("button", {name:label, exact:true}).click();
  await page.selectOption("#csv-table", "customers");
  await button("Tạo file CSV");
  await page.getByText(new RegExp(String.raw`${customers.length} bản ghi · hombeauty-customers-\d{8}-\d{6}\.csv`)).waitFor();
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
