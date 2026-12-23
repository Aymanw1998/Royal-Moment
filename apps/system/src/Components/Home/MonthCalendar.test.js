import { I18nProvider } from "../../i18n/I18nContext";
import { render, click, byText } from "../../testing/render";
import MonthCalendar from "./MonthCalendar";

const ev = (id, date, startTime, name, status = "approved") => ({ id, bookingNumber: 100000 + Number(id), customerName: name, eventType: "חתונה", date, startTime, endTime: "23:00", status, guests: 100 });
const EVENTS = [ev("1", "2026-12-24", "12:00", "כהן"), ev("2", "2026-12-24", "18:00", "לוי", "pending"), ev("3", "2026-12-24", "20:00", "מזרחי"), ev("4", "2026-12-10", "19:00", "פרץ")];

let view;
const open = async (props = {}) => {
  const handlers = { onSelect: jest.fn(), onMonthChange: jest.fn(), onOpen: jest.fn() };
  view = await render(<I18nProvider><MonthCalendar month="2026-12" today="2026-12-21" selected="2026-12-21" events={EVENTS} {...handlers} {...props} /></I18nProvider>);
  return handlers;
};
const cell = (date) => view.container.querySelector(`[data-date="${date}"]`);
afterEach(async () => { await view.unmount(); });

test("the month, Sunday first (the right-hand column in RTL), today and the selected day marked", async () => {
  await open({ selected: "2026-12-24" });
  expect(view.container.querySelector("h2").textContent).toBe("12/2026");
  expect([...view.container.querySelectorAll("[role=columnheader]")].map((h) => h.textContent)).toEqual(["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"]);
  expect(view.container.querySelectorAll("[role=gridcell]")).toHaveLength(35);
  expect(cell("2026-12-21").getAttribute("aria-current")).toBe("date");
  expect(cell("2026-12-24").getAttribute("aria-selected")).toBe("true");
  expect(cell("2026-11-29").className).toMatch(/outside/);
});

test("a day shows two events with time and name, then +N", async () => {
  await open();
  const busy = cell("2026-12-24");
  const shown = [...busy.querySelectorAll("[data-event]")].map((b) => b.textContent);
  expect(shown).toEqual(["12:00 כהן", "18:00 לוי"]);
  expect(busy.querySelector("[dir=ltr]").textContent).toBe("+1");
  expect(busy.textContent).toContain("+1");
  expect(busy.querySelector("[data-event='2']").className).toMatch(/pending/);
});

test("clicking an event opens it; clicking a day selects it", async () => {
  const h = await open();
  await click(cell("2026-12-10").querySelector("[data-event]"));
  expect(h.onOpen).toHaveBeenCalledWith(EVENTS[3]);
  expect(h.onSelect).not.toHaveBeenCalled();
  await click(cell("2026-12-15").querySelector("button"));
  expect(h.onSelect).toHaveBeenCalledWith("2026-12-15");
  await click(byText(cell("2026-12-24"), "+1"));
  expect(h.onSelect).toHaveBeenLastCalledWith("2026-12-24");
});

test("a month picker (01–12) and a year picker from this year to 20 years ahead", async () => {
  const h = await open({ month: "2027-03" });
  const { act } = require("react");
  const month = view.container.querySelector("select[aria-label='חודש']");
  expect([...month.options].map((o) => o.textContent)).toEqual(["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"]);
  expect(month.value).toBe("03");
  await act(async () => { month.value = "11"; month.dispatchEvent(new Event("change", { bubbles: true })); });
  expect(h.onMonthChange).toHaveBeenLastCalledWith("2027-11");
  const years = [...view.container.querySelector("select[aria-label='שנה']").options].map((o) => Number(o.value));
  expect(years[0]).toBe(2026);
  expect(years.at(-1)).toBe(2046);
  expect(years).toHaveLength(21);
});

test("next, previous, a year and today", async () => {
  const h = await open({ month: "2027-03" });
  await click(view.container.querySelector("button[aria-label='החודש הבא']"));
  expect(h.onMonthChange).toHaveBeenLastCalledWith("2027-04");
  await click(view.container.querySelector("button[aria-label='החודש הקודם']"));
  expect(h.onMonthChange).toHaveBeenLastCalledWith("2027-02");
  const year = view.container.querySelector("select[aria-label='שנה']");
  const { act } = require("react");
  await act(async () => { year.value = "2028"; year.dispatchEvent(new Event("change", { bubbles: true })); });
  expect(h.onMonthChange).toHaveBeenLastCalledWith("2028-03");
  await click(byText(view.container, "היום"));
  expect(h.onMonthChange).toHaveBeenLastCalledWith("2026-12");
  expect(h.onSelect).toHaveBeenLastCalledWith("2026-12-21");
});

test("the arrows are drawings pointing outward: a typed < or > is mirrored by the browser in a right-to-left page", async () => {
  view = await render(<I18nProvider><MonthCalendar month="2026-12" today="2026-12-23" onSelect={() => {}} onMonthChange={() => {}} onOpen={() => {}} /></I18nProvider>);
  const [prev, next] = ["החודש הקודם", "החודש הבא"].map((name) => view.container.querySelector(`button[aria-label='${name}']`));
  for (const button of [prev, next]) expect(button.textContent).toBe("");
  // Each path starts at the arrow's back and goes to its tip: x grows to the right.
  const goes = (button) => { const [, x, dx] = /^M(\d+) \d+l(-?\d+)/.exec(button.querySelector("path").getAttribute("d")); return [Number(x), Number(dx)]; };
  expect(goes(prev)[1]).toBeGreaterThan(0); // the right-hand button points right
  expect(goes(next)[1]).toBeLessThan(0); // the left-hand button points left
});

test("the month and the year are picked in the title itself, between the arrows, left to right: MM/YYYY", async () => {
  const h = await open();
  const nav = view.container.querySelector("button[aria-label='החודש הקודם']").parentElement;
  const picker = nav.children[1];
  expect(picker.getAttribute("dir")).toBe("ltr");
  expect([...picker.children].map((el) => (el.tagName === "SELECT" ? el.value : el.textContent))).toEqual(["12", "/", "2026"]);
  expect(view.container.querySelectorAll("select")).toHaveLength(2); // shown once, not again beside it
  const { act } = require("react");
  const [month, year] = picker.querySelectorAll("select");
  await act(async () => { month.value = "05"; month.dispatchEvent(new Event("change", { bubbles: true })); });
  expect(h.onMonthChange).toHaveBeenLastCalledWith("2026-05");
  await act(async () => { year.value = "2030"; year.dispatchEvent(new Event("change", { bubbles: true })); });
  expect(h.onMonthChange).toHaveBeenLastCalledWith("2030-12");
});
