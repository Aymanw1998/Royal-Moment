// The two catalogs share every screen; this is what differs.
//   path: the screens' base route; api: the server path; lockKind: the lock
//   key's kind and the live-update entity; words: catalog.<words>.* strings.
export const CATALOGS = {
  "food-items": { path: "/food-items", api: "/food-items", lockKind: "food-item", words: "food", icon: "folder" },
  tables: { path: "/tables", api: "/tables", lockKind: "table", words: "tables", icon: "menu" },
};
