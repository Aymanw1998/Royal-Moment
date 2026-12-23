import { phoneSearch, showPhone } from "./phone";

test("shown the local way, however it is stored or typed", () => {
  for (const [value, shown] of [["+972512345678", "051-234-5678"], ["0512345678", "051-234-5678"], ["00972 51-2345678", "051-234-5678"],
    ["+97248123456", "04-812-3456"], ["077-1234567", "077-123-4567"], ["12", "12"], ["", ""], [null, ""]]) expect(showPhone(value)).toBe(shown);
});
test("what a search may be typed as", () => {
  for (const typed of ["0512345678", "051-234-5678", "051-2345678", "+972512345678"]) expect(phoneSearch("+972512345678").some((v) => v.includes(typed))).toBe(true);
  expect(phoneSearch("")).toEqual([]);
});
