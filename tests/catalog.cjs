const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testServer, testPage, snapshot } = require("./server.cjs");
const server = testServer("HomBeautyCatalogTEST");

async function seed() {
  const {getCatalog, saveCatalogItem: save, deleteCatalogItem: remove} = await import("/js/services/catalog.js");
  const {createIncome} = await import("/js/services/finance.js");
  const {maintenance} = await import("/js/services/finance-maintenance.js");
  const {appointments} = await import("/js/services/appointments.js");
  const {cards} = await import("/js/services/cards.js");
  const {saveCustomer} = await import("/js/services/customers.js");
  const {serviceGroups: [group, next]} = await getCatalog();
  const service = name => save("services", {name, groupId:group.id, defaultPrice:150000});
  const single = await service("Gội cơ bản");
  const hair = await service("Gội dưỡng sinh TEST");
  const variant = await save("serviceVariants", {name:"Tóc dài", serviceId:hair.id, defaultPrice:220000});
  await save("serviceVariants", {name:"Tóc ngắn", serviceId:hair.id, defaultPrice:160000});
  await save("services", {name:"Gội thảo mộc", groupId:group.id, defaultPrice:160000, isActive:false});
  const businessDate = "2026-01-01";
  const {transaction} = await createIncome({businessDate, items:[{serviceId:single.id}]});
  await maintenance.deleteRecord("income",transaction.id,transaction.updatedAt);
  const {id:customerId} = await saveCustomer({name:"Khách TEST"});
  await cards.sellCard({customerId, serviceId:hair.id, businessDate, purchasedSessions:3,
    bonusSessions:0, salePrice:250000, receivedAmount:250000});
  const appt = await appointments.createAppointment({customerId,businessDate,startTime:"10:00",
    plannedServices:[{serviceId:hair.id,variantId:variant.id}]});
  await appointments.editAppointment(appt.id,{expectedUpdatedAt:appt.updatedAt,plannedServices:[]});
  for (const [store,row] of [["services",single],["serviceVariants",variant],["serviceGroups",group]]) {
    try { await remove(store,row.id,row.updatedAt); throw Error("Unexpected deletion"); }
    catch (e) { if (!/nghiệp vụ|mục con/.test(e.message)) throw e; }
  }
  const empty = await save("serviceGroups",{name:"TEST"});
  const temp = await save("services",{name:"TEST",groupId:empty.id,defaultPrice:1});
  const child = await save("serviceVariants",{name:"TEST",serviceId:temp.id,defaultPrice:2,isActive:false});
  await remove("serviceVariants",child.id,child.updatedAt);
  await remove("services",temp.id,temp.updatedAt);
  await remove("serviceGroups",empty.id,empty.updatedAt);
  return {next, hair};
}

server.listen(0,"127.0.0.1",async () => {
  let browser;
  try {
    browser = await chromium.launch({executablePath:process.env.CHROMIUM});
    const page = await testPage(browser,{isMobile:true,hasTouch:true,viewport:{width:390,height:844}});
    page.setDefaultTimeout(5000);
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.click("header [data-route=more]");
    const {next,hair} = await page.evaluate(seed);
    const before = await snapshot(page);
    await page.click("main [data-route=service-catalog]");
    const row = text => page.locator(".catalog-row").filter({hasText:text});
    const click = text => page.locator("main").getByText(text,{exact:true}).click();
    async function shot(name) {
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (process.env.SHOTS_0981) await page.screenshot({path:"docs/v0981/" + name + ".png"});
    }
    await row("Gội thư giãn").waitFor();
    await shot("groups");
    await page.setViewportSize({width:320,height:480});
    const offset = await page.evaluate(() => { scrollTo(0,140); return scrollY; });
    assert(offset > 0);
    await row("Uốn tóc").evaluate(el => el.click());
    await page.locator("main .list-item-title").waitFor();
    await page.click("header [data-workspace-back]");
    await row("Gội thư giãn").waitFor();
    assert.equal(await page.evaluate(() => scrollY),offset);
    await page.setViewportSize({width:390,height:844});
    await row("Gội thư giãn").click();
    assert.equal(await page.locator("details").evaluate(d => d.open),false);
    await shot("services");
    await page.locator("input[type=search]").fill("duong");
    await row("dưỡng").click();
    await page.evaluate(() => document.documentElement.dataset.mode = "dark");
    await shot("variants");
    await page.goBack();
    assert.equal(await page.locator("input[type=search]").inputValue(),"duong");
    await row("dưỡng").click();
    await click("Sửa");
    await page.fill("[name=name]","Tên mới");
    await page.fill("[name=price]","350000");
    await page.selectOption("[name=groupId]",next.id);
    await click("Lưu");
    await page.locator("main .list-item-title").filter({hasText:"Tên mới"}).waitFor();
    await page.click("header [data-workspace-back]");
    await row("Tên mới").waitFor();
    const after = await snapshot(page);
    assert.equal(after.services.find(r => r.id === hair.id).groupId,next.id);
    for (const key of ["transactions","transactionItems","cards","customers","appointments","serviceVariants"])
      assert.deepEqual(after[key],before[key]);
    await row("Tên mới").click();
    await row("Tóc dài").click();
    await click("Ẩn");
    await page.locator("main").getByText("Hiện lại",{exact:true}).waitFor();
    await page.click("header [data-workspace-back]");
    assert.equal(await row("Tóc dài").isVisible(),false);
    await page.click("summary");
    await row("Tóc dài").click();
    await click("Hiện lại");
    await page.locator("main").getByText("Ẩn",{exact:true}).waitFor();
    await click("Sửa");
    await page.fill("[name=name]","Dài TEST");
    await page.fill("[name=price]","190000");
    await page.fill("[name=order]","0");
    await click("Lưu");
    await page.locator("main .list-item-title").filter({hasText:"Dài TEST"}).waitFor();
    const edited = await snapshot(page);
    const id = before.serviceVariants.find(row => row.name === "Tóc dài").id;
    const variant = edited.serviceVariants.find(row => row.id === id);
    assert.deepEqual([variant.defaultPrice,variant.sortOrder,variant.isActive],[190000,0,true]);
    assert.deepEqual(edited.appointments,before.appointments);
    await page.evaluate(async () => {
      const {createBackup} = await import("/js/services/backup.js");
      const {prepareRestore} = await import("/js/services/restore.js");
      const {saveCatalogItem} = await import("/js/services/catalog.js");
      const file = await createBackup();
      await saveCatalogItem("serviceGroups",{name:"Sau sao lưu"});
      await (await prepareRestore(file)).apply();
    });
    const restored = await snapshot(page);
    for (const key of ["serviceGroups","services","serviceVariants","auditLogs","transactionItems","appointments","cards"])
      assert.deepEqual(restored[key],edited[key]);
    console.log("Catalog folders, historical references, trash, moves and verified backup OK");
  } catch (e) { console.error(e); process.exitCode = 1; }
  finally { await browser?.close(); server.close(); }
});
