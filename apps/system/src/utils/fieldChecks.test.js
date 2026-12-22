import { idError, mobileError, phoneError } from "./fieldChecks";

test("an ID number: 5-9 digits with a valid check digit", () => {
  expect(idError("000000018")).toBe("");
  expect(idError("18")).toBe("מספר תעודת הזהות צריך להכיל 5 עד 9 ספרות");
  expect(idError("123456789")).toBe("מספר תעודת הזהות אינו תקין");
  expect(idError("")).toBe("יש להזין מספר תעודת זהות");
  expect(idError("", { optional: true })).toBe("");
});

test("a mobile: an Israeli 05X number, written any usual way", () => {
  for (const ok of ["0501234567", "050-123-4567", "+972 50 123 4567", "00972501234567", "\u200e050-1234567"]) expect(mobileError(ok)).toBe("");
  expect(mobileError("041234567")).toBe("יש להזין מספר נייד ישראלי, למשל 050-1234567");
  expect(mobileError("05012345")).toBe("יש להזין מספר נייד ישראלי, למשל 050-1234567");
  expect(mobileError("")).toBe("יש להזין מספר טלפון");
  expect(mobileError("", { optional: true })).toBe("");
});

test("a phone: an Israeli mobile, landline or 07X number", () => {
  for (const ok of ["0501234567", "04-1234567", "+972 4 123 4567", "077-1234567", "02 6234567"]) expect(phoneError(ok)).toBe("");
  for (const bad of ["01-1234567", "0612345678", "12345", "050-12345678", "abc"]) expect(phoneError(bad)).toBe("מספר הטלפון אינו תקין, למשל 050-1234567 או 04-1234567");
  expect(phoneError("", { optional: true })).toBe("");
});
