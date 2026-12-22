// The food menu and table types: one module, two collections. The routes
// run on the real server and a real test database (helpers/app).
const assert = require("node:assert/strict");
const test = require("node:test");
const { descriptionKey, FoodItemModel, TableModel } = require("../Entities/Catalog/catalog.model");
const { normalizeCatalogItem, foodItems } = require("../Entities/Catalog/catalog.controller");
const { useApp } = require("./helpers/app");

const app = useApp(test);
const hub = require("../services/liveHub");

test("descriptionKey: case and surrounding/repeated spaces do not matter", () => {
  assert.equal(descriptionKey("  Salad   Bar "), "salad bar");
  assert.equal(descriptionKey("SALAD\tBAR"), "salad bar");
  assert.notEqual(descriptionKey("שולחן עגול"), descriptionKey("שולחןעגול"));
});

test("normalizeCatalogItem: description required, price whole agorot 0..100,000,000", () => {
  assert.deepEqual(normalizeCatalogItem({ description: "  סלט   ירקות ", unitPrice: 1250 }), { ok: true, value: { description: "סלט ירקות", unitPrice: 1250 } });
  assert.deepEqual(normalizeCatalogItem({ description: "מים", unitPrice: 0 }).value.unitPrice, 0);
  for (const description of ["", "   ", null, undefined, 5, "א".repeat(201)]) {
    const r = normalizeCatalogItem({ description, unitPrice: 100 });
    assert.equal(r.ok, false); assert.equal(r.field, "description"); assert.match(r.message, /תיאור/);
  }
  for (const unitPrice of [-1, 12.5, "100", null, undefined, NaN, Infinity, 100000001]) {
    const r = normalizeCatalogItem({ description: "סלט", unitPrice });
    assert.equal(r.ok, false, String(unitPrice)); assert.equal(r.field, "unitPrice"); assert.match(r.message, /מחיר/);
  }
});

// A hall with a manager, its catalog rows stored first; changes: what the
// live channel was told; call(): as the manager, from the tab "tab1".
async function startApp({ rows = [], kind = "food-item" } = {}) {
  const hall = await app.hall();
  const dana = await app.user({ hallId: hall._id, role: "manager", firstName: "דנה" });
  const Model = kind === "table" ? TableModel : FoodItemModel;
  const ids = [];
  for (const row of rows) ids.push((await Model.forHall(hall._id).create(row, new Date(1)))._id);
  const changes = [];
  app.swap(hub, "notifyChange", (entity, id) => changes.push([entity, id]));
  const path = kind === "table" ? "/api/tables" : "/api/food-items";
  const call = (method, sub = "", body, { as = dana, tab = "tab1" } = {}) =>
    app.call(method, path + sub, { as, body, headers: { "x-client-id": tab } });
  const count = async () => (await Model.forHall(hall._id).list()).length;
  return { hall, dana, ids, call, changes, count };
}

test("list: sorted by description in Hebrew order, shaped for the client", async (t) => {
  if (!app.available(t)) return;
  const { call } = await startApp({ rows: [{ description: "שתייה", unitPrice: 500 }, { description: "בשר", unitPrice: 9000 }, { description: "אורז", unitPrice: 1200 }] });
  const res = await call("GET");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.items.map((i) => i.description), ["אורז", "בשר", "שתייה"]);
  assert.deepEqual(Object.keys(res.body.items[0]).sort(), ["createdAt", "description", "id", "unitPrice", "updatedAt"]);
});

test("create: 201 with the item; invalid → 400 on the field; same description → 409 DUPLICATE", async (t) => {
  if (!app.available(t)) return;
  const { call, changes } = await startApp();
  const ok = await call("POST", "", { description: " סלט  ירקות ", unitPrice: 1500 });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.item.description, "סלט ירקות");
  assert.deepEqual(changes, [["food-item", ok.body.item.id]]);
  const bad = await call("POST", "", { description: "", unitPrice: 1 });
  assert.equal(bad.status, 400); assert.equal(bad.body.code, "INVALID"); assert.equal(bad.body.field, "description");
  const dup = await call("POST", "", { description: "סלט ירקות", unitPrice: 10 });
  assert.equal(dup.status, 409); assert.equal(dup.body.code, "DUPLICATE"); assert.equal(dup.body.field, "description");
  assert.match(dup.body.message, /כבר קיים/);
});

test("get: the item, or 404 for unknown and malformed ids", async (t) => {
  if (!app.available(t)) return;
  const { call, ids } = await startApp({ rows: [{ description: "פסטה", unitPrice: 3000 }] });
  assert.equal((await call("GET", `/${ids[0]}`)).body.item.description, "פסטה");
  assert.equal((await call("GET", `/${"f".repeat(24)}`)).status, 404);
  assert.equal((await call("GET", "/nope")).status, 404);
});

test("update: saves; rename onto another item's description → 409 DUPLICATE; older baseVersion → 409 STALE", async (t) => {
  if (!app.available(t)) return;
  const { call, ids, changes } = await startApp({ rows: [{ description: "פסטה", unitPrice: 3000 }, { description: "פיצה", unitPrice: 4000 }] });
  const id = ids[0];
  const base = new Date(1).toISOString();
  const ok = await call("PUT", `/${id}`, { description: "פסטה ברוטב", unitPrice: 3500, baseVersion: base });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.item.unitPrice, 3500);
  assert.deepEqual(changes.at(-1), ["food-item", id]);
  const stale = await call("PUT", `/${id}`, { description: "פסטה", unitPrice: 1, baseVersion: base });
  assert.equal(stale.status, 409); assert.equal(stale.body.code, "STALE");
  assert.equal(stale.body.current.description, "פסטה ברוטב");
  const dup = await call("PUT", `/${id}`, { description: "  פיצה ", unitPrice: 1, baseVersion: ok.body.item.updatedAt });
  assert.equal(dup.status, 409); assert.equal(dup.body.code, "DUPLICATE");
  const same = await call("PUT", `/${id}`, { description: "פסטה ברוטב", unitPrice: 3600, baseVersion: ok.body.item.updatedAt });
  assert.equal(same.status, 200, "keeping its own description is not a duplicate");
  assert.equal((await call("PUT", `/${"f".repeat(24)}`, { description: "x", unitPrice: 1 })).status, 404);
});

test("another tab holds the lock: update and delete → 423 LOCKED with the holder", async (t) => {
  if (!app.available(t)) return;
  const { hall, call, ids, count } = await startApp({ rows: [{ description: "פסטה", unitPrice: 3000 }] });
  const id = ids[0];
  const yossi = await app.user({ hallId: hall._id, role: "employee", firstName: "יוסי", lastName: "" });
  const locked = await app.call("POST", "/api/locks/acquire", { as: yossi, body: { key: `food-item:${id}` }, headers: { "x-client-id": "tab2" } });
  assert.equal(locked.status, 200, "the same key the client locks");
  const put = await call("PUT", `/${id}`, { description: "x", unitPrice: 1 });
  assert.equal(put.status, 423); assert.equal(put.body.holder.name, "יוסי");
  assert.equal((await call("DELETE", `/${id}`)).status, 423);
  assert.equal(await count(), 1);
  assert.equal((await call("PUT", `/${id}`, { description: "x", unitPrice: 1 }, { as: yossi, tab: "tab2" })).status, 200, "the holding tab itself is let through");
});

test("delete: into the recycle bin with its description, gone from the list", async (t) => {
  if (!app.available(t)) return;
  const { dana, call, ids, changes } = await startApp({ kind: "table", rows: [{ description: "שולחן עגול", unitPrice: 15000 }] });
  const id = ids[0];
  const res = await call("DELETE", `/${id}`);
  assert.equal(res.status, 200);
  const [entry] = (await app.call("GET", "/api/trash", { as: dana })).body.items;
  assert.equal(entry.kind, "table");
  assert.equal(entry.label, "שולחן עגול");
  assert.equal((await call("GET")).body.items.length, 0);
  assert.deepEqual(changes.at(-1), ["table", id]);
  assert.equal((await call("DELETE", `/${id}`)).status, 404);
});

test("restore from the bin: back in the list; refused while another item has the description", async (t) => {
  if (!app.available(t)) return;
  const { hall, call, ids } = await startApp({ rows: [{ description: "פסטה", unitPrice: 3000 }] });
  const id = ids[0];
  await call("DELETE", `/${id}`);
  const entry = { hallId: hall._id, refId: id, data: { _id: id, description: "פסטה", unitPrice: 3000 } };
  const other = (await call("POST", "", { description: "  פסטה", unitPrice: 1 })).body.item;
  const refused = await foodItems.trashHooks.restore(entry);
  assert.equal(refused.ok, false); assert.equal(refused.status, 409); assert.match(refused.message, /כבר קיים/);
  await FoodItemModel.forHall(hall._id).remove(other.id);
  assert.deepEqual(await foodItems.trashHooks.restore(entry), { ok: true });
  assert.equal((await call("GET")).body.items[0].description, "פסטה");
  assert.deepEqual(await foodItems.trashHooks.purge(entry), { failed: 0 });
});
