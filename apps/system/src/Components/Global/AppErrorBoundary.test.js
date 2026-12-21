import AppErrorBoundary from "./AppErrorBoundary";
import { render, click } from "../../testing/render";

function Boom() { throw new Error("boom"); }

test("a crash shows a Hebrew screen with a reload button instead of a blank page", async () => {
  const error = jest.spyOn(console, "error").mockImplementation(() => {});
  const reload = jest.fn();
  const view = await render(<AppErrorBoundary reload={reload}><Boom /></AppErrorBoundary>);
  expect(view.container.querySelector("h2").textContent).toBe("משהו השתבש");
  expect(view.container.textContent).toContain("הדף נתקל בשגיאה. אפשר לרענן ולנסות שוב.");
  await click(view.container.querySelector("button"));
  expect(reload).toHaveBeenCalledTimes(1);
  await view.unmount();
  error.mockRestore();
});

test("without a crash the children show", async () => {
  const view = await render(<AppErrorBoundary><p>תוכן</p></AppErrorBoundary>);
  expect(view.container.textContent).toBe("תוכן");
  await view.unmount();
});
