import { act } from "react";
import { render, click, settle, byText } from "../../testing/render";
import { ask } from "../Provides/confirmBus";
import FormDialog from "./FormDialog";

jest.mock("../Provides/confirmBus", () => ({ ask: jest.fn() }));
let view;
const onClose = jest.fn(), onSubmit = jest.fn((e) => e.preventDefault());
const open = async (props) => { view = await render(<FormDialog title="עריכת מנה" onClose={onClose} onSubmit={onSubmit} submitLabel="שמירה" {...props}><input name="x" /></FormDialog>); };
const esc = () => act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
beforeEach(() => jest.clearAllMocks());
afterEach(async () => { await view.unmount(); });

test("a named window: focus starts in the first field, the page behind does not scroll", async () => {
  await open();
  const dialog = view.container.querySelector("[role=dialog]");
  expect(document.getElementById(dialog.getAttribute("aria-labelledby")).textContent).toBe("עריכת מנה");
  expect(document.activeElement).toBe(view.container.querySelector("[name=x]"));
  expect(document.body.style.overflow).toBe("hidden");
});

test("nothing typed: X, cancel, Esc and a click outside close at once", async () => {
  await open();
  await click(view.container.querySelector("button[aria-label=סגירה]"));
  await click(byText(view.container, "ביטול"));
  await esc();
  await act(async () => { view.container.querySelector(".c-overlay").dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); });
  await settle();
  expect(onClose).toHaveBeenCalledTimes(4);
  expect(ask).not.toHaveBeenCalled();
});

test("unsaved edits: closing asks first; while saving it does not close", async () => {
  await open({ dirty: true });
  ask.mockResolvedValueOnce(false);
  await click(byText(view.container, "ביטול")); await settle();
  expect(onClose).not.toHaveBeenCalled();
  ask.mockResolvedValueOnce(true);
  await esc(); await settle();
  expect(onClose).toHaveBeenCalledTimes(1);
  await view.unmount();
  await open({ busy: true });
  await esc(); await settle();
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("a question on top of the window gets the Esc, not the window", async () => {
  await open();
  const top = document.createElement("div");
  top.setAttribute("aria-modal", "true");
  document.body.appendChild(top);
  await esc(); await settle();
  expect(onClose).not.toHaveBeenCalled();
  top.remove();
});
