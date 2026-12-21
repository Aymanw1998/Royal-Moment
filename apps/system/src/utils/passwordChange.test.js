import { newPasswordError, resetPasswordError, MIN_PASSWORD_LENGTH } from "./passwordChange";

test("the new password mirrors the server rule: at least 8 characters, confirmed", () => {
  expect(MIN_PASSWORD_LENGTH).toBe(8);
  const base = { currentPassword: "old-pass-1", newPassword: "brand-new-9", confirmPassword: "brand-new-9" };
  expect(newPasswordError(base)).toBe(null);
  expect(newPasswordError({ ...base, currentPassword: "" })).toBe("BAD_INPUT");
  expect(newPasswordError({ ...base, newPassword: "1234567", confirmPassword: "1234567" })).toBe("TOO_SHORT");
  expect(newPasswordError({ ...base, newPassword: "12345678", confirmPassword: "12345678" })).toBe(null);
  expect(newPasswordError({ ...base, newPassword: "old-pass-1", confirmPassword: "old-pass-1" })).toBe("SAME");
  expect(newPasswordError({ ...base, confirmPassword: "other-pass-9" })).toBe("MISMATCH");
});

test("the reset form has the same rule without a current password", () => {
  expect(resetPasswordError({ newPassword: "brand-new-9", confirmPassword: "brand-new-9" })).toBe(null);
  expect(resetPasswordError({ newPassword: "", confirmPassword: "" })).toBe("BAD_INPUT");
  expect(resetPasswordError({ newPassword: "short", confirmPassword: "short" })).toBe("TOO_SHORT");
  expect(resetPasswordError({ newPassword: "brand-new-9", confirmPassword: "x" })).toBe("MISMATCH");
});
