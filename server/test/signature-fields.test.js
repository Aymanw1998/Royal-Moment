// The PDF the customer signs in a PDF reader: a real signature field and a
// date field where the document's markers are, and the markers gone.
const assert = require("node:assert/strict");
const test = require("node:test");
const { PDFDocument, PDFName, PDFString } = require("pdf-lib");
const { addSignatureFields, SIGNATURE_MARK } = require("../services/signatureFields");

async function withMarks(marks) {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  const page = doc.addPage([595, 842]);
  const annots = marks.map(([uri, rect]) => doc.context.register(doc.context.obj({
    Type: "Annot", Subtype: "Link", Rect: rect, Border: [0, 0, 0],
    A: { Type: "Action", S: "URI", URI: PDFString.of(uri) },
  })));
  page.node.set(PDFName.of("Annots"), doc.context.obj(annots));
  return Buffer.from(await doc.save());
}

test("signature fields: a signature field in place of its mark (no date field), on their page; the marks removed", async () => {
  const pdf = await withMarks([[SIGNATURE_MARK, [300, 395, 553, 440]], ["https://royal-moment.invalid/field/date", [42, 406, 296, 429]], ["https://example.com/", [0, 0, 10, 10]]]);
  const out = await PDFDocument.load(await addSignatureFields(pdf));
  const fields = out.getForm().getFields();
  const byName = Object.fromEntries(fields.map((f) => [f.getName(), f]));
  assert.deepEqual(Object.keys(byName).sort(), ["customer_signature"]);
  assert.equal(byName.customer_signature.acroField.dict.lookup(PDFName.of("FT")).toString(), "/Sig");
  const widget = byName.customer_signature.acroField.getWidgets()[0];
  assert.deepEqual(widget.getRectangle(), { x: 300, y: 395, width: 253, height: 45 });
  const page2 = out.getPages()[1];
  assert.equal(widget.P().toString(), page2.ref.toString(), "on the page of its mark");
  const uris = page2.node.Annots().asArray().map((r) => out.context.lookup(r)).map((a) => a.lookup(PDFName.of("A"))?.lookup(PDFName.of("URI"))?.decodeText());
  assert.deepEqual(uris.filter(Boolean), ["https://royal-moment.invalid/field/date", "https://example.com/"], "only the signature mark is taken out");
  const onPage = new Set(page2.node.Annots().asArray().map(String));
  for (const f of fields) assert.ok(onPage.has(String(out.context.getObjectRef(f.acroField.getWidgets()[0].dict))), f.getName() + " is on the page");
});

test("signature fields: a PDF with no marks comes back without fields", async () => {
  const out = await PDFDocument.load(await addSignatureFields(await withMarks([])));
  assert.equal(out.getForm().getFields().length, 0);
});
