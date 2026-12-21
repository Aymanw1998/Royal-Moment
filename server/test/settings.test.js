// /api/settings: the one business-settings document.
const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const express = require("express");
const { createSettingsRouter } = require("../Entities/Settings/Settings.route");
const { DEFAULT_SETTINGS, normalizeSettings } = require("../services/businessSettings");

function memorySettings(initial = null) {
  let doc = initial;
  return { get doc() { return doc; }, async get() { return doc; }, async save(data) { doc = JSON.parse(JSON.stringify(data)); return doc; } };
}

async function startApp(store = memorySettings(), { signedIn = true } = {}) {
  const changes = [];
  const protect = [(req, res, next) => (signedIn ? (req.actor = { id: "u1", name: "דנה" }, next()) : res.status(401).json({ code: "NO_TOKEN" }))];
  const app = express();
  app.use(express.json());
  app.use("/api/settings", createSettingsRouter({ store, protect, notify: (e, id) => changes.push([e, id]) }));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/settings`;
  const call = async (method, body) => {
    const res = await fetch(base, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: await res.json() };
  };
  return { server, call, store, changes };
}

test("defaults: VAT 18% included, the eight event types, reminders 7 and 1 days before", () => {
  assert.deepEqual(DEFAULT_SETTINGS.vat, { rate: 18, included: true });
  assert.equal(DEFAULT_SETTINGS.hallPrice, 0);
  assert.deepEqual(DEFAULT_SETTINGS.eventTypes.map((t) => t.name), ["חתונה", "אירוסין", "חינה", "יום הולדת", "ברית", "אירוע משפחתי", "אירוע עסקי", "אחר"]);
  assert.deepEqual(DEFAULT_SETTINGS.reminders, { daysBefore: [7, 1] });
  assert.deepEqual(DEFAULT_SETTINGS.paymentMethods, ["cash", "credit", "transfer", "check", "other"]);
  assert.deepEqual(Object.keys(DEFAULT_SETTINGS), ["vat", "hallPrice", "paymentMethods", "eventTypes", "reminders"]);
});

test("GET on an empty database answers the defaults; signed out → 401", async () => {
  const { server, call } = await startApp();
  try {
    const res = await call("GET");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.settings, JSON.parse(JSON.stringify(DEFAULT_SETTINGS)));
  } finally { server.close(); }
  const out = await startApp(memorySettings(), { signedIn: false });
  try { assert.equal((await out.call("GET")).status, 401); } finally { out.server.close(); }
});

test("PUT merges a partial change, saves it and announces it", async () => {
  const { server, call, store, changes } = await startApp();
  try {
    const res = await call("PUT", { hallPrice: 900000, vat: { included: false } });
    assert.equal(res.status, 200);
    assert.equal(res.body.settings.hallPrice, 900000);
    assert.deepEqual(res.body.settings.vat, { rate: 18, included: false });
    assert.equal(store.doc.hallPrice, 900000);
    assert.deepEqual(changes, [["settings", "business"]]);
    assert.equal((await call("GET")).body.settings.vat.included, false);
  } finally { server.close(); }
});

test("bad values → 400 with the field and a Hebrew message, nothing saved", async () => {
  const { server, call, store } = await startApp();
  try {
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
    assert.equal(store.doc, null);
  } finally { server.close(); }
});

test("normalize: event types keep their ids and new ones get one; reminders deduped, highest first", () => {
  const { value } = normalizeSettings(DEFAULT_SETTINGS, { eventTypes: [{ id: "wedding", name: "חתונה" }, { name: "בר מצווה" }], reminders: { daysBefore: [1, 14, 7, 7] } });
  assert.equal(value.eventTypes[0].id, "wedding");
  assert.match(value.eventTypes[1].id, /^t-[a-z0-9]+$/);
  assert.deepEqual(value.reminders.daysBefore, [14, 7, 1]);
});

test("payment methods are fixed: all of them, whatever is stored or sent", () => {
  const { value } = normalizeSettings({ paymentMethods: ["cash"] }, { paymentMethods: ["credit"] });
  assert.deepEqual(value.paymentMethods, ["cash", "credit", "transfer", "check", "other"]);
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

test("the hall's base price is kept in agorot", async () => {
  const { server, call } = await startApp();
  try {
    const res = await call("PUT", { hallPrice: 1500000 });
    assert.equal(res.status, 200);
    assert.equal(res.body.settings.hallPrice, 1500000);
    assert.equal((await call("GET")).body.settings.hallPrice, 1500000);
  } finally { server.close(); }
});
