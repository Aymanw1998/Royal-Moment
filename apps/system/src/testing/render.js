// Test helpers: render into a fresh container with act(), type and click the
// way React sees it. Every test that renders a component uses these.
import { createRoot } from "react-dom/client";
import { act } from "react";

global.IS_REACT_ACT_ENVIRONMENT = true;

export async function render(element) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(element));
  return {
    container,
    rerender: (next) => act(async () => root.render(next)),
    unmount: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

// Through the native value setter, then "input", so React's onChange runs.
export async function typeInto(el, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  await act(async () => {
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

export async function click(el) {
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

// Lets pending promises (fetch mocks, effects) settle.
export async function settle(times = 3) {
  for (let i = 0; i < times; i += 1) await act(async () => { await Promise.resolve(); });
}

export const byText = (root, text) =>
  [...root.querySelectorAll("*")].find((el) => el.children.length === 0 && el.textContent.trim() === text) || null;
