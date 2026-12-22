// services/renderReportPdf.js renders ready HTML ({ html }) in its own process.
const assert = require("node:assert/strict");
const test = require("node:test");
const { renderReportPdf } = require("../services/renderReportPdf");

test("refuses anything but a non-empty HTML string, without starting a renderer", async () => {
  for (const input of [undefined, null, {}, { html: "" }, { html: 42 }, { report: {} }]) {
    await assert.rejects(renderReportPdf(input), (err) => err.code === "PDF_BAD_INPUT", JSON.stringify(input));
  }
});

test("a cancelled signal is refused before anything starts", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(renderReportPdf({ html: "<p>שלום</p>" }, controller.signal), /cancelled/);
});

// One worker stays up between documents, so Chrome is not started for each one.
const path = require("node:path");
const { createPdfRenderer } = require("../services/renderReportPdf");
const FAKE = path.join(__dirname, "helpers", "fakePdfWorker.js");
const pidOf = (buffer) => buffer.toString().split(":")[0];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("documents one after another share one worker; it stops after the idle time and a new one starts", async () => {
  const render = createPdfRenderer({ workerPath: FAKE, idleMs: 150 });
  const a = await render({ html: "<p>א</p>" });
  const b = await render({ html: "<p>ב</p>" });
  assert.equal(b.toString().split(":")[1], "<p>ב</p>");
  assert.equal(pidOf(a), pidOf(b), "the same worker");
  await sleep(400);
  const c = await render({ html: "<p>ג</p>" });
  assert.notEqual(pidOf(c), pidOf(a), "a fresh worker after the idle time");
  render.stop();
});

test("documents asked at the same time each get their own answer", async () => {
  const render = createPdfRenderer({ workerPath: FAKE, idleMs: 1000 });
  const out = await Promise.all(["1", "slow", "3"].map((html) => render({ html })));
  assert.deepEqual(out.map((b) => b.toString().split(":")[1]), ["1", "slow", "3"]);
  render.stop();
});

test("a worker that dies fails only its document; the next one gets a new worker", async () => {
  const render = createPdfRenderer({ workerPath: FAKE, idleMs: 1000 });
  const first = await render({ html: "x" });
  await assert.rejects(render({ html: "die" }));
  const next = await render({ html: "y" });
  assert.notEqual(pidOf(next), pidOf(first));
  render.stop();
});

test("a document that takes too long fails, and the stuck worker is replaced", async () => {
  const render = createPdfRenderer({ workerPath: FAKE, idleMs: 1000, timeoutMs: 200 });
  const first = await render({ html: "x" });
  await assert.rejects(render({ html: "slow" }), /PDF_TIMEOUT/);
  const next = await render({ html: "y" });
  assert.notEqual(pidOf(next), pidOf(first));
  render.stop();
});
