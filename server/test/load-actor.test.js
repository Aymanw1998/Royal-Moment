const test = require("node:test");
const assert = require("node:assert/strict");
const { createLoadActor: make } = require("../middleware/loadActor");
const HALL = "a".repeat(24);
const createLoadActor = (deps) => make({ halls: { findById: async (id) => (id === HALL ? { _id: HALL, active: true } : null) }, ...deps });

const users = (rows) => ({ findById: async (id) => rows.find((u) => String(u._id) === String(id)) || null });

const dana = { _id: "u1", tz: "123456782", firstName: "דנה", lastName: "כהן", email: "d@example.com", active: true, credentialVersion: 1, password: "hash", hallId: HALL, role: "manager" };

const run = async (loadActor, user) => {
  const req = { user };
  const res = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  let nextCalled = false;
  await loadActor(req, res, () => { nextCalled = true; });
  return { req, res, nextCalled };
};

test("loadActor sets req.actor for an active user", async () => {
  const { req, nextCalled } = await run(createLoadActor({ users: users([dana]) }), { id: "u1", cv: 1 });
  assert.equal(nextCalled, true);
  assert.deepEqual(req.actor, { id: "u1", phone: "", tz: "123456782", firstName: "דנה", lastName: "כהן", name: "דנה כהן", email: "d@example.com", credentialVersion: 1, notify: {}, preferences: {}, root: false, role: "manager", hallId: HALL });
});

test("loadActor rejects inactive user", async () => {
  const { res, nextCalled } = await run(createLoadActor({ users: users([{ ...dana, active: false }]) }), { id: "u1", cv: 1 });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.code, "USER_NOT_FOUND");
});

test("loadActor rejects missing user", async () => {
  const { res, nextCalled } = await run(createLoadActor({ users: users([]) }), { id: "u1", cv: 1 });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.code, "USER_NOT_FOUND");
});

test("loadActor rejects token older than credentialVersion", async () => {
  const { res, nextCalled } = await run(createLoadActor({ users: users([{ ...dana, credentialVersion: 2 }]) }), { id: "u1", cv: 1 });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.code, "SESSION_ENDED");
});

test("loadActor answers 500 when the database fails", async () => {
  const broken = { findById: async () => { throw new Error("db down"); } };
  const { res, nextCalled } = await run(createLoadActor({ users: broken }), { id: "u1", cv: 1 });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 500);
});

test("loadActor marks the root user (systemAdmin) hidden; others are not", async () => {
  const root = { ...dana, _id: "r1", systemAdmin: true };
  const { req } = await run(createLoadActor({ users: users([root]) }), { id: "r1", cv: 1 });
  assert.equal(req.actor.hidden, true);
  assert.equal(req.actor.name, "דנה כהן", "the user still sees their own name");
  const plain = await run(createLoadActor({ users: users([dana]) }), { id: "u1", cv: 1 });
  assert.equal("hidden" in plain.req.actor, false);
});
