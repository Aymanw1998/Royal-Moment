// The form field of this name; not another tag that has a name (<meta name="description">).
export const fieldNamed = (name) => [...document.getElementsByName(name)].find((el) => /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) || null;

// After a failed save: bring the first wrong field into view, focus it and
// give it a short shake (package B, 2026-11-08). `names` are field names in
// page order; the first one found in the page wins.
export function revealFirstError(names) {
  for (const name of names) {
    const field = fieldNamed(name);
    if (!field) continue;
    field.setAttribute("aria-invalid", "true");
    if (typeof field.scrollIntoView === "function") field.scrollIntoView({ behavior: "smooth", block: "center" });
    if (typeof field.focus === "function") field.focus({ preventScroll: true });
    field.classList.remove("field-shake");
    void field.offsetWidth;
    field.classList.add("field-shake");
    setTimeout(() => field.classList.remove("field-shake"), 500);
    return field;
  }
  return null;
}
