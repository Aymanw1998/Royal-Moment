// The sign-in history: every sign-in of a known user, how it ended, from
// which device; read by root only, and never able to stop a sign-in.
const assert = require("node:assert/strict");
const test = require("node:test");
const bcrypt = require("bcryptjs");
const { useApp } = require("./helpers/app");
const { Login } = require("../Entities/Logins/login.model");
const { deviceOf } = require("../utils/device");
const { clearRateLimits } = require("../middleware/rateLimit");

const app = useApp(test);
const PASSWORD = "Correct-Horse-1";
const hash = bcrypt.hashSync(PASSWORD, 4);
const PHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

async function startApp() {
  await app.clear();
  clearRateLimits();
  const hall = await app.hall({ name: "אולם אור" }), closed = await app.hall({ name: "אולם סגור", active: false });
  const dana = await app.user({ hallId: hall._id, role: "manager", firstName: "דנה", lastName: "כהן", password: hash });
  const far = await app.user({ hallId: closed._id, firstName: "רון", lastName: "לוי", password: hash });
  const root = await app.user({ firstName: "אב", lastName: "ראשי", password: hash });
  const login = (tz, password) => app.call("POST", "/api/auth/login", { body: { tz, password }, headers: { "user-agent": PHONE_UA } });
  const list = (query = "", as = root) => app.call("GET", "/api/logins" + query, { as });
  return { hall, dana, far, root, login, list };
}

test("each sign-in is kept with its result, device and hall; what was typed is not", async (t) => {
  if (!app.available(t)) return;
  const { hall, dana, far, root, login, list } = await startApp();
  assert.equal((await login(dana.tz, "wrong-password")).status, 401);
  assert.equal((await login(dana.tz, PASSWORD)).status, 200);
  assert.equal((await login(far.tz, PASSWORD)).status, 401);
  assert.equal((await login(root.tz, PASSWORD)).status, 200);
  assert.equal((await login("000000018", PASSWORD)).status, 401); // nobody's
  const { items, total } = (await list()).body;
  assert.equal(total, 4);
  assert.deepEqual(items.map((i) => [i.name, i.role, i.hallName, i.result]), [
    ["אב ראשי", "root", "", "ok"], ["רון לוי", "employee", "אולם סגור", "hall_inactive"], ["דנה כהן", "manager", "אולם אור", "ok"], ["דנה כהן", "manager", "אולם אור", "wrong_password"]]);
  assert.deepEqual([items[0].device, items[0].ip], ["Safari · iPhone", "127.0.0.1"]);
  const kept = JSON.stringify(await Login.find({}).lean());
  for (const secret of [PASSWORD, "wrong-password", dana.tz, "000000018"]) assert.ok(!kept.includes(secret));
  assert.equal((await list("?result=failed")).body.total, 2);
  assert.equal((await list(`?hallId=${hall._id}&result=ok`)).body.total, 1);
  assert.equal((await list("?q=" + encodeURIComponent("דנה"))).body.total, 2);
  assert.equal((await list("?q=.*")).body.total, 0);
  assert.equal((await list("?from=2001-01-01&to=2001-01-02")).body.total, 0);
  assert.equal((await list("?from=2026-13-40")).status, 400);
});

test("only root reads it; to a hall's manager it does not exist", async (t) => {
  if (!app.available(t)) return;
  const { dana, list } = await startApp();
  assert.equal((await list("", dana)).status, 404);
  assert.equal((await app.call("GET", "/api/logins")).status, 401);
});

test("a history that cannot be written does not stop the sign-in", async (t) => {
  if (!app.available(t)) return;
  const { dana, login } = await startApp();
  app.swap(Login, "create", async () => { throw new Error("down"); });
  assert.equal((await login(dana.tz, PASSWORD)).status, 200);
});

test("deviceOf: the common browsers and systems, and nothing for the unknown", () => {
  assert.equal(deviceOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36 Edg/140.0"), "Edge · Windows");
  assert.equal(deviceOf("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36"), "Chrome · Android");
  assert.equal(deviceOf(undefined), "");
});
