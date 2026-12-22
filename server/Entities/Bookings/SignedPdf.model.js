// The signed PDFs customers send back, one row per upload; the latest counts.
// Kept apart from the bookings so the files never ride along with a list.
const api = require("../api");
const { ensureIndexes, collectionOf } = require("../../utils/ensureIndexes");

const store = { dbName: process.env.DB_NAME || "royal_moment", collection: "signed_pdfs" };
const bytesOf = (pdf) => Buffer.isBuffer(pdf) ? pdf : Buffer.from(pdf?.buffer ?? pdf ?? []);
const SignedPdfModelDef = {
  ...store,
  async create(data) { return (await api.create({ ...store, data })).result; },
  async latestFor(bookingId) {
    const [row] = (await api.readSorted({ ...store, filter: { bookingId: String(bookingId) }, sort: { uploadedAt: -1, _id: -1 }, limit: 1 })).result;
    return row ? { ...row, pdf: bytesOf(row.pdf) } : null;
  },
  ensureIndexes: () => ensureIndexes(collectionOf(store), [{ key: { bookingId: 1, uploadedAt: -1 } }]),
};

module.exports = { SignedPdfModelDef };
