// Fields whose value is put in its usual form when they are left (or on Enter):
// a phone "+972512345678" -> "051-234-5678", an ID number "12345678-2" ->
// "123456782". A wrong value stays as typed, for its error to be read against.
import { idError, plainId } from "../../utils/fieldChecks";
import { showPhone } from "../../utils/phone";

function TidyInput({ tidy, onChange, onBlur, onKeyDown, ...props }) {
  const fix = (e) => {
    const { name, value } = e.target;
    const next = tidy(value);
    if (next !== value) onChange({ target: { name, value: next } });
  };
  return <input {...props} onChange={onChange} onBlur={(e) => { fix(e); onBlur?.(e); }}
    onKeyDown={(e) => { if (e.key === "Enter") fix(e); onKeyDown?.(e); }} />;
}

const tidyId = (value) => (value && !idError(value) ? plainId(value).padStart(9, "0") : value);

export const PhoneInput = (props) => <TidyInput type="tel" dir="ltr" {...props} tidy={showPhone} />;
export const IdInput = (props) => <TidyInput inputMode="numeric" dir="ltr" {...props} tidy={tidyId} />;
