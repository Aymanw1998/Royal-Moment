// Root's halls (a hall with its manager, in one save), the users of each
// hall, the hall's details and its logo, and the PDF's header.
const test = require("node:test");
const assert = require("node:assert/strict");
const os = require("node:os");
const fs = require("node:fs");
const path = require("node:path");
const bcrypt = require("bcryptjs");

const { useApp } = require("./helpers/app");
const { createHallLogo, hallLogo } = require("../services/hallLogo");
const { documentHtml } = require("../services/bookingDocument");
const { User, UserModelDef } = require("../Entities/Users/user.model");
const { Hall } = require("../Entities/Halls/hall.model");

const app = useApp(test);

const A = "a".repeat(24), B = "b".repeat(24);
const hash = bcrypt.hashSync("Old-Password-1", 4);
const person = (id, extra) => ({ _id: id, tz: "", phone: "", firstName: id, lastName: "", password: hash, active: true, credentialVersion: 0, ...extra });
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("png-body")]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("jpg-body")]);
const MANAGER = { firstName: "רונית", lastName: "לוי", phone: "052-765-4321", tz: "000000018", password: "Strong-Pass-1" };

// Two halls with their people, two events in hall A; the logo files go to a
// new temporary folder.
async function startApp() {
  await app.clear();
  // tz and phone are unique only when present (as in production): these rows have none.
  await app.putUsers([
    person("e".repeat(24), { systemAdmin: true }),
    person("1".repeat(24), { hallId: A, role: "manager", firstName: "מנהל", lastName: "א" }),
    person("2".repeat(24), { hallId: A, role: "employee", firstName: "עובד", lastName: "א" }),
    person("3".repeat(24), { hallId: B, role: "manager", firstName: "מנהל", lastName: "ב" }),
  ].map(({ tz, phone, ...u }) => u));
  await app.putHalls([{ _id: A, name: "אולם א" }, { _id: B, name: "אולם ב" }]);
  const { BookingModelDef } = require("../Entities/Bookings/booking.model");
  for (const n of [1, 2]) await BookingModelDef.forHall(A).create({ bookingNumber: 100000 + n, status: "draft" });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "halls-"));
  const logos = createHallLogo({ dir });
  for (const name of ["save", "read", "remove", "dataUrl"]) app.swap(hallLogo, name, logos[name]);
  const call = async (as, method, url, { body, hall, raw, type } = {}) => {
    const res = await app.call(method, "/api" + url, { as: await app.as(as), hall, body, raw, headers: raw ? { "content-type": type } : {} });
    return { ...res, body: res.body ?? res.buffer };
  };
  const server = { close() {} };
  const users = { find: (filter) => UserModelDef.findOne(filter), byId: (id) => UserModelDef.findById(id) };
  const halls = { count: () => Hall.countDocuments({}) };
  return { server, call, users, halls, dir };
}
const ROOT = "e".repeat(24), MA = "1".repeat(24), EA = "2".repeat(24), MB = "3".repeat(24);

test("users: a manager sees only their hall's users; a new user is an employee of that hall; an employee gets 403", async (t) => {
  if (!app.available(t)) return;
  const { server, call, users } = await startApp();
  t.after(() => server.close());
  const list = await call(MA, "GET", "/users");
  assert.deepEqual(list.body.users.map((u) => [u.firstName, u.role]).sort(), [["מנהל", "manager"], ["עובד", "employee"]]);
  assert.equal((await call(MA, "GET", `/users/${MB}`)).status, 404, "another hall's user");
  assert.equal((await call(MA, "GET", `/users/${ROOT}`)).status, 404, "root");
  const made = await call(MA, "POST", "/users", { body: { ...MANAGER, role: "manager", hallId: B } });
  assert.equal(made.status, 201);
  const stored = await users.byId(made.body.user.id);
  assert.deepEqual([stored.hallId, stored.role], [A, "employee"]);
  assert.equal((await call(EA, "GET", "/users")).status, 403);
  assert.equal((await call(MA, "PUT", `/users/${MA}`, { body: { active: false } })).status, 409, "not oneself");
  assert.deepEqual((await call(ROOT, "GET", "/users", { hall: B })).body.users.map((u) => u.id), [MB], "root inside a hall");
});

test("halls: root lists them, makes a hall with its manager in one save, who then signs in to an empty hall", async (t) => {
  if (!app.available(t)) return;
  const { server, call, users, halls } = await startApp();
  t.after(() => server.close());
  const list = (await call(ROOT, "GET", "/halls")).body.halls;
  assert.deepEqual(list.map((h) => [h.name, h.manager?.name, h.bookings]), [["אולם א", "מנהל א", 2], ["אולם ב", "מנהל ב", 0]]);
  const made = await call(ROOT, "POST", "/halls", { body: { hall: { name: "אולם ג" }, manager: MANAGER } });
  assert.equal(made.status, 201);
  const manager = await users.find({ tz: MANAGER.tz });
  assert.deepEqual([manager.hallId, manager.role], [made.body.hall.id, "manager"]);
  const signedIn = await call(String(manager._id), "GET", "/users");
  assert.deepEqual(signedIn.body.users.map((u) => u.tz), [MANAGER.tz]);
  assert.equal((await call(MA, "GET", "/halls")).status, 404, "to a hall's user the route does not exist");
  // A manager who cannot be made leaves no hall behind.
  const before = await halls.count();
  const refused = await call(ROOT, "POST", "/halls", { body: { hall: { name: "אולם ד" }, manager: { ...MANAGER, phone: "053-111-2222" } } });
  assert.deepEqual([refused.status, refused.body.part, refused.body.field], [409, "manager", "tz"]);
  assert.equal(await halls.count(), before);
  assert.equal((await call(ROOT, "POST", "/halls", { body: { hall: { name: "" }, manager: MANAGER } })).body.field, "name");
});

test("halls: one manager each; root deactivates a hall, and its users are refused", async (t) => {
  if (!app.available(t)) return;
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
  if (!app.available(t)) return;
  const { server, call } = await startApp();
  t.after(() => server.close());
  const saved = await call(EA, "PUT", "/hall", { body: { name: "אולם אור", address: "הרצל 1, חיפה", phone: "04-1234567", businessNumber: "123456789" } });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.hall.name, "אולם אור");
  assert.equal(saved.body.hall.phone, "+97241234567");
  assert.equal((await call(MB, "GET", "/hall")).body.hall.name, "אולם ב", "the other hall is untouched");
  assert.equal((await call(MA, "PUT", "/hall", { body: { name: "x", businessNumber: "12-34" } })).body.field, "businessNumber");
  assert.equal((await call(MA, "PUT", "/hall", { body: { name: "x", phone: "12" } })).body.field, "phone");
  assert.equal((await call(MA, "PUT", "/hall", { body: { name: "x", phone: "061234567" } })).body.field, "phone", "not an Israeli prefix");
});

test("logo: a new one replaces the old one (png then jpg); fakes and big files are refused; remove", async (t) => {
  if (!app.available(t)) return;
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
    logo: "data:image/jpeg;base64,QUJD", hall: { name: "אולם אור", address: "הרצל 1", phone: "+97241234567", businessNumber: "123456789" },
  });
  assert.ok(html.includes("אולם אור"));
  assert.ok(html.includes("הרצל 1 · 04-123-4567 · ע.מ. 123456789"));
  assert.ok(html.includes('src="data:image/jpeg;base64,QUJD"'));
});
