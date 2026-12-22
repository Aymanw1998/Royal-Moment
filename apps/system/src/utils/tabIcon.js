// The browser tab's icon: the hall's own logo while it has one, else the
// system's icon from public/. An app already installed on a phone keeps the
// icon it was installed with; that one is not changed from here.
const DEFAULT = { href: `${process.env.PUBLIC_URL || ""}/favicon.png`, type: "image/png" };

export function setTabIcon(url, type = "image/png") {
  if (typeof document === "undefined") return;
  let link = document.head.querySelector('link[rel="icon"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    document.head.appendChild(link);
  }
  const next = url ? { href: url, type } : DEFAULT;
  link.setAttribute("href", next.href);
  link.setAttribute("type", next.type);
}
