const test = require("node:test");
const assert = require("node:assert/strict");
const { actorRef, actorDisplayName, lockOwner, SYSTEM_ACTOR, SYSTEM_ACTOR_NAME } = require("../utils/actor");

const dana = { id: "a1", tz: "123456782", name: "דנה כהן" };

test("actorRef returns the given ref for a signed-in user", () => {
  assert.equal(actorRef(dana, "a1"), "a1");
});

test("actorRef names the system when there is no actor", () => {
  assert.equal(actorRef(null, "x"), SYSTEM_ACTOR);
});

test("actorDisplayName is the full name, or the system name without an actor", () => {
  assert.equal(actorDisplayName(dana), "דנה כהן");
  assert.equal(actorDisplayName(null), SYSTEM_ACTOR_NAME);
  assert.equal(SYSTEM_ACTOR_NAME, "המערכת");
});

test("lockOwner names the user to others", () => {
  assert.deepEqual(lockOwner(dana), { name: "דנה כהן" }, "the name only: the ID number is optional and private");
  assert.deepEqual(lockOwner(null), { name: SYSTEM_ACTOR_NAME });
});

test("the root user (systemAdmin) is never named to others: no name in locks or on screens", () => {
  const root = { ...dana, hidden: true };
  assert.deepEqual(lockOwner(root), { name: "" });
  assert.equal(actorDisplayName(root), "");
  const { shownName } = require("../utils/actor");
  assert.equal(shownName(root), "");
  assert.equal(shownName(dana), "דנה כהן");
});

test("a save by the root user leaves no name behind (a stale answer then says 'another user')", () => {
  const { editorStamp } = require("../middleware/lockGuard");
  assert.deepEqual(editorStamp({ actor: { id: "r1", name: "שורש", hidden: true } }), { updatedBy: "r1" });
  assert.deepEqual(editorStamp({ actor: { id: "a1", name: "דנה כהן" } }), { updatedBy: "a1", updatedByName: "דנה כהן" });
});
