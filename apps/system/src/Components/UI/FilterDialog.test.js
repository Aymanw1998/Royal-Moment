import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import FilterDialog from "./FilterDialog";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// The filters sit in a window opened by a "סינון" button.
let host, root;
const render = async (ui) => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(ui));
};
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const button = (label) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(label));
const dialog = () => document.querySelector('[role="dialog"]');
const click = (el) => act(async () => { el.click(); });

function Live() {
  const [room, setRoom] = useState("all");
  return (
    <>
      <FilterDialog count={room !== "all" ? 1 : 0} onClear={() => setRoom("all")} tour="x-filter" clearTour="x-clear" closeTour="x-close">
        <select aria-label="room" value={room} onChange={(e) => setRoom(e.target.value)}>
          <option value="all">all</option>
          <option value="a">a</option>
        </select>
      </FilterDialog>
      <p data-testid="room">{room}</p>
    </>
  );
}

test("the filters stay hidden until «סינון» opens them, and «סגירה» closes the window", async () => {
  await render(<Live />);
  expect(dialog()).toBeNull();
  expect(document.querySelector('select[aria-label="room"]')).toBeNull();
  await click(button("סינון"));
  expect(dialog()).not.toBeNull();
  expect(dialog().querySelector("h3").textContent).toBe("סינון");
  expect(dialog().querySelector('select[aria-label="room"]')).not.toBeNull();
  await click(button("סגירה"));
  expect(dialog()).toBeNull();
});

test("the button counts active filters, and «ניקוי הסינון» beside it clears them", async () => {
  await render(<Live />);
  expect(button("ניקוי הסינון")).toBeUndefined();
  await click(button("סינון"));
  const select = dialog().querySelector("select");
  await act(async () => {
    select.value = "a";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await click(button("סגירה"));
  expect(document.querySelector('[data-tour="x-filter"]').textContent).toContain("1");
  await click(document.querySelector('[data-tour="x-clear"]'));
  expect(host.querySelector('[data-testid="room"]').textContent).toBe("all");
  expect(button("ניקוי הסינון")).toBeUndefined();
});

test("Escape closes the window", async () => {
  await render(<Live />);
  await click(button("סינון"));
  await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  expect(dialog()).toBeNull();
});

test("with onApply the window is a form: «החלה» applies and closes", async () => {
  const onApply = jest.fn();
  await render(<FilterDialog onApply={onApply}><input aria-label="q" /></FilterDialog>);
  await click(button("סינון"));
  await click(button("החלה"));
  expect(onApply).toHaveBeenCalledTimes(1);
  expect(dialog()).toBeNull();
});

test("label names the button and the window (the same window, for other uses)", async () => {
  await render(<FilterDialog label="מידע על האחסון"><p>x</p></FilterDialog>);
  await click(button("מידע על האחסון"));
  expect(dialog().querySelector("h3").textContent).toBe("מידע על האחסון");
});
