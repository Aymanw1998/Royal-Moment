import React from "react";
import ReactDOM from "react-dom/client";
import "./fonts";
import "./styles/tokens.css";
import "./index.css";
import App from "./App";
import AppErrorBoundary from "./Components/Global/AppErrorBoundary";
import { ConfirmProvider } from "./Components/Provides/ConfirmContext";
import AppChrome, { canApplySystemUpdate } from "./pwa/AppChrome";
import { startFreshApp } from "./pwa/entryUpdate";
import { startClientIdGuard } from "./locks/clientId";
import * as serviceWorkerRegistration from "./serviceWorkerRegistration";
import { ToastProvider } from "./ALERT/SystemToasts";
import { startAppearance } from "./appearance/appearance";

// The page is Hebrew and right to left before React draws anything.
document.documentElement.lang = "he";
document.documentElement.dir = "rtl";

// A duplicated tab must not share this tab's lock owner id.
startClientIdGuard();

window.onerror = (m, s, l, c, e) => console.error("[window.onerror]", m, e);
window.onunhandledrejection = (e) => console.error("[unhandledrejection]", e.reason || e);

// The look kept in this browser, before the first render (the server's copy follows at sign-in).
startAppearance();
const root = ReactDOM.createRoot(document.getElementById("root"));
startFreshApp(() => root.render(
  <ConfirmProvider>
    <ToastProvider rtl baseZIndex={999999}>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
      <AppChrome />
    </ToastProvider>
  </ConfirmProvider>
), { canApply: canApplySystemUpdate });


// Only registers in production builds.
serviceWorkerRegistration.register();
