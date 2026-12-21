import { profileMessages } from "./messages.js";
import { copyText } from "./copy.js";
import { el, btn as button, field, input, checkField } from "./form-fields.js";
import { customerSearch } from "./finance.js";
import { customerFields, appendReminder } from "./customer-editor.js";
import { compactMoney } from "../money.js";
import { noteView } from "./finance.js";
import { actionDock, icon, lightAction, withFaceMark, ranks, rankLabel } from "../icons.js";
/**
 * HÔM BEAUTY APP
 * Customer Screens - V0.3.4
 */

import { openRankSettings } from "./rank-settings.js";
import {
  CUSTOMER_CHANNELS,
  listCustomers,
  filterCustomers,
  getCustomer,
  saveCustomer
} from "../services/customers.js";

import { cards } from "../services/cards.js";
import { renderCardList, serviceName } from "./cards.js";
import { getCustomerHistory } from "../services/customer-history.js";

import {
  today, formatMoney,
  formatNumber
} from "../utils.js";

/* DOM HELPERS */

function option(value, text) {
  const n = el("option", "", text);
  n.value = value;
  return n;
}

function heading(title, action, label) {
  const n = el("div", "screen-heading");

  n.append(
    el("h2", "screen-title", title)
  );

  if (action) {
    n.append(
      button(
        label || "‹ Quay lại",
        "btn-text",
        action
      )
    );
  }

  n.firstChild.dataset.workspaceTitle = "";
  n.lastElementChild.dataset.workspaceBack = "";
  return n;
}

function channelLabel(type) {
  return CUSTOMER_CHANNELS.find(
    row => row.type === type
  )?.label || type;
}

function dateLabel(date) {
  return date
    ? date.split("-").reverse().join("/")
    : "Chưa ghi nhận";
}

function profileStats(stats) {
  const grid = el("div", "customer-stats");

  for (const [label, value, prominent] of [
    ["Tổng chi tiêu trên app", formatMoney(stats.totalSpent), true],
    ["Tổng lượt đến", formatNumber(stats.visitCount), true],
    ["Lần đầu", dateLabel(stats.firstVisitDate)],
    ["Gần nhất", dateLabel(stats.lastVisitDate)]
  ]) {
    const cell = el("div", "customer-stat");
    cell.append(
      el("div", "customer-stat-label", label),
      el("div", prominent ? "customer-stat-value" : "", value)
    );
    grid.append(cell);
  }

  return grid;
}

function profileHistory(history, open) {
  const section = el("section", "card profile-history");
  section.append(el("h3", "card-title", "Lịch sử giao dịch"));

  if (!history.length) {
    section.append(el("p", "text-secondary", "Chưa có giao dịch"));
  }

  for (const { transaction, items, netAmount } of history) {
    const entry = el("article", "profile-entry");
    const link = el("button", "profile-link");
    link.type = "button";
    link.onclick = () => open(transaction);
    entry.append(link);
    const header = el("span", "profile-entry-header");
    header.append(
      el("strong", "", dateLabel(transaction.businessDate)),
      el("strong", "text-primary", "Thực thu " + formatMoney(netAmount))
    );
    link.append(header);

    let label;
    if (transaction.type === "refund") label = "Hoàn tiền";
    else if (transaction.type === "card_sale") label = "Bán gói";
    else if (items.some(item => item.cardUsageId)) label = "Sử dụng gói";
    else if (netAmount === 0n) label = "Miễn phí";

    link.append(el("span", "text-primary", label || "Phục vụ"));
    if (transaction.giftName) link.append(el("span","","Dùng quà · "+transaction.giftName));
    if (transaction.issuedGiftName) link.append(el("span","","Tặng · "+transaction.issuedGiftName));

    for (const item of items) {
      const name = [item.serviceNameSnapshot, item.variantNameSnapshot]
        .filter(Boolean).join(" · ");
      if (item.isUpgradeSurcharge) {
        link.append(el("span", "", "Phụ thu nâng cấp"));
        continue;
      }
      const quantity = item.cardUsageId ? " · " + formatNumber(item.quantity) + " lượt" :
        item.quantity > 1 ? " × " + formatNumber(item.quantity) : "";
      link.append(el("span", "", name + quantity + (item.giftSession ? " · " + formatMoney(0) : "")));
    }

    if (transaction.note) entry.append(noteView(transaction.note,
      transaction.type === "refund" ? "Ghi chú hoàn tiền" : "Ghi chú giao dịch"));

    section.append(entry);
  }

  return section;
}

/* CUSTOMER WORKSPACE */

let listState;

export function renderCustomerScreen(
  main,
  toast,
  onIncome,
  initialCustomerId,
  navigate,
  cardsTab, resumeList, editing
) {
  const root = el("section", "screen");

  main.replaceChildren(root);

  if ((!initialCustomerId && !resumeList) || !listState) listState = {
    scroll: 0, expanded: false,
    filters: { keyword: "", rank: "", withCards: false, channel: "", sortBy: "recent" }
  };
  const { filters } = listState;

  let dirty = false;
  let busy = false;
  let revision = 0;

  function alive() {
    return root.isConnected;
  }

  function canLeave() {
    if (busy) {
      toast("Đang lưu hồ sơ", true);
      return false;
    }

    return !dirty || window.confirm(
      "Bỏ nội dung hồ sơ chưa lưu?"
    );
  }

  function changeView() {
    revision++;
    root.replaceChildren();
    root.classList.remove("profile-view");

    dirty = false;

    window.scrollTo(0, 0);
  }

  /* CUSTOMER LIST */

  function showList() {
    canLeave.context = () => {
      listState.scroll = window.scrollY;
      return { resumeList: true };
    };
    changeView();

    const add = button("Thêm khách hàng", "btn-primary", () => {
      listState.scroll = window.scrollY;
      showEditor(null);
    });


    const search = input(
      "search",
      filters.keyword
    );

    search.placeholder =
      "Tìm khách…";

    search.maxLength = 200;

    const filterCard = el("div", "card");

    const rank = el("select");
    rank.append(option("", "Tất cả"));
    for (const [key, label] of Object.entries(ranks)) rank.append(option(key, label));
    function syncRankOptions(tiers) {
      for (const item of rank.options) {
        const tier = tiers[item.value];
        if (!tier) continue;
        item.textContent = rankLabel(tier) + (item.value === "regular" ? " trở lên" : "");
        item.dataset.color = tier.color;
      }
      rank.dataset.color = tiers[rank.value]?.color ?? "";
    }
    rank.value = filters.rank;
    const withCards = checkField("Còn gói", filters.withCards);
    const channel = el("select");

    channel.append(
      option("", "Tất cả kênh")
    );

    for (
      const item of CUSTOMER_CHANNELS
    ) {
      channel.append(
        option(item.type, item.label)
      );
    }

    channel.value = filters.channel;

    const sort = el("select");

    sort.append(
      option("recent", "Lần đến gần nhất"),
      option("spent", "Chi tiêu nhiều nhất"),
      option("visits", "Số lượt đến nhiều nhất"),
      option("name", "Theo tên A–Z")
    );

    sort.value = filters.sortBy;

    filterCard.append(

      field("Phân hạng", rank),
      withCards.wrap,
      field("Kênh liên hệ", channel),
      field("Sắp xếp", sort)
    );

    const count = el(
      "p",
      "text-secondary",
      "Đang tải..."
    );

    const list = el("div", "list");

    count.setAttribute("role", "status");
    const tools = el("div", "customer-search");
    search.setAttribute("aria-label", "Tìm khách hàng theo tên, gợi nhớ, SĐT, tài khoản");
    const toggle = button("Bộ lọc", "btn-secondary", () => {
      listState.expanded = !listState.expanded;
      syncFilters();
    });
    const clear = button("Xóa lọc", "btn-text", () => {
      channel.value = rank.value = "";
      sort.value = "recent";
      withCards.control.checked = false;
      refresh();
    });
    function syncFilters() {
      const applied = [filters.rank, filters.channel, filters.withCards, filters.sortBy !== "recent"].filter(Boolean).length;
      toggle.innerHTML = icon("sliders");
      toggle.setAttribute("aria-label", applied ? "Bộ lọc · " + applied : "Bộ lọc");
      toggle.classList.toggle("active", !!applied);
      toggle.setAttribute("aria-expanded", listState.expanded);
      filterCard.hidden = !listState.expanded;
      clear.hidden = !applied;
    }
    filterCard.append(clear);
    const info = button("", "btn-text", () => openRankSettings(root, () => {
      directory = null;
      refresh();
      toast("Đã lưu phân hạng khách hàng");
    }));
    info.innerHTML = icon("info");
    info.setAttribute("aria-label", "Phân hạng khách hàng");
    info.setAttribute("aria-haspopup", "dialog");
    tools.append(customerSearch(search, add), count, toggle, info);
    root.append(tools, filterCard, list);
    let restoreScroll = listState.scroll;

    let directory;
    let requestNumber = 0;

    const viewRevision = revision;
    const reference = today();
    const balances = cards.listCards(reference).then(rows => {
      const byOwner = new Map();
      for (const card of rows) {
        if (card.effectiveStatus !== "active" || card.purchaseDate > reference) continue;
        if (!byOwner.has(card.customerId)) byOwner.set(card.customerId, []);
        byOwner.get(card.customerId).push(serviceName(card) + " · còn " + card.remainingSessions + " lượt");
      }
      return byOwner;
    }).catch(() => null);

    async function refresh() {
      const request = ++requestNumber;

      filters.keyword = search.value;
      filters.rank = rank.value;

      filters.channel = channel.value;
      filters.sortBy = sort.value;

      try {
        filters.withCards = withCards.control.checked;
        syncFilters();
        directory ??= listCustomers({ latestVisit: true, withRanks: true }).catch(error => {
          directory = null;
          throw error;
        });
        const [{ records: rows, tiers }, active] = await Promise.all([directory, balances]);
        if (request !== requestNumber) return;
        syncRankOptions(tiers);
        const customers = filterCustomers(rows, filters);
        const records = active && filters.withCards
          ? customers.filter(customer => active.has(customer.id))
          : customers;
        add.classList.toggle("btn-primary", !records.length);
        add.classList.toggle("btn-secondary", !!records.length);

        if (
          !alive() ||
          viewRevision !== revision ||
          request !== requestNumber
        ) return;

        count.textContent =
          formatNumber(records.length) +
          " KH" + (active ? "" : " · Không đọc được số lượt gói");
        count.setAttribute("aria-label", records.length + " kết quả trên " + rows.length + " khách hàng");
        withCards.control.disabled = !active;

        list.replaceChildren();

        if (!records.length) {
          list.append(
            el(
              "div",
              "card text-center text-secondary",
              "Không có khách hàng phù hợp"
            )
          );

          return;
        }

        for (const customer of records) {
          const row = el(
            "button",
            "list-item"
          );

          row.type = "button";

          const info = el(
            "div",
            "list-item-content"
          );

          info.append(withFaceMark(el("div", "list-item-title", customer.name), customer));

          appendReminder(info, customer);
          if (customer.phone) info.append(el("div", "list-item-description", customer.phone));
          row.append(info);
          const visit = customer.latestVisit;
          if (filters.sortBy === "spent" || filters.sortBy === "visits") {
            const metric = filters.sortBy === "spent" ? formatMoney(customer.totalSpent) :
              formatNumber(customer.visitCount) + " lượt";
            row.append(el("strong", "customer-metric", metric));
          } else if (visit) {
            const last = el("div", "last-visit");
            const date = dateLabel(customer.lastVisitDate);
            const sameYear = customer.lastVisitDate.slice(0, 4) === reference.slice(0, 4);
            const summary = el("span", "", visit.services.join(" · "));
            const when = el("time", "", sameYear ? date.slice(0, 5) : date);
            when.dateTime = customer.lastVisitDate;
            const amount = el("span", "", compactMoney(visit.receivedAmount));
            amount.title = formatMoney(visit.receivedAmount);
            last.append(summary, when, amount);
            info.append(last);
          }

          for (const balance of active?.get(customer.id) || []) {
            info.append(el("div", "list-item-description", balance));
          }

          row.append(el("span", "list-item-arrow", "›"));

          row.addEventListener(
            "click",
            () => {
              listState.scroll = window.scrollY;
              showProfile(customer.id, false);
            }
          );

          list.append(row);
        }
        if (restoreScroll) {
          window.scrollTo(0, restoreScroll);
          restoreScroll = 0;
        }

      } catch (error) {
        if (
          !alive() ||
          viewRevision !== revision ||
          request !== requestNumber
        ) return;

        count.textContent =
          "Không thể tải khách hàng";

        list.replaceChildren(
          button(
            "Thử lại",
            "btn-outline btn-block",
            refresh
          )
        );

        toast(error.message, true);
      }
    }

    search.addEventListener(
      "input", refresh
    );

    withCards.control.addEventListener("change", refresh);
    rank.addEventListener(
      "change", refresh
    );

    channel.addEventListener(
      "change", refresh
    );

    sort.addEventListener(
      "change", refresh
    );

    refresh();
  }

  /* CUSTOMER PROFILE */

  async function showProfile(id, showCards = listState.id === id && listState.cards) {
    changeView();
    canLeave.context = () => ({ customerId: id, cardsTab: listState.cards });
    root.classList.add("profile-view");

    const current = revision;

    root.append(
      heading(
        "Hồ sơ khách hàng",
        showList
      )
    );

    const content = el(
      "div",
      "text-secondary",
      "Đang tải hồ sơ..."
    );

    root.append(content);

    try {
      const result = await getCustomerHistory(id);

      if (
        !alive() ||
        current !== revision
      ) return;

      if (!result) {
        throw new Error(
          "Không tìm thấy khách hàng"
        );
      }

      const { stats, history } = result;
      const customer = { ...result.customer, rank: result.rank, rankStyle: result.rankStyle };
      content.remove();

      const profile = el("div", "card profile-identity");
      const identity = el("div", "profile-entry-header");
      identity.append(withFaceMark(el("h2", "card-title", customer.name), customer));
      profile.append(identity);
      appendReminder(profile, customer);
      const actions = el("div", "record-actions");
      actions.append(lightAction("Sửa hồ sơ", "edit", () => showEditor(id)));
      const manual = el("input", "manual-copy");
      manual.readOnly = true;
      manual.hidden = true;
      manual.setAttribute("aria-label", "Sao chép thủ công");
      function copyButton(label, value, compact = false) {
        const control = lightAction(compact ? "" : label, "copy", () => {
          manual.hidden = true;
          control.parentElement.after(manual);
          copyText(() => value, toast, text => {
            manual.value = text;
            manual.hidden = false;
            manual.focus();
            manual.select();
            manual.setSelectionRange(0, text.length);
            toast("Không thể sao chép tự động. Hãy chọn Sao chép thủ công.", true);
          });
        });
        control.setAttribute("aria-label", label);
        control.classList.add("contact-copy");
        return control;
      }
      if (customer.phone) {
        profile.append(el("strong", "text-secondary", customer.phone));
        actions.append(copyButton("Sao chép SĐT", customer.phone));
      }
      actions.append(lightAction("Tin nhắn", "message", () => profileMessages(id)));
      profile.append(actions);
      const income = button("Ghi thu", "btn-primary", () => onIncome(id));
      const book = button("Đặt lịch", "btn-secondary", () => navigate("book", { customerId: id }));
      income.insertAdjacentHTML("afterbegin", icon("income"));
      book.insertAdjacentHTML("afterbegin", icon("book"));
      root.append(profile, profileStats(stats), actionDock(income, book));

      /* CONTACT CHANNELS */

      const contact = el("div", "card");

      contact.append(
        el(
          "h3",
          "card-title",
          "Kênh chăm sóc"
        )
      );

      for (const { type, accountName } of customer.channels || []) {
        const label = channelLabel(type);
        const separate = accountName && accountName !== customer.name;
        const line = el("div", "contact-line");
        line.append(el("span", "", label + (separate ? " · " + accountName : "")));
        if (type === "zalo" || type === "facebook") {
          line.append(copyButton("Sao chép tên " + label, accountName || customer.name, true));
        }
        contact.append(line);
      }

      /* GENERAL NOTE */

      const noteCard = el("div", "card");

      if (customer.note) noteCard.append(noteView(customer.note, "Ghi chú chung"));

      const tabs = el("div", "profile-actions");
      const panel = el("div", "screen");
      const historyTab = button("Lịch sử", "", () => selectTab(false));
      const cardTab = button("Gói", "", () => selectTab(true));
      tabs.append(historyTab, cardTab);
      const care = el("div", "card profile-care");
      if (customer.note) care.append(noteCard);
      if (customer.channels?.length) care.append(contact);
      if (care.childElementCount) root.append(care);
      root.append(tabs, panel);
      function selectTab(selected) {
        listState.id = id;
        listState.cards = selected;
        for (const tab of [historyTab, cardTab]) {
          const active = (tab === cardTab) === selected;
          tab.className = "btn " + (active ? "btn-primary" : "btn-secondary");
          tab.setAttribute("aria-pressed", String(active));
        }
        panel.replaceChildren();
        if (selected) {
          const list = el("div", "screen");
          panel.append(list);
          renderCardList(list, navigate, customer);
        } else {
          panel.append(profileHistory(history, transaction => {
            const origin = { route: "customers", customerId: id, scroll: window.scrollY };
            if (transaction.type === "card_sale") navigate("card-detail", { saleId: transaction.id, origin });
            else navigate("edit-finance", { route: "edit-finance", kind: "income", id: transaction.id, origin });
          }));
        }
      }
      selectTab(showCards);

    } catch (error) {
      if (
        !alive() ||
        current !== revision
      ) return;

      content.textContent =
        error.message ||
        "Không thể tải hồ sơ";
    }
  }

  /* CUSTOMER EDITOR */

  async function showEditor(id) {
    changeView();
    canLeave.context = () => ({ customerId: id, cardsTab: listState.cards, resumeList: true, editing: !dirty });

    const current = revision;

    function back() {
      if (!canLeave()) return;

      if (id) {
        showProfile(id);
      } else {
        showList();
      }
    }

    root.append(
      heading(
        id
          ? "Sửa hồ sơ"
          : "Thêm khách hàng",
        back
      )
    );

    const loading = el(
      "p",
      "text-secondary",
      "Đang tải..."
    );

    root.append(loading);

    try {
      const record = id
        ? await getCustomer(id)
        : null;

      if (
        !alive() ||
        current !== revision
      ) return;

      if (id && !record) {
        throw new Error(
          "Không tìm thấy khách hàng"
        );
      }

      loading.remove();

      const operationId = crypto.randomUUID();
      const form = el("form", "card");

      const fields = customerFields(form, record, id ? "" : filters.keyword);

      const save = el(
        "button",
        "btn btn-primary btn-block",
        "Lưu hồ sơ"
      );

      save.type = "submit";

      form.append(actionDock(save));

      form.addEventListener(
        "input",
        () => { dirty = true; }
      );

      form.addEventListener(
        "change",
        () => { dirty = true; }
      );

      form.addEventListener(
        "submit",
        async event => {
          event.preventDefault();

          if (busy) return;

          const data = fields.read(operationId);

          busy = true;

          const controls = Array.from(
            root.querySelectorAll(
              "button,input,textarea,select"
            )
          );

          const previousStates =
            controls.map(n => n.disabled);

          controls.forEach(
            n => { n.disabled = true; }
          );

          let saved = null;

          try {
            saved = await saveCustomer(data);

            dirty = false;

            toast("Đã lưu hồ sơ khách hàng");

          } catch (error) {
            toast(
              error.message ||
              "Không thể lưu hồ sơ",
              true
            );

          } finally {
            busy = false;

            controls.forEach((n, i) => {
              n.disabled =
                previousStates[i];
            });
          }

          if (
            saved &&
            alive() &&
            current === revision
          ) {
            showProfile(saved.id);
          }
        }
      );

      root.append(form);

    } catch (error) {
      if (
        !alive() ||
        current !== revision
      ) return;

      loading.textContent =
        error.message ||
        "Không thể mở hồ sơ";
    }
  }

  if (editing) showEditor(initialCustomerId);
  else if (initialCustomerId) showProfile(initialCustomerId, cardsTab);
  else showList();

  return canLeave;
}

/* END CUSTOMER SCREENS */
