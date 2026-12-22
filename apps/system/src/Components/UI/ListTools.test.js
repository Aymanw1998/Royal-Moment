import { useState } from "react";
import { render, click, typeInto, settle } from "../../testing/render";
import { act } from "react";
import { ListTabs, SearchField } from "./ListTools";

let view;
afterEach(async () => { await view.unmount(); });
function Demo({ onChange = () => {} }) {
  const [tab, setTab] = useState("a");
  return <ListTabs label="תצוגה" value={tab} onChange={(k) => { setTab(k); onChange(k); }} tabs={[{ key: "a", label: "פעילים", count: 2 }, { key: "b", label: "מושבתים", count: 0 }]} />;
}

test("tabs as in Tamheed: a tab list, the chosen one marked, a count on each, arrows move", async () => {
  const seen = [];
  view = await render(<Demo onChange={(k) => seen.push(k)} />);
  const tabs = () => [...view.container.querySelectorAll('[role="tab"]')];
  expect(view.container.querySelector('[role="tablist"]').getAttribute("aria-label")).toBe("תצוגה");
  expect(tabs().map((t) => t.getAttribute("aria-selected"))).toEqual(["true", "false"]);
  expect(tabs()[0].textContent).toBe("פעילים2");
  await click(tabs()[1]);
  expect(tabs().map((t) => t.getAttribute("aria-selected"))).toEqual(["false", "true"]);
  await act(async () => { tabs()[1].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })); });
  await settle();
  expect(seen).toEqual(["b", "a"]);
});

test("free search: a search box with its label, always shown", async () => {
  const typed = [];
  view = await render(<SearchField label="חיפוש" placeholder="שם או טלפון" value="" onChange={(v) => typed.push(v)} />);
  const input = view.container.querySelector('input[type="search"]');
  expect(input.getAttribute("aria-label")).toBe("חיפוש");
  expect(input.getAttribute("placeholder")).toBe("שם או טלפון");
  await typeInto(input, "כהן");
  expect(typed).toEqual(["כהן"]);
});
