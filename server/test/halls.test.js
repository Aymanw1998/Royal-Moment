// Root's halls (a hall with its manager, in one save), the users of each
// hall, the hall's details and its logo, and the PDF's header.
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const os = require("node:os");
const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const bcrypt = require("bcryptjs");

process.env.JWT_ACCESS_SECRET = "test-access-secret";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret";

const { requireAuth } = require("../middleware/authMiddleware");
const { createLoadActor, requireHall, requireRoot } = require("../middleware/loadActor");
const { signAccessToken } = require("../utils/jwt");
const { memoryUsers } = require("./helpers/memoryUsers");
const { memoryHalls } = require("./helpers/memoryHalls");
const { createUsersRouter } = require("../Entities/Users/Users.route");
const { createHallsRouter } = require("../Entities/Halls/halls.route");
const { createHallRouter } = require("../Entities/Halls/halls.route");
const { createHallLogo } = require("../services/hallLogo");
const { documentHtml } = require("../services/bookingDocument");

const A = "a".repeat(24), B = "b".repeat(24);
const hash = bcrypt.hashSync("Old-Password-1", 4);
const person = (id, extra) => ({ _id: id, tz: "", phone: "", firstName: id, lastName: "", password: hash, active: true, credentialVersion: 0, ...extra });
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("png-body")]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("jpg-body")]);
const MANAGER = { firstName: "רונית", lastName: "לוי", phone: "052-765-4321", tz: "000000018", password: "Strong-Pass-1" };

async function startApp() {
  const users = memoryUsers([
    person("r".repeat(24), { systemAdmin: true }),
    person("1".repeat(24), { hallId: A, role: "manager", firstName: "מנהל", lastName: "א" }),
    person("2".repeat(24), { hallId: A, role: "employee", firstName: "עובד", lastName: "א" }),
    person("3".repeat(24), { hallId: B, role: "manager", firstName: "מנהל", lastName: "ב" }),
  ]);
  const halls = memoryHalls([{ _id: A, name: "אולם א" }, { _id: B, name: "אולם ב" }]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "halls-"));
  const logos = createHallLogo({ dir });
  const loadActor = createLoadActor({ users, halls });
  const bookings = { forHall: (h) => ({ list: async () => (h === A ? [{}, {}] : []) }) };
  const app = express();
  app.use(express.json());
  app.use("/api/users", createUsersRouter({ users, protect: [requireAuth, loadActor, requireHall], notify: () => {} }));
  app.use("/api/halls", createHallsRouter({ halls, users, bookings, protect: [requireAuth, loadActor], requireRoot }));
  app.use("/api/hall", createHallRouter({ halls, logos, protect: [requireAuth, loadActor, requireHall] }));
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (as, method, url, { body, hall, raw, type } = {}) => {
    const user = users.docs.find((u) => u._id === as);
    const headers = { authorization: `Bearer ${signAccessToken({ id: as, cv: user?.credentialVersion ?? 0 })}`, ...(hall ? { "x-hall-id": hall } : {}) };
    if (raw) headers["content-type"] = type; else headers["content-type"] = "application/json";
    const res = await fetch(base + url, { method, headers, body: raw || (body ? JSON.stringify(body) : undefined) });
    const isJson = res.headers.get("content-type")?.includes("json");
    return { status: res.status, body: isJson ? await res.json() : Buffer.from(await res.arrayBuffer()), headers: res.headers };
  };
  return { server, call, users, halls, dir };
}
const ROOT = "r".repeat(24), MA = "1".repeat(24), EA = "2".repeat(24), MB = "3".repeat(24);

test("users: a manager sees only their hall's users; a new user is an employee of that hall; an employee gets 403", async (t) => {
  const { server, call, users } = await startApp();
  t.after(() => server.close());
  const list = await call(MA, "GET", "/users");
  assert.deepEqual(list.body.users.map((u) => [u.firstName, u.role]).sort(), [["מנהל", "manager"], ["עובד", "employee"]]);
  assert.equal((await call(MA, "GET", `/users/${MB}`)).status, 404, "another hall's user");
  assert.equal((await call(MA, "GET", `/users/${ROOT}`)).status, 404, "root");
  const made = await call(MA, "POST", "/users", { body: { ...MANAGER, role: "manager", hallId: B } });
  assert.equal(made.status, 201);
  const stored = users.docs.find((u) => u._id === made.body.user.id);
  assert.deepEqual([stored.hallId, stored.role], [A, "employee"]);
  assert.equal((await call(EA, "GET", "/users")).status, 403);
  assert.equal((await call(MA, "PUT", `/users/${MA}`, { body: { active: false } })).status, 409, "not oneself");
  assert.deepEqual((await call(ROOT, "GET", "/users", { hall: B })).body.users.map((u) => u.id), [MB], "root inside a hall");
});

test("halls: root lists them, makes a hall with its manager in one save, who then signs in to an empty hall", async (t) => {
  const { server, call, users, halls } = await startApp();
  t.after(() => server.close());
  const list = (await call(ROOT, "GET", "/halls")).body.halls;
  assert.deepEqual(list.map((h) => [h.name, h.manager?.name, h.bookings]), [["אולם א", "מנהל א", 2], ["אולם ב", "מנהל ב", 0]]);
  const made = await call(ROOT, "POST", "/halls", { body: { hall: { name: "אולם ג" }, manager: MANAGER } });
  assert.equal(made.status, 201);
  const manager = users.docs.find((u) => u.tz === MANAGER.tz);
  assert.deepEqual([manager.hallId, manager.role], [made.body.hall.id, "manager"]);
  const signedIn = await call(String(manager._id), "GET", "/users");
  assert.deepEqual(signedIn.body.users.map((u) => u.tz), [MANAGER.tz]);
  assert.equal((await call(MA, "GET", "/halls")).status, 404, "to a hall's user the route does not exist");
  // A manager who cannot be made leaves no hall behind.
  const before = halls.docs.length;
  const refused = await call(ROOT, "POST", "/halls", { body: { hall: { name: "אולם ד" }, manager: { ...MANAGER, phone: "053-111-2222" } } });
  assert.deepEqual([refused.status, refused.body.part, refused.body.field], [409, "manager", "tz"]);
  assert.equal(halls.docs.length, before);
  assert.equal((await call(ROOT, "POST", "/halls", { body: { hall: { name: "" }, manager: MANAGER } })).body.field, "name");
});

test("halls: one manager each; root deactivates a hall, and its users are refused", async (t) => {
  const { server, call } = await startApp();
  t.after(() => server.close());
  const again = await call(ROOT, "POST", `/halls/${A}/manager`, { body: { ...MANAGER } });
  assert.deepEqual([again.status, again.body.code], [409, "HAS_MANAGER"]);
  assert.equal((await call(ROOT, "PUT", `/halls/${A}/manager`, { body: { userId: EA } })).status, 200);
  const roles = (await call(ROOT, "GET", "/users", { hall: A })).body.users.map((u) => [u.firstName, u.role]).sort();
  assert.deepEqual(roles, [["מנהל", "employee"], ["עובד", "manager"]]);
  assert.equal((await call(ROOT, "PUT", `/halls/${A}/manager`, { body: { userId: MB } })).status, 400, "not a user of that hall");
  assert.equal((await call(ROOT, "PATCH", `/halls/${B}`, { body: { active: false } })).status, 200);
  const closed = await call(MB, "GET", "/hall");
  assert.deepEqual([closed.status, closed.body.code], [401, "HALL_INACTIVE"]);
  assert.equal((await call(ROOT, "GET", "/hall", { hall: B })).status, 200, "root still enters it");
});

test("hall details: any of its users saves them; the phone and business number are checked", async (t) => {
  const { server, call } = await startApp();
  t.after(() => server.close());
  const saved = await call(EA, "PUT", "/hall", { body: { name: "אולם אור", address: "הרצל 1, חיפה", phone: "04-1234567", businessNumber: "123456789" } });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.hall.name, "אולם אור");
  assert.equal((await call(MB, "GET", "/hall")).body.hall.name, "אולם ב", "the other hall is untouched");
  assert.equal((await call(MA, "PUT", "/hall", { body: { name: "x", businessNumber: "12-34" } })).body.field, "businessNumber");
  assert.equal((await call(MA, "PUT", "/hall", { body: { name: "x", phone: "12" } })).body.field, "phone");
});

test("logo: a new one replaces the old one (png then jpg); fakes and big files are refused; remove", async (t) => {
  const { server, call, dir } = await startApp();
  t.after(() => server.close());
  const png = await call(MA, "PUT", "/hall/logo", { raw: PNG, type: "image/png" });
  assert.deepEqual([png.status, png.body.hall.hasLogo, png.body.hall.logoVersion], [200, true, 1]);
  const jpg = await call(MA, "PUT", "/hall/logo", { raw: JPG, type: "image/jpeg" });
  assert.equal(jpg.body.hall.logoVersion, 2);
  assert.deepEqual(fs.readdirSync(path.join(dir, A)), ["logo.jpg"], "the old logo is gone");
  const got = await call(MA, "GET", "/hall/logo");
  assert.equal(got.headers.get("content-type"), "image/jpeg");
  assert.deepEqual(got.body, JPG);
  assert.equal((await call(MB, "GET", "/hall/logo")).status, 404, "another hall has none");
  const fake = await call(MA, "PUT", "/hall/logo", { raw: Buffer.from("not an image at all"), type: "image/png" });
  assert.deepEqual([fake.status, fake.body.code], [400, "INVALID_IMAGE"]);
  const big = await call(MA, "PUT", "/hall/logo", { raw: Buffer.concat([PNG, Buffer.alloc(1024 * 1024 + 10)]), type: "image/png" });
  assert.deepEqual([big.status, big.body.code], [413, "TOO_LARGE"]);
  assert.deepEqual(fs.readdirSync(path.join(dir, A)), ["logo.jpg"], "a refused upload keeps the logo");
  const removed = await call(MA, "DELETE", "/hall/logo");
  assert.equal(removed.body.hall.hasLogo, false);
  assert.deepEqual(fs.readdirSync(path.join(dir, A)), []);
});

test("the PDF's header: the hall's name, details and its own logo", () => {
  const html = documentHtml({ bookingNumber: 1, customer: {}, event: {}, pricing: {} }, [], {
    logo: "data:image/jpeg;base64,QUJD", hall: { name: "אולם אור", address: "הרצל 1", phone: "04-1234567", businessNumber: "123456789" },
  });
  assert.ok(html.includes("אולם אור"));
  assert.ok(html.includes("הרצל 1 · 04-1234567 · ע.מ. 123456789"));
  assert.ok(html.includes('src="data:image/jpeg;base64,QUJD"'));
});
