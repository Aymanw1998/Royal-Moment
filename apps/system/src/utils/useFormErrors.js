// The errors of one form. `found` is every error of the values as they are now,
// { fieldName: message | "" } in the page's order, worked out on each render.
// They are shown only when due: all at once when saving (validate), or one when
// its field is left after an edit. A shown error leaves as soon as `found` no
// longer has it. The server's refusal shows at the field it names until edited.
import { useEffect, useRef, useState } from "react";
import { fieldNamed, revealFirstError } from "./revealError";

// A field left because a button is being pressed is not checked then: its new
// error line would push the button away from under the finger.
let onButton = false;
if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", (e) => { onButton = Boolean(e.target?.closest?.("button, a")); }, true);
  document.addEventListener("keydown", () => { onButton = false; }, true);
}

export default function useFormErrors(found) {
  const [shown, setShown] = useState([]);
  const [refused, setRefused] = useState({});
  const [reveal, setReveal] = useState(null);
  const touched = useRef(new Set());
  // After the errors are on the page: go to the first one.
  useEffect(() => { if (reveal) revealFirstError(reveal); }, [reveal]);

  const errors = { ...refused };
  for (const name of Object.keys(found)) if (found[name] && shown.includes(name)) errors[name] = found[name];

  return {
    errors,
    // Before saving: true when nothing is wrong. `now`: other findings than the render's.
    validate(now = found) {
      const names = Object.keys(now).filter((name) => now[name]);
      setShown(names);
      setRefused({});
      if (names.length) setReveal(names);
      return names.length === 0;
    },
    // The field was edited.
    touch(name) {
      touched.current.add(name);
      setRefused(({ [name]: _gone, ...rest }) => rest);
    },
    // What a field's element needs. id: its error line is `${id}-error`.
    field: (name, id = name) => ({
      name,
      "aria-invalid": errors[name] ? true : undefined,
      "aria-describedby": errors[name] ? `${id}-error` : undefined,
      onBlur: () => { if (!onButton && touched.current.has(name)) setShown((s) => (s.includes(name) ? s : [...s, name])); },
    }),
    // The server's refusal: true when it is shown at its field, false when the form must show it itself.
    refuse(err, name = err?.field) {
      if (!name || !fieldNamed(name)) return false;
      setRefused({ [name]: err.message });
      setReveal([name]);
      return true;
    },
    reset() { setShown([]); setRefused({}); touched.current.clear(); },
  };
}
