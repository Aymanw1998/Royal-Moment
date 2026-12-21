import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { MemoryRouter } from "react-router-dom";
import RecordPage from "./RecordPage";

// Jest 27 (CRA 5) ignores package "exports": use react-router directly.
jest.mock("react-router-dom", () => {
  const { TextEncoder, TextDecoder } = require("util");
  if (!global.TextEncoder) global.TextEncoder = TextEncoder;
  if (!global.TextDecoder) global.TextDecoder = TextDecoder;
  return jest.requireActual("react-router");
});

global.IS_REACT_ACT_ENVIRONMENT = true;

let container, root;
const tabs = [
  { id: "a", label: "הראשונה", content: <p>תוכן א</p> },
  { id: "b", label: "השנייה", content: <p>תוכן ב</p> },
];

const mount = async (props, path = "/x") => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(
    <MemoryRouter initialEntries={[path]}><RecordPage title="שם" subtitle="שורה" photo="" actions={[]} {...props} /></MemoryRouter>
  ));
};

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

const tabButtons = () => [...container.querySelectorAll('[role="tab"]')];

test("only the first tab's content is shown", async () => {
  await mount({ tabs });
  expect(container.textContent).toContain("תוכן א");
  expect(container.textContent).not.toContain("תוכן ב");
  expect(tabButtons().map((t) => t.getAttribute("aria-selected"))).toEqual(["true", "false"]);
});

test("clicking a tab shows its content instead", async () => {
  await mount({ tabs });
  await act(async () => tabButtons()[1].click());
  expect(container.textContent).toContain("תוכן ב");
  expect(container.textContent).not.toContain("תוכן א");
});

test("?tab= opens that tab", async () => {
  await mount({ tabs }, "/x?tab=b");
  expect(container.textContent).toContain("תוכן ב");
});

test("a single tab shows its content without a tab bar", async () => {
  await mount({ tabs: [tabs[0]] });
  expect(container.querySelector('[role="tablist"]')).toBeNull();
  expect(container.textContent).toContain("תוכן א");
});

test("no actions means no buttons; actions render with their labels", async () => {
  await mount({ tabs });
  expect(container.querySelectorAll("button:not([role=tab])").length).toBe(0);
  await act(async () => root.unmount());
  container.remove();
  const onClick = jest.fn();
  await mount({ tabs, actions: [{ label: "עריכה", onClick }] });
  const btn = [...container.querySelectorAll("button")].find((b) => b.textContent.includes("עריכה"));
  await act(async () => btn.click());
  expect(onClick).toHaveBeenCalled();
});

test("loading and error replace the page", async () => {
  await mount({ tabs, loading: true });
  expect(container.textContent).not.toContain("תוכן א");
  await act(async () => root.unmount());
  container.remove();
  await mount({ tabs, error: "לא נמצא" });
  expect(container.textContent).toContain("לא נמצא");
  expect(container.textContent).not.toContain("תוכן א");
});

test("photo={null} shows no photo box (a record with no picture)", async () => {
  await mount({ tabs, photo: null });
  expect(container.querySelector("svg, img")).toBeNull();
});

test("an action's tour name becomes its data-tour (tests find it by that)", async () => {
  await mount({ tabs, actions: [{ label: "עריכה", onClick() {}, tour: "event-view-edit" }] });
  expect(container.querySelector('[data-tour="event-view-edit"]')).not.toBeNull();
});

test("a photo shows as given, and loading says so in Hebrew", async () => {
  await mount({ tabs, photo: "/files/p.jpg" });
  expect(container.querySelector("img").getAttribute("src")).toBe("/files/p.jpg");
  await act(async () => root.unmount());
  container.remove();
  await mount({ tabs, loading: true });
  expect(container.textContent).toBe("טוען...");
});

test("the open tab is marked for the underline", async () => {
  await mount({ tabs });
  expect(tabButtons()[0].className).toMatch(/tabOn/);
  expect(tabButtons()[1].className).not.toMatch(/tabOn/);
});
