// Runs offline after the PWA upgrade in refunds.cjs, using HomBeautyRefundTEST.
const assert = require("node:assert/strict");

module.exports = async function quickCustomers(page) {
  const main = page.locator("main");
  const dialog = page.getByRole("dialog");
  const click = text => main.getByText(text, { exact: true }).click();
  const all = store => page.evaluate(async key => (await import("/js/db.js")).getAll(key), store);
  const search = main.getByLabel("Tìm khách hàng");
  const name = dialog.getByLabel(/Tên khách hàng/);
  const save = dialog.getByRole("button", { name: /Lưu và chọn/ });
  for (const route of ["income", "edit", "sell-card", "book", "edit-book"]) {
    await page.evaluate(async route => {
      const main = document.querySelector("main");
      const noop = () => {};
      if (route === "income") {
        (await import("/js/screens/finance.js")).renderFinanceEntry(main, "income", noop, noop);
      } else if (route === "edit") {
        const { createIncome } = await import("/js/services/finance.js");
        const { transaction } = await createIncome({ businessDate: "2026-01-01", items: [{ serviceId: "s" }] });
        (await import("/js/screens/ledger.js")).renderLedgerEditor(main,
          { kind: "income", id: transaction.id }, noop, noop);
      } else if (route === "sell-card") {
        (await import("/js/screens/cards.js")).renderCardScreen(main, route, {}, noop, noop);
      } else {
        (await import("/js/screens/appointments.js")).renderAppointments(main,
          route === "book" ? route : "appointments", {}, noop, noop);
      }
    }, route);
    if (route === "edit-book") {
      await main.locator(".appointment-row").filter({ hasText: "TEST An" }).first().locator(".appointment-open").click();
      await click("Sửa lịch");
      await click("Đổi khách");
    }
    if (route === "edit") await click("Sửa");
    await main.locator(".entry-notes summary").filter({hasText:"Ghi chú"}).click();
    const note = main.locator("textarea").last();
    await note.fill("draft " + route);
    const before = await all("customers");
    const keyword = route === "income" ? "TEST Quick" : "TEST An";
    await search.fill(keyword);
    await main.getByRole("button", {name:route === "income" ? "Khách mới" : "Tạo khách hàng mới"}).click();
    assert.equal(await name.inputValue(), keyword);
    if (route === "income") {
      await dialog.getByText("Hủy", { exact: true }).click();
      assert.equal(await search.inputValue(), keyword);
      assert.equal((await all("customers")).length, before.length);
      await page.getByRole("button", {name:"Khách mới", exact:true}).click();
      for (const theme of ["olive", "pink", "lavender", "blue", "caramel", "teal"]) {
        assert.ok(await dialog.evaluate((d, theme) => {
          document.documentElement.dataset.theme = theme;
          return d.scrollWidth <= d.clientWidth && d.getBoundingClientRect().right <= innerWidth;
        }, theme));
      }
      await name.fill("   ");
      await save.click();
      await dialog.getByRole("alert").waitFor();
      await name.fill("TEST Quick sửa");
      await dialog.getByLabel(/Số điện thoại/).fill("0912345678");
      await dialog.locator("summary").click();
      await dialog.getByLabel(/Ghi chú/).fill("TEST note");
      await page.evaluate(() => {
        const add = IDBObjectStore.prototype.add;
        IDBObjectStore.prototype.add = function (...args) {
          if (this.name === "auditLogs") {
            IDBObjectStore.prototype.add = add;
            throw Error("TEST audit");
          }
          return add.apply(this, args);
        };
      });
      await save.click();
      await dialog.getByText("TEST audit").waitFor();
      assert.equal(await name.inputValue(), "TEST Quick sửa");
      assert.equal((await all("customers")).length, before.length);
    }
    await save.evaluate(b => { b.click(); b.click(); });
    await dialog.waitFor({ state: "detached" });
    const after = await all("customers");
    assert.equal(after.length, before.length + 1);
    const created = after.find(c => !before.some(old => old.id === c.id));
    assert.equal(created.name, route === "income" ? "TEST Quick sửa" : keyword);
    if (route === "income") assert.equal(created.note, "TEST note");
    assert.equal((await all("auditLogs")).filter(a => a.entityId === created.id).length, 1);
    assert.equal(await note.inputValue(), "draft " + route);
    assert.equal(await search.count(), 0);
    await main.getByRole("button", { name: "Sửa hồ sơ khách hàng" }).click();
    assert.equal(await name.inputValue(), created.name);
    await dialog.getByText("Hủy", { exact: true }).click();
    await main.locator("dialog.quick-customer").waitFor({ state: "detached" });
    assert.equal(await note.inputValue(), "draft " + route);
    await click("Đổi khách");
    await search.fill(created.name);
    assert.equal(await main.locator("button.list-item").filter({ hasText: created.name }).count(),
      after.filter(c => c.name === created.name).length);
    await main.locator(".form-group").filter({has:page.locator(".customer-inline")}).getByText("Thu gọn", { exact: true }).click();
    if (route.endsWith("book")) {
      if (route === "book") await main.getByLabel("Giờ hẹn").fill("12:30");
      await click("Lưu lịch hẹn");
      await page.waitForFunction(async id => (await (await import("/js/db.js")).getAll("appointments"))
        .some(a => a.customerId === id), created.id);
    }
  }
  console.log("Offline quick creation, duplicates, rollback, drafts and booking IDs OK");
};
