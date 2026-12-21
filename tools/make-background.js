// Turns the owner's background picture into the app's background
// (apps/system/src/images/background.jpg): the same picture, as a JPEG so it
// loads fast. Usage: node tools/make-background.js <picture.png>
// Uses puppeteer-core (a server dependency) with the local Chrome.
const fs = require("fs");
const path = require("path");
const puppeteer = require(path.join(__dirname, "..", "server", "node_modules", "puppeteer-core"));

const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = path.join(__dirname, "..", "apps", "system", "src", "images", "background.jpg");

(async () => {
  const source = process.argv[2];
  if (!source) throw new Error("usage: node tools/make-background.js <picture.png>");
  const dataUrl = `data:image/png;base64,${fs.readFileSync(source).toString("base64")}`;
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    const jpeg = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext("2d").drawImage(img, 0, 0);
      return canvas.toDataURL("image/jpeg", 0.86);
    }, dataUrl);
    fs.writeFileSync(OUT, Buffer.from(jpeg.split(",")[1], "base64"));
    console.log(`wrote ${OUT} (${fs.statSync(OUT).size} bytes)`);
  } finally {
    await browser.close();
  }
})().catch((err) => { console.error(err.message); process.exit(1); });
