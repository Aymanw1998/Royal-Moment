// Makes the app icons from the logo, without changing the logo itself: the
// crown and "RM" (the logo's top block, above the name) are cropped onto a
// transparent square. Run by hand when the logo changes:
//   node tools/make-icons.js            (writes the icons)
//   node tools/make-icons.js --inspect  (prints the logo's layout only)
// Uses puppeteer-core (a server dependency) with the local Chrome.
const fs = require("fs");
const path = require("path");
const puppeteer = require(path.join(__dirname, "..", "server", "node_modules", "puppeteer-core"));

const ROOT = path.join(__dirname, "..");
const LOGO = path.join(ROOT, "apps", "system", "src", "images", "logo.png");
const OUT = path.join(ROOT, "apps", "system", "public");
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const SIZES = [["favicon.png", 64], ["icons/icon-192.png", 192], ["icons/icon-512.png", 512], ["icons/maskable-512.png", 512, 0.62, "#f8f1e4"]];

async function main() {
  const inspect = process.argv.includes("--inspect");
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    const dataUrl = `data:image/png;base64,${fs.readFileSync(LOGO).toString("base64")}`;
    const result = await page.evaluate(async (src, sizes, inspectOnly) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width; c.height = img.height;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const { data, width, height } = ctx.getImageData(0, 0, img.width, img.height);
      const px = (x, y) => data.slice((y * width + x) * 4, (y * width + x) * 4 + 4);
      const bg = px(2, 2);
      // A pixel is part of the drawing when it is opaque and differs from the corner colour.
      const ink = (x, y) => {
        const p = px(x, y);
        if (p[3] < 40) return false;
        return Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]) > 60 || bg[3] < 40;
      };
      const rows = [];
      for (let y = 0; y < height; y += 1) {
        let n = 0, minX = width, maxX = -1;
        for (let x = 0; x < width; x += 2) if (ink(x, y)) { n += 1; if (x < minX) minX = x; if (x > maxX) maxX = x; }
        rows.push({ y, n, minX, maxX });
      }
      // Bands of rows with ink, separated by empty rows.
      const bands = [];
      let cur = null;
      for (const r of rows) {
        if (r.n > 0) {
          if (!cur || r.y - cur.y1 > 6) { cur = { y0: r.y, y1: r.y, minX: r.minX, maxX: r.maxX }; bands.push(cur); }
          cur.y1 = r.y; cur.minX = Math.min(cur.minX, r.minX); cur.maxX = Math.max(cur.maxX, r.maxX);
        }
      }
      if (inspectOnly) return { bg: Array.from(bg), width, height, bands };
      // The crown and RM: the first band (or bands) above the logo's largest gap.
      let cut = 0, gap = -1;
      for (let i = 0; i < bands.length - 1; i += 1) {
        const g = bands[i + 1].y0 - bands[i].y1;
        if (g > gap) { gap = g; cut = i; }
      }
      const top = bands.slice(0, cut + 1);
      const box = { x0: Math.min(...top.map((b) => b.minX)), x1: Math.max(...top.map((b) => b.maxX)), y0: top[0].y0, y1: top[top.length - 1].y1 };
      const out = {};
      for (const [name, size, fill = 0.9, background] of sizes) {
        const o = document.createElement("canvas");
        o.width = size; o.height = size;
        const octx = o.getContext("2d");
        const w = box.x1 - box.x0 + 1, h = box.y1 - box.y0 + 1;
        const scale = (size * fill) / Math.max(w, h);
        const dw = w * scale, dh = h * scale;
        // A maskable icon is cut to a shape by the phone, so it gets a solid background.
        if (background) { octx.fillStyle = background; octx.fillRect(0, 0, size, size); }
        octx.imageSmoothingQuality = "high";
        octx.drawImage(c, box.x0, box.y0, w, h, (size - dw) / 2, (size - dh) / 2, dw, dh);
        // Keep the corner colour out: it becomes transparent.
        const id = octx.getImageData(0, 0, size, size);
        if (bg[3] >= 40) {
          for (let i = 0; i < id.data.length; i += 4) {
            const d = Math.abs(id.data[i] - bg[0]) + Math.abs(id.data[i + 1] - bg[1]) + Math.abs(id.data[i + 2] - bg[2]);
            if (d < 30) id.data[i + 3] = 0;
          }
          octx.putImageData(id, 0, 0);
        }
        out[name] = o.toDataURL("image/png").split(",")[1];
      }
      return { box, out };
    }, dataUrl, SIZES, inspect);
    if (inspect) { console.log(JSON.stringify(result, null, 1)); return; }
    fs.mkdirSync(path.join(OUT, "icons"), { recursive: true });
    for (const [name, b64] of Object.entries(result.out)) {
      fs.writeFileSync(path.join(OUT, name), Buffer.from(b64, "base64"));
      console.log("wrote", name);
    }
    console.log("crop", JSON.stringify(result.box));
  } finally {
    await browser.close();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
