// Exercise D1 through the real writers and restore preview in an isolated TEST database.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testServer, testPage } = require("./server.cjs");
const server = testServer("HomBeautyIntegrityTEST");

server.listen(0, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
    const page = await testPage(browser);
    await page.goto("http://127.0.0.1:" + server.address().port);
    const results = await page.evaluate(async () => {
      const { openDB, addRecord, getAll } = await import("/js/db.js");
      const { saveCustomer } = await import("/js/services/customers.js");
      const { createIncome, createExpense } = await import("/js/services/finance.js");
      const { maintenance } = await import("/js/services/finance-maintenance.js");
      const { cards } = await import("/js/services/cards.js");
      const { appointments } = await import("/js/services/appointments.js");
      const { checksum, createBackup, readBackupData } = await import("/js/services/backup.js");
      const { prepareRestore } = await import("/js/services/restore.js");
      if ((await openDB()).name !== "HomBeautyIntegrityTEST") throw Error("Wrong database");
      const businessDate = "2020-04-01", stamp = new Date().toISOString();
      const fields = {name:"TEST",isActive:true,createdAt:stamp,updatedAt:stamp,sortOrder:1};
      await addRecord("serviceGroups",{...fields,id:"g"});
      await addRecord("expenseCategories",{...fields,id:"e"});
      for (const id of ["a","b"]) await addRecord("services",{...fields,id,groupId:"g",defaultPrice:100});
      const {id:customerId} = await saveCustomer({name:"TEST"});
      await appointments.createAppointment({customerId,businessDate,startTime:"10:00"});
      await cards.sellCard({customerId,businessDate,serviceId:"a",salePrice:100,purchasedSessions:2});
      const {transaction,items} = await createIncome({customerId,businessDate,receivedAmount:101,
        items:[{serviceId:"a"},{serviceId:"b"}]});
      const {refunds} = await maintenance.getRecord("income",transaction.id);
      const refund = await maintenance.saveRefund(transaction.id,{version:refunds.version,businessDate,receivedAmount:41});
      const expense = await createExpense({categoryId:"e",businessDate,amount:1});
      await maintenance.editExpense(expense.id,{businessDate,amount:2,expectedUpdatedAt:expense.updatedAt});
      const rejected = async (promise, pattern) => {
        try { await promise; } catch (error) {
          if (!pattern.test(error.message)) throw error;
          return true;
        }
        return false;
      };
      const stale = await rejected(maintenance.editExpense(expense.id,
        {businessDate,amount:3,expectedUpdatedAt:expense.updatedAt}), /tải lại/);
      const missing = await rejected(maintenance.editExpense(expense.id,{businessDate,amount:4}), /tải lại/);
      const backup = JSON.parse(await (await createBackup()).text());
      async function preview(change) {
        const copy = structuredClone(backup);
        change(copy.data);
        copy.checksum = await checksum(copy);
        return prepareRestore(new File([JSON.stringify(copy)],"TEST.json"));
      }
      const getRefund = d => d.transactions.find(t => t.type === "refund");
      const corruptSplit = d => {
        const [first, second] = getRefund(d).allocations;
        first.amount = 0;
        second.amount = 41;
      };
      const checks = {
        split: await rejected(preview(corruptSplit), /transactions|auditLogs/),
        audit: await rejected(preview(d => {
          d.auditLogs.find(log => log.entityId === refund.id).after.transaction.allocations = [];
        }), /auditLogs/),
        cancelled: await rejected(preview(d => {
          d.auditLogs.find(log => log.entityType === "appointment").after.status = "cancelled";
        }), /auditLogs/),
        future: await rejected(preview(d => getRefund(d).businessDate = "2099-10-10"), /transactions|auditLogs/),
        phone: await rejected(preview(d => d.customers[0].phone = " ".repeat(60)+"1"), /customers/),
        receipt: await rejected(preview(d => d.settings.push({key:"lastBackupAt",value:stamp})), /settings/)
      };
      const unchanged = JSON.stringify(await readBackupData()) === JSON.stringify(backup.data) &&
        !(await getAll("restoreSnapshots")).length;
      const plan = await preview(d => {
        delete d.cards[0].variantId;
        d.settings.push({key:"lastBackupAt",value:stamp,updatedAt:stamp}); // pre-digest receipt
      });
      await plan.apply();
      return {stale,missing,amount:backup.data.expenses[0].amount,checks,unchanged,
        gross:items.map(i=>i.allocatedRevenue),refund:refund.allocations.map(p=>p.amount)};
    });
    assert.deepEqual(results, {stale:true,missing:true,amount:2,
      checks:{split:true,audit:true,cancelled:true,future:true,phone:true,receipt:true},
      unchanged:true,gross:[51,50],refund:[21,20]});
    await page.reload();
    const restored = await page.evaluate(async () => {
      const { cards } = await import("/js/services/cards.js");
      const { createBackup } = await import("/js/services/backup.js");
      const { getAll } = await import("/js/db.js");
      const { readReport } = await import("/js/services/reports.js");
      const [card] = await getAll("cards");
      const refund = (await getAll("transactions")).find(t => t.type === "refund");
      const net = refund.allocations.map((p,i) => refund.refundBasis.items[i].allocatedRevenue - p.amount);
      await cards.useCard({cardId:card.id,businessDate:card.purchaseDate});
      await readReport();
      await createBackup();
      return {net,remaining:(await cards.getCard(card.id)).remainingSessions,omitted:!("variantId" in card)};
    });
    assert.deepEqual(restored,{net:[30,30],remaining:1,omitted:true});
    console.log("D1: rehashed corruptions rejected, legacy card usable after restore, expense version enforced");
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
