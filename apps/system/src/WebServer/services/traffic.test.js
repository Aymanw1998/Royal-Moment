import { createTraffic, LONG_MS, SHORT_MS } from "./traffic";

// A fake network: each call waits until release() and records what was sent.
function fakeNetwork() {
  const sent = [];
  const pending = [];
  const network = (config) => new Promise((resolve, reject) => {
    sent.push(`${String(config.method || "get").toUpperCase()} ${config.url}`);
    pending.push({ config, resolve, reject });
  });
  const answer = (i, data = { ok: true }, status = 200) => pending[i].resolve({ data, status, headers: {}, config: pending[i].config });
  const fail = (i, error) => pending[i].reject(error);
  return { network, sent, pending, answer, fail };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const get = (url, extra = {}) => ({ method: "get", url, headers: { Authorization: "Bearer A" }, ...extra });

test("the same read asked together is sent once; each caller gets its own copy", async () => {
  const net = fakeNetwork();
  const send = createTraffic().wrap(net.network);
  const a = send(get("/events"));
  const b = send(get("/events"));
  await tick();
  expect(net.sent).toEqual(["GET /events"]);
  net.answer(0, { ok: true, events: [{ tz: "1" }] });
  const [ra, rb] = await Promise.all([a, b]);
  ra.data.events.push({ tz: "x" });
  expect(rb.data.events).toEqual([{ tz: "1" }]);
});

test("a read answered a moment ago comes from memory; after SHORT_MS it is sent again", async () => {
  let now = 0;
  const net = fakeNetwork();
  const send = createTraffic({ now: () => now }).wrap(net.network);
  const first = send(get("/clients"));
  await tick();
  net.answer(0, { ok: true, clients: [] });
  await first;
  now += SHORT_MS - 1;
  await send(get("/clients"));
  expect(net.sent).toHaveLength(1);
  now += 2;
  send(get("/clients"));
  await tick();
  expect(net.sent).toHaveLength(2);
});

test("session-wide reads (auth/me as a POST, my permissions) are kept for LONG_MS", async () => {
  let now = 0;
  const net = fakeNetwork();
  const send = createTraffic({ now: () => now }).wrap(net.network);
  const me = send({ method: "post", url: "/auth/me", headers: {} });
  await tick();
  net.answer(0, { user: { tz: "1" } });
  await me;
  now += LONG_MS - 1;
  await send({ method: "post", url: "/auth/me", headers: {} });
  expect(net.sent).toEqual(["POST /auth/me"]);
});

test("any write empties the memory; a read on its way during a write is not kept", async () => {
  const net = fakeNetwork();
  const send = createTraffic().wrap(net.network);
  const r1 = send(get("/events"));
  await tick();
  net.answer(0);
  await r1;
  const write = send({ method: "put", url: "/events/1", headers: {} });
  await tick();
  net.answer(1);
  await write;
  const r2 = send(get("/events"));
  await tick();
  expect(net.sent).toEqual(["GET /events", "PUT /events/1", "GET /events"]);
  net.answer(2);
  await r2;
});

test("another token never reuses what was kept for the previous one", async () => {
  const net = fakeNetwork();
  const send = createTraffic().wrap(net.network);
  const r1 = send(get("/events", { headers: { Authorization: "Bearer A" } }));
  await tick();
  net.answer(0);
  await r1;
  send(get("/events", { headers: { Authorization: "Bearer B" } }));
  await tick();
  expect(net.sent).toHaveLength(2);
});

test("at most 4 on the network; screen reads go before background reads", async () => {
  const net = fakeNetwork();
  const send = createTraffic().wrap(net.network);
  send(get("/push/settings"));
  send(get("/push/key"));
  ["/events", "/clients", "/report", "/user", "/suppliers"].forEach((u) => send(get(u)));
  await tick();
  expect(net.sent).toEqual(["GET /push/settings", "GET /push/key", "GET /events", "GET /clients"]);
  net.answer(0);
  await tick();
  expect(net.sent[4]).toBe("GET /report"); // a screen read, not the queued background one
});

test("locks, the live channel, refresh and file downloads are never kept", async () => {
  const net = fakeNetwork();
  const send = createTraffic().wrap(net.network);
  for (const url of ["/locks/event:1", "/storage/download", "/auth/refresh"]) {
    const first = send(get(url));
    await tick();
    net.answer(net.pending.length - 1);
    await first;
    send(get(url));
    await tick();
  }
  expect(net.sent).toHaveLength(6);
});

test("a shared read that fails gives each caller its own error with its own request", async () => {
  const net = fakeNetwork();
  const send = createTraffic().wrap(net.network);
  const c1 = get("/events");
  const c2 = get("/events");
  const a = send(c1);
  const b = send(c2);
  await tick();
  const error = Object.assign(new Error("expired"), { response: { status: 401 }, config: c1 });
  net.fail(0, error);
  const [ea, eb] = await Promise.all([a.catch((e) => e), b.catch((e) => e)]);
  expect(ea.config).toBe(c1);
  expect(eb.config).toBe(c2);
  expect(eb.response.status).toBe(401);
  // Nothing was kept: the next read goes to the network.
  send(get("/events"));
  await tick();
  expect(net.sent).toHaveLength(2);
});

test("a read that ran while a write was on its way is not kept after the write ends", async () => {
  const net = fakeNetwork();
  const send = createTraffic().wrap(net.network);
  const write = send({ method: "post", url: "/push/settings", headers: {} });
  await tick();
  const read = send(get("/push/settings"));
  await tick();
  net.answer(1, { ok: true, count: 5 }); // the read finishes first, with the old count
  await read;
  net.answer(0);
  await write;
  send(get("/push/settings"));
  await tick();
  expect(net.sent).toEqual(["POST /push/settings", "GET /push/settings", "GET /push/settings"]);
});

test("a failed write empties the memory too", async () => {
  const net = fakeNetwork();
  const send = createTraffic().wrap(net.network);
  const r1 = send(get("/events"));
  await tick();
  net.answer(0);
  await r1;
  const write = send({ method: "delete", url: "/events/1", headers: {} });
  await tick();
  net.fail(1, new Error("500"));
  await write.catch(() => {});
  send(get("/events"));
  await tick();
  expect(net.sent).toHaveLength(3);
});
