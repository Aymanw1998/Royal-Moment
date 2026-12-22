// Each hall's logo, one file on the server's own disk:
//   <dir>/<hallId>/logo.png | logo.jpg
// dir: HALL_UPLOADS_DIR, else server/uploads/halls (outside the client build,
// never served as static files, ignored by git; the server's backups must
// include it). A new logo is written beside the old one and then renamed over
// it, so a failed upload never leaves the hall without its logo; the old file
// of the other type is then removed.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const MAX_BYTES = 1024 * 1024;
const TYPES = { png: "image/png", jpg: "image/jpeg" };
const HALL_ID = /^[0-9a-f]{24}$/i;

// "png" | "jpg" from the file's first bytes, or null.
function imageKind(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) return null;
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "jpg";
  return null;
}

function createHallLogo({ dir = process.env.HALL_UPLOADS_DIR || path.join(__dirname, "..", "uploads", "halls") } = {}) {
  const folder = (hallId) => {
    if (!HALL_ID.test(String(hallId))) throw new Error("hallLogo: bad hall id");
    return path.join(dir, String(hallId).toLowerCase());
  };
  const file = (hallId, ext) => path.join(folder(hallId), `logo.${ext}`);

  // -> the type saved ("png" | "jpg"); throws INVALID_IMAGE or TOO_LARGE.
  async function save(hallId, buffer) {
    if (Buffer.isBuffer(buffer) && buffer.length > MAX_BYTES) throw Object.assign(new Error("too large"), { code: "TOO_LARGE" });
    const ext = imageKind(buffer);
    if (!ext) throw Object.assign(new Error("not an image"), { code: "INVALID_IMAGE" });
    await fs.promises.mkdir(folder(hallId), { recursive: true });
    const temp = path.join(folder(hallId), `.logo-${crypto.randomBytes(6).toString("hex")}.tmp`);
    await fs.promises.writeFile(temp, buffer);
    await fs.promises.rename(temp, file(hallId, ext));
    const other = ext === "png" ? "jpg" : "png";
    await fs.promises.rm(file(hallId, other), { force: true });
    return ext;
  }

  async function read(hallId, ext) {
    if (!TYPES[ext]) return null;
    try { return await fs.promises.readFile(file(hallId, ext)); } catch { return null; }
  }

  async function remove(hallId) {
    await Promise.all(Object.keys(TYPES).map((ext) => fs.promises.rm(file(hallId, ext), { force: true })));
  }

  // For the PDF: a data URL, or "" when there is none.
  async function dataUrl(hallId, ext) {
    const buffer = await read(hallId, ext);
    return buffer ? `data:${TYPES[ext]};base64,${buffer.toString("base64")}` : "";
  }

  return { save, read, remove, dataUrl };
}

const hallLogo = createHallLogo();

module.exports = { createHallLogo, hallLogo, imageKind, LOGO_TYPES: TYPES, MAX_LOGO_BYTES: MAX_BYTES };
