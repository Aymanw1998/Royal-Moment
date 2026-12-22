// ALLOWED_HOSTS: only requests through the system's own addresses are
// answered; any other address (or the server's bare IP) gets 421 and nothing
// else. The server itself (127.0.0.1, localhost) is always let through.
const assert = require("node:assert/strict");
const test = require("node:test");
const http = require("node:http");

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test-access-secret";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test-refresh-secret";
process.env.NODE_ENV = "test";
const { createApp } = require("../server");

const get = (port, host, path = "/api/health") => new Promise((resolve, reject) => {
  const req = http.request({ host: "127.0.0.1", port, path, headers: { Host: host } }, (res) => {
    let body = "";
    res.on("data", (c) => { body += c; });
    res.on("end", () => resolve({ status: res.statusCode, body }));
  });
  req.on("error", reject);
  req.end();
});

async function serve(allowed) {
  const before = process.env.ALLOWED_HOSTS;
  if (allowed === undefined) delete process.env.ALLOWED_HOSTS; else process.env.ALLOWED_HOSTS = allowed;
  const server = createApp().listen(0);
  await new Promise((r) => server.once("listening", r));
  if (before === undefined) delete process.env.ALLOWED_HOSTS; else process.env.ALLOWED_HOSTS = before;
  return server;
}

test("the listed addresses are answered, in any letter case; others get 421 and no content", async () => {
  const server = await serve("royal.tamheed-ramla.org, me.royal.tamheed-ramla.org");
  const { port } = server.address();
  try {
    assert.equal((await get(port, "royal.tamheed-ramla.org")).status, 200);
    assert.equal((await get(port, "ME.royal.tamheed-ramla.org")).status, 200);
    for (const host of ["evil.example.com", "185.253.73.133", "185.253.73.133:5001", "tamheed-ramla.org"]) {
      const res = await get(port, host);
      assert.equal(res.status, 421, host);
      assert.ok(!res.body.includes("ok"), host);
    }
    assert.equal((await get(port, "evil.example.com", "/")).status, 421, "the site too, not only /api");
  } finally { server.close(); }
});

test("the server itself is always let through (the update script's health check)", async () => {
  const server = await serve("royal.tamheed-ramla.org");
  const { port } = server.address();
  try {
    for (const host of [`127.0.0.1:${port}`, `localhost:${port}`, "localhost"]) assert.equal((await get(port, host)).status, 200, host);
  } finally { server.close(); }
});

test("no ALLOWED_HOSTS: nothing is checked (development)", async () => {
  const server = await serve(undefined);
  try { assert.equal((await get(server.address().port, "anything.example")).status, 200); }
  finally { server.close(); }
});
