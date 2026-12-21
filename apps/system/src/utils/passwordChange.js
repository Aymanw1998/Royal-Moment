// The password forms (own change, reset by email). Mirrors the server
// (Entities/User/Auth.controller.js, MIN_PASSWORD); the server still decides.
export const MIN_PASSWORD_LENGTH = 8;

const lengthError = (password) => (String(password).length < MIN_PASSWORD_LENGTH ? "TOO_SHORT" : null);

// Null when the form may be sent, else an error code (auth.change.* / auth.forgot.*).
export function newPasswordError({ currentPassword, newPassword, confirmPassword } = {}) {
  if (!currentPassword || !newPassword) return "BAD_INPUT";
  const short = lengthError(newPassword);
  if (short) return short;
  if (newPassword === currentPassword) return "SAME";
  if (newPassword !== confirmPassword) return "MISMATCH";
  return null;
}

export function resetPasswordError({ newPassword, confirmPassword } = {}) {
  if (!newPassword) return "BAD_INPUT";
  const short = lengthError(newPassword);
  if (short) return short;
  if (newPassword !== confirmPassword) return "MISMATCH";
  return null;
}
