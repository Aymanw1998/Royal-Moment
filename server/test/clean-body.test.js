// server.cleanBody: text is HTML-escaped, but passwords reach bcrypt as typed
// on every route (a manager setting a user's password goes through /api/users).
const assert = require("node:assert/strict");
const test = require("node:test");
process.env.JWT_ACCESS_SECRET ||= "x";
process.env.JWT_REFRESH_SECRET ||= "y";
const { cleanBody } = require("../server");

const run = (path, body) => new Promise((resolve) => {
  const req = { path, url: path, body, query: {}, params: {} };
  cleanBody(req, {}, () => resolve(req.body));
});

test("passwords keep < and > on /api/users", async () => {
  const body = await run("/api/users/abc/password", { password: "Royal<26>Pass" });
  assert.equal(body.password, "Royal<26>Pass");
  const created = await run("/api/users", { firstName: "<b>דנה</b>", password: "a<b>c-Strong-1" });
  assert.equal(created.password, "a<b>c-Strong-1");
  assert.notEqual(created.firstName, "<b>דנה</b>");
});

test("catalog descriptions are stored as typed: React and the PDF escape when they show them", async () => {
  for (const path of ["/api/food-items", "/api/tables/abc", "/api/food-items/"]) {
    const body = await run(path, { description: "מנה <חריפה> & \"גדולה\"", unitPrice: 100 });
    assert.equal(body.description, "מנה <חריפה> & \"גדולה\"", path);
  }
  const other = await run("/api/food-itemsx", { description: "<b>" });
  assert.notEqual(other.description, "<b>");
});
