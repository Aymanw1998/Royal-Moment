const assert = require("node:assert/strict");
const test = require("node:test");
const { normalizePhone, israeliPhone, showPhone } = require("../utils/phone");

test("a mobile written any usual way is stored as +972XXXXXXXXX", () => {
  for (const input of ["0512345678", "051-234-5678", " 051 234 5678 ", "+972512345678", "+972 51 234 5678", "972512345678", "(051) 2345678",
    "+972 051-234-5678", "00972512345678", "\u200e051-234-5678\u200f", "\u202a+972 51 234 5678\u202c", "\u2066051.234.5678\u2069"]) {
    assert.equal(normalizePhone(input), "+972512345678", input);
  }
});

test("not a mobile: refused", () => {
  for (const input of ["0401234567", "041234567", "05012345", "050123456789", "", null, undefined, {}, ["0501234567"], 501234567, "05O1234567", "050-123-456a"]) {
    assert.equal(normalizePhone(input), "", JSON.stringify(input));
  }
});

test("any Israeli number: a landline and 07X too; other prefixes are refused", () => {
  for (const [input, stored] of [["04-812-3456", "+97248123456"], ["+972 4 812 3456", "+97248123456"], ["00972-77-1234567", "+972771234567"], ["051-234-5678", "+972512345678"]]) {
    assert.equal(israeliPhone(input), stored, input);
  }
  for (const input of ["01-1234567", "0612345678", "050-12345678", "12345", "abc", ""]) assert.equal(israeliPhone(input), "", input);
});

test("shown the local way, however it is stored; what is not a phone is left as it is", () => {
  for (const [stored, shown] of [["+972512345678", "051-234-5678"], ["0512345678", "051-234-5678"], ["+97248123456", "04-812-3456"], ["+972771234567", "077-123-4567"], ["", ""], [undefined, ""], ["*2700", "*2700"]]) {
    assert.equal(showPhone(stored), shown);
  }
});
