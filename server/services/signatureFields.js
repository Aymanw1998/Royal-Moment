// The customer signs the PDF itself, in a PDF reader: the document marks the
// signature and date cells with links to these addresses (Chrome turns each
// into a link area at the cell's place and page), and here each mark becomes a
// real field - a signature field and a date field - and the link is removed.
const { PDFDocument, PDFName, PDFString } = require("pdf-lib");

const SIGNATURE_MARK = "https://royal-moment.invalid/field/signature";
const DATE_MARK = "https://royal-moment.invalid/field/date";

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
      if (uri !== SIGNATURE_MARK && uri !== DATE_MARK) { kept.push(ref); continue; }
      const [x1, y1, x2, y2] = annot.lookup(PDFName.of("Rect")).asArray().map((n) => n.asNumber());
      const box = { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
      if (uri === SIGNATURE_MARK) {
        const field = context.register(context.obj({
          FT: "Sig", T: PDFString.of("customer_signature"), TU: PDFString.of("Customer signature"),
          Type: "Annot", Subtype: "Widget", F: 4, P: page.ref,
          Rect: [box.x, box.y, box.x + box.width, box.y + box.height],
        }));
        kept.push(field);
        form.acroForm.addField(field);
      } else {
        const date = form.createTextField("sign_date");
        date.addToPage(page, { ...box, borderWidth: 0 });
        date.setFontSize(11);
        // addToPage put the widget on the page already; keep it with the rest.
        kept.push(...date.acroField.getWidgets().map((w) => context.getObjectRef(w.dict)).filter(Boolean));
      }
    }
    page.node.set(PDFName.of("Annots"), context.obj([...new Set(kept)]));
  }
  return Buffer.from(await doc.save());
}

module.exports = { addSignatureFields, SIGNATURE_MARK, DATE_MARK };
