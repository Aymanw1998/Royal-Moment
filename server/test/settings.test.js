// /api/settings: each hall's business settings. The real server on a real
// test database (helpers/app).
const assert = require("node:assert/strict");
const test = require("node:test");
const { useApp } = require("./helpers/app");
const { DEFAULT_SETTINGS, normalizeSettings } = require("../services/businessSettings");

const app = useApp(test);
const hub = require("../services/liveHub");

// A hall manager; changes: what the live channel was told.
async function startApp() {
  const hall = await app.hall();
  const dana = await app.user({ hallId: hall._id, role: "manager" });
  const changes = [];
  app.swap(hub, "notifyChange", (entity, id, hallId) => changes.push([entity, id, hallId]));
  const call = async (method, body) => app.call(method, "/api/settings", { as: dana, body });
  const stored = async () => require("../Entities/Settings/settings.model").SettingsModelDef.forHall(hall._id).get();
  return { hall, call, stored, changes };
}

test("defaults: VAT 18% included, the eight event types, reminders 7 and 1 days before", () => {
  assert.deepEqual(DEFAULT_SETTINGS.vat, { rate: 18, included: true });
  assert.equal(DEFAULT_SETTINGS.hallPrice, 0);
  assert.deepEqual(DEFAULT_SETTINGS.eventTypes.map((t) => t.name), ["חתונה", "אירוסין", "חינה", "יום הולדת", "ברית", "אירוע משפחתי", "אירוע עסקי", "אחר"]);
  assert.deepEqual(DEFAULT_SETTINGS.reminders, { daysBefore: [7, 1] });
  assert.deepEqual(DEFAULT_SETTINGS.paymentMethods, ["credit", "cash", "transfer", "bit"]);
  assert.deepEqual(Object.keys(DEFAULT_SETTINGS), ["vat", "hallPrice", "paymentMethods", "eventTypes", "reminders"]);
});

test("GET on an empty database answers the defaults; signed out → 401", async (t) => {
  if (!app.available(t)) return;
  const { call } = await startApp();
  const res = await call("GET");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.settings, JSON.parse(JSON.stringify(DEFAULT_SETTINGS)));
  assert.equal((await app.call("GET", "/api/settings")).status, 401);
});

test("PUT merges a partial change, saves it and announces it in the hall", async (t) => {
  if (!app.available(t)) return;
  const { hall, call, stored, changes } = await startApp();
  const res = await call("PUT", { hallPrice: 900000, vat: { included: false } });
  assert.equal(res.status, 200);
  assert.equal(res.body.settings.hallPrice, 900000);
  assert.deepEqual(res.body.settings.vat, { rate: 18, included: false });
  assert.equal((await stored()).hallPrice, 900000);
  assert.deepEqual(changes, [["settings", "business", hall._id]]);
  assert.equal((await call("GET")).body.settings.vat.included, false);
});

test("bad values → 400 with the field and a Hebrew message, nothing saved", async (t) => {
  if (!app.available(t)) return;
  const { call, stored } = await startApp();
  {
    const cases = [
      [{ vat: { rate: 120 } }, "vat.rate"], [{ vat: { rate: "x" } }, "vat.rate"], [{ vat: { included: "yes" } }, "vat.included"],
      [{ hallPrice: -1 }, "hallPrice"], [{ hallPrice: 10.5 }, "hallPrice"], [{ hallPrice: "x" }, "hallPrice"],
      [{ eventTypes: [{ name: "חתונה" }, { name: " חתונה " }] }, "eventTypes"], [{ eventTypes: [{ name: "" }] }, "eventTypes"], [{ eventTypes: [] }, "eventTypes"],
      [{ reminders: { daysBefore: [1, 7, 7, 0] } }, "reminders.daysBefore"], [{ reminders: { daysBefore: [2] } }, "reminders.daysBefore"],
      [{ reminders: { daysBefore: "7" } }, "reminders.daysBefore"],
    ];
    for (const [body, field] of cases) {
      const res = await call("PUT", body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.equal(res.body.field, field, JSON.stringify(body));
      assert.match(res.body.message, /[א-ת]/);
    }
    assert.equal(await stored(), null);
  }
});

test("normalize: event types keep their ids and new ones get one; reminders deduped, highest first", () => {
  const { value } = normalizeSettings(DEFAULT_SETTINGS, { eventTypes: [{ id: "wedding", name: "חתונה" }, { name: "בר מצווה" }], reminders: { daysBefore: [1, 14, 7, 7] } });
  assert.equal(value.eventTypes[0].id, "wedding");
  assert.match(value.eventTypes[1].id, /^t-[a-z0-9]+$/);
  assert.deepEqual(value.reminders.daysBefore, [14, 7, 1]);
});

test("payment methods are fixed: all of them, whatever is stored or sent", () => {
  const { value } = normalizeSettings({ paymentMethods: ["cash"] }, { paymentMethods: ["credit"] });
  assert.deepEqual(value.paymentMethods, ["credit", "cash", "transfer", "bit"]);
});

test("event type names keep plain text only: tags and scripts are removed, & stays &", () => {
  const { value } = normalizeSettings(DEFAULT_SETTINGS, { eventTypes: [{ name: "<b>בר</b> & <script>x</script>מצווה" }] });
  assert.equal(value.eventTypes[0].name, "בר & מצווה");
});

test("unknown keys are ignored; a stored document missing new keys gets their defaults", () => {
  const { value } = normalizeSettings({ business: { name: "ישן" }, documentTexts: { dealTerms: "ישן" } }, { hacker: 1 });
  assert.equal("hacker" in value, false);
  assert.equal("business" in value, false, "the business details are no longer kept");
  assert.equal("documentTexts" in value, false, "the document texts are no longer kept");
  assert.deepEqual(value.reminders, { daysBefore: [7, 1] });
});

test("the hall's base price is kept in agorot", async (t) => {
  if (!app.available(t)) return;
  const { call } = await startApp();
  const res = await call("PUT", { hallPrice: 1500000 });
  assert.equal(res.status, 200);
  assert.equal(res.body.settings.hallPrice, 1500000);
  assert.equal((await call("GET")).body.settings.hallPrice, 1500000);
});
