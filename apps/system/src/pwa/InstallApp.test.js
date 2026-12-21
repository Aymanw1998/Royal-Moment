import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { InstallAppButton, InstallHelp } from "./InstallApp";
import * as state from "./installState";

// "Install the app" for people who do not know how (owner, 2026-11-01).
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host, root;
const mount = async (ui) => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(ui));
};
afterEach(async () => { await act(async () => root.unmount()); host.remove(); jest.restoreAllMocks(); });
const button = () => host.querySelector('[data-testid="install-app"]');

test("no button on a computer or once the app is installed", async () => {
  await mount(<><InstallAppButton platform="desktop" /><InstallAppButton platform="installed" /></>);
  expect(button()).toBeNull();
});

test("on Android with the browser's prompt, the button installs at once", async () => {
  jest.spyOn(state, "canPromptInstall").mockReturnValue(true);
  const prompt = jest.spyOn(state, "promptInstall").mockResolvedValue("accepted");
  const help = jest.spyOn(state, "openInstallHelp");
  await mount(<InstallAppButton platform="android" />);
  await act(async () => button().click());
  expect(prompt).toHaveBeenCalled();
  expect(help).not.toHaveBeenCalled();
});

test("on iPhone the button opens the step-by-step help", async () => {
  await mount(<><InstallAppButton platform="ios-safari" /><InstallHelp platform="ios-safari" /></>);
  expect(host.querySelector('[data-testid="install-help"]')).toBeNull();
  await act(async () => button().click());
  const help = host.querySelector('[data-testid="install-help"]');
  expect(help.textContent).toContain("שיתוף");
  expect(help.textContent).toContain("הוספה למסך הבית");
  expect(help.querySelectorAll("li")).toHaveLength(3);
});

test("Android without the prompt explains the browser menu; iPhone Chrome points to the share button", async () => {
  jest.spyOn(state, "canPromptInstall").mockReturnValue(false);
  await mount(<><InstallAppButton platform="android" /><InstallHelp platform="android" /></>);
  await act(async () => button().click());
  expect(host.textContent).toContain("⋮");
  await act(async () => root.render(<InstallHelp platform="ios-other" />));
  await act(async () => state.openInstallHelp());
  expect(host.textContent).toContain("ספארי");
});

test("the help closes", async () => {
  await mount(<InstallHelp platform="ios-safari" />);
  await act(async () => state.openInstallHelp());
  await act(async () => host.querySelector('[data-testid="install-help-close"]').click());
  expect(host.querySelector('[data-testid="install-help"]')).toBeNull();
});
