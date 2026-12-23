import { birthDateError, emailError, idError, mobileError, passwordError, phoneError, priceError, textError, userErrors } from "./fieldChecks";

test("an ID number: 5-9 digits with a valid check digit", () => {
  for (const ok of ["000000018", "00001-8", "12345678-2", " 123 456 782 "]) expect(idError(ok)).toBe("");
  expect(idError("000000000")).toBe("מספר תעודת הזהות אינו תקין");
  expect(idError("18")).toBe("מספר תעודת הזהות צריך להכיל 5 עד 9 ספרות");
  expect(idError("123456789")).toBe("מספר תעודת הזהות אינו תקין");
  expect(idError("")).toBe("יש להזין מספר תעודת זהות");
  expect(idError("", { optional: true })).toBe("");
});

test("a mobile: an Israeli 05X number, written any usual way", () => {
  for (const ok of ["0501234567", "050-123-4567", "+972 50 123 4567", "00972501234567", "\u200e050-1234567"]) expect(mobileError(ok)).toBe("");
  expect(mobileError("041234567")).toBe("יש להזין מספר נייד ישראלי, למשל 050-123-4567");
  expect(mobileError("05012345")).toBe("יש להזין מספר נייד ישראלי, למשל 050-123-4567");
  expect(mobileError("")).toBe("יש להזין מספר טלפון");
  expect(mobileError("", { optional: true })).toBe("");
});

test("a phone: an Israeli mobile, landline or 07X number", () => {
  for (const ok of ["0501234567", "04-1234567", "+972 4 123 4567", "077-1234567", "02 6234567"]) expect(phoneError(ok)).toBe("");
  for (const bad of ["01-1234567", "0612345678", "12345", "050-12345678", "abc"]) expect(phoneError(bad)).toBe("מספר הטלפון אינו תקין, למשל 050-123-4567 או 04-123-4567");
  expect(phoneError("", { optional: true })).toBe("");
});

test("text, email, birth date, password and prices: each message says what to enter", () => {
  expect(textError(" ", "שם פרטי", { max: 5 })).toBe("יש להזין שם פרטי");
  expect(textError("", "עיר", { max: 5, optional: true })).toBe("");
  expect(textError("אבגדהו", "עיר", { max: 5, optional: true })).toBe("עד 5 תווים (הוזנו 6)");
  expect(emailError("")).toBe("");
  expect(emailError("", { optional: false })).toBe("יש להזין כתובת אימייל");
  expect(emailError("a@b")).toBe("כתובת האימייל אינה תקינה, למשל name@example.com");
  expect(emailError("a@b.co")).toBe("");
  expect(birthDateError("2999-01-01")).toBe("תאריך הלידה לא יכול להיות בעתיד");
  expect(birthDateError("")).toBe("");
  expect(passwordError("")).toBe("יש להזין סיסמה");
  expect(passwordError("1234567")).toBe("הסיסמה צריכה להכיל לפחות 8 תווים (הוזנו 7)");
  expect(passwordError("12345678")).toBe("");
  expect(priceError("", "מחיר")).toBe("יש להזין מחיר");
  expect(priceError("-3", "מחיר")).toBe("מחיר לא יכול להיות שלילי");
  expect(priceError("abc", "מחיר")).toBe("יש להזין מחיר במספרים, למשל 1200 או 45.50");
  expect(priceError("1000001", "מחיר")).toBe("אפשר להזין עד 1,000,000 ₪");
  expect(priceError("0", "סכום", { positive: true })).toBe("סכום צריך להיות גדול מאפס");
  expect(priceError("0", "מחיר")).toBe("");
});

test("a user: full name, ID number and (for a new one) a password are required; all wrong ones together, in the form's order", () => {
  const empty = { tz: "", firstName: "", lastName: "", phone: "", email: "", birth_date: "", gender: "", city: "", street: "", password: "" };
  const found = userErrors(empty, { isNew: true });
  expect(Object.keys(found).filter((k) => found[k])).toEqual(["tz", "firstName", "lastName", "password"]);
  expect(userErrors(empty).password).toBeUndefined();
});
