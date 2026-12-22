// Runs in a dedicated process; no database, credentials, URLs or mail access.
// Gets { html } (a whole document) and answers with the PDF, A4. Scripts are
// off and every request but an inline PNG or font is refused.
const fs = require("node:fs");
let browser, stopping = false;
async function stop() { stopping = true; try { await browser?.close(); } finally { process.exit(0); } }
// A block marked data-pin-bottom goes to the bottom of the last page: printed
// once, the PDF says where the link mark right after it (data-pin-mark) landed;
// the spacer before it (data-pin-spacer) then takes exactly the room left below
// it, down to the bottom margin (the body's data-bottom-mm), and it is printed
// again. The mark's link is taken out of the PDF. The page's scripts stay off.
const PIN_MARK = "https://royal-moment.invalid/pin";
async function pinned(page, print) {
  const first = await print();
  const bottomMm = Number(await page.$eval("body", (b) => b.dataset.bottomMm || "").catch(() => ""));
  if (!bottomMm || !(await page.$("[data-pin-bottom]")) || !(await page.$("[data-pin-spacer]"))) return first;
  const { PDFDocument, PDFName } = require("pdf-lib");
  const markOf = (doc) => {
    for (const p of doc.getPages()) for (const ref of p.node.Annots()?.asArray() || []) {
      const a = doc.context.lookup(ref);
      if (a?.lookup?.(PDFName.of("A"))?.lookup?.(PDFName.of("URI"))?.decodeText?.() === PIN_MARK) return { p, ref, y: Math.min(...a.lookup(PDFName.of("Rect")).asArray().slice(0, 4).filter((_, i) => i % 2).map((n) => n.asNumber())) };
    }
    return null;
  };
  // A spacer that crosses a page break leaves part of itself on the page before,
  // so measure again until the table is at the bottom (a few prints at most).
  let doc = await PDFDocument.load(first), spacer = 0;
  for (let i = 0; i < 4; i++) {
    const mark = markOf(doc);
    if (!mark) return first;
    const room = mark.y - bottomMm * 72 / 25.4 - 2; // in pt, a little slack for rounding
    if (room < 3) break;
    spacer += room;
    await page.$eval("[data-pin-spacer]", (el, pt) => { el.style.height = pt + "pt"; }, spacer);
    doc = await PDFDocument.load(await print());
  }
  const again = markOf(doc);
  if (again) again.p.node.set(PDFName.of("Annots"), doc.context.obj(again.p.node.Annots().asArray().filter((r) => r !== again.ref)));
  return Buffer.from(await doc.save());
}
process.on("disconnect", stop); process.on("SIGTERM", stop);
process.on("message", async (message) => {
  if (message.cancel) return stop();
  try {
    const candidates = [process.env.PDF_CHROME_EXECUTABLE, "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"];
    const executablePath = candidates.find((entry) => entry && fs.existsSync(entry));
    if (!executablePath || (process.getuid && process.getuid() === 0)) throw Object.assign(new Error("unavailable"), { code: "PDF_UNAVAILABLE" });
    const puppeteer = await import("puppeteer-core");
    browser = await puppeteer.default.launch({ executablePath, headless: true, timeout: 20000, args: ["--disable-dev-shm-usage"] });
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on("request", (request) => /^data:(image\/png|image\/jpeg|font\/woff2);base64,/.test(request.url()) ? request.continue() : request.abort());
    if (typeof message.html !== "string" || !message.html) throw new Error("no html");
    await page.setContent(message.html, { waitUntil: "load", timeout: 20000 });
    const pdf = await pinned(page, () => page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true, timeout: 60000,
      displayHeaderFooter: true, headerTemplate: "<span></span>", footerTemplate: '<div style="width:100%;text-align:center;font-size:9px;color:#666"><span class="pageNumber"></span> / <span class="totalPages"></span></div>' }));
    if (!stopping && process.send) await new Promise((resolve) => process.send({ ok: true, pdf: Buffer.from(pdf).toString("base64") }, resolve));
  } catch (error) { if (process.send) await new Promise((resolve) => process.send({ ok: false, code: error.code === "PDF_UNAVAILABLE" ? "PDF_UNAVAILABLE" : "PDF_FAILED" }, resolve)); }
  finally { await stop(); }
});
