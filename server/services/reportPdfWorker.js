// Runs in a dedicated process; no database, credentials, URLs or mail access.
// Kept up between documents (services/renderReportPdf.js stops it when idle),
// with one Chrome that is started on the first document and reused. Each
// message is { id, html } (a whole document); the answer is { id, ok, pdf }
// (A4), one document at a time. Scripts are off and every request but an
// inline PNG, JPEG or font is refused.
const fs = require("node:fs");
let browser = null, stopping = false, queue = Promise.resolve();
async function stop() { stopping = true; try { await browser?.close(); } catch { /* gone */ } finally { process.exit(0); } }

// A block marked data-pin-bottom goes to the bottom of the last page. On a
// one-page document the room left under it is measured on the page and given
// to the spacer before it
// (data-pin-spacer), down to the bottom margin (the body's data-bottom-mm);
// the PDF then says where the link mark right after it (data-pin-mark) landed,
// and only when that is off (a row pushed to a new page, say) is it printed
// again, growing the spacer step by step from nothing. A block that lands alone
// on the last page takes the part marked data-pin-with along. The mark's link is taken
// out of the PDF. The page's scripts stay off; the measuring is ours.
const PIN_MARK = "https://royal-moment.invalid/pin";
const MM = 96 / 25.4; // CSS px per mm
async function pinned(page, print, margins) {
  const bottomMm = Number(await page.$eval("body", (b) => b.dataset.bottomMm || "").catch(() => ""));
  if (!bottomMm || !(await page.$("[data-pin-bottom]")) || !(await page.$("[data-pin-spacer]"))) return print();
  const { PDFDocument, PDFName } = require("pdf-lib");
  const markOf = (doc) => {
    const pages = doc.getPages();
    for (const p of pages) for (const ref of p.node.Annots()?.asArray() || []) {
      const a = doc.context.lookup(ref);
      if (a?.lookup?.(PDFName.of("A"))?.lookup?.(PDFName.of("URI"))?.decodeText?.() === PIN_MARK) return { p, ref, last: p === pages[pages.length - 1], y: Math.min(...a.lookup(PDFName.of("Rect")).asArray().slice(0, 4).filter((_, i) => i % 2).map((n) => n.asNumber())) };
    }
    return null;
  };
  const roomOf = (mark) => mark.y - bottomMm * 72 / 25.4 - 2; // in pt, a little slack for rounding
  const setSpacer = (pt) => page.$eval("[data-pin-spacer]", (el, h) => { el.style.height = h + "pt"; }, pt);

  // The estimate: where the spacer starts on its page, and the room below the
  // pinned block there. A block that does not fit gets no spacer here.
  const pageH = (297 - margins.top - margins.bottom) * MM;
  const { top, height } = await page.$eval("[data-pin-spacer]", (el) => {
    const pin = document.querySelector("[data-pin-mark]").getBoundingClientRect();
    const start = el.getBoundingClientRect().top + window.scrollY;
    return { top: start, height: pin.bottom + window.scrollY - start };
  });
  // Only for one page: across a page break a row that may not be split moves
  // to the next page on paper, so the screen no longer says where things land.
  const expectedPages = Math.ceil((top + height) / pageH);
  const estimate = expectedPages === 1 ? Math.max(0, (pageH - top - height - 2) * 72 / 96) : 0;
  if (estimate > 0) await setSpacer(estimate);
  let doc = await PDFDocument.load(await print());
  let mark = markOf(doc), spacer = estimate;
  if (!mark) return Buffer.from(await doc.save());
  // Off: on a page further than the content needs, or past the bottom margin -
  // start again from no spacer and grow it (a few prints at most).
  if (doc.getPageCount() > expectedPages || !mark.last || roomOf(mark) < -1) {
    spacer = 0;
    await setSpacer(0);
    doc = await PDFDocument.load(await print());
    mark = markOf(doc);
  }
  // Alone on the last page: nothing above it there but the margin.
  const alone = mark && spacer === 0 && doc.getPageCount() > 1 && mark.last
    && mark.p.getHeight() - margins.top * 72 / 25.4 - mark.y <= height * 72 / 96 + 4;
  if (alone && await page.$("[data-pin-with]")) {
    await page.$eval("[data-pin-with]", (el) => { el.style.breakBefore = "page"; });
    doc = await PDFDocument.load(await print());
    mark = markOf(doc);
  }
  for (let i = 0; mark && i < 4; i++) {
    const room = roomOf(mark);
    if (room < 3) break;
    spacer += room;
    await setSpacer(spacer);
    doc = await PDFDocument.load(await print());
    mark = markOf(doc);
  }
  if (mark) mark.p.node.set(PDFName.of("Annots"), doc.context.obj(mark.p.node.Annots().asArray().filter((r) => r !== mark.ref)));
  return Buffer.from(await doc.save());
}

// Chrome, started once and started again if it went away.
async function chrome() {
  if (browser?.connected) return browser;
  const candidates = [process.env.PDF_CHROME_EXECUTABLE, "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"];
  const executablePath = candidates.find((entry) => entry && fs.existsSync(entry));
  if (!executablePath || (process.getuid && process.getuid() === 0)) throw Object.assign(new Error("unavailable"), { code: "PDF_UNAVAILABLE" });
  const puppeteer = await import("puppeteer-core");
  browser = await puppeteer.default.launch({ executablePath, headless: true, timeout: 20000, args: ["--disable-dev-shm-usage"] });
  return browser;
}

// The page's own @page margins, for measuring (the document's CSS sets them).
const marginsOf = (html) => {
  const m = /@page\{[^}]*margin:\s*([\d.]+)mm\s+([\d.]+)mm\s+([\d.]+)mm/.exec(html);
  return m ? { top: Number(m[1]), side: Number(m[2]), bottom: Number(m[3]) } : { top: 14, side: 12, bottom: 16 };
};

async function renderOne(html) {
  if (typeof html !== "string" || !html) throw new Error("no html");
  const page = await (await chrome()).newPage();
  try {
    const margins = marginsOf(html);
    // The page as wide as the printed text, so lines wrap as they will on paper.
    await page.setViewport({ width: Math.round((210 - 2 * margins.side) * MM), height: 1000 });
    await page.emulateMediaType("print");
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on("request", (request) => /^data:(image\/png|image\/jpeg|font\/woff2);base64,/.test(request.url()) ? request.continue() : request.abort());
    await page.setContent(html, { waitUntil: "load", timeout: 20000 });
    return await pinned(page, () => page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true, timeout: 60000,
      displayHeaderFooter: true, headerTemplate: "<span></span>", footerTemplate: '<div style="width:100%;text-align:center;font-size:9px;color:#000"><span class="pageNumber"></span> / <span class="totalPages"></span></div>' }), margins);
  } finally { await page.close().catch(() => {}); }
}

process.on("disconnect", stop); process.on("SIGTERM", stop);
process.on("message", (message) => {
  if (message?.cancel) return stop();
  const { id, html } = message || {};
  queue = queue.then(async () => {
    if (stopping) return;
    let answer;
    try { answer = { id, ok: true, pdf: Buffer.from(await renderOne(html)).toString("base64") }; }
    catch (error) { answer = { id, ok: false, code: error.code === "PDF_UNAVAILABLE" ? "PDF_UNAVAILABLE" : "PDF_FAILED" }; }
    if (!stopping && process.send) await new Promise((resolve) => process.send(answer, resolve));
  });
});
