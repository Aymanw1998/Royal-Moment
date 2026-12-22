// The live channel's models (Entities/Live/live.model.js) on a real MongoDB:
// the stream's events and the single-use tickets.
const test = require("node:test");
const assert = require("node:assert/strict");
const { useTestDb } = require("./helpers/testDb");
const { LiveEventModelDef, LiveTicketModelDef, ensureLiveEventIndexes, ensureLiveTicketIndexes } = require("../Entities/Live/live.model");

const db = useTestDb(test);

test.before(async () => {
  await ensureLiveEventIndexes().catch(() => {});
  await ensureLiveTicketIndexes().catch(() => {});
});

test("events: a recipient's rows from a moment on, oldest first, at most `limit`; the payload as it was", async (t) => {
  if (!db.available(t)) return;
  for (const [who, ms, n] of [["u1", 1000, 1], ["u1", 3000, 3], ["u1", 2000, 2], ["u2", 2500, 9], ["u1", 500, 0]]) {
    await LiveEventModelDef.create({ recipientId: who, type: "change", payload: { entity: "booking", id: String(n), deep: { a: [n] } }, at: new Date(ms), junk: 1 });
  }
  const rows = await LiveEventModelDef.since("u1", new Date(1000), 2);
  assert.deepEqual(rows.map((r) => r.payload.id), ["1", "2"]);
  assert.equal(typeof rows[0]._id, "string");
  assert.deepEqual(rows[1].payload.deep, { a: [2] });
  assert.equal("junk" in rows[0], false);
  assert.equal((await LiveEventModelDef.since("u1", new Date(1000))).length, 3);
});

test("tickets: consumed once only; an unknown one is null", async (t) => {
  if (!db.available(t)) return;
  const createdAt = new Date();
  await LiveTicketModelDef.create({ ticketHash: "h1", userId: "u1", hallId: "a".repeat(24), cv: 2, createdAt });
  const used = await LiveTicketModelDef.consume("h1", new Date());
  assert.equal(used.userId, "u1");
  assert.equal(used.cv, 2);
  assert.equal(used.hallId, "a".repeat(24));
  assert.equal(await LiveTicketModelDef.consume("h1", new Date()), null, "a second use is refused");
  assert.equal(await LiveTicketModelDef.consume("nope", new Date()), null);
  const [a, b] = await Promise.all([
    LiveTicketModelDef.create({ ticketHash: "h2", userId: "u1", hallId: "", cv: null, createdAt }).then(() => LiveTicketModelDef.consume("h2")),
    new Promise((r) => setTimeout(r, 30)).then(() => LiveTicketModelDef.consume("h2")),
  ]);
  assert.equal([a, b].filter(Boolean).length, 1, "two redemptions at once: one wins");
  await assert.rejects(LiveTicketModelDef.create({ ticketHash: "h1", userId: "u9", createdAt }), (e) => e.code === 11000);
});
