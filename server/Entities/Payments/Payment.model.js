// Payments of bookings (spec §7 stage 4). Stage 2 only reads them for the home
// page; stage 4 adds recording, editing and deleting.
const api = require("../api");

const PaymentModelDef = { dbName: process.env.DB_NAME || "royal_moment", collection: "payments" };

PaymentModelDef.listActive = async function () {
  const res = await api.read({ dbName: this.dbName, collection: this.collection, filter: { deletedAt: { $exists: false } } });
  return res?.result || [];
};

module.exports = { PaymentModelDef };
