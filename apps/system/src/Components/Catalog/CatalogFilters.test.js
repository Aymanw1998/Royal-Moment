import { act } from "react";
import { MemoryRouter } from "react-router-dom";
import { I18nProvider } from "../../i18n/I18nContext";
import { render, typeInto, click, settle, byText } from "../../testing/render";
import CatalogList from "./CatalogList";
import { CATALOGS } from "./catalogs";

jest.mock("../../WebServer/services/catalog", () => ({ catalogApi: () => ({ list: async () => [{ id: "1", description: "בשר", unitPrice: 5000 }, { id: "2", description: "דג", unitPrice: 9000 }, { id: "3", description: "אורז", unitPrice: 1000 }] }) }));

jest.mock("../../locks/useLiveRefresh", () => () => {});

let view;
afterEach(async () => { await view.unmount(); });

test("a catalog list: free search and an order beside it, the price range in the «סינון» window", async () => {
  const catalog = CATALOGS["food-items"];
  view = await render(<MemoryRouter><I18nProvider><CatalogList catalog={catalog} /></I18nProvider></MemoryRouter>);
  await settle();
  const names = () => [...view.container.querySelectorAll("tbody tr td:first-child")].map((td) => td.textContent);
  expect(names().sort()).toEqual(["אורז", "בשר", "דג"]);
  await typeInto(view.container.querySelector('input[type="search"]'), "ד");
  expect(names()).toEqual(["דג"]);
  await typeInto(view.container.querySelector('input[type="search"]'), "");
  const sort = view.container.querySelector('select[name="sort"]');
  await act(async () => { sort.value = "-price"; sort.dispatchEvent(new Event("change", { bubbles: true })); });
  expect(names()).toEqual(["דג", "בשר", "אורז"]);
  await click(byText(view.container, "סינון"));
  const dialog = view.container.querySelector('[role="dialog"]');
  expect(dialog.querySelector('select')).toBeNull();
  await typeInto(dialog.querySelector('input[name="minPrice"]'), "40");
  expect(names()).toEqual(["דג", "בשר"]);
});
