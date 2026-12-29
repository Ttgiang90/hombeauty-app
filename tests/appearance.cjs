const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testPage, testServer, snapshot } = require("./server.cjs");

const server = testServer("HomBeautyAppearanceTEST");
const themes = ["olive", "pink", "lavender", "blue", "caramel", "teal"];
const widths = [320, 360, 375, 390, 414, 430, 768, 1024];
const minimum = { text: Infinity, ui: Infinity };

function luminance(hex) {
  assert.match(hex, /^#[a-f\d]{6}$/i);
  const [r, g, b] = hex.slice(1).match(/../g).map(pair => {
    const value = parseInt(pair, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

async function palette(page, theme, mode) {
  const logo = await page.locator("header .brand").evaluate(el => {
    const style = getComputedStyle(el, "::before");
    return [style.maskImage.includes("assets/hom-beauty.png"), style.height,
      style.backgroundColor === getComputedStyle(el.querySelector(".brand-name")).color];
  });
  assert.deepEqual(logo, [true, "36px", true]);
  const colors = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    const names = ["background", "surface", "surface-secondary", "primary", "primary-soft",
      "on-primary", "text", "text-secondary", "income", "expense", "danger", "warning",
      "income-soft", "expense-soft", "warning-soft", "on-status", "disabled", "disabled-surface",
      "focus", "control-border", "accent", "on-accent"];
    return Object.fromEntries(names.map(name => [name, style.getPropertyValue("--" + name).trim()]));
  });
  function check(fg, bg, type = "text") {
    const a = luminance(colors[fg]), b = luminance(colors[bg]);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    minimum[type] = Math.min(minimum[type], ratio);
    assert.ok(ratio >= (type === "text" ? 4.5 : 3), [theme, mode, fg, bg, ratio].join(" "));
  }
  for (const bg of ["background", "surface", "surface-secondary", "primary-soft"]) {
    for (const fg of ["text", "text-secondary", "primary", "income", "expense", "danger", "warning"])
      check(fg, bg);
    check("focus", bg, "ui");
    check("control-border", bg, "ui");
  }
  check("on-primary", "primary");
  check("on-accent", "accent");
  if (mode === "light") check("primary", "accent", "ui");
  if (mode === "dark") {
    assert.equal(colors.accent, colors.primary);
    assert.equal(colors["on-accent"], colors["on-primary"]);
  }
  check("on-status", "danger");
  check("on-status", "income");
  check("disabled", "disabled-surface");
  for (const role of ["income", "expense", "warning"]) check(role, role + "-soft");
  assert.notEqual(colors.background, "#000000");
  assert.equal(await page.locator('meta[name="theme-color"]').getAttribute("content"), colors.surface);
  return colors;
}

async function layout(page, screen) {
  for (const width of widths) {
    await page.setViewportSize({width, height: width >= 768 ? 1024 : 844});
    const errors = await page.evaluate(() => {
      const issues = [];
      const root = document.documentElement;
      const tabs = [...document.querySelectorAll(".rp-filter [data-tab]")];
      if (tabs.some(tab => tab.offsetTop !== tabs[0].offsetTop ||
          Math.abs(tab.getBoundingClientRect().width - tabs[0].getBoundingClientRect().width) > 0.5 ||
          getComputedStyle(tab).whiteSpace !== "nowrap")) issues.push("uneven report tabs");
      if (root.scrollWidth > innerWidth || innerWidth !== root.clientWidth) issues.push("viewport");
      if (document.querySelector("header").offsetHeight !== 48 ||
          document.querySelector("nav").offsetHeight !== 56) issues.push("shell");
      for (const node of document.querySelectorAll("main, main *, header *, nav *")) {
        if (!node.clientWidth || node instanceof SVGElement || node.matches(".sr-only")) continue;
        if (node.scrollWidth > node.clientWidth + 1 && !node.matches(".rp-chart, input, textarea"))
          issues.push(node.tagName + "." + node.className);
        if (node.matches("input, select, textarea") && parseFloat(getComputedStyle(node).fontSize) < 16)
          issues.push("input zoom");
        if (node.matches("button") && (node.offsetHeight < 44 || node.offsetWidth < 44))
          issues.push("target " + node.className);
      }
      return issues;
    });
    assert.deepEqual(errors, [], screen + " " + width + ": " + errors.join(", "));
  }
  await page.setViewportSize({width: 390, height: 844});
}

async function run(browser) {
  const page = await testPage(browser, {
    isMobile: true, hasTouch: true, locale: "vi-VN", viewport: {width: 390, height: 844}, colorScheme: "dark"
  });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(20000);
  const nav = route => page.click('nav [data-route="' + route + '"]');
  const settings = async () => {
    await page.click("header [data-route=more]");
    await page.click('main [data-route="settings"]');
  };
  const mode = id => page.click('[data-mode-choice="' + id + '"]');
  const choose = async id => {
    const button = page.locator('[data-theme-choice="' + id + '"]');
    await button.click();
    await page.locator('[data-theme-choice="' + id + '"][aria-pressed=true]').waitFor();
    await page.click("[data-apply]");
    await page.locator("[data-apply]:enabled").waitFor();
  };
  const expectMode = async (preference, resolved) => {
    await page.waitForFunction(([p, m]) => {
      const root = document.documentElement;
      return root.dataset.preference === p && root.dataset.mode === m && getComputedStyle(root).colorScheme === m;
    }, [preference, resolved]);
  };
  const capture = async name => {
    if (!process.env.APPEARANCE_SHOTS) return;
    await page.locator(".toast").last().waitFor({state: "detached"});
    await page.screenshot({path: process.env.APPEARANCE_SHOTS + "/" + name + ".png"});
  };
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");
  await page.locator(".month-summary").waitFor();
  await expectMode("light", "light");
  assert.equal(await page.locator("html").getAttribute("data-theme"), "lavender");
  // Use actual service writes in an isolated TEST database for readable examples.
  await page.evaluate(async () => {
    const db = await (await import("/js/db.js")).openDB();
    if (db.name !== "HomBeautyAppearanceTEST") throw Error("TEST only");
    const { getCatalog, saveCatalogItem } = await import("/js/services/catalog.js");
    const { createIncome, createExpense } = await import("/js/services/finance.js");
    const { today } = await import("/js/utils.js");
    const { serviceGroups, expenseCategories } = await getCatalog();
    const { id: serviceId } = await saveCatalogItem("services", {
      name: "Dịch vụ TEST", groupId: serviceGroups[0].id, defaultPrice: 85000
    });
    for (const day of ["01", "04", "08", "13"]) {
      await createIncome({businessDate: today().slice(0, 8) + day, items: [{serviceId}]});
    }
    await createExpense({businessDate: today(), amount: 35000, categoryId: expenseCategories[0].id});
  });
  await page.reload();
  await page.locator(".calendar-day-expense").first().waitFor();
  await settings();
  const design = id=>page.click('[data-design-choice="'+id+'"]');
  const apply = async()=>{
    await page.click("[data-apply]");
    await page.locator("[data-apply]:enabled").waitFor();
  };
  const advanced = page.locator(".studio-advanced");
  assert.equal(await advanced.evaluate(n=>n.open),false);
  assert.equal(await page.locator("html").getAttribute("data-design"),"classic");
  const slider=page.locator("#comfort");
  await mode("comfort");
  assert.equal(await slider.inputValue(),"50");
  await slider.fill("74");
  await apply();
  await page.reload();
  await page.locator(".month-summary").waitFor();
  await settings();
  assert.equal(await slider.inputValue(),"74");
  const surface=()=>page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue("--surface"));
  const softened=await surface();
  await slider.fill("0");
  assert.notEqual(await surface(),softened);
  await page.click("[data-cancel]");
  assert.equal(await slider.inputValue(),"74");
  assert.equal(await surface(),softened);
  await page.click("[data-defaults]");
  assert.equal(await slider.isVisible(),false);
  assert.equal(await slider.inputValue(),"50");
  await apply();
  for (const scheme of ["light","dark","comfort"]) {
    await mode(scheme);
    if (scheme==="comfort") {
      for (const id of ["classic","signature","luxury","zen","midnight"]) {
        await design(id);
        await layout(page,id+" comfort");
      }
      await slider.fill("100");
    }
    const choices=page.locator("[data-theme-choice]");
    assert.equal(await choices.count(),12);
    for (const choice of await choices.all()) {
      await choice.evaluate(n=>n.click());
      const hue=await choice.getAttribute("data-theme-choice");
      const shades=new Set();
      for (const tone of ["soft","balanced","deep"]) {
        await page.locator('button[data-tone="'+tone+'"]').evaluate(n=>n.click());
        shades.add((await palette(page,hue,scheme)).primary);
      }
      assert.equal(shades.size,3);
    }
  }
  await page.click("[data-cancel]");
  // Previous automatic colors must survive even if the user changes just the style.
  await page.evaluate(()=>localStorage.setItem("hombeauty.studio",JSON.stringify({
    design:"zen",palette:"auto",density:"compact",dateStyle:"weekday",cards:"outline",backdrop:"gradient"
  })));
  await page.reload();
  await page.locator(".month-summary").waitFor();
  const legacy=()=>page.evaluate(()=>{
    const root=document.documentElement;
    const {density,dateStyle,cards,backdrop}=root.dataset;
    return [getComputedStyle(root).getPropertyValue("--primary").trim(),density,dateStyle,cards,backdrop];
  });
  assert.deepEqual(await legacy(),["#385e46","compact","weekday","outline","gradient"]);
  await settings();
  await design("midnight");
  await apply();
  await page.reload();
  await page.locator(".month-summary").waitFor();
  assert.deepEqual(await legacy(),["#385e46","compact","weekday","outline","gradient"]);
  await settings();
  await page.click("[data-defaults]");
  await apply();
  await page.click(".favorites summary");
  await design("luxury");
  await page.click("[data-theme-choice=emerald]");
  await page.click("button[data-tone=deep]");
  await page.click(".studio-advanced summary");
  for (const [key,value] of Object.entries({navigation:"labels",stroke:"bold",face:"serif",material:"glass",size:"large"}))
    await page.selectOption(".studio [name="+key+"]",value);
  await page.fill(".favorites input","Vườn TEST");
  await page.click("[data-save-look]");
  await layout(page,"Favorite");
  assert.equal(await page.locator("nav [data-route=personal]").evaluate(n=>getComputedStyle(n,"::after").content),'"Ví"');
  assert.equal(await page.locator("nav [data-route=personal] svg").evaluate(n=>parseFloat(getComputedStyle(n).strokeWidth)),2.35);
  await page.click("[data-cancel]");
  await page.reload();
  await page.locator(".month-summary").waitFor();
  await settings();
  await page.click(".favorites summary");
  await page.getByRole("button",{name:"Vườn TEST",exact:true}).click();
  assert.deepEqual(await page.evaluate(()=>{
    const {design,theme,tone,navigation,stroke,face,material,size}=document.documentElement.dataset;
    return [design,theme,tone,navigation,stroke,face,material,size];
  }),["luxury","emerald","deep","labels","bold","serif","glass","large"]);
  page.once("dialog",d=>d.accept());
  await page.click('[aria-label="Xóa Vườn TEST"]');
  assert.equal(await page.locator(".looks button").count(),0);
  await page.click("[data-cancel]");
  const baseline = await snapshot(page);
  await design("midnight");
  await expectMode("light","light");
  await mode("dark");
  await page.click("[data-theme-choice=pink]");
  await page.click("[data-cancel]");
  await expectMode("light","light");
  assert.deepEqual(await page.evaluate(()=>[document.documentElement.dataset.design,document.documentElement.dataset.theme]),["classic","lavender"]);
  assert.deepEqual(await snapshot(page),baseline);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.click(".studio-advanced summary");
  await page.selectOption(".studio [name=motion]","light");
  assert.ok(await page.locator(".design-choice").first().evaluate(b=>parseFloat(getComputedStyle(b).transitionDuration)<0.001));
  await page.click("[data-cancel]");
  await page.click(".studio-advanced summary");
  await page.emulateMedia({reducedMotion:"no-preference"});
  const styles = ["classic","signature","luxury","zen","midnight"];
  for (const scheme of ["light","dark"]) {
    const geometry=new Set();
    for (const id of styles) {
      await design(id);
      console.log("Checking",id,scheme);
      await mode(scheme);
      await expectMode(scheme,scheme);
      assert.equal(await page.locator(".design-preview .today-net").count(),1);
      assert.equal(await page.locator("[data-screen]").count(),0);
      if (process.env.DESIGN_SHOTS && scheme==="light" && id==="classic") {
        await page.evaluate(()=>scrollTo(0,0));
        await page.screenshot({path:process.env.DESIGN_SHOTS+"/studio.png"});
      }
      await palette(page,id,scheme);
      await layout(page,id+" studio "+scheme);
      geometry.add(await page.locator(".design-preview .today-net").evaluate(n=>{
        const style=getComputedStyle(n);
        return [style.fontFamily,style.fontWeight,getComputedStyle(n.closest(".month-summary")).borderRadius].join();
      }));
      await apply();
      await nav("calendar");
      await page.locator(".calendar-day-expense").first().waitFor();
      await layout(page,id+" ledger "+scheme);
      if (process.env.DESIGN_SHOTS) {
        await page.locator(".toast").last().waitFor({state:"detached"});
        await page.screenshot({path:process.env.DESIGN_SHOTS+"/"+id+"-"+scheme+".png"});
      }
      await settings();
    }
    assert.equal(geometry.size,5);
  }
  await page.reload();
  await page.locator(".month-summary").waitFor();
  assert.equal(await page.locator("html").getAttribute("data-design"),"midnight");
  await settings();
  await page.click("[data-defaults]");
  await apply();
  await expectMode("light","light");
  assert.deepEqual(await snapshot(page),baseline);
  console.log("Five distinct designs, both modes, one live preview, cancel/reset, reduced motion, device-only persistence OK");
  // Hold a real write transaction open while Apply waits for the settings store.
  await design("zen");
  await page.click("[data-theme-choice=pink]");
  await page.evaluate(async()=>{
    const db=await (await import("./js/db.js")).openDB();
    const store=db.transaction("settings","readwrite").objectStore("settings");
    let hold=true;
    window.releaseStudio=()=>{ hold=false; };
    function pending() { if (hold) store.get("theme").onsuccess=pending; }
    pending();
    document.querySelector("[data-apply]").click();
  });
  try {
    await page.waitForSelector("[data-apply]:disabled");
    await page.evaluate(()=>{
      for (const selector of ["[data-defaults]","[data-cancel]","[data-design-choice=luxury]",
          "[data-mode-choice=dark]","[data-theme-choice=blue]",".studio select",".identity input","[data-apply]"]) {
        const field=document.querySelector(selector);
        if (!field?.disabled) throw Error("Unlocked "+selector);
        field.click();
      }
    });
  } finally { await page.evaluate(()=>window.releaseStudio()); }
  await page.waitForSelector("[data-apply]:enabled");
  assert.deepEqual(await page.evaluate(()=>[document.documentElement.dataset.design,
    JSON.parse(localStorage.getItem("hombeauty.studio")).design,document.documentElement.dataset.theme]),
    ["zen","zen","pink"]);
  assert.equal((await snapshot(page)).settings.find(row=>row.key==="theme").value,"pink");
  await page.click("[data-defaults]");
  await apply();
  const initial = await snapshot(page);
  await mode("dark");
  await page.emulateMedia({colorScheme: "light"});
  await expectMode("dark", "dark");
  assert.deepEqual(await snapshot(page), initial);

  for (const scheme of ["light", "dark"]) {
    await mode(scheme);
    const backgrounds = new Set(), financial = new Set();
    for (const theme of themes) {
      await choose(theme);
      await page.setViewportSize({width:320,height:568});
      if (!await advanced.evaluate(n=>n.open)) await page.click(".studio-advanced summary");
      for (const density of ["compact","airy","standard"]) {
        await page.locator(".studio [name=density]").selectOption(density);
        assert.equal(await page.locator("html").getAttribute("data-density"),density);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
      const colors = await palette(page, theme, scheme);
      backgrounds.add(colors.background);
      financial.add(colors.income + colors.expense);
      await layout(page, theme + " " + scheme);
      if (scheme === "light" && process.env.APPEARANCE_SHOTS && theme !== "olive") {
        await nav("calendar");
        await page.locator(".month-summary").waitFor();
        await capture("ledger-" + theme);
        await settings();
      }
    }
    assert.equal(backgrounds.size, 6);
    assert.equal(financial.size, 1);
    await page.reload();
    await page.locator(".month-summary").waitFor();
    await expectMode(scheme, scheme);
    assert.equal(await page.locator("html").getAttribute("data-theme"), "teal");
    await settings();
    await choose("olive");
    await capture("settings-" + scheme);
    if (scheme === "dark") {
      await page.setViewportSize({width: 768, height: 1024});
      await capture("tablet-dark");
      await page.setViewportSize({width: 390, height: 844});
    }
    await nav("calendar");
    await page.locator(".month-summary").waitFor();
    const amount = page.locator(".today-net");
    assert.ok(await amount.evaluate(n => {
      const style = getComputedStyle(n);
      return style.fontVariantNumeric === "tabular-nums" && parseFloat(style.fontSize) >= 24;
    }));
    await layout(page, "ledger " + scheme);
    await capture("ledger-" + scheme);
    await page.click('[data-quick-finance="expense"]');
    await page.locator("select").waitFor();
    await layout(page, "expense " + scheme);
    await capture("expense-" + scheme);
  await page.click("header [data-workspace-back]");
    await page.click("header [data-route=reports]");
    await page.locator(".rp-summary").waitFor();
    await layout(page, "reports " + scheme);
    await nav("calendar");
    await page.click(".ledger-kpi");
    await page.locator(".rp-kpi").waitFor();
    await layout(page, "KPI " + scheme);
  await page.click("header [data-workspace-back]");
    await page.click("header [data-route=more]");
    await layout(page, "more " + scheme);
    await page.click('main [data-route="restore"]');
    const disabled = page.locator("[data-export]");
    await disabled.waitFor();
    assert.ok(await disabled.isDisabled());
    assert.equal(await disabled.evaluate(n => getComputedStyle(n).cursor), "not-allowed");
    await layout(page, "restore " + scheme);
    await nav("appointments");
    await page.locator(".appointment-week").waitFor();
    await layout(page, "appointments " + scheme);
    await page.click("header [data-route=more]");
    await page.click('main [data-route="settings"]');
  }
  console.log("12 hues × 3 tones × 3 modes, minimum contrast", minimum, "8 widths OK");

  await choose("lavender");
  const before = await snapshot(page);
  const backup = await page.evaluate(async () => {
    const { createBackup } = await import("/js/services/backup.js");
    return (await createBackup()).text();
  });
  await page.locator('[data-mode-choice="system"]').focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.locator('[data-mode-choice="system"]').getAttribute("aria-pressed"), "true");
  await expectMode("system", "light");
  await apply();
  await page.context().setOffline(true);
  await page.reload();
  await page.locator(".month-summary").waitFor();
  await expectMode("system", "light");
  assert.deepEqual(await page.evaluate(async () => {
    const img = new Image();
    img.src = "/assets/hom-beauty.png";
    await img.decode();
    return [img.naturalWidth, img.naturalHeight, Boolean(await caches.match(img.src))];
  }), [1764, 1760, true]);
  assert.equal(await page.locator("html").getAttribute("data-theme"), "lavender");
  await page.evaluate(() => {
    const style = document.documentElement.style;
    style.setProperty("--safe-top", "47px");
    style.setProperty("--safe-bottom", "34px");
    style.setProperty("--safe-left", "25px");
    style.setProperty("--safe-right", "25px");
  });
  assert.deepEqual(await page.evaluate(() => [
    document.querySelector("header").offsetHeight, document.querySelector("nav").offsetHeight,
    getComputedStyle(document.querySelector("main")).paddingLeft,
    getComputedStyle(document.querySelector("main")).paddingRight
  ]), [95, 90, "25px", "25px"]);
  // The shared sheet currently has no business route. Exercise the CSS in isolation.
  const sheet = await page.evaluate(() => {
    const root = document.getElementById("modal-root");
    root.innerHTML = `<div class="modal-backdrop"><div class="modal">
      <span class="badge badge-income">TEST</span><hr><button class="btn">OK</button>
    </div></div>`;
    const modal = root.querySelector(".modal");
    const box = modal.getBoundingClientRect();
    const result = [box.left, innerWidth - box.right, innerHeight - box.bottom,
      getComputedStyle(modal).paddingBottom, modal.scrollWidth <= modal.clientWidth];
    root.replaceChildren();
    document.documentElement.removeAttribute("style");
    return result;
  });
  assert.deepEqual(sheet, [25, 25, 0, "50px", true]);
  await page.click('[data-quick-finance="income"]');
  const search = page.getByLabel("Tìm khách hàng");
  await search.fill("TEST");
  await page.getByRole("button", {name:"Khách mới", exact:true}).click();
  const dialog = page.getByRole("dialog");
  const name = dialog.getByLabel(/Tên khách hàng/);
  await name.fill("TEST nháp");
  await page.emulateMedia({colorScheme: "dark"});
  await expectMode("system", "dark");
  assert.equal(await name.inputValue(), "TEST nháp");
  assert.ok(await name.evaluate(n => document.activeElement === n && getComputedStyle(n).outlineStyle === "solid"));
  await layout(page, "dialog");
  assert.ok(await dialog.evaluate(n => {
    const box = n.getBoundingClientRect();
    return Math.abs(box.top + box.bottom - innerHeight) < 2;
  }));
  await capture("dialog-dark");
  await page.emulateMedia({colorScheme: "light"});
  await expectMode("system", "light");
  await dialog.getByText("Hủy", {exact:true}).click();
  assert.equal(await search.inputValue(), "TEST");
  assert.deepEqual(await snapshot(page), before);
  const file = JSON.parse(backup);
  const { localState, restoreSnapshots, ...expected } = before;
  assert.deepEqual([file.backupVersion, file.dbVersion, Object.keys(file.data).length], [1, 2, 14]);
  assert.deepEqual(file.data, expected);
  assert.equal(await page.evaluate(async text => {
    const { prepareRestore } = await import("/js/services/restore.js");
    return (await prepareRestore(new File([text], "appearance.json"))).changed;
  }, backup), false);
  // Restore a different backed-up hue while keeping this browser's display mode.
  await page.reload();
  await page.locator(".month-summary").waitFor();
  await settings();
  await choose("pink");
  await mode("dark");
  await apply();
  await page.evaluate(async text => {
    const { prepareRestore } = await import("/js/services/restore.js");
    await (await prepareRestore(new File([text], "appearance.json"))).apply();
  }, backup);
  await page.reload();
  await page.locator(".month-summary").waitFor();
  await expectMode("dark", "dark");
  assert.equal(await page.locator("html").getAttribute("data-theme"), "lavender");
  const restored = await snapshot(page);
  for (const [key, value] of Object.entries(expected)) assert.deepEqual(restored[key], value, key);

  await page.evaluate(() => localStorage.setItem("hombeauty.displayMode", "invalid"));
  await page.reload();
  await page.locator(".month-summary").waitFor();
  await expectMode("light", "light");
  await settings();
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException("TEST", "QuotaExceededError"); };
  });
  await mode("dark");
  await expectMode("dark", "dark");
  await apply();
  await page.getByText(/Không thể lưu chế độ/).waitFor();
  assert.deepEqual(await snapshot(page), restored);
  assert.deepEqual(errors, []);
  console.log("Offline mode, drafts, safe area, blocked storage, 16 stores and backup restore OK");
}

server.listen(0, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
    await run(browser);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
