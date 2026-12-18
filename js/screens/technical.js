import { emptyTechnical, noteTypes, noteStates, limits } from "../assistant.js";
import { createId, normalizeText, nextRevision } from "../utils.js";
import { copyWithFallback } from "./messages.js";
import { actionDock, icon } from "../icons.js";
import { btn, el, field, input } from "./form-fields.js";

function select(options, value) {
  const control = el("select");
  for (const [id, name] of options) control.add(new Option(name, id));
  if (value !== undefined) control.value = value;
  return control;
}

export function technicalScreen({ toast, navigation, heading, tool, show, guard, commit, data, protect }) {
  let current = "", query = "", filter = "", scroll = 0;
  const initial = emptyTechnical();
  const library = () => data() ?? initial;
  const save = (changes, done = open) => commit({ ...library(), ...changes }, done);

  function folderPath(id, exclude) {
    const parts = [];
    while (id) {
      if (id === exclude) return null;
      const folder = library().folders.find(item => item.id === id);
      parts.unshift(folder.name);
      id = folder.parent;
    }
    return parts;
  }

  function destination(value, exclude) {
    const choices = [["", exclude ? "Toàn kho" : "Chưa phân loại"]];
    for (const { id } of library().folders) {
      const label = folderPath(id, exclude)?.join(" › ");
      if (label) choices.push([id, label]);
    }
    return select(choices, value);
  }

  function enter(id) {
    current = id;
    query = "";
    scroll = 0;
    open();
  }

  function open() {
    const { folders, notes } = library();
    const folder = folders.find(item => item.id === current);
    const search = input("search", query);
    search.placeholder = folder ? "Tìm trong thư mục" : "Tìm trong toàn kho";
    const types = select([["", "Tất cả"], ...noteTypes.map(type => [type, type])], filter);
    types.className = "technical-filter";
    types.setAttribute("aria-label", "Lọc loại nội dung");
    types.onchange = () => { filter = types.value; scroll = 0; draw(); };
    search.setAttribute("aria-label", search.placeholder);
    const results = el("div", "technical");
    const add = btn("Thêm ghi chú", "btn-primary", () => editNote());
    const bar = el("div", "assistant-tools");
    bar.append(search, tool("Thêm thư mục", "plus", () => editFolder(), "assistant-add"));
    const top = folder ? heading(folder.name, () => enter(folder.parent)) : navigation();
    if (folder) top.append(tool("Quản lý thư mục", "edit", () => editFolder(folder)));

    function draw() {
      results.replaceChildren();
      const term = normalizeText(query);
      if (!term) {
        const grid = el("div", "technical-grid");
        for (const item of folders.filter(item => item.parent === current)) {
          const button = btn("", "technical-folder", () => enter(item.id));
          button.innerHTML = icon("folder");
          button.append(el("span", "", item.name));
          grid.append(button);
        }
        if (grid.childElementCount) results.append(grid);
      }
      const matches = notes.filter(note =>
        (!current || note.folder === current) &&
        (!filter || note.type === filter) &&
        (!term || [note.title, note.body, note.keywords].some(value => normalizeText(value).includes(term)))
      ).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      function section(label, entries) {
        if (!entries.length) return;
        results.append(el("strong", "text-secondary", label + " · " + entries.length));
        for (const note of entries) {
          const card = btn("", "technical-note", () => {
            scroll = window.scrollY;
            read(note);
          });
          card.append(el("strong", "", note.title), el("span", "", note.body.slice(0, 150)),
            el("small", "text-secondary", note.type + " · " + note.status));
          results.append(card);
        }
      }
      if (term) section(folder ? "Kết quả trong thư mục" : "Kết quả toàn kho", matches);
      else {
        section("Đã ghim", matches.filter(note => note.pinned));
        section("Gần đây", matches.filter(note => !note.pinned));
      }
      if (!matches.length) results.append(el("p", "assistant-empty text-secondary",
        term ? "Không tìm thấy ghi chú." : "Chưa có ghi chú ở đây."));
    }
    search.oninput = () => { query = search.value; scroll = 0; draw(); };
    draw();
    show(folderPath(current).length, scroll, top, bar, types, results, actionDock(add));
  }

  function editor(title, back, controls, submit, { extra, fromReader = false } = {}) {
    const form = el("form", "card assistant-editor");
    const saveButton = btn("Lưu", "btn-primary");
    saveButton.type = "submit";
    for (const [label, control] of controls) form.append(field(label, control));
    if (extra) form.append(extra);
    form.append(actionDock(saveButton));
    form.onsubmit = event => { event.preventDefault(); submit(); };
    const initialValues = controls.map(([, control]) => control.value);
    show(folderPath(current).length + (fromReader ? 2 : 1), 0, heading(title, () => guard() && back()), form);
    protect(() => controls.some(([, control], i) => control.value !== initialValues[i]));
  }

  function editFolder(item) {
    const { folders, notes } = library();
    const name = input("text", item?.name);
    name.required = true;
    name.maxLength = limits.name;
    const parent = destination(item?.parent ?? current, item?.id || "new");
    const siblings = folders.filter(other => other.parent === item?.parent && other !== item);
    const order = select([...siblings.map(other => [other.id, "Trước " + other.name]), ["", "Cuối danh sách"]],
      item ? siblings[folders.filter(f => f.parent === item.parent).indexOf(item)]?.id ?? "" : "");
    const actions = el("div");
    if (item) {
      parent.onchange = () => { order.disabled = parent.value !== item.parent; };
      const remove = btn("Xóa thư mục", "btn-text assistant-delete", () => {
        if (confirm("Xóa thư mục trống và bỏ thay đổi chưa lưu?")) {
          save({ folders: folders.filter(f => f !== item) }, () => enter(item.parent));
        }
      });
      remove.disabled = folders.some(f => f.parent === item.id) || notes.some(n => n.folder === item.id);
      actions.append(remove);
      if (remove.disabled) actions.append(el("small", "text-secondary", "Chỉ xóa được thư mục trống."));
    }
    const controls = [["Tên thư mục", name], ["Thư mục cha", parent]];
    if (item) controls.push(["Vị trí", order]);
    editor(item ? "Quản lý thư mục" : "Thêm thư mục", open, controls, () => {
      const next = folders.filter(f => f !== item);
      const index = order.disabled ? -1 : next.findIndex(f => f.id === order.value);
      const folder = { id: item?.id ?? createId(), name: name.value.trim(), parent: parent.value };
      next.splice(index < 0 ? next.length : index, 0, folder);
      save({ folders: next }, () => enter(folder.parent));
    }, { extra: actions });
  }

  function update(note) {
    const notes = library().notes.filter(n => n.id !== note.id);
    save({ notes: [...notes, note] }, () => read(note));
  }

  function read(note) {
    const card = el("article", "card technical");
    card.append(el("h2", "screen-title", note.title),
      el("small", "text-secondary", note.type + " · " + note.status),
      el("span", "", note.folder ? folderPath(note.folder).join(" › ") : "Chưa phân loại"),
      el("div", "technical-body", note.body));
    if (note.keywords) card.append(el("span", "", "Từ khóa · " + note.keywords));
    if (note.source) card.append(el("span", "", "Nguồn · " + note.source));
    for (const [label, date] of [["Tạo", note.createdAt], ["Cập nhật", note.updatedAt]]) {
      card.append(el("small", "text-secondary", label + " · " + new Date(date).toLocaleString("vi-VN")));
    }
    const actions = el("div", "assistant-tools");
    actions.append(btn(note.pinned ? "Bỏ ghim" : "Ghim", "btn-text", () =>
      update({ ...note, pinned: !note.pinned, updatedAt: nextRevision(note) })),
    btn("Xóa", "btn-text assistant-delete", () => {
      if (confirm("Xóa ghi chú “" + note.title + "”?")) save({ notes: library().notes.filter(n => n.id !== note.id) });
    }));
    card.append(btn("Sao chép nội dung", "btn-secondary", () => copyWithFallback(() => note.body, toast)),
      btn("Nhân bản ghi chú", "btn-secondary", () => editNote(note, true)), actions);
    show(folderPath(current).length + 1, 0, heading("Ghi chú", open), card,
      actionDock(btn("Chỉnh sửa", "btn-primary", () => editNote(note))));
  }

  function editNote(note, copy = false) {
    const title = input("text", note?.title);
    const body = el("textarea");
    body.value = note?.body ?? "";
    title.required = body.required = true;
    title.maxLength = limits.name;
    body.maxLength = limits.text;
    const type = select(noteTypes.map(t => [t, t]), note?.type);
    const status = select(noteStates.map(s => [s, s]), note?.status);
    const folder = destination(note?.folder ?? current);
    const keywords = input("text", note?.keywords);
    const source = input("text", note?.source);
    keywords.maxLength = source.maxLength = limits.code;
    editor(copy ? "Nhân bản ghi chú" : note ? "Sửa ghi chú" : "Thêm ghi chú",
      note ? () => read(note) : open, [
        ["Tiêu đề", title], ["Nội dung", body], ["Loại nội dung", type], ["Thư mục", folder],
        ["Trạng thái", status], ["Từ khóa", keywords], ["Nguồn tham khảo", source]
      ], () => {
        const original = copy ? null : note;
        const updatedAt = nextRevision(original);
        update({ id: original?.id ?? createId(), title: title.value.trim(), body: body.value,
          type: type.value, folder: folder.value, status: status.value, keywords: keywords.value,
          source: source.value, pinned: original?.pinned ?? false, createdAt: original?.createdAt ?? updatedAt, updatedAt });
      }, { fromReader: !!note });
  }
  return { open };
}
