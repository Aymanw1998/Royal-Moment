import { rememberSessionUser, getStoredUserId, getStoredUserTz, getStoredUserName, forgetSessionUser } from "./session";

beforeEach(() => window.localStorage.clear());

test("the signed-in user's id, ID number and name are stored for the pages to read", () => {
  rememberSessionUser({ id: "u1", tz: "123456782", firstName: "דנה", lastName: "כהן" });
  expect(getStoredUserId()).toBe("u1");
  expect(getStoredUserTz()).toBe("123456782");
  expect(getStoredUserName()).toBe("דנה כהן");
});

test("a missing user leaves the stored values alone", () => {
  rememberSessionUser({ id: "u1", tz: "1", firstName: "א", lastName: "ב" });
  rememberSessionUser(null);
  expect(getStoredUserId()).toBe("u1");
});

test("forgetting the user clears all three", () => {
  rememberSessionUser({ id: "u1", tz: "1", firstName: "א", lastName: "ב" });
  forgetSessionUser();
  expect([getStoredUserId(), getStoredUserTz(), getStoredUserName()]).toEqual(["", "", ""]);
});
