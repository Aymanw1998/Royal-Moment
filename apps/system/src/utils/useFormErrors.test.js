import { act, useState } from "react";
import { render, typeInto, click, settle } from "../testing/render";
import useFormErrors from "./useFormErrors";

let view, form;
function Demo() {
  const [v, set] = useState({ a: "", b: "" });
  form = useFormErrors({ a: v.a ? "" : "חסר א", b: v.b === "x" ? "" : "ב שגוי" });
  const input = (n) => <><input value={v[n]} {...form.field(n, `d-${n}`)} onChange={(e) => { form.touch(n); set({ ...v, [n]: e.target.value }); }} /><i id={`d-${n}-error`}>{form.errors[n]}</i></>;
  return <div>{input("a")}{input("b")}<button type="button">x</button></div>;
}
const q = (s) => view.container.querySelector(s);
const leave = (el) => act(async () => { el.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
beforeEach(async () => { view = await render(<Demo />); });
afterEach(async () => { await view.unmount(); });

test("saving shows every error at once and goes to the first; an error leaves once the field is right", async () => {
  expect(q("#d-a-error").textContent).toBe("");
  let ok;
  await act(async () => { ok = form.validate(); });
  expect(ok).toBe(false);
  expect(q("#d-a-error").textContent).toBe("חסר א");
  expect(q("#d-b-error").textContent).toBe("ב שגוי");
  expect(document.activeElement).toBe(q("[name=a]"));
  expect(q("[name=a]").getAttribute("aria-describedby")).toBe("d-a-error");
  await typeInto(q("[name=a]"), "1");
  expect(q("#d-a-error").textContent).toBe("");
  expect(q("[name=a]").getAttribute("aria-invalid")).toBeNull();
  expect(q("#d-b-error").textContent).toBe("ב שגוי");
});

test("leaving a field: checked only once it was edited, and not on the way to a button (the button would move)", async () => {
  await leave(q("[name=b]"));
  expect(q("#d-b-error").textContent).toBe("");
  await typeInto(q("[name=b]"), "y");
  expect(q("#d-b-error").textContent).toBe("");
  await act(async () => { q("button").dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })); });
  await leave(q("[name=b]"));
  expect(q("#d-b-error").textContent).toBe("");
  await act(async () => { q("[name=a]").dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })); });
  await leave(q("[name=b]"));
  expect(q("#d-b-error").textContent).toBe("ב שגוי");
});

test("the server's refusal shows at its field until it is edited; one with no such field is not taken", async () => {
  let taken;
  await act(async () => { taken = form.refuse({ field: "a", message: "תפוס" }); });
  await settle();
  expect(taken).toBe(true);
  expect(q("#d-a-error").textContent).toBe("תפוס");
  await typeInto(q("[name=a]"), "2");
  expect(q("#d-a-error").textContent).toBe("");
  await act(async () => { taken = form.refuse({ field: "zzz", message: "כללי" }); });
  expect(taken).toBe(false);
});

test("a page tag with the field's name (meta description) is not taken for the field", async () => {
  const meta = document.createElement("meta");
  meta.name = "a";
  document.head.appendChild(meta);
  await act(async () => { form.validate(); });
  expect(document.activeElement).toBe(q("[name=a]"));
  meta.name = "zzz";
  let taken;
  await act(async () => { taken = form.refuse({ field: "zzz", message: "כללי" }); });
  expect(taken).toBe(false);
  meta.remove();
});
