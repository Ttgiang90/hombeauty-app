const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testPage, testServer } = require("./server.cjs");
const server = testServer("HomDebtTEST");
async function exercise() {
  const { getCatalog, saveCatalogItem } = await import("/js/services/catalog.js");
  const { saveCustomer, listCustomers } = await import("/js/services/customers.js");
  const { createIncome } = await import("/js/services/finance.js");
  const { maintenance:m } = await import("/js/services/finance-maintenance.js");
  const { readReport } = await import("/js/services/reports.js");
  const { createBackup } = await import("/js/services/backup.js");
  const { prepareRestore } = await import("/js/services/restore.js");
  const { createCsv } = await import("/js/services/csv-export.js");
  const { loadShop } = await import("/js/services/personal.js");
  const { cashSource } = await import("/js/services/fund.js");
  const { createId } = await import("/js/utils.js");
  const check=(v,msg)=>{if(!v) throw Error(msg);};
  async function reject(p) { try { await p; } catch { return; } throw Error("Unexpected write"); }
  const groupId=(await getCatalog()).serviceGroups[0].id;
  const {id:serviceId}=await saveCatalogItem("services",{name:"Cắt TEST",groupId,defaultPrice:1500000});
  const {id:customerId}=await saveCustomer({name:"Linh TEST",phone:"0901234567"});
  const businessDate="2024-12-20";
  const bill={businessDate,customerId,items:[{serviceId}],receivedAmount:800000};
  const report=async()=> (await readReport({date:businessDate})).current;
  const stats=async()=> (await listCustomers({withRanks:true})).records.find(c=>c.id===customerId);
  await reject(createIncome({...bill,customerId:null,agreedAmount:1200000}));
  const {transaction:t,items}=await createIncome(bill);
  check((await report()).finance.debt.balance===0n,"discount");
  const {transaction:origin}=await m.editIncome(t.id,{...bill,items,agreedAmount:1200000,expectedUpdatedAt:t.updatedAt});
  const pay={operationId:createId(),customerId,debtId:t.id,businessDate:"2024-12-21",amount:150000};
  const results=await Promise.allSettled([m.saveDebt(pay),m.saveDebt(pay)]);
  check(results.filter(r=>r.status==="fulfilled").length===1,"duplicate");
  const receipt=results.find(r=>r.value).value;
  const {finance,services,customers}=await report();
  check(finance.revenue===950000n && finance.debt.balance===250000n &&
    finance.debt.added===400000n && finance.debt.collected===150000n,"cash and debt");
  check(services.performed===1n && customers.visits===1 && (await stats()).totalSpent===950000n,[services.performed,customers.visits,(await stats()).totalSpent].join("-"));
  check(cashSource(await loadShop()).dates.get(pay.businessDate)===150000,"fund");
  await reject(m.saveDebt({...pay,operationId:createId(),amount:250001}));
  await reject(m.deleteRecord("income",origin.id,origin.updatedAt));
  const edited=await m.saveDebt({...pay,id:receipt.id,expectedUpdatedAt:receipt.updatedAt,amount:400000});
  check(!(await stats()).debt,"paid");
  const gone=await m.deleteRecord("income",edited.id,edited.updatedAt);
  const removed=await m.deleteRecord("income",origin.id,origin.updatedAt);
  await reject(m.restoreRecord("income",gone.id,gone.updatedAt));
  await m.restoreRecord("income",removed.id,removed.updatedAt);
  await m.restoreRecord("income",gone.id,gone.updatedAt);
  await m.saveRefund(t.id,{version:(await m.getRecord("income",t.id)).refunds.version,businessDate,receivedAmount:50000});
  const opening=await m.saveDebt({customerId,businessDate,amount:300000});
  check((await report()).finance.revenue===1150000n && (await stats()).visitCount===1,"refund and opening");
  await m.saveDebt({...pay,operationId:createId(),debtId:opening.id});
  check((await stats()).debt===150000n,"opening partial");
  const csv=await (await createCsv("transactions")).file.text();
  check(csv.includes("Thu nợ") && csv.includes(opening.id),"CSV");
  const { validateRecords }=await import("/js/services/backup-validation.js");
  const file=await createBackup();
  const backup=JSON.parse(await file.text());
  const payment=backup.data.transactions.find(t=>t.debtId===opening.id);
  payment.receivedAmount=900000;
  await reject(Promise.resolve().then(()=>validateRecords(backup.data)));
  await (await prepareRestore(file)).apply();
}
server.listen(0,"127.0.0.1",async()=>{
  let browser;
  try {
    browser=await chromium.launch({executablePath:process.env.CHROMIUM});
    const page=await testPage(browser,{viewport:{width:320,height:680},isMobile:true});
    page.setDefaultTimeout(6000);
    page.on("pageerror",e=>{console.error(e);process.exitCode=1;});
    await page.goto("http://127.0.0.1:"+server.address().port);
    await page.waitForSelector(".calendar-day");
    await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
    await page.context().setOffline(true);
    await page.evaluate(exercise);
    await page.reload();
    await page.click("nav [data-route=customers]");
    await page.getByText("Linh TEST",{exact:true}).first().click();
    await page.getByRole("button",{name:"Thu nợ",exact:true}).click();
    await page.getByRole("button",{name:"Lưu",exact:true}).click();
    await page.getByText("Công nợ",{exact:true}).waitFor();
    const button=name=>page.locator("main").getByRole("button",{name,exact:true});
    // The opening balance is now fully paid. Follow today's receipt to the
    // correct installment even when the profile would normally collapse debts.
    await page.click("nav [data-route=calendar]");
    await button("Chi tiết công nợ").click();
    const payment=page.locator(".wallet-obligations[open] button:focus");
    assert.match(await payment.innerText(),/Thu 150.000.*Sửa/);
    await payment.click();
    assert.equal(await page.getByLabel("Số tiền (đ)").inputValue(),"150.000");
    await page.click("header [data-workspace-back]");
    await button("Ghi thu").click();
    await page.getByLabel("Tìm dịch vụ").fill("Cắt TEST");
    await page.locator("main .list-item:visible").first().click();
    await page.getByLabel("Thực thu (đ)").fill("800000");
    await button("Ghi nợ").click();
    await page.getByLabel("Giá chốt sau giảm (đ)").fill("1200000");
    await page.getByText(/Còn nợ 400.000/).waitFor();
    await button("Lưu khoản thu").click();
    await button("Thu nợ").waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=320));
    await button("Ghi thu").click();
    page.once("dialog",dialog=>dialog.accept());
    await page.locator(".income-context button").click();
    await page.waitForFunction(()=>document.querySelector(".amount-input")?.value==="1.200.000");
    assert.equal(await page.getByLabel("Thực thu (đ)").inputValue(),"1.200.000");
    assert.equal(await button("Ghi nợ").getAttribute("aria-expanded"),"false");
    await button("Lưu khoản thu").click();
    await button("Thu nợ").waitFor();
    await page.evaluate(async()=>{
      const {getAll}=await import("/js/db.js");
      const rows=await getAll("transactions");
      const original=rows.find(t=>t.agreedAmount && !t.deletedAt && t.receivedAmount===800000 &&
        !rows.some(r=>r.debtId===t.id));
      if (!original || !rows.some(t=>t.type==="service" && t.receivedAmount===1200000 && !t.agreedAmount))
        throw Error("Repeated debt or incorrect price");
    });
    await button("Ghi thu").click();
    page.once("dialog",dialog=>dialog.accept());
    await page.locator(".income-context button").click();
    await page.waitForFunction(()=>document.querySelector(".amount-input")?.value==="1.200.000");
    await page.getByLabel("Thực thu (đ)").fill("0");
    await button("Ghi nợ").click();
    await page.getByLabel("Giá chốt sau giảm (đ)").fill("1500000");
    await button("Lưu khoản thu").click();
    await page.locator(".profile-entry").filter({hasText:"Hóa đơn ghi nợ"}).filter({hasText:/Thực thu 0/}).waitFor();
    assert.equal(await page.getByText("Miễn phí",{exact:true}).count(),0);
    console.log("Customer debt, correction, offline restore and collection OK");
  } catch(e) {console.error(e);process.exitCode=1;}
  finally {await browser?.close();server.close();}
});
