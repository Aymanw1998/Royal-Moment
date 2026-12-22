// The food menu and table types: one module, two collections.
const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const express = require("express");
const { descriptionKey } = require("../Entities/Catalog/catalog.model");
const { normalizeCatalogItem } = require("../Entities/Catalog/catalog.controller");
const { createCatalogRouter } = require("../Entities/Catalog/catalog.route");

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

// An in-memory model with the same contract as catalog.model.
function memoryModel(rows = []) {
  let seq = 0;
  const docs = rows.map((r) => ({ _id: `${String(++seq).padStart(24, "a")}`, createdAt: new Date(1), updatedAt: new Date(1), ...r }));
  const key = (d) => descriptionKey(d.description);
  const dup = () => Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
  return {
    docs,
    async list() { return docs.map((d) => ({ ...d })); },
    async findById(id) { const d = docs.find((x) => x._id === String(id)); return d ? { ...d } : null; },
    async create(data, now) {
      if (docs.some((d) => key(d) === descriptionKey(data.description))) throw dup();
      const doc = { _id: String(++seq).padStart(24, "a"), ...data, createdAt: now, updatedAt: now };
      docs.push(doc); return { ...doc };
    },
    async replace(id, current, patch) {
      const d = docs.find((x) => x._id === String(id));
      if (!d || new Date(d.updatedAt).getTime() !== new Date(current.updatedAt).getTime()) return null;
      if (docs.some((x) => x !== d && key(x) === descriptionKey(patch.description))) throw dup();
      Object.assign(d, patch); return { ...d };
    },
    async remove(id) { const i = docs.findIndex((x) => x._id === String(id)); if (i >= 0) docs.splice(i, 1); return i >= 0; },
    async restore(doc) {
      if (docs.some((d) => key(d) === descriptionKey(doc.description))) throw dup();
      docs.push({ ...doc }); return true;
    },
  };
}

function memoryBin() {
  const rows = [];
  return { rows, async put(kind, entry) { rows.push({ kind, ...entry }); return `bin${rows.length}`; }, async drop() {} };
}

const lockCalls = [];
async function startApp({ model = memoryModel(), holder = null, kind = "food-item" } = {}) {
  const changes = [];
  const bin = memoryBin();
  const protect = [(req, res, next) => { req.actor = { id: "u1", name: "דנה" }; next(); }];
  const router = createCatalogRouter({ kind, model, protect, bin, notify: (e, id) => changes.push([e, id]), holderOf: async (key, clientId) => { lockCalls.push([key, clientId]); return holder; }, now: () => new Date("2026-12-21T10:00:00Z") });
  const app = express();
  app.use(express.json());
  app.use("/api/x", router);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/x`;
  const call = async (method, path = "", body) => {
    const res = await fetch(base + path, { method, headers: { "content-type": "application/json", "x-client-id": "tab1" }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: await res.json() };
  };
  return { server, call, model, bin, changes, router };
}

test("list: sorted by description in Hebrew order, shaped for the client", async () => {
  const { server, call } = await startApp({ model: memoryModel([{ description: "שתייה", unitPrice: 500 }, { description: "בשר", unitPrice: 9000 }, { description: "אורז", unitPrice: 1200 }]) });
  try {
    const res = await call("GET");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.items.map((i) => i.description), ["אורז", "בשר", "שתייה"]);
    assert.deepEqual(Object.keys(res.body.items[0]).sort(), ["createdAt", "description", "id", "unitPrice", "updatedAt"]);
  } finally { server.close(); }
});

test("create: 201 with the item; invalid → 400 on the field; same description → 409 DUPLICATE", async () => {
  const { server, call, changes } = await startApp();
  try {
    const ok = await call("POST", "", { description: " סלט  ירקות ", unitPrice: 1500 });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.item.description, "סלט ירקות");
    assert.deepEqual(changes, [["food-item", ok.body.item.id]]);
    const bad = await call("POST", "", { description: "", unitPrice: 1 });
    assert.equal(bad.status, 400); assert.equal(bad.body.code, "INVALID"); assert.equal(bad.body.field, "description");
    const dup = await call("POST", "", { description: "סלט ירקות", unitPrice: 10 });
    assert.equal(dup.status, 409); assert.equal(dup.body.code, "DUPLICATE"); assert.equal(dup.body.field, "description");
    assert.match(dup.body.message, /כבר קיים/);
  } finally { server.close(); }
});

test("get: the item, or 404 for unknown and malformed ids", async () => {
  const { server, call, model } = await startApp({ model: memoryModel([{ description: "פסטה", unitPrice: 3000 }]) });
  try {
    const id = model.docs[0]._id;
    assert.equal((await call("GET", `/${id}`)).body.item.description, "פסטה");
    assert.equal((await call("GET", `/${"f".repeat(24)}`)).status, 404);
    assert.equal((await call("GET", "/nope")).status, 404);
  } finally { server.close(); }
});

test("update: saves; rename onto another item's description → 409 DUPLICATE; older baseVersion → 409 STALE", async () => {
  const { server, call, model, changes } = await startApp({ model: memoryModel([{ description: "פסטה", unitPrice: 3000 }, { description: "פיצה", unitPrice: 4000 }]) });
  try {
    const id = model.docs[0]._id;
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
  } finally { server.close(); }
});

test("another tab holds the lock: update and delete → 423 LOCKED with the holder", async () => {
  const { server, call, model } = await startApp({ model: memoryModel([{ description: "פסטה", unitPrice: 3000 }]), holder: { name: "יוסי" } });
  try {
    const id = model.docs[0]._id;
    const put = await call("PUT", `/${id}`, { description: "x", unitPrice: 1 });
    assert.equal(put.status, 423); assert.equal(put.body.holder.name, "יוסי");
    assert.deepEqual(lockCalls.at(-1), [`food-item:${id}`, "tab1"], "the same key the client locks, and the asking tab");
    assert.equal((await call("DELETE", `/${id}`)).status, 423);
    assert.equal(model.docs.length, 1);
  } finally { server.close(); }
});

test("delete: into the recycle bin with its description, gone from the list", async () => {
  const { server, call, model, bin, changes } = await startApp({ kind: "table", model: memoryModel([{ description: "שולחן עגול", unitPrice: 15000 }]) });
  try {
    const id = model.docs[0]._id;
    const res = await call("DELETE", `/${id}`);
    assert.equal(res.status, 200);
    assert.equal(bin.rows[0].kind, "table");
    assert.equal(bin.rows[0].label, "שולחן עגול");
    assert.equal(bin.rows[0].data.description, "שולחן עגול");
    assert.equal((await call("GET")).body.items.length, 0);
    assert.deepEqual(changes.at(-1), ["table", id]);
    assert.equal((await call("DELETE", `/${id}`)).status, 404);
  } finally { server.close(); }
});

test("restore from the bin: back in the list; refused while another item has the description", async () => {
  const { server, call, model, router } = await startApp({ model: memoryModel([{ description: "פסטה", unitPrice: 3000 }]) });
  try {
    const id = model.docs[0]._id;
    await call("DELETE", `/${id}`);
    const entry = { refId: id, data: { _id: id, description: "פסטה", unitPrice: 3000 } };
    await call("POST", "", { description: "  פסטה", unitPrice: 1 });
    const refused = await router.trashHooks.restore(entry);
    assert.equal(refused.ok, false); assert.equal(refused.status, 409); assert.match(refused.message, /כבר קיים/);
    model.docs.splice(0, model.docs.length);
    assert.deepEqual(await router.trashHooks.restore(entry), { ok: true });
    assert.equal((await call("GET")).body.items[0].description, "פסטה");
    assert.deepEqual(await router.trashHooks.purge(entry), { failed: 0 });
  } finally { server.close(); }
});
