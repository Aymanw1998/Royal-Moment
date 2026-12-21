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
