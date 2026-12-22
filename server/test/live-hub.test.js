// The in-memory live hub: instant `change` / `lock` events for the streams
// of signed-in users; plus its wiring into the stream (the real server on a
// real test database, helpers/app).
const assert = require("node:assert/strict");
const test = require("node:test");
const { useApp } = require("./helpers/app");
const { createLiveHub, liveHub } = require("../services/liveHub");

const app = useApp(test);

const collector = () => {
  const got = [];
  return { got, send: (type, payload) => got.push({ type, payload }) };
};

test("every staff subscriber gets a broadcast change", () => {
  const hub = createLiveHub();
  const a = collector();
  const b = collector();
  hub.subscribe("staff", "u1", a.send);
  hub.subscribe("staff", "u2", b.send);
  hub.broadcastStaff("change", { entity: "booking", id: "7" });
  assert.deepEqual(a.got, [{ type: "change", payload: { entity: "booking", id: "7" } }]);
  assert.deepEqual(b.got, a.got);
});

test("unsubscribe stops delivery", () => {
  const hub = createLiveHub();
  const a = collector();
  const off = hub.subscribe("staff", "u1", a.send);
  off();
  hub.broadcastStaff("change", { entity: "booking", id: "1" });
  assert.equal(a.got.length, 0);
});

test("a subscriber whose send throws is removed and the others still receive", () => {
  const hub = createLiveHub();
  let calls = 0;
  const ok = collector();
  hub.subscribe("staff", "bad", () => { calls += 1; throw new Error("dead"); });
  hub.subscribe("staff", "ok", ok.send);
  hub.broadcastStaff("change", { entity: "booking", id: "1" });
  hub.broadcastStaff("change", { entity: "booking", id: "2" });
  assert.equal(calls, 1);
  assert.equal(ok.got.length, 2);
});

test("the staff stream registers with the hub and writes change events at once", async (t) => {
  if (!app.available(t)) return;
  const live = require("../Entities/Live/live.controller");
  app.swap(live.timing, "pollMs", 5000);
  app.swap(live.timing, "pingMs", 5000);
  const hall = await app.hall();
  const dana = await app.user({ hallId: hall._id, role: "manager" });
  const subscribed = [];
  const subscribe = liveHub.subscribe;
  app.swap(liveHub, "subscribe", (kind, id, send, hallId) => { subscribed.push({ kind, id, hallId }); return subscribe(kind, id, send, hallId); });
  const { body } = await app.call("POST", "/api/live/ticket", { as: dana });
  const controller = new AbortController();
  try {
    const res = await fetch(`${app.base}/api/live/stream?ticket=${body.ticket}`, { signal: controller.signal });
    assert.equal(res.status, 200);
    assert.deepEqual(subscribed, [{ kind: "staff", id: dana._id, hallId: hall._id }], "by user id, not ID number, in their hall");
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let text = "";
    while (!text.includes("retry: 5000")) text += decoder.decode((await reader.read()).value);
    liveHub.broadcastStaff("change", { entity: "booking", id: "7" }, hall._id);
    while (!text.includes("event: change")) text += decoder.decode((await reader.read()).value);
    assert.ok(text.includes('event: change\ndata: {"entity":"booking","id":"7"}\n\n'));
    assert.ok(!text.includes("id: "), "hub events carry no id line");
    controller.abort();
    await new Promise((resolve) => setTimeout(resolve, 50));
    liveHub.broadcastStaff("lock", { key: "booking:7" }, hall._id); // unsubscribed: must not throw
  } finally {
    controller.abort();
    live.endAllStreams();
  }
});
