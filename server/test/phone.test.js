const assert = require("node:assert/strict");
const test = require("node:test");
const { normalizePhone } = require("../utils/phone");

test("normalizePhone: Israeli mobile numbers in any common form → 05XXXXXXXX", () => {
  for (const input of ["0501234567", "050-123-4567", " 050 123 4567 ", "+972 50 123 4567", "972501234567", "+972-50-1234567", "(050) 1234567"]) {
    assert.equal(normalizePhone(input), "0501234567", input);
  }
});

test("normalizePhone: anything else → empty", () => {
  for (const input of ["0401234567", "05012345", "050123456789", "", null, undefined, {}, ["0501234567"], 501234567, "05O1234567"]) {
    assert.equal(normalizePhone(input), "", JSON.stringify(input));
  }
});


test("pasted numbers: direction marks, a kept 0 after 972, a 00 prefix", () => {
  assert.equal(normalizePhone("+972 050-123-4567"), "0501234567");
  assert.equal(normalizePhone("00972501234567"), "0501234567");
  assert.equal(normalizePhone("\u200e050-123-4567\u200f"), "0501234567");
  assert.equal(normalizePhone("\u202a+972 50 123 4567\u202c"), "0501234567");
  assert.equal(normalizePhone("\u2066050.123.4567\u2069"), "0501234567");
  assert.equal(normalizePhone("050-123-456a"), "");
});
