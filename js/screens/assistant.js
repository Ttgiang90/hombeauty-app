import { renderCare } from "./care.js";
import { technicalScreen } from "./technical.js";
import { cardMessage } from "../services/cards.js";
import { actionDock, icon } from "../icons.js";
import { createId } from "../utils.js";
import { appointmentText, careFields, careIds, careText, defaults, fields, cardFields, customerToken, limits } from "../assistant.js";
import { loadAssistant, saveAssistant, savedText } from "../services/assistant.js";
import { el, btn, field, input } from "./finance.js";
import { copyWithFallback, pickRecipient } from "./messages.js";
import { shortcutAction, shortcutField, saveShortcut } from "./shortcut.js";

const groups = {
  assistant: [["posts", "Bài viết"], ["personal", "Tin nhắn"], ["technical", "Kỹ thuật"]],
  setup: [["admins", "Admin"], ["business", "Nghiệp vụ"]]
};
const labels = { personal: "tin nhắn", business: "mẫu", posts: "bài viết", admins: "Admin" };
const symbols = ["💬", "💌", "📅", "🔔", "📍", "🕒", "🌸", "❤️", "✨", "🎁", "🌿", "💅",
  "✂️", "💇‍♀️", "🧴", "📝", "📣", "📸", "👤", "👑", "🦋", "🍀", "⭐", "💎"];
const pref = "hombeauty.assistant.tabs";
const tabs = { main: "assistant", assistant: "posts", setup: "admins" };
try {
  const saved = JSON.parse(localStorage.getItem(pref));
  // Map the visible legacy section first. Keep the other selection only
  // when it belongs to the other new group. Never write to the library.
  const legacy = { messages: ["personal", "business"], group: ["posts", "admins"] };
  if (Object.hasOwn(legacy, saved?.main)) {
    for (const key of [saved.main === "group" ? "messages" : "group", saved.main]) {
      const section = saved[key];
      if (!legacy[key].includes(section)) continue;
      tabs[["posts", "personal"].includes(section) ? "assistant" : "setup"] = section;
    }
  } else {
    for (const [key, options] of Object.entries(groups)) {
      if (options.some(([id]) => id === saved?.[key])) tabs[key] = saved[key];
    }
  }
} catch { /* Device preferences are optional. */ }

function tool(label, glyph, action, style = "") {
  const button = btn("", "btn-text assistant-tool " + style, action);
  button.setAttribute("aria-label", label);
  button.innerHTML = icon(glyph);
  return button;
}

function backButton(action) {
  const back = tool("Quay lại", "back", action);
  back.dataset.workspaceBack = "";
  return back;
}

function heading(title, action) {
  const bar = el("div", "assistant-title");
  bar.append(backButton(action), el("h2", "screen-title", title));
  bar.lastChild.dataset.workspaceTitle = "";
  return bar;
}

function tab(label, selected, action) {
  const button = btn(label, "btn-text", action);
  button.setAttribute("aria-pressed", selected);
  return button;
}

function identity(item, action, subtitle) {
  const node = action ? btn("", "assistant-open", action) : el("div", "assistant-open");
  const badge = el("span", "assistant-symbol", item.icon);
  badge.setAttribute("aria-hidden", "true");
  const name = el("span", "", item.name);
  if (subtitle) name.append(el("small", "text-secondary", subtitle));
  node.append(badge, name);
  return node;
}

function iconPicker(initial) {
  const area = el("div", "assistant-picker");
  const trigger = btn(initial, "btn-secondary", () => toggle(panel.hidden));
  trigger.setAttribute("aria-label", "Đổi biểu tượng");
  const panel = el("div", "assistant-symbols");
  const custom = input("text");
  custom.maxLength = limits.icon;
  custom.placeholder = "Emoji khác";
  custom.setAttribute("aria-label", "Emoji khác");
  custom.oninput = () => { trigger.textContent = custom.value || initial; };
  const toggle = open => {
    trigger.setAttribute("aria-expanded", open);
    panel.hidden = !open;
  };
  for (const symbol of symbols) {
    panel.append(btn(symbol, "btn-text", () => {
      custom.value = "";
      trigger.textContent = symbol;
      toggle(false);
    }));
  }
  panel.append(custom);
  area.append(trigger, panel);
  toggle(false);
  return { area, value: () => trigger.textContent, reset(symbol) {
    custom.value = "";
    trigger.textContent = symbol;
    toggle(false);
  } };
}

export function renderAssistant(main, options, toast, sync, navigate) {
  const root = el("section", "screen assistant");
  root.setAttribute("aria-label", "Trợ lý");
  main.replaceChildren(root);
  let library;
  let setup = !!options?.setup;
  let mainScroll = options?.mainScroll ?? 0;
  let key = setup ? tabs.setup : tabs.assistant;
  let postId = options?.postId;
  let listScroll = options?.listScroll ?? 0;
  let saving = false;
  let dirty = () => false;
  const guard = () => !saving && (!dirty() || confirm("Bỏ thay đổi chưa lưu?"));
  let subview;
  guard.context = () => ({ postId, listScroll, setup, mainScroll, subview: dirty() ? null : subview });
  guard.depth = postId || setup ? 1 : 0;

  function show(depth, scroll, ...nodes) {
    dirty = () => false;
    subview = null;
    guard.depth = depth;
    root.replaceChildren(...nodes);
    sync();
    window.scrollTo(0, scroll);
  }

  function select(id) {
    tabs[setup ? "setup" : "assistant"] = key = id;
    try { localStorage.setItem(pref, JSON.stringify(tabs)); } catch { /* Session only. */ }
    listScroll = 0;
    list();
  }

  function leaveSetup() {
    setup = false;
    key = tabs.assistant;
    listScroll = mainScroll;
    list();
  }

  function navigation() {
    const bar = el("div", "assistant-tabs");
    const secondary = el("div", "assistant-secondary");
    for (const [id, label] of setup ? groups.setup : groups.assistant) {
      secondary.append(tab(label, key === id, () => select(id)));
    }
    bar.append(secondary);
    if (!setup) bar.append(tool("Thiết lập Trợ lý", "sliders", () => {
      mainScroll = window.scrollY;
      setup = true;
      key = tabs.setup;
      listScroll = 0;
      list();
    }, "assistant-settings"));
    return bar;
  }

  function list() {
    if (key === "technical") return technical.open();
    postId = null;
    const items = library.value[key];
    const tools = el("div", "assistant-tools");
    const rows = el("div", "assistant-list");
    const care = btn("Chăm sóc hậu mãi","btn-secondary btn-block",()=>{
      listScroll=window.scrollY;
      const content=el("section","screen");
      show(setup ? 2 : 1,0,heading("Chăm sóc hậu mãi",list),content);
      renderCare(content,navigate,toast);
    });
    if (key==="business") tools.append(care);
    if (key !== "business") {
      const sort = tool("Sắp xếp", "sort", () => {
        listScroll = window.scrollY;
        reorder(items);
      });
      sort.disabled = items.length < 2;
      tools.append(el("strong", "text-secondary", items.length + " " + labels[key]), sort,
        tool("Thêm " + labels[key], "plus", () => {
          listScroll = window.scrollY;
          edit();
        }, "assistant-add"));
    }
    if (!items.length) rows.append(el("p", "assistant-empty text-secondary",
      "Chưa có " + labels[key] + ". Chạm + để thêm mới."));
    for (const item of items) {
      const row = el("div", "assistant-row");
      const open = identity(item, () => {
        listScroll = window.scrollY;
        if (key === "posts") {
          postId = item.id;
          detail();
        } else edit(item);
      }, key === "admins" ? item.code || "Không mã" : null);
      if (key === "personal") {
        row.append(open, tool("Sao chép " + item.name, "copy", () =>
          item.text.includes(customerToken) ? pickRecipient(item) : copyWithFallback(() => savedText(item.id), toast)));
      } else {
        open.insertAdjacentHTML("beforeend", icon("next"));
        row.append(open);
      }
      rows.append(row);
    }
    if (setup) {
      show(1, listScroll, heading("Thiết lập Trợ lý", leaveSetup), navigation(), tools, rows);
    } else {
      show(0, listScroll, navigation(), care, tools, rows);
    }
  }

  function detail(scroll = 0) {
    const post = library.value.posts.find(item => item.id === postId);
    if (!post) return list();
    const title = heading("Chi tiết bài viết", list);
    title.append(el("strong", "", post.name));
    title.append(tool("Sửa nội dung gốc", "edit", () => edit(post)));
    const rows = el("div", "assistant-list");
    for (const admin of library.value.admins) {
      const row = el("div", "assistant-row");
      row.append(identity(admin, null, admin.code || "Không mã"), tool("Sao chép cho " + admin.name, "copy",
        () => copyWithFallback(() => savedText(post.id, admin.id), toast)));
      const open = shortcutAction(admin, toast);
      if (open) row.append(tool("Mở Phím tắt của " + admin.name, "send", open));
      rows.append(row);
    }
    if (!rows.childElementCount) rows.append(el("p", "assistant-empty text-secondary",
      "Chưa có Admin. Vào Thiết lập → Admin và chạm + để thêm."));
    show(1, scroll, title, rows);
  }

  async function commit(items, done, link) {
    if (saving) return;
    saving = root.inert = true;
    try {
      library = await saveAssistant({ ...library.value, [key]: items }, library.revision);
    } catch (error) {
      toast(error.message || "Không thể lưu Trợ lý.", true);
      return;
    } finally {
      root.inert = saving = false;
    }
    const linked = !link || saveShortcut(link.id, link.name);
    done();
    if (linked) toast("Đã lưu");
    else toast(link.deleted ? "Đã xóa Admin. Không dọn được liên kết trên máy."
      : "Đã lưu Admin nhưng không lưu được Phím tắt. Đã tắt tạm thời, hãy mở Admin và lưu lại.", true);
  }

  function reorder(items) {
    const order = items.slice();
    const rows = el("div", "assistant-list");
    function move(index, step) {
      const next = index + step;
      [order[index], order[next]] = [order[next], order[index]];
      draw();
      rows.children[next].scrollIntoView({ block: "nearest" });
    }
    function draw() {
      rows.replaceChildren();
      order.forEach((item, index) => {
        const row = el("div", "assistant-row");
        const up = tool("Đưa lên " + item.name, "up", () => move(index, -1));
        const down = tool("Đưa xuống " + item.name, "down", () => move(index, 1));
        up.disabled = !index;
        down.disabled = index === order.length - 1;
        row.append(identity(item), up, down);
        rows.append(row);
      });
    }
    draw();
    const save = btn("Lưu thứ tự", "btn-primary", () => commit(order, list));
    show(setup ? 2 : 1, 0, heading("Sắp xếp " + labels[key], () => guard() && list()), rows, actionDock(save));
    subview = { sort: true };
    dirty = () => items.some((item, i) => item !== order[i]);
  }

  function edit(item) {
    const business = key === "business";
    const admin = key === "admins";
    const source = item || { id: createId(), name: "", icon: admin ? "👤" : key === "posts" ? "📝" : "💬" };
    const prop = admin ? "code" : "text";
    const scroll = window.scrollY;
    const done = () => postId ? detail(scroll) : list();
    const title = heading(business ? item.name : (item ? "Sửa " : "Thêm ") + labels[key],
      () => guard() && done());
    const form = el("form", "card assistant-editor");
    if (key === "personal") form.classList.add("personal-editor");
    const name = input("text", source.name);
    name.required = true;
    name.maxLength = limits.name;
    const picker = iconPicker(source.icon);
    const top = el("div", "assistant-name");
    top.append(picker.area, business ? el("span", "text-secondary", "Chạm để đổi biểu tượng")
      : field("Tên " + labels[key], name));
    const body = admin ? input("text") : el("textarea");
    body.value = source[prop] || "";
    body.required = !admin;
    body.maxLength = limits[prop];
    form.append(top, field(admin ? "Mã quảng cáo (tùy chọn)" : key === "posts" ? "Nội dung gốc" : "Nội dung", body));
    const shortcut = admin && shortcutField(item?.id, toast);
    if (shortcut) form.append(shortcut.group);
    const actions = el("div", "assistant-tools");
    function fieldChips(options, update) {
      const chips = el("div", "assistant-fields");
      for (const [label, token] of options) {
        const insert = btn(label, "btn-secondary", () => {
          body.setRangeText(token, body.selectionStart, body.selectionEnd, "end");
          body.focus();
          update?.();
        });
        insert.onmousedown = event => event.preventDefault();
        chips.append(insert);
      }
      return chips;
    }
    if (business) {
      const care = careIds.includes(item.id);
      const packageNotice = item.id === "card";
      const preview = el("p", "assistant-preview");
      preview.setAttribute("aria-live", "polite");
      function update() {
        try {
          preview.textContent = care ? careText(body.value,{name:"Quà chăm sóc",serviceNameSnapshot:"Hấp tóc",
            remainingSessions:1,expiryDate:"2030-03-30"},"An") : packageNotice ? cardMessage({
            id: "preview", ownerName: "An", serviceNameSnapshot: "Gội thư giãn",
            purchaseDate: "2030-03-01", status: "active", purchasedSessions: 10, bonusSessions: 1,
            openingUsedSessions: 0, usages: ["2030-03-02", "2030-03-08"].map(businessDate =>
              ({ cardId: "preview", businessDate, sessionsUsed: 1 }))
          }, body.value) : appointmentText(body.value, {
            businessDate: "2030-03-08", startTime: "09:30", plannedServices: [{ serviceNameSnapshot: "Gội đầu" }]
          }, "An");
        } catch (error) { preview.textContent = error.message; }
      }
      body.oninput = update;
      update();
      const chips = fieldChips(care ? careFields : packageNotice ? cardFields : fields, update);
      form.append(el("strong", "form-label", "Chèn trường"), chips,
        el("small", "text-secondary", care ? "Dùng thông tin quyền lợi khi nhắc khách." : packageNotice ? "Gói bị khóa luôn có thông báo khóa." : "Đặt dịch vụ trên dòng riêng. Lịch chưa có dịch vụ sẽ bỏ dòng này."),
        el("strong", "form-label", "Xem trước · Dữ liệu minh họa"), preview);
      actions.append(btn("Khôi phục mặc định", "btn-text", () => {
        if (!confirm("Đặt lại nội dung và biểu tượng? Chạm Lưu để áp dụng.")) return;
        const original = defaults().business.find(entry => entry.id === item.id);
        body.value = original.text;
        picker.reset(original.icon);
        update();
      }));
    } else {
      if (key === "personal") {
        form.append(fieldChips([fields[0]]));
        actions.append(btn("Sao chép", "btn-secondary", () => {
          if (!body.value.trim()) return toast("Chưa có nội dung để sao chép.", true);
          if (!body.value.includes(customerToken)) return copyWithFallback(() => body.value, toast);
          if (body.value !== item?.text) return toast("Hãy lưu mẫu trước khi chọn khách.", true);
          pickRecipient(item);
        }));
      }
      if (item) actions.append(btn("Xóa", "btn-text assistant-delete", () => {
        if (confirm("Xóa " + item.name + " và bỏ các thay đổi chưa lưu?")) {
          commit(library.value[key].filter(entry => entry.id !== item.id), list, admin && { id: item.id, deleted: true });
        }
      }));
    }
    const save = btn("Lưu", "btn-primary");
    save.type = "submit";
    form.append(actions, actionDock(save));
    form.onsubmit = event => {
      event.preventDefault();
      const next = { id: source.id, name: name.value.trim(), icon: picker.value(),
        [prop]: admin ? body.value.trim() : body.value };
      const items = library.value[key];
      commit(item ? items.map(entry => entry.id === item.id ? next : entry) : [...items, next], done,
        shortcut && shortcut.changed() && { id: next.id, name: shortcut.value() });
    };
    show(postId || setup ? 2 : 1, 0, title, form);
    subview = { id: item?.id };
    dirty = () => (shortcut && shortcut.changed()) || name.value !== source.name || picker.value() !== source.icon || body.value !== (source[prop] || "");
  }

  const technical = technicalScreen({ toast, navigation, heading, tool, show, guard, commit,
    data: () => library.value.technical, protect: check => { dirty = check; } });
  guard.dirty = () => saving || dirty();
  if (options?.subview) guard.depth++;
  if (guard.depth) root.append(heading("Trợ lý", () => {
    setup = false;
    key = tabs.assistant;
    postId = null;
    guard.depth = 0;
    root.replaceChildren();
    sync();
  }));
  guard.ready = loadAssistant().then(data => {
    if (!root.isConnected) return;
    library = data;
    // Re-read committed data and permissions. Only reopen a clean form.
    if (options?.subview && guard.depth) {
      const { sort, id } = options.subview;
      const items = library.value[key];
      if (sort) return reorder(items);
      const item = items.find(entry => entry.id === id);
      if (item || !id) return edit(item);
    }
    if (postId && key === "posts") detail();
    else list();
  }).catch(() => {
    root.append(el("p", "text-secondary", "Không thể đọc kho Trợ lý. Dữ liệu chưa thay đổi."));
  });
  return guard;
}
