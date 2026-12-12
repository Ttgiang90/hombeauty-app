const assert = require("node:assert/strict");
const fs = require("node:fs");

module.exports = async function kpi(page) {
  const tap = selector => page.locator(selector).tap();
  const panel = page.locator(".rp-kpi");
  const copy = async () => {
    await tap(".rp-copy button");
    await page.getByText("Đã sao chép báo cáo.").waitFor();
    return page.evaluate(() => navigator.clipboard.readText());
  };
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await tap('.bottom-nav [data-route="reports"]');
  const edit = async amount => {
    await tap(".rp-kpi > button");
    await panel.locator("input").fill(String(amount));
    await panel.getByText("Lưu", { exact: true }).tap();
    await panel.getByText("Sửa mục tiêu").waitFor();
  };
  assert.doesNotMatch(await panel.innerText(), /%/);
  await edit(1000000);
  const title = await panel.locator("h3").innerText();
  await tap('[data-type="day"]');
  await page.fill(".rp-filter input", "2018-01-01");
  assert.equal(await panel.locator("h3").innerText(), title);
  assert.match(await copy(), /bình quân \/ lượt phục vụ · —/i);
  await tap('[data-type="month"]');
  await tap('[data-action="now"]');
  assert.match(await panel.innerText(), /Cần đạt/);
  for (const theme of ["pink", "lavender", "blue", "caramel", "teal", "olive"]) {
    await page.setViewportSize({ width: 320, height: 812 });
    assert(await page.evaluate(t => {
      document.documentElement.dataset.theme = t;
      return document.documentElement.scrollWidth <= innerWidth;
    }, theme));
  }
  if (process.env.KPI_SHOTS) {
    await page.setViewportSize({ width: 390, height: 844 });
    await panel.evaluate(el => el.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: "tests/screenshots/kpi.png" });
  }
  const date = day => page.fill(".rp-filter input", day);
  await date("2022-03-01");
  assert.doesNotMatch(await panel.innerText(), /%/);
  await edit(90000);
  assert.match(await panel.innerText(), /100,0%/);
  await edit(60000);
  assert.match(await panel.innerText(), /150,0%/);
  assert.doesNotMatch(await panel.innerText(), /Cần đạt|Còn lại/);
  assert.doesNotMatch(await copy(), /Kỳ trước|Đối chiếu/);
  await tap('[data-action="compare"]');
  const text = await copy();
  for (const term of ["150,0%", "90.000", "Gội TEST", "Khách lẻ", "Kỳ trước", "Đối chiếu", "Thay đổi"])
    assert(text.includes(term), term);
  if (process.env.KPI_SHOTS) fs.writeFileSync("tests/report-TEST.txt", text + "\n");
  for (const tab of [1, 2]) {
    await tap('[data-tab="' + tab + '"]');
    assert.equal(await copy(), text);
  }
  await date("2019-03-04");
  assert.doesNotMatch(await copy(), /Mai Anh|Mai Lan|zalo|Ghi chú|[a-f0-9]{8}-/i);
  await tap('[data-tab="0"]');
  await date("2099-01-01");
  await edit(100);
  assert.match(await copy(), /Chưa đến kỳ này/);
  assert.match(await panel.innerText(), /\b0,0%/);
  await date("2022-03-01");
  await tap(".rp-kpi > button");
  await panel.getByText("Bỏ mục tiêu").tap();
  await panel.getByText("Đặt mục tiêu").waitFor();
  await page.evaluate(async () => {
    const { saveMonthlyGoal } = await import("/js/services/reports.js");
    const { getAll } = await import("/js/db.js");
    const actions = (await getAll("auditLogs")).filter(a => a.entityType === "monthlyGoal" &&
      (a.before ?? a.after).month === "2022-03").map(a => a.action).sort();
    if (actions.join() !== "create,delete,update") throw Error("audit");
    for (const bad of [0, -1, 1.5, "500", Number.MAX_SAFE_INTEGER + 1]) {
      let rejected = false;
      try { await saveMonthlyGoal("2099-01", bad); } catch { rejected = true; }
      if (!rejected) throw Error("Invalid amount accepted");
    }
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = () => { throw Error("TEST"); };
    try { await saveMonthlyGoal("2099-01", 200); } catch {} finally { IDBObjectStore.prototype.add = add; }
    const rows = await getAll("monthlyGoals");
    if (rows.length !== 2 || rows.find(r => r.month === "2099-01").targetAmount !== 100) throw Error("rollback");
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => { throw Error("denied"); } } });
  });
  await tap(".rp-copy button");
  assert.match(await page.locator(".rp-copy textarea").inputValue(), /90.000/);
  assert.doesNotMatch(await page.locator(".rp-copy").innerText(), /Đã sao chép/);
  console.log("Offline KPI, goal audit, clipboard and fallback OK");
};
