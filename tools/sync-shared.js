// Copies shared/*.js into the system app (CRA cannot import outside src).
// Run after editing a shared file; the server test booking-math fails while
// the copies differ.
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const from = path.join(root, "shared");
const to = path.join(root, "apps", "system", "src", "shared");
fs.mkdirSync(to, { recursive: true });
for (const name of fs.readdirSync(from).filter((n) => n.endsWith(".js"))) {
  const body = fs.readFileSync(path.join(from, name), "utf8");
  fs.writeFileSync(path.join(to, name), `// GENERATED from shared/${name} by tools/sync-shared.js. Do not edit here.\n${body}`);
  console.log(`synced ${name}`);
}
