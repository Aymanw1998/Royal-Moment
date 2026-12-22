// The customer signs the PDF itself, in a PDF reader: the document marks the
// signature cell with a link to this address (Chrome turns it into a link area
// at the cell's place and page), and here the mark becomes a real signature
// field and the link is removed. The date cell stays empty, to fill by pen.
const { PDFDocument, PDFName, PDFString } = require("pdf-lib");

const SIGNATURE_MARK = "https://royal-moment.invalid/field/signature";

// pdf -> the same PDF with the fields (unchanged pages, no marks left).
async function addSignatureFields(pdf) {
  const doc = await PDFDocument.load(pdf);
  const form = doc.getForm();
  const { context } = doc;
  for (const page of doc.getPages()) {
    const annots = page.node.Annots();
    if (!annots) continue;
    const kept = [];
    for (const ref of annots.asArray()) {
      const annot = context.lookup(ref);
      const uri = annot?.lookup?.(PDFName.of("A"))?.lookup?.(PDFName.of("URI"))?.decodeText?.();
      if (uri !== SIGNATURE_MARK) { kept.push(ref); continue; }
      const [x1, y1, x2, y2] = annot.lookup(PDFName.of("Rect")).asArray().map((n) => n.asNumber());
      const box = { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
      {
        const field = context.register(context.obj({
          FT: "Sig", T: PDFString.of("customer_signature"), TU: PDFString.of("Customer signature"),
          Type: "Annot", Subtype: "Widget", F: 4, P: page.ref,
          Rect: [box.x, box.y, box.x + box.width, box.y + box.height],
        }));
        kept.push(field);
        form.acroForm.addField(field);
      }
    }
    page.node.set(PDFName.of("Annots"), context.obj([...new Set(kept)]));
  }
  return Buffer.from(await doc.save());
}

module.exports = { addSignatureFields, SIGNATURE_MARK };
