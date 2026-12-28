const assert = require("node:assert/strict");
const {chromium} = require("playwright");
const {testPage,testServer} = require("./server.cjs");
const server = testServer("HomDateTimeTEST");
server.listen(0,"127.0.0.1",async()=>{
  let browser;
  try {
    browser = await chromium.launch({executablePath:process.env.CHROMIUM});
    const page = await testPage(browser,{viewport:{width:320,height:568},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(8000);
    page.on("pageerror",error=>{console.error(error);process.exitCode=1;});
    await page.goto("http://127.0.0.1:"+server.address().port);
    await page.waitForSelector(".calendar-day");
    await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
    await page.context().setOffline(true);
    const button = name => page.getByRole("button",{name,exact:true});
    await page.locator("nav [data-route=appointments]").tap();
    await button("Đặt lịch").tap();
    const day = page.getByLabel("Ngày hẹn",{exact:true});
    const time = page.getByLabel("Giờ hẹn",{exact:true});
    async function type(field,text,expected) {
      await field.tap();
      assert.deepEqual(await field.evaluate(n=>[n.inputMode,n.selectionStart,n.selectionEnd]),["numeric",0,(await field.inputValue()).length]);
      await field.pressSequentially(text);
      assert.ok(await field.evaluate(n=>n===document.activeElement && n.selectionStart===n.value.length));
      await field.blur();
      if (expected) assert.equal(await field.inputValue(),expected);
      assert.equal(await field.evaluate(n=>n.checkValidity()),!!expected);
    }
    await day.focus();
    await page.keyboard.press("Tab");
    assert.ok(await button("Mở lịch").evaluate(b=>b===document.activeElement &&
      getComputedStyle(b).outlineStyle!=="none" && getComputedStyle(b.parentElement).boxShadow==="none"));
    await type(day,"31122027","31/12/2027");
    await type(day,"2512","25/12/2027");
    await type(time,"930","09:30");
    await type(time,"16","16:00");
    await type(time,"2400",null);
    await type(time,"1317","13:17");
    await button("Mở lịch").tap();
    await button("Tháng sau").tap();
    await button("01/01/2028").tap();
    assert.equal(await day.inputValue(),"01/01/2028");
    await type(day,"2902","29/02/2028");
    await type(day,"29022027",null);
    await day.fill("");
    await button("Mở lịch").tap();
    await button("+7 ngày").tap();
    assert.equal(await day.inputValue(), await page.evaluate(async()=>{
      const d = new Date((await import("/js/utils.js")).today());
      d.setUTCDate(d.getUTCDate()+7);
      return d.toISOString().slice(0,10).split("-").reverse().join("/");
    }));
    await button("Chọn giờ").tap();
    assert.equal(await page.locator(".dt-hours button").count(),96);
    await button("23:45").tap();
    await button("Chọn giờ").tap();
    assert.ok(await button("23:45").evaluate(b=>b.getBoundingClientRect().bottom <= b.parentNode.getBoundingClientRect().bottom+1));
    assert.equal(await button("Đóng").innerText(),"×");
    assert.ok(await button("Đóng").evaluate(b=>b!==document.activeElement));
    await button("Đóng").tap();
    assert.equal(await time.inputValue(),"23:45");
    await button("Mở lịch").tap();
    await page.goBack();
    await page.locator(".dt-picker").waitFor({state:"detached"});
    assert.equal(await time.inputValue(),"23:45");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=320));
    console.log("Offline quick date, time, calendar rollover, touch selection and Back OK");
  } catch(error) { console.error(error); process.exitCode=1; }
  finally {await browser?.close(); server.close();}
});
