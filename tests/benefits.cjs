const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testPage, testServer } = require("./server.cjs");
const server = testServer("HomBenefitsTEST");
async function exercise() {
  const { getCatalog, saveCatalogItem } = await import("/js/services/catalog.js");
  const { saveCustomer, listCustomers } = await import("/js/services/customers.js");
  const { appointments } = await import("/js/services/appointments.js");
  const { cards } = await import("/js/services/cards.js");
  const { createIncome } = await import("/js/services/finance.js");
  const { maintenance:m } = await import("/js/services/finance-maintenance.js");
  const { readBenefits,expiryFrom } = await import("/js/services/benefits.js");
  const { createBackup } = await import("/js/services/backup.js");
  const { prepareRestore } = await import("/js/services/restore.js");
  const { today,createId } = await import("/js/utils.js");
  const check = (ok,msg) => { if(!ok) throw Error(msg); };
  async function reject(p) {
    try { await p; } catch { return; }
    throw Error("Unexpected write");
  }
  const groupId = (await getCatalog()).serviceGroups[0].id;
  const {id:serviceId} = await saveCatalogItem("services",{name:"Hấp TEST",groupId,defaultPrice:50000});
  const {id:customerId} = await saveCustomer({name:"An TEST",phone:"0901234567"});
  const date = "2024-12-21";
  const stats = async () => (await listCustomers({withRanks:true})).records.find(c=>c.id===customerId);
  const offer = {id:createId(),name:"Quà TEST",serviceNameSnapshot:"Hấp",serviceId,groupId,
    purchasedSessions:2,immediate:1,days:20,careDays:2,warnDays:3,conditions:"",note:"",extra:false};
  check(expiryFrom(date,20)==="2025-01-10","backdate");
  const issue = {operationId:createId(),customerId,businessDate:date,items:[{serviceId}],grant:offer};
  const {transaction:t,items:initial} = await createIncome(issue);
  check(initial.length===2 && initial[1].giftId===offer.id && initial[1].unitPrice===0,"immediate line");
  const gift = async day => (await readBenefits(day)).rows.find(g=>g.id===offer.id);
  check((await gift(date)).remainingSessions===1 && (await gift()).effectiveStatus==="expired","initial");
  await reject(createIncome(issue));
  const {card} = await cards.sellCard({customerId,businessDate:date,serviceId,purchasedSessions:2,salePrice:200000,expiryDate:"2025-01-10"});
  const plan = {customerId,businessDate:"2025-01-10",startTime:"09:00",plannedGiftId:offer.id,plannedCardId:card.id,
    plannedServices:[{serviceId}]};
  const appointment = await appointments.createAppointment(plan);
  check((await gift(date)).remainingSessions===1,"booking");
  const visit = {cardId:card.id,customerId,giftId:offer.id,businessDate:plan.businessDate,appointmentId:appointment.id,
    expectedAppointmentUpdatedAt:appointment.updatedAt,extras:[{serviceId},{serviceId,unitPrice:200000}],
    grant:{...offer,id:createId(),immediate:1,days:null},operationId:createId()};
  const {transaction:use,items:mixed} = await cards.useCard(visit);
  check(mixed.length===5 && mixed[3].giftId===offer.id && mixed[4].giftId===visit.grant.id &&
    mixed.slice(3).every(i=>i.unitPrice===0 && i.allocatedRevenue===0),"two free lines");
  check(use.receivedAmount===250000 && use.isVisit && (await gift(date)).remainingSessions===0,"combined");
  const combined = await stats();
  check(combined.visitCount===2 && combined.totalSpent===500000n,"one visit and paid lines only");
  await reject(cards.useCard(visit));
  await reject(m.deleteRecord("income",t.id,t.updatedAt));
  const refund = async () => m.saveRefund(t.id,{version:(await m.getRecord("income",t.id)).refunds.version,
    businessDate:date,receivedAmount:50000});
  await reject(refund());
  const {transaction:edit,items:revised} = await cards.editUsage(use.id,{...visit,expectedUpdatedAt:use.updatedAt});
  check((await gift(date)).remainingSessions===0 && revised.filter(i=>i.giftSession).length===2,"edit");
  const {transaction:deleted} = await cards.deleteUsage(use.id,edit.updatedAt);
  check((await gift(date)).remainingSessions===1,"undo");
  await cards.restoreUsage(use.id,deleted.updatedAt);
  const {transaction:live} = await m.getRecord("income",use.id);
  await cards.deleteUsage(use.id,live.updatedAt);
  const extended = await cards.extend(card.saleTransactionId,"2029-01-01",card.updatedAt);
  check(extended.expiryDate==="2029-01-01","extend");
  const extra = {...offer,id:createId(),extra:true,serviceId:null,immediate:0};
  await createIncome({...issue,operationId:createId(),grant:extra});
  const redeem = {customerId,businessDate:date,giftId:extra.id,items:[{serviceId}]};
  await reject(createIncome({...redeem,operationId:createId(),receivedAmount:0}));
  const paid = await createIncome({...redeem,operationId:createId()});
  check(paid.transaction.receivedAmount===50000,"supplement");
  const combo = {...extra,id:createId(),name:"Combo TEST",serviceNameSnapshot:"Keratin ½ ống",days:30};
  const saleInput = {operationId:createId(),customerId,businessDate:date,serviceId,purchasedSessions:2,
    salePrice:200000,grant:combo};
  const beforeCombo = await stats();
  const sale = await cards.sellCard(saleInput);
  await reject(cards.sellCard(saleInput));
  const perk = async () => (await readBenefits(date)).rows.find(g=>g.id===combo.id);
  check(!sale.transaction.isVisit && sale.items.length===1 && (await perk()).remainingSessions===2 &&
    (await perk()).expiryDate==="2025-01-20","sell with gift");
  const removed = await cards.deleteSale(sale.transaction.id,sale.card.updatedAt);
  check(!await perk(),"withdraw sale gift");
  await cards.restoreSale(sale.transaction.id,removed.card.updatedAt);
  const session = {customerId,cardId:sale.card.id,giftId:combo.id,businessDate:date};
  const first = await cards.useCard({...session,operationId:createId()});
  check(first.transaction.receivedAmount===0 && first.transaction.isVisit && first.items.length===2 &&
    first.items[1].serviceNameSnapshot==="Keratin ½ ống" && first.items[1].giftSession &&
    first.items[1].allocatedRevenue===0 && (await perk()).remainingSessions===1,"prepaid supplement");
  await reject(cards.useCard({...session,operationId:createId(),businessDate:"2025-01-21"}));
  await cards.useCard({...session,operationId:createId(),businessDate:"2025-01-20"});
  check((await perk()).remainingSessions===0 && (await cards.getCard(sale.card.id)).remainingSessions===0,"two visits");
  const afterCombo = await stats();
  check(afterCombo.visitCount-beforeCombo.visitCount===2 &&
    afterCombo.totalSpent-beforeCombo.totalSpent===200000n,"combo revenue once");
  await reject(cards.editSale(sale.transaction.id,{expectedUpdatedAt:(await cards.getCard(sale.card.id)).updatedAt,receivedAmount:0}));
  await reject(cards.useCard({...session,operationId:createId()}));
  const free = await createIncome({customerId,businessDate:date,items:[],giftId:offer.id,operationId:createId()});
  check(free.items[0].giftSession && free.transaction.receivedAmount===0,"gift-only visit");
  await reject(m.editIncome(free.transaction.id,{expectedUpdatedAt:free.transaction.updatedAt,businessDate:date,
    receivedAmount:50000,items:[{id:free.items[0].id,unitPrice:50000}]}));
  await prepareRestore(await createBackup());
  await m.deleteRecord("income",free.transaction.id,free.transaction.updatedAt);
  const file = await createBackup();
  const base = await createIncome({operationId:createId(),customerId,businessDate:"2026-12-27",
    items:[{serviceId,unitPrice:1500000}],receivedAmount:1200000});
  const late = {...offer,id:createId(),name:"Ozone bổ sung"};
  const editInput = {expectedUpdatedAt:base.transaction.updatedAt,items:base.items,
    businessDate:base.transaction.businessDate,receivedAmount:1200000,grant:late};
  const saved = await m.editIncome(base.transaction.id,editInput);
  const lookup = async ()=>(await readBenefits("2027-01-01")).rows.find(g=>g.id===late.id);
  check(saved.transaction.id===base.transaction.id && saved.transaction.receivedAmount===1200000 &&
    saved.transaction.subtotal===1500000 && saved.items.length===2 && saved.items[1].giftSession &&
    (await lookup()).remainingSessions===1 && (await lookup()).expiryDate==="2027-01-16","late gift");
  await reject(m.editIncome(base.transaction.id,editInput));
  const again = await m.editIncome(base.transaction.id,{...editInput,grant:null,
    expectedUpdatedAt:saved.transaction.updatedAt,items:saved.items});
  check(again.items.length===2 && (await lookup()).remainingSessions===1,"preserve late gift");
  const gone = await m.deleteRecord("income",base.transaction.id,again.transaction.updatedAt);
  check(!await lookup(),"withdraw gift");
  await m.restoreRecord("income",base.transaction.id,gone.updatedAt);
  check((await lookup()).remainingSessions===1,"restore gift");
  await refund();
  check(!await gift(date),"refund");
  await prepareRestore(await createBackup());
  {
    const beforeConversion=await stats();
    const day="2024-12-13";
    const invoice=await createIncome({customerId,businessDate:day,items:[{serviceId,unitPrice:500000}],
      receivedAmount:500000,note:"Giữ nguyên"});
    const convert={customerId,businessDate:day,items:invoice.items,receivedAmount:500000,
      expectedUpdatedAt:invoice.transaction.updatedAt,note:invoice.transaction.note,
      sale:{purchasedSessions:2,immediate:1}};
    const edit=patch=>m.editIncome(invoice.transaction.id,{...convert,...patch});
    await reject(edit({sale:{purchasedSessions:2,immediate:3}}));
    check((await m.getRecord("income",invoice.transaction.id)).transaction.type==="service","rollback");
    const converted=await edit({});
    await reject(edit({}));
    const first=await cards.getCardBySale(invoice.transaction.id);
    check(converted.transaction.note==="Giữ nguyên" && first.remainingSessions===1 &&
      first.purchaseDate===day && first.receivedAmount===500000,"keep original sale");
    const later=await cards.useCard({cardId:first.id,businessDate:"2024-12-29"});
    const afterConversion=await stats();
    check(later.transaction.receivedAmount===0 && afterConversion.totalSpent-beforeConversion.totalSpent===500000n &&
      afterConversion.visitCount-beforeConversion.visitCount===2,"two services, one receipt");
    const {getAll}=await import("/js/db.js");
    check((await getAll("cardUsages")).filter(u=>u.cardId===first.id).map(u=>u.businessDate).sort().join()==="2024-12-13,2024-12-29","usage dates");
    await reject(cards.deleteSale(invoice.transaction.id,first.updatedAt));
    const grant={...offer,id:createId(),immediate:1};
    const pack=await cards.sellCard({customerId,serviceId,businessDate:day,purchasedSessions:2,
      salePrice:250000,receivedAmount:200000,agreedAmount:250000,immediate:1,grant});
    const extraBill=await createIncome({customerId,businessDate:date,items:[{serviceId}],receivedAmount:40000});
    const use={customerId,businessDate:date,items:extraBill.items,receivedAmount:40000,
      expectedUpdatedAt:extraBill.transaction.updatedAt,cardId:pack.card.id,giftId:grant.id,agreedAmount:50000};
    const mixedEdit=await m.editIncome(extraBill.transaction.id,use);
    check(mixedEdit.transaction.receivedAmount===40000 && mixedEdit.items.length===3 &&
      mixedEdit.items[2].giftSession && (await cards.getCard(pack.card.id)).remainingSessions===0,"mixed edit");
    await reject(m.editIncome(extraBill.transaction.id,use));
    await m.saveDebt({customerId,businessDate:date,debtId:pack.transaction.id,amount:20000});
    await reject(cards.editSale(pack.transaction.id,{expectedUpdatedAt:pack.card.updatedAt,receivedAmount:240000}));
    const owing=await createIncome({customerId,businessDate:day,items:[{serviceId}],
      receivedAmount:20000,agreedAmount:50000});
    await m.saveDebt({customerId,businessDate:day,debtId:owing.transaction.id,amount:10000});
    await reject(m.editIncome(owing.transaction.id,{...convert,items:owing.items,receivedAmount:20000,
      expectedUpdatedAt:owing.transaction.updatedAt}));
    const refunded=await createIncome({customerId,businessDate:day,items:[{serviceId}]});
    await m.saveRefund(refunded.transaction.id,{version:(await m.getRecord("income",refunded.transaction.id)).refunds.version,
      businessDate:day,receivedAmount:10000});
    await reject(m.editIncome(refunded.transaction.id,{...convert,items:refunded.items,receivedAmount:50000,
      expectedUpdatedAt:refunded.transaction.updatedAt}));
    const oldSale=await cards.sellCard({customerId,serviceId,businessDate:day,purchasedSessions:2,salePrice:200000});
    const lateOffer={...offer,id:createId(),immediate:2};
    const patch={expectedUpdatedAt:oldSale.card.updatedAt,grant:lateOffer};
    await cards.editSale(oldSale.transaction.id,patch);
    await reject(cards.editSale(oldSale.transaction.id,patch));
    check((await readBenefits(day)).rows.find(g=>g.id===lateOffer.id).remainingSessions===0,"two immediate gifts");
    await reject(cards.useCard({cardId:first.id,businessDate:date}));
    await prepareRestore(await createBackup());
  }
  await (await prepareRestore(file)).apply();
  check((await gift(date)).remainingSessions===1,"restore");
  check((await perk()).remainingSessions===0,"combo survived restore");
  return today();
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
    const main=page.locator("main");
    const nav=route=>page.locator(".bottom-nav [data-route="+route+"]").click();
    const click=name=>main.getByRole("button",{name,exact:true}).click();
    const label=name=>main.getByLabel(name,{exact:true});
    await nav("cards");
    await click("Quà tặng");
    await click("+ Tạo mẫu");
    await label("Tên quà").fill("Ưu đãi TEST");
    await label("Dịch vụ tặng").selectOption({label:"Hấp TEST"});
    await label("Số lượt").fill("2");
    await label("Dùng ngay").fill("1");
    await label("Thời hạn").selectOption("20");
    await click("Lưu mẫu");
    await click("+ Tặng quà");
    await label("Tìm khách hàng").fill("An TEST");
    await main.getByText("An TEST",{exact:true}).first().click();
    await label("Mẫu quà").selectOption("ozone");
    assert.equal(await label("Số lượt").inputValue(),"2");
    assert.equal(await label("Dùng ngay").inputValue(),"1");
    assert.equal(await label("Thời hạn").inputValue(),"20");
    assert.equal(await main.getByLabel(/Chăm sóc sau/).inputValue(),"10");
    await main.getByText(/Gợi ý chăm sóc sau 7–14/).waitFor();
    await label("Mẫu quà").selectOption({label:"Ưu đãi TEST"});
    await click("Lưu quà");
    const card=main.locator(".service-card").filter({hasText:"Ưu đãi TEST"});
    await card.click();
    await click("Nhắc khách");
    await page.getByText("Nhắc sử dụng quà tặng",{exact:true}).click();
    const message=page.locator("dialog textarea");
    assert.match(await message.inputValue(),/An TEST.*1 lượt.*Ưu đãi TEST/);
    const state=()=>page.evaluate(async()=> (await import("/js/services/benefits.js")).readBenefits());
    assert.equal((await state()).reminders.length,0);
    page.once("dialog",d=>d.accept());
    await page.getByText("Đánh dấu đã nhắc",{exact:true}).click();
    await message.waitFor({state:"hidden"});
    assert.equal((await state()).reminders.length,1);
    await nav("assistant");
    await click("Thiết lập Trợ lý");
    await click("Nghiệp vụ");
    await click("Chăm sóc hậu mãi");
    await main.getByText(/Đã nhắc · 1/).waitFor();
    const due = main.locator("article").filter({hasText:"Nhắc ngày mai"});
    const badge = page.locator("nav .care-count");
    const pending = await due.count();
    assert.ok(pending>0);
    assert.equal(await badge.innerText(),String(pending));
    const expired=due.filter({hasText:"Đã hết hạn"}).first();
    assert.equal(await expired.getByText("Nhắc khách").count(),0);
    assert.equal(await expired.getByText("Đặt lịch").count(),0);
    await expired.getByText(/Gia hạn từ/).waitFor();
    await expired.getByText("Nhắc ngày mai").click();
    await main.getByText(/Nhắc lại sau · 1/).waitFor();
    assert.equal(await badge.count() ? Number(await badge.innerText()) : 0,pending-1);
    const delayed = main.locator("article").filter({hasText:/Nhắc lại [0-9]/});
    page.once("dialog",d=>d.accept());
    await delayed.getByText("Đã xử lý").click();
    await main.getByText(/Đã xử lý · 1/).waitFor();
    assert.equal((await state()).reminders.filter(r=>r.until).length,0);
    await main.locator("article").filter({hasText:"Ưu đãi TEST"}).getByText("Đặt lịch").click();
    await label("Quà sử dụng").waitFor();
    assert.ok(await label("Quà sử dụng").inputValue());
    await page.click("header [data-workspace-back]");
    await nav("cards");
    await click("Quà tặng");
    await card.click();
    await click("Dùng quà");
    await label("Quà sử dụng").waitFor();
    assert.ok(await label("Quà sử dụng").inputValue());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=320));
    await click("Lưu khoản thu");
    await label("Quà sử dụng").waitFor({state:"detached"});
    assert.equal((await state()).rows.find(g=>g.name==="Ưu đãi TEST").remainingSessions,0);
    const repeat = await page.evaluate(async()=>{
      const {customers} = await import("/js/services/customers.js");
      return (await customers.incomeDirectory()).records.find(row=>row.name==="An TEST").repeat;
    });
    assert.deepEqual(repeat.lines,[]);
    await nav("cards");
    await click("+ Bán gói");
    await label("Tìm khách hàng").fill("An TEST");
    await main.getByText("An TEST",{exact:true}).first().click();
    await label("Tìm dịch vụ").fill("Hấp TEST");
    await main.locator("button.list-item").getByText("Hấp TEST",{exact:true}).click();
    await label("Lượt mua").fill("2");
    await label("Giá bán (đ)").fill("200000");
    const giftPicker=main.locator(".gift-picker");
    await giftPicker.locator("summary").click();
    await label("Mẫu quà").selectOption("custom");
    await label("Tên quà").fill("Tặng Keratin");
    await giftPicker.getByRole("checkbox").check();
    await label("Quyền lợi bổ sung").fill("Keratin ½ ống");
    await label("Số lượt").fill("2");
    await giftPicker.getByLabel("Thời hạn",{exact:true}).selectOption("20");
    assert.equal(await label("Dùng ngay").inputValue(),"0");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=320));
    await click("Lưu gói");
    await giftPicker.waitFor({state:"detached"});
    const gift=(await state()).rows.find(g=>g.name==="Tặng Keratin");
    assert.equal(gift.remainingSessions,2);
    assert.equal(gift.days,20);
    await click("Sử dụng gói");
    await label("Quà sử dụng").selectOption(gift.id);
    await click("Xác nhận sử dụng");
    await main.locator(".usage-row").filter({hasText:"Keratin ½ ống"}).waitFor();
    assert.equal((await state()).rows.find(g=>g.id===gift.id).remainingSessions,1);
    const target=await page.evaluate(async()=>{
      const {createIncome}=await import("/js/services/finance.js");
      const {getAll}=await import("/js/db.js");
      const {today}=await import("/js/utils.js");
      const customerId=(await getAll("customers")).find(c=>c.name==="An TEST").id;
      const serviceId=(await getAll("services")).find(c=>c.name==="Hấp TEST").id;
      const sale=await createIncome({customerId,businessDate:today(),note:"Đổi loại TEST",
        items:[{serviceId,quantity:2,unitPrice:300000}],receivedAmount:500000});
      return sale.transaction.id;
    });
    await page.reload();
    const bill=main.locator(".daily-record").filter({hasText:"Đổi loại TEST"});
    await bill.getByText("Chi tiết",{exact:true}).click();
    await click("Sửa");
    await label("Chuyển thành bán gói").check();
    assert.equal(await label("Lượt mua").inputValue(),"2");
    await label("Lượt gói dùng ngay").fill("1");
    await giftPicker.locator("summary").click();
    await label("Mẫu quà").selectOption("keratin");
    const read=()=>page.evaluate(async id=>(await (await import("/js/db.js")).getAll("transactions"))
      .find(t=>t.id===id),target);
    page.once("dialog",dialog=>dialog.dismiss());
    await click("Lưu thay đổi");
    assert.equal((await read()).type,"service");
    assert.equal(await label("Lượt gói dùng ngay").inputValue(),"1");
    page.once("dialog",dialog=>dialog.accept());
    await click("Lưu thay đổi");
    await bill.filter({hasText:"Bán gói"}).waitFor();
    assert.equal((await read()).type,"card_sale");
    assert.equal((await read()).receivedAmount,500000);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=320));
    const converted=await read();
    assert.equal(converted.subtotal,600000);
    assert.ok(converted.issuedGiftId);
    await bill.filter({hasText:"Bán gói"}).getByText("Xem gói",{exact:true}).click();
    await click("Sửa thông tin gói");
    assert.equal(await label("Lượt mua").inputValue(),"2");
    assert.equal(await label("Giá bán (đ)").inputValue(),"600.000");
    assert.equal(await label("Thực thu (đ)").inputValue(),"500.000");
    assert.equal(await giftPicker.count(),0);
    await main.locator(".entry-notes summary").click();
    await label("Ghi chú").fill("Đã sửa sau chuyển đổi");
    await click("Lưu thay đổi");
    await main.locator(".card-detail").getByText("Đã sửa sau chuyển đổi",{exact:true}).waitFor();
    const edited=await read();
    assert.equal(edited.issuedGiftId,converted.issuedGiftId);
    assert.equal(edited.subtotal,600000);
    assert.equal(edited.receivedAmount,500000);
    const backup=await page.evaluate(async()=>{
      const {createBackup}=await import("/js/services/backup.js");
      const {prepareRestore}=await import("/js/services/restore.js");
      const {saveCustomer}=await import("/js/services/customers.js");
      const file=await createBackup();
      await saveCustomer({name:"Restore probe TEST"});
      const result=await (await prepareRestore(file)).apply();
      if (!result.changed) throw Error("Restore did not run");
      return JSON.parse(await file.text()).data;
    });
    await page.reload();
    const restored=await page.evaluate(async()=>(await import("/js/services/backup.js")).readBackupData());
    assert.deepEqual(restored,backup);
    assert.deepEqual(await read(),edited);
    const line=restored.transactionItems.find(i=>i.transactionId===target && !i.deletedAt);
    assert.deepEqual([line.quantity,line.unitPrice,line.allocatedRevenue],[1,600000,500000]);
    const sold=restored.cards.find(c=>c.saleTransactionId===target);
    assert.equal(sold.purchasedSessions,2);
    assert.equal(restored.cardUsages.filter(u=>u.cardId===sold.id && !u.deletedAt).length,1);
    assert.equal((await state()).rows.filter(g=>g.issueId===target).length,1);
    console.log("Gift and package transaction, expiry, refund, appointment and offline restore OK");
  } catch(e) {console.error(e);process.exitCode=1;}
  finally {await browser?.close();server.close();}
});
