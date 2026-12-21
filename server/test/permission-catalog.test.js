const assert = require("node:assert/strict");
const test = require("node:test");
const catalog = require("../shared/permissions.json");
const { PERMISSION_TREE, IT_KEYS, can, effectivePermissions, checkRoleDefaults } = require("../utils/permissions");

test("the server reads the complete permission catalog", () => {
  assert.deepEqual(PERMISSION_TREE, catalog.tree);
  assert.deepEqual([...IT_KEYS], catalog.itKeys);
  assert.ok(catalog.tree.tasks.includes("manage"));
  assert.deepEqual(catalog.tree.rules, ["view", "edit"]);
});

test("new shared labels never grant access or make IT actions role defaults", () => {
  assert.ok(can(effectivePermissions({ role: "ادارة" }), "tasks.manage"));
  assert.ok(!can(effectivePermissions({ role: "مرشد" }), "tasks.manage"));
  assert.equal(checkRoleDefaults(["permissions.manage"]).ok, false);
  assert.equal(checkRoleDefaults(["unknown.manage"]).ok, false);
  assert.equal(checkRoleDefaults(["tasks.manage"]).ok, true);
});

// Users as lesson participants (owner, 2026-11-09): its own key, held by an
// admin through the lessons module and never by a guide or helper by default.
test("lessons.staffRoster exists with its label and is an admin default only", () => {
  assert.ok(catalog.tree.lessons.includes("staffRoster"));
  assert.equal(catalog.labels.ar.leaves.staffRoster, "إضافة موظفين كمشاركين");
  assert.ok(can(effectivePermissions({ role: "ادارة" }), "lessons.staffRoster"));
  assert.ok(!can(effectivePermissions({ role: "مرشد" }), "lessons.staffRoster"));
  assert.ok(!can(effectivePermissions({ role: "مساعد" }), "lessons.staffRoster"));
});

// Wall display screens (owner, 2026-11-12): its own section, granted in IT
// only; no role has it by default.
test("displays.manage exists with its labels and is nobody's default", () => {
  assert.deepEqual(catalog.tree.displays, ["manage"]);
  assert.equal(catalog.labels.ar.modules.displays, "شاشات العرض");
  assert.equal(catalog.labels.ar.leavesByModule.displays.manage, "إدارة شاشات العرض");
  for (const role of ["ادارة", "مرشد", "مساعد"]) assert.ok(!can(effectivePermissions({ role }), "displays.manage"));
  assert.ok(can(effectivePermissions({ role: "مرشد", permissionGrants: ["displays.manage"] }), "displays.manage"));
  assert.ok(can(effectivePermissions({}, { isSystem: true }), "displays.manage"));
});

test("displays.manage granted and then revoked is gone", () => {
  assert.ok(!can(effectivePermissions({ role: "ادارة", permissionGrants: ["displays.manage"], permissionRevokes: ["displays.manage"] }), "displays.manage"));
});
