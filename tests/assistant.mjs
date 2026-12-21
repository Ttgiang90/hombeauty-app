import test from "node:test";
import assert from "node:assert/strict";
import { emptyTechnical, assistantView, cardText, defaults, validateAssistant, appointmentText, postText } from "../js/assistant.js";
import { validateRecords } from "../js/services/backup-validation.js";
import { backupStores, capacityOf, checkCapacity } from "../js/services/backup-capacity.js";
import { businessDigest, checksum } from "../js/services/backup.js";

function fixture() {
  const data = Object.fromEntries(backupStores.map(key => [key, []]));
  const value = defaults();
  value.personal.push({ id: crypto.randomUUID(), name: "Tin", text: "💌\n   Việt", icon: "👩🏾‍💻" });
  value.admins.push({ id: crypto.randomUUID(), name: "Admin", code: "", icon: "🦋" });
  data.settings.push({ key: "assistant", value, revision: crypto.randomUUID(), updatedAt: new Date().toISOString() });
  return data;
}

test("Assistant v2: ordered collections, exact template slots, validated during import", () => {
  validateRecords(fixture());
  for (const mutate of [
    row => row.revision = 0, row => row.updatedAt = null, row => row.extra = true,
    ({value:v}) => v.version++, ({value:v}) => delete v.admins, ({value:v}) => v.posts = {},
    ({value:v}) => v.personal.push(v.personal[0]), ({value:v}) => v.personal[0].id = "not-a-uuid",
    ({value:v}) => v.business[2].text = "{giờ}", ({value:v}) => v.business[2].text = "{{tên gói}}",
    ({value:v}) => v.business.reverse(), ({value:v}) => v.business.pop(),
    ({value:v}) => v.business[0].name = "TEST", ({value:v}) => v.business[1].text = "{khác}",
    ({value:v}) => v.personal[0].icon = "<img>", ({value:v}) => v.admins[0].icon = "🌸🌸",
    ({value:v}) => v.personal[0].name = "x".repeat(121), ({value:v}) => v.admins[0].code = 22,
    ({value:v}) => v.personal[0].text = " ", ({value:v}) => v.personal[0].text = "x".repeat(100001),
    ({value:v}) => v.personal[0].order = -1, ({value:v}) => v.admins[0].code = "a\nb"
  ]) {
    const data = fixture();
    mutate(data.settings[0]);
    assert.throws(() => validateRecords(data), /settings/);
  }
});

test("Assistant: exact post composition and independent appointment messages", () => {
  const post = { text: "  🫶🏼 Chào\n\n <b>á</b> \n" };
  assert.equal(postText(post, { code: "" }), post.text);
  assert.equal(postText(post, { code: "#M" }), "#M\n" + post.text);
  const [confirm, remind] = defaults().business;
  const row = { startTime: "12:30", businessDate: "2030-03-08", plannedServices: [] };
  for (const template of [confirm, remind]) {
    const text = appointmentText(template.text, row);
    assert.doesNotMatch(text, /✂|[{}]|undefined|null/);
    assert.match(text, /12:30/);
    assert.match(text, /08\/03\/2030/);
  }
  assert.equal(appointmentText(remind.text, row),
    "Hôm nhắc bạn có lịch hẹn lúc 12:30 ngày 08/03/2030 nhé ❤️\n\nHẹn gặp bạn tại Hôm!");
  assert.equal(appointmentText("Dịch vụ: {dịch vụ}\n{tên khách}", row, "A {giờ} $&"), "A {giờ} $&");
  for (const text of ["{tên khách}", "{dịch vụ}", "{bad}", "{{giờ}}", "{ngày", "x}"]) {
    assert.throws(() => appointmentText(text, row));
  }
  row.plannedServices.push({ serviceNameSnapshot: "Gội" }, { serviceNameSnapshot: "Cắt", variantNameSnapshot: "Dài" });
  assert.equal(appointmentText("{dịch vụ}", row), "Gội, Cắt · Dài");
});

test("Assistant: legacy receipt input unchanged, library edits and order covered, C6 includes text", async () => {
  const data = fixture();
  const { settings, ...business } = data;
  const old = await checksum({ data: business });
  assert.equal(await businessDigest({ ...business, settings: [{ key: "theme", value: "olive" }] }), old);
  const before = await businessDigest(data);
  assert.notEqual(before, old);
  const [row] = settings;
  row.revision = crypto.randomUUID();
  settings.push({ key: "lastBackupAt", digest: before });
  assert.equal(await businessDigest(data), before);
  const list = row.value.personal;
  list.push({ ...list[0], id: crypto.randomUUID() });
  const after = await businessDigest(data);
  assert.notEqual(after, before);
  list.reverse();
  assert.notEqual(await businessDigest(data), after);
  const text = "ế".repeat(100000);
  for (let i = 0; i < 180; i++) list.push({ ...list[0], id: crypto.randomUUID(), text });
  assert.match(checkCapacity(capacityOf(data)), /Sắp đầy/);
  for (let i = 0; i < 50; i++) list.push({ ...list[0], id: crypto.randomUUID(), text });
  validateAssistant(row);
  assert.throws(() => checkCapacity(capacityOf(data)), /64 MiB/);
});

test("Reading v1 preserves the receipt and both templates. New messages affect the digest", async () => {
  const data = fixture();
  const [legacy] = data.settings;
  legacy.value.version = 1;
  legacy.value.business.length = 2;
  legacy.value.business[0].text = "Chào {tên khách}";
  legacy.value.business[1].text = "Nhớ lúc {giờ}";
  validateRecords(data);
  const digest = await businessDigest(data);
  const expanded = assistantView(legacy);
  assert.equal(await businessDigest(data), digest);
  assert.deepEqual(expanded.value.business.slice(0, 2), legacy.value.business);
  assert.deepEqual(expanded.value.business[2], defaults().business[2]);
  data.settings[0] = expanded;
  const migrated = await businessDigest(data);
  expanded.value.business[2].text = "🍃 {tên gói} {ngày mua} {lượt tặng}";
  validateRecords(data);
  assert.notEqual(await businessDigest(data), migrated);
  assert.equal(cardText(expanded.value.business[2].text, { "tên gói": "{tên khách}", "lượt tặng": 0 }, true),
    "🍃 {tên khách} Chưa rõ 0\nTrạng thái: Đã khóa");
});

test("Personal messages only substitute exact name tokens in one pass", async () => {
  const { personalText } = await import("../js/assistant.js");
  const name = "Mây $& {tên khách} {giờ}";
  const plain = "  {Tên khách} {tên khách } {giờ} <b>✨</b>\n";
  assert.equal(personalText(plain), plain);
  assert.throws(() => personalText("{tên khách}"));
  assert.equal(personalText(plain + "{tên khách}\n{tên khách}", name), plain + name + "\n" + name);
  const data = fixture();
  const before = await businessDigest(data);
  data.settings[0].value.personal[0].text = plain + "{tên khách}";
  validateRecords(data);
  assert.notEqual(await businessDigest(data), before);
});

test("Shortcuts URL has only an encoded name", async () => {
  const { shortcutURL } = await import("../js/screens/shortcut.js");
  for (const name of ["Hôm đăng nhóm ✨ #1 &input=abc?", "  Hôm  "]) {
    const url = new URL(shortcutURL(name));
    assert.equal(url.protocol, "shortcuts:");
    assert.equal(url.host, "run-shortcut");
    assert.deepEqual([...url.searchParams], [["name", name]]);
    assert.equal(url.href, "shortcuts://run-shortcut?name=" + encodeURIComponent(name));
  }
  for (const name of [null, "https://example.com/?q=foo", "   ", "test\n", "\ud800"]) assert.throws(() => shortcutURL(name));
});

test("Technical backups affect backup status and reject broken references", async () => {
  const data = fixture();
  const prior = await businessDigest(data);
  const library = data.settings[0].value.technical = emptyTechnical();
  const date = new Date().toISOString();
  library.notes.push({ id: crypto.randomUUID(), title: "Đỏ", body: "Màu", type: "Công thức",
    status: "Tham khảo", folder: library.folders[0].id, keywords: "", source: "",
    createdAt: date, updatedAt: date, pinned: false });
  validateRecords(data);
  assert.notEqual(await businessDigest(data), prior);
  for (const mutate of [
    ({ folders }) => { folders[0].parent = folders[1].id; folders[1].parent = folders[0].id; },
    ({ folders }) => folders.push(folders[0]),
    ({ notes }) => notes.push(notes[0]),
    ({ notes }) => notes[0].folder = "missing",
    ({ notes }) => notes[0].status = "invalid"
  ]) {
    const bad = structuredClone(data);
    mutate(bad.settings[0].value.technical);
    assert.throws(() => validateRecords(bad));
  }
});

test("V0.9.16 custom text survives adding aftercare without rewriting the source", () => {
  const row = fixture().settings[0];
  row.value.version = 2;
  row.value.business.length = 3;
  row.value.business[0].text = "Hẹn {tên khách}";
  const before = structuredClone(row);
  const upgraded = assistantView(row);
  assert.deepEqual(row, before);
  assert.deepEqual(upgraded.value.business.slice(0,3), before.value.business);
  assert.deepEqual(upgraded.value.business.slice(3).map(t => t.id), ["aftercare","gift","expiry"]);
});
