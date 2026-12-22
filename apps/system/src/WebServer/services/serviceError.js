// A refused or failed request as an Error the screens can show: the server's
// Hebrew message, its code, and the field it names (for a form).
export function serviceError(err) {
  const data = err?.response?.data || {};
  const message = data.message || (err?.response ? "אירעה שגיאה. נסו שוב" : "אין חיבור לשרת. נסו שוב");
  return Object.assign(new Error(message), { ...(data.conflict && { conflict: data.conflict }), code: data.code || "", field: data.field || "", part: data.part || "", status: err?.response?.status || 0 });
}

export async function call(request) {
  try {
    return (await request()).data;
  } catch (err) {
    throw serviceError(err);
  }
}
