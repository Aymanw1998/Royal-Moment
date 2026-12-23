import { act } from "react";
import { useState } from "react";
import { render, typeInto } from "../../testing/render";
import { PhoneInput, IdInput } from "./TidyInput";

function Form() {
  const [phone, setPhone] = useState("");
  const [id, setId] = useState("");
  return <><PhoneInput name="phone" value={phone} onChange={(e) => setPhone(e.target.value)} /><IdInput name="tz" value={id} onChange={(e) => setId(e.target.value)} /></>;
}
const leave = (el) => act(async () => { el.focus(); el.blur(); });

test("a phone typed with +972 and an ID typed with a dash are shown the usual way when the field is left; a wrong one stays as typed", async () => {
  const view = await render(<Form />);
  const phone = view.container.querySelector("[name=phone]"), tz = view.container.querySelector("[name=tz]");
  await typeInto(phone, "+972512345678");
  await leave(phone);
  expect(phone.value).toBe("051-234-5678");
  await typeInto(phone, "+97251");
  await leave(phone);
  expect(phone.value).toBe("+97251");
  await typeInto(tz, "12345678-2");
  await leave(tz);
  expect(tz.value).toBe("123456782");
  await view.unmount();
});
