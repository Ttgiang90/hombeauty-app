const assert = require("node:assert/strict");
const fs = require("node:fs");

module.exports = async function kpi(page) {
  const tap = selector => page.locator(selector).tap();
  const panel = page.locator(".rp-kpi");
  const finance = async () => {
    await tap("header [data-workspace-back]");
    await tap("header [data-route=reports]");
    await tap('[data-tab="0"]');
  };
  const track = async () => {
    await tap("nav [data-route=calendar]");
    await tap(".ledger-kpi");
  };
  const copy = async () => {
    await tap(".rp-copy button");
    await page.getByText("Đã sao chép báo cáo.").waitFor();
    return page.evaluate(() => navigator.clipboard.readText());
  };
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await tap("header [data-workspace-back]");
  await tap('header [data-route="reports"]');
  await track();
  const edit = async amount => {
    await tap(".rp-kpi > button");
    await panel.locator("input").fill(String(amount));
    assert.equal(await panel.locator("input").inputValue(), amount.toLocaleString("vi-VN"));
    await panel.getByText("Lưu", { exact: true }).tap();
    await panel.getByText("Sửa mục tiêu").waitFor();
  };
  assert.doesNotMatch(await panel.innerText(), /%/);
  await edit(1000000);
  const title = await panel.locator("h3").innerText();
  await finance();
  await page.selectOption("[name=period]", "day");
  await page.fill(".rp-filter input", "2018-01-01");
  assert.equal(await panel.count(), 0);
  const empty = await copy();
  assert.doesNotMatch(empty, /chưa diễn ra/i);
  assert.match(empty, /Thực tế 01.01.2018/);
  assert.match(empty, /TÀI CHÍNH\nDoanh thu sau hoàn tiền · 0\s₫/);
  assert.match(empty, /DỊCH VỤ\nDoanh thu dịch vụ sau hoàn tiền · 0\s₫/);
  assert.match(empty, /KHÁCH HÀNG\nTổng lượt phục vụ · 0 lượt/);
  assert.match(empty, /bình quân \/ lượt phục vụ · —/i);
  await page.selectOption("[name=period]", "month");
  await tap('[data-action="now"]');
  await track();
  assert.equal(await panel.locator("h3").innerText(), title);
  assert.match(await panel.innerText(), /Cần đạt/);
  const mode = key => panel.locator("[name=mode]").selectOption(key);
  await mode("ten");
  await panel.locator("article").nth(2).waitFor();
  await finance();
  const summary = await copy();
  await track();
  await panel.locator("article").nth(2).waitFor();
  assert(summary.includes("Theo dõi KPI · Theo 10 ngày"));
  for (const line of (await panel.locator("article").allInnerTexts()).join("\n").split("\n"))
    assert(summary.replaceAll("\u00a0", " ").includes(line.replaceAll("\u00a0", " ")), line);
  await mode("week");
  await panel.locator("article").nth(3).waitFor();
  await mode("custom");
  await panel.locator("[name=start]").selectOption({ index: 2 });
  await panel.locator("[name=end]").selectOption({ index: 5 });
  await finance();
  assert.match(await copy(), /Theo dõi KPI · Tùy chọn\n03.\d+.\d+ – 06/);
  await track();
  for (const theme of ["pink", "lavender", "blue", "caramel", "teal", "olive"]) {
    await page.setViewportSize({ width: 320, height: 812 });
    assert(await page.evaluate(t => {
      document.documentElement.dataset.theme = t;
      return document.documentElement.scrollWidth <= innerWidth;
    }, theme));
  }
  if (process.env.KPI_SHOTS) {
    await page.setViewportSize({ width: 390, height: 844 });
    await mode("ten");
    await panel.locator("article").nth(2).waitFor();
    await page.setViewportSize({ width: 390, height: 1100 });
    await panel.evaluate(el => el.scrollIntoView({ block: "center" }));
    await panel.screenshot({ path: "tests/screenshots/kpi-stages.png" });
    await panel.locator("summary").tap();
    await page.setViewportSize({ width: 390, height: 844 });
    await panel.evaluate(el => el.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: "tests/screenshots/kpi.png" });
  }
  await mode("month");
  const date = day => page.fill(".rp-filter input", day);
  await date("2022-03");
  assert.doesNotMatch(await panel.innerText(), /%/);
  await edit(90000);
  assert.match(await panel.innerText(), /100,0%/);
  await edit(60000);
  assert.match(await panel.innerText(), /150,0%/);
  assert.doesNotMatch(await panel.innerText(), /Cần đạt|Còn lại/);
  await finance();
  await date("2022-03-01");
  assert.doesNotMatch(await copy(), /Kỳ trước|Đối chiếu/);
  await tap('[data-action="compare"]');
  const text = await copy();
  for (const term of ["150,0%", "90.000", "Gội TEST", "Khách lẻ", "Kỳ trước", "Đối chiếu", "Thay đổi"])
    assert(text.includes(term), term);
  if (process.env.KPI_SHOTS) fs.writeFileSync("tests/report-TEST.txt", text + "\n");
  for (const tab of [2, 3]) {
    await tap('[data-tab="' + tab + '"]');
    assert.equal(await copy(), text);
  }
  await date("2019-03-04");
  assert.doesNotMatch(await copy(), /Mai Anh|Mai Lan|zalo|Ghi chú|[a-f0-9]{8}-/i);
  await tap('[data-tab="0"]');
  await date("2099-01-01");
  const future = await copy();
  assert.match(future, /01.01.2099 – 31.01.2099\nKỳ chưa diễn ra, chưa có dữ liệu thực tế\.$/);
  assert.doesNotMatch(future, /KPI|TÀI CHÍNH|DỊCH VỤ|KHÁCH HÀNG|Đối chiếu|Kỳ trước|₫|lượt/);
  await track();
  await date("2099-01");
  await edit(100);
  assert.match(await panel.innerText(), /Chưa diễn ra/);
  assert.doesNotMatch(await panel.innerText(), /%/);
  await finance();
  const planned = await copy();
  assert.equal(planned.replace(/\u00a0/g, " "), future + "\n\nKPI tháng 01/2099\nMục tiêu dự kiến · 100 ₫");
  await page.selectOption("[name=period]", "day");
  const futureDay = await copy();
  assert(futureDay.includes(title));
  assert.match(futureDay, /Mục tiêu tháng hiện tại · 1.000.000\s₫/);
  assert.doesNotMatch(futureDay, /dự kiến|Hoàn thành|TÀI CHÍNH|DỊCH VỤ|KHÁCH HÀNG/);
  await page.selectOption("[name=period]", "month");
  await date("2022-03-01");
  await track();
  await date("2022-03");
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
    try { await saveMonthlyGoal("2099-01", 200, (await (await import("/js/services/reports.js")).readReport({kpiDate:"2099-01-01"})).goalRevision); } catch {} finally { IDBObjectStore.prototype.add = add; }
    const rows = await getAll("monthlyGoals");
    if (rows.length !== 2 || rows.find(r => r.month === "2099-01").targetAmount !== 100) throw Error("rollback");
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => { throw Error("denied"); } } });
  });
  await finance();
  await date("2022-03-01");
  await tap(".rp-copy button");
  assert.match(await page.locator(".rp-copy textarea").inputValue(), /90.000/);
  assert.doesNotMatch(await page.locator(".rp-copy").innerText(), /Đã sao chép/);
  console.log("Offline KPI, goal audit, clipboard and fallback OK");
};
