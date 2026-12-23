import { act } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { I18nProvider } from "../../i18n/I18nContext";
import { ConfirmProvider } from "../Provides/ConfirmContext";
import { render, click, settle, typeInto, byText } from "../../testing/render";

jest.mock("react-router-dom", () => jest.requireActual("react-router"));
const mockApi = { list: jest.fn(), get: jest.fn(), create: jest.fn(), update: jest.fn(), remove: jest.fn() };
jest.mock("../../WebServer/services/catalog", () => ({ catalogApi: () => mockApi }));
jest.mock("../../locks/useLiveRefresh", () => jest.fn());
jest.mock("../../locks/useItemLock", () => jest.fn(() => ({ status: "held", holder: null })));
const useItemLock = require("../../locks/useItemLock");
const useLiveRefresh = require("../../locks/useLiveRefresh");
const { getUnsavedChanges, setUnsavedChanges } = require("../../utils/unsavedChanges");
const CatalogRoutes = require("./CatalogRoutes").default;

const ITEMS = [
  { id: "a".repeat(24), description: "סלט ירקות", unitPrice: 1500, updatedAt: "2026-12-01T10:00:00.000Z" },
  { id: "b".repeat(24), description: "Pasta Bar", unitPrice: 120050, updatedAt: "2026-12-01T10:00:00.000Z" },
];
const refused = (code, message, field = "") => Object.assign(new Error(message), { code, field });

let view;
let location;
function Where() { location = useLocation(); return null; }
const open = async (path) => {
  view = await render(
    <I18nProvider><ConfirmProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path="/food-items/*" element={<><CatalogRoutes kind="food-items" /><Where /></>} /></Routes>
      </MemoryRouter>
    </ConfirmProvider></I18nProvider>
  );
  await settle();
  return (sel) => view.container.querySelector(sel);
};
const text = () => view.container.textContent;
const setField = (q, name, value) => typeInto(q(`[name=${name}]`), value);

beforeEach(() => {
  jest.clearAllMocks();
  useItemLock.mockImplementation(() => ({ status: "held", holder: null }));
  mockApi.list.mockResolvedValue(ITEMS.map((i) => ({ ...i })));
  mockApi.get.mockImplementation(async (id) => ({ ...ITEMS.find((i) => i.id === id) }));
  setUnsavedChanges(null);
});
afterEach(async () => { await view.unmount(); document.body.innerHTML = ""; });

test("the list: title, items with ₪ prices, live refresh, search ignoring case", async () => {
  const q = await open("/food-items");
  expect(q("h1").textContent).toBe("תפריט אוכל");
  expect(text()).toContain("סלט ירקות");
  expect(text().replace(/[\u200e\u200f]/g, "")).toMatch(/15\s*₪/);
  expect(text()).toContain("1,200.50");
  expect(useLiveRefresh).toHaveBeenCalledWith(["food-item"], expect.any(Function));
  await typeInto(q("input[type=search]"), "pasta");
  expect(text()).not.toContain("סלט ירקות");
  expect(text()).toContain("Pasta Bar");
  await typeInto(q("input[type=search]"), "(*");
  expect(text()).toContain("לא נמצאו פריטים");
});

test("an empty list explains and offers to add; add opens the window", async () => {
  mockApi.list.mockResolvedValue([]);
  await open("/food-items");
  expect(text()).toContain("עדיין אין מנות בתפריט");
  await click(byText(view.container, "הוספת סוג מנה").closest("button"));
  expect(location.pathname).toBe("/food-items/new");
  expect(document.querySelector("[role=dialog] h2").textContent).toBe("מנה חדשה בתפריט");
});

test("a row opens the edit window over the list; closing it returns to the list", async () => {
  const q = await open("/food-items");
  await click(byText(view.container, "סלט ירקות"));
  await settle();
  expect(location.pathname).toBe(`/food-items/${ITEMS[0].id}`);
  expect(q("[role=dialog] h2").textContent).toBe("עריכת מנה בתפריט");
  expect(q("h1").textContent).toBe("תפריט אוכל"); // the list is still there
  expect(q("[name=description]").value).toBe("סלט ירקות");
  await click(byText(view.container, "ביטול"));
  await settle();
  expect(q("[role=dialog]")).toBeNull();
  expect(location.pathname).toBe("/food-items");
  expect(getUnsavedChanges()).not.toBe(true);
});

test("an old edit address opens the same window", async () => {
  const q = await open(`/food-items/${ITEMS[0].id}/edit`);
  expect(location.pathname).toBe(`/food-items/${ITEMS[0].id}`);
  expect(q("[name=description]").value).toBe("סלט ירקות");
});

test("delete asks first (danger), then moves to the recycle bin and returns to the list", async () => {
  mockApi.remove.mockResolvedValue(undefined);
  await open(`/food-items/${ITEMS[0].id}`);
  await click(byText(view.container, "מחיקה").closest("button"));
  const dialog = document.querySelector(".c-dialog-danger");
  expect(dialog.textContent).toContain("סלט ירקות");
  expect(dialog.textContent).toContain("סל המחזור");
  expect(mockApi.remove).not.toHaveBeenCalled();
  const confirmButton = [...dialog.querySelectorAll("button")].find((b) => b.textContent.trim() === "מחיקה");
  await click(confirmButton);
  await settle();
  expect(mockApi.remove).toHaveBeenCalledWith(ITEMS[0].id);
  expect(location.pathname).toBe("/food-items");
});

test("an item that is gone says so", async () => {
  mockApi.get.mockRejectedValue(Object.assign(new Error("הפריט לא נמצא"), { status: 404, code: "NOT_FOUND" }));
  await open(`/food-items/${"c".repeat(24)}`);
  expect(text()).toContain("הפריט לא נמצא");
});

test("new item: required description and a valid price, then saves in agorot, closes and re-reads the list", async () => {
  mockApi.create.mockResolvedValue({ ...ITEMS[0], id: "d".repeat(24), description: "קינוח", unitPrice: 2250 });
  const q = await open("/food-items/new");
  await click(byText(view.container, "שמירה").closest("button"));
  expect(mockApi.create).not.toHaveBeenCalled();
  expect(q("[name=description]").getAttribute("aria-invalid")).toBe("true");
  expect(q("#catalog-description-error").textContent).toBe("יש להזין תיאור");
  expect(q("#catalog-unitPrice-error").textContent).toBe("יש להזין מחיר"); // both at once
  await setField(q, "description", "קינוח");
  expect(q("#catalog-description-error")).toBeNull();
  expect(getUnsavedChanges()).toBe(true);
  await setField(q, "unitPrice", "-3");
  await click(byText(view.container, "שמירה").closest("button"));
  expect(text()).toContain("מחיר לא יכול להיות שלילי");
  const reads = mockApi.list.mock.calls.length;
  expect(mockApi.create).not.toHaveBeenCalled();
  await setField(q, "unitPrice", "22.5");
  await click(byText(view.container, "שמירה").closest("button"));
  await settle();
  expect(mockApi.create).toHaveBeenCalledWith({ description: "קינוח", unitPrice: 2250 });
  expect(location.pathname).toBe("/food-items");
  expect(q("[role=dialog]")).toBeNull();
  expect(mockApi.list.mock.calls.length).toBe(reads + 1);
  expect(getUnsavedChanges()).not.toBe(true); // the form closed: nothing left to lose
});

test("a duplicate description is shown on the field; the typed values stay", async () => {
  mockApi.create.mockRejectedValue(refused("DUPLICATE", "כבר קיים פריט בשם הזה", "description"));
  const q = await open("/food-items/new");
  await setField(q, "description", "סלט ירקות");
  await setField(q, "unitPrice", "10");
  await click(byText(view.container, "שמירה").closest("button"));
  await settle();
  expect(q("[name=description]").getAttribute("aria-invalid")).toBe("true");
  expect(text()).toContain("כבר קיים פריט בשם הזה");
  expect(q("[name=description]").value).toBe("סלט ירקות");
  expect(location.pathname).toBe("/food-items/new");
});

test("edit: holds the item's lock, starts from its values, saves with the version it opened", async () => {
  mockApi.update.mockImplementation(async (id, body) => ({ ...ITEMS[1], ...body, updatedAt: "2026-12-02T00:00:00.000Z" }));
  const q = await open(`/food-items/${ITEMS[1].id}/edit`);
  expect(useItemLock).toHaveBeenCalledWith(`food-item:${ITEMS[1].id}`);
  expect(q("[name=description]").value).toBe("Pasta Bar");
  expect(q("[name=unitPrice]").value).toBe("1200.50");
  await setField(q, "unitPrice", "1300");
  await click(byText(view.container, "שמירה").closest("button"));
  await settle();
  expect(mockApi.update).toHaveBeenCalledWith(ITEMS[1].id, { description: "Pasta Bar", unitPrice: 130000, baseVersion: ITEMS[1].updatedAt });
  expect(location.pathname).toBe("/food-items");
});

test("edit while another tab holds it: the locked screen, no form", async () => {
  useItemLock.mockImplementation(() => ({ status: "blocked", holder: { name: "יוסי כהן" } }));
  const q = await open(`/food-items/${ITEMS[0].id}/edit`);
  expect(text()).toContain("יוסי כהן");
  expect(q("[name=description]")).toBeNull();
});

test("a save based on an older version keeps the draft and offers the latest", async () => {
  mockApi.update.mockRejectedValue(refused("STALE", "הפריט נערך על ידי דנה בזמן שלא היית כאן."));
  const q = await open(`/food-items/${ITEMS[0].id}/edit`);
  await setField(q, "description", "סלט גדול");
  await click(byText(view.container, "שמירה").closest("button"));
  await settle();
  expect(q("[role=alert]").textContent).toContain("הפריט נערך על ידי דנה");
  expect(q("[name=description]").value).toBe("סלט גדול");
  mockApi.get.mockResolvedValueOnce({ ...ITEMS[0], description: "סלט של דנה", updatedAt: "2026-12-03T00:00:00.000Z" });
  await click(byText(view.container, "טעינת הגרסה העדכנית").closest("button"));
  await settle();
  expect(q("[name=description]").value).toBe("סלט של דנה");
});

test("the tables catalog uses its own words and lock kind", async () => {
  await act(async () => {});
  view = await render(
    <I18nProvider><ConfirmProvider>
      <MemoryRouter initialEntries={["/tables"]}>
        <Routes><Route path="/tables/*" element={<CatalogRoutes kind="tables" />} /></Routes>
      </MemoryRouter>
    </ConfirmProvider></I18nProvider>
  );
  await settle();
  expect(view.container.querySelector("h1").textContent).toBe("סוגי שולחנות");
  expect(useLiveRefresh).toHaveBeenCalledWith(["table"], expect.any(Function));
});

test("edit while the lock is still being taken: no form yet, so nothing typed can be lost", async () => {
  useItemLock.mockImplementation(() => ({ status: "loading", holder: null }));
  const q = await open(`/food-items/${ITEMS[0].id}/edit`);
  expect(q("[name=description]")).toBeNull();
  expect(q("[role=dialog]").textContent).toContain("טוען");
  expect(byText(view.container, "מחיקה")).toBeNull();
});

test("the lock was lost: the banner offers to take it back, the fields are read-only and keep the draft", async () => {
  const retry = jest.fn();
  let lockState = { status: "held", holder: null, reason: null, retry };
  useItemLock.mockImplementation(() => lockState);
  const q = await open(`/food-items/${ITEMS[0].id}/edit`);
  await setField(q, "description", "טיוטה שלי");
  lockState = { status: "readonly", holder: null, reason: "idle", retry };
  await view.rerender(
    <I18nProvider><ConfirmProvider>
      <MemoryRouter initialEntries={[`/food-items/${ITEMS[0].id}/edit`]}>
        <Routes><Route path="/food-items/*" element={<><CatalogRoutes kind="food-items" /><Where /></>} /></Routes>
      </MemoryRouter>
    </ConfirmProvider></I18nProvider>
  );
  await settle();
  const fieldset = q("[name=description]").closest("fieldset");
  expect(fieldset.disabled).toBe(true);
  expect(q("[role=alert]")).not.toBeNull();
  const back = [...view.container.querySelectorAll("[role=alert] button")][0];
  await click(back);
  expect(retry).toHaveBeenCalled();
});

test("blocked, then the other tab lets go: the item is read again before editing", async () => {
  let lockState = { status: "blocked", holder: { name: "יוסי" } };
  useItemLock.mockImplementation(() => lockState);
  await open(`/food-items/${ITEMS[0].id}/edit`);
  const before = mockApi.get.mock.calls.length;
  lockState = { status: "held", holder: null };
  await view.rerender(
    <I18nProvider><ConfirmProvider>
      <MemoryRouter initialEntries={[`/food-items/${ITEMS[0].id}/edit`]}>
        <Routes><Route path="/food-items/*" element={<><CatalogRoutes kind="food-items" /><Where /></>} /></Routes>
      </MemoryRouter>
    </ConfirmProvider></I18nProvider>
  );
  await settle();
  expect(mockApi.get.mock.calls.length).toBeGreaterThan(before);
});
