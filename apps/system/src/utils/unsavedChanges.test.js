import { confirmLeave, needsLeaveConfirm, setUnsavedChanges } from "./unsavedChanges";

afterEach(() => setUnsavedChanges(null));

describe("needsLeaveConfirm", () => {
  test("only edit pages ask, unless they report nothing to lose", () => {
    for (const path of ["/events/new", "/events/abc/edit", "/clients/new", "/clients/1/edit", "/suppliers/new"]) {
      expect(needsLeaveConfirm(path, true)).toBe(true);
      expect(needsLeaveConfirm(path, null)).toBe(true);
      expect(needsLeaveConfirm(path, false)).toBe(false);
    }
    // Other pages ask only when they report unsaved edits (settings does).
    for (const path of ["/", "/events", "/settings", "/login", "/events/a/b", "/events/abc", "/clients/1", "/events/new/edit", ""]) {
      expect(needsLeaveConfirm(path, null)).toBe(false);
      expect(needsLeaveConfirm(path, false)).toBe(false);
      expect(needsLeaveConfirm(path, true)).toBe(true);
    }
  });

  test("defaults to the state the page reported", () => {
    expect(needsLeaveConfirm("/events/new", true)).toBe(true);
    expect(needsLeaveConfirm("/events/new", false)).toBe(false);
    setUnsavedChanges(false);
    expect(needsLeaveConfirm("/events/1/edit")).toBe(false);
    setUnsavedChanges(true);
    expect(needsLeaveConfirm("/events/1/edit")).toBe(true);
  });
});

describe("confirmLeave", () => {
  test("does not ask off an edit page or with nothing to lose", async () => {
    const confirm = jest.fn();
    expect(await confirmLeave("/dashboard", confirm)).toBe(true);
    setUnsavedChanges(false);
    expect(await confirmLeave("/events/1/edit", confirm)).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  test("asks with the navigate preset and follows the answer", async () => {
    setUnsavedChanges(true);
    const yes = jest.fn().mockResolvedValue(true);
    const no = jest.fn().mockResolvedValue(false);
    expect(await confirmLeave("/events/1/edit", yes)).toBe(true);
    expect(await confirmLeave("/events/1/edit", no)).toBe(false);
    expect(yes).toHaveBeenCalledWith("navigate");
    expect(no).toHaveBeenCalledWith("navigate");
  });

  test("a page that does not report (null) still asks", async () => {
    const no = jest.fn().mockResolvedValue(false);
    expect(await confirmLeave("/users/new", no)).toBe(false);
    expect(no).toHaveBeenCalledTimes(1);
  });
});
