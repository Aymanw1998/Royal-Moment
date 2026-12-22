const test = require("node:test");
const assert = require("node:assert/strict");
const { createLoadActor, requireHall, requireManager, requireRoot } = require("../middleware/loadActor");
const { useApp } = require("./helpers/app");
const { User, UserModelDef } = require("../Entities/Users/user.model");
const { Hall, HallModelDef } = require("../Entities/Halls/hall.model");

const app = useApp(test);
// Hall A, hall B (deactivated), and their people, on a real test database.
const A = "a".repeat(24), B = "b".repeat(24);
const ID = { m1: "1".repeat(24), e1: "2".repeat(24), x1: "3".repeat(24), n1: "4".repeat(24), r1: "5".repeat(24) };
const people = [
  { _id: ID.m1, firstName: "מ", lastName: "נהל", active: true, credentialVersion: 0, hallId: A, role: "manager" },
  { _id: ID.e1, firstName: "ע", lastName: "ובד", active: true, credentialVersion: 0, hallId: A, role: "employee" },
  { _id: ID.x1, firstName: "ב", lastName: "מושבת", active: true, credentialVersion: 0, hallId: B, role: "manager" },
  { _id: ID.n1, firstName: "ב", lastName: "לי", active: true, credentialVersion: 0 },
  { _id: ID.r1, firstName: "ר", lastName: "וט", active: true, credentialVersion: 0, systemAdmin: true },
];
test.beforeEach(async () => {
  if (!app.ready()) return;
  await Promise.all([User.deleteMany({}), Hall.deleteMany({})]);
  await app.putHalls([{ _id: A, name: "א" }, { _id: B, name: "ב", active: false }]);
  await app.putUsers(people);
});
const res = () => ({ statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });
async function run(name, headers = {}) {
  const req = { user: { id: ID[name], cv: 0 }, headers }, out = res();
  let next = false;
  await createLoadActor({ users: UserModelDef, halls: HallModelDef })(req, out, () => { next = true; });
  return { req, res: out, next };
}
const through = (mw, req) => { const out = res(); let next = false; mw(req, out, () => { next = true; }); return { res: out, next }; };

test("a hall user works in their own hall; a hall header from them is ignored", async (t) => {
  if (!app.available(t)) return;
  const { req, next } = await run("m1", { "x-hall-id": B });
  assert.equal(next, true);
  assert.equal(req.hallId, A);
  assert.equal(req.hall.name, "א");
  assert.equal(req.actor.role, "manager");
  assert.equal(req.actor.root, false);
});

test("root works in the hall it names; an unknown or malformed hall is 404; no hall is 409 on hall routes", async (t) => {
  if (!app.available(t)) return;
  const inside = await run("r1", { "x-hall-id": A });
  assert.equal(inside.req.hallId, A);
  assert.equal(inside.req.actor.root, true);
  for (const bad of ["c".repeat(24), "nope"]) {
    const r = await run("r1", { "x-hall-id": bad });
    assert.equal(r.next, false);
    assert.deepEqual([r.res.statusCode, r.res.body.code], [404, "HALL_NOT_FOUND"]);
  }
  const none = await run("r1");
  assert.equal(none.next, true);
  assert.equal(none.req.hallId, "");
  const blocked = through(requireHall, none.req);
  assert.deepEqual([blocked.next, blocked.res.statusCode, blocked.res.body.code], [false, 409, "NO_HALL"]);
  assert.equal(through(requireHall, inside.req).next, true);
});

test("a deactivated hall: its users are refused (401 HALL_INACTIVE); root may still enter it", async (t) => {
  if (!app.available(t)) return;
  const user = await run("x1");
  assert.deepEqual([user.next, user.res.statusCode, user.res.body.code], [false, 401, "HALL_INACTIVE"]);
  assert.equal(user.res.body.message, "האולם אינו פעיל");
  const root = await run("r1", { "x-hall-id": B });
  assert.equal(root.next, true);
});

test("a user with no hall cannot sign in", async (t) => {
  if (!app.available(t)) return;
  const r = await run("n1");
  assert.deepEqual([r.next, r.res.statusCode, r.res.body.code], [false, 401, "USER_NOT_FOUND"]);
});

test("manager-only and root-only routes", async (t) => {
  if (!app.available(t)) return;
  const manager = (await run("m1")).req, employee = (await run("e1")).req, root = (await run("r1", { "x-hall-id": A })).req;
  const no = through(requireManager, employee);
  assert.deepEqual([no.next, no.res.statusCode, no.res.body.code], [false, 403, "FORBIDDEN"]);
  assert.equal(through(requireManager, manager).next, true);
  assert.equal(through(requireManager, root).next, true);
  const hidden = through(requireRoot, manager);
  assert.deepEqual([hidden.next, hidden.res.statusCode, hidden.res.body.code], [false, 404, "NOT_FOUND"]);
  assert.equal(through(requireRoot, root).next, true);
});
