import { setTabIcon } from "./tabIcon";

beforeEach(() => { document.head.innerHTML = '<link rel="icon" type="image/png" href="/favicon.png">'; });
const icon = () => document.head.querySelector('link[rel="icon"]');

test("the hall's logo becomes the tab's icon, and without one the system's comes back", () => {
  setTabIcon("blob:logo-3", "image/jpeg");
  expect(icon().getAttribute("href")).toBe("blob:logo-3");
  expect(icon().getAttribute("type")).toBe("image/jpeg");
  setTabIcon("");
  expect(icon().getAttribute("href")).toBe("/favicon.png");
  expect(icon().getAttribute("type")).toBe("image/png");
});

test("a page with no icon link gets one", () => {
  document.head.innerHTML = "";
  setTabIcon("blob:logo-1");
  expect(icon().getAttribute("href")).toBe("blob:logo-1");
});
