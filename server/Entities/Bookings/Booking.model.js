// Bookings (spec §7 stage 4). Stage 2 only reads them for the home page;
// stage 4 adds creating, editing and the rest.
const api = require("../api");

const BookingModelDef = { dbName: process.env.DB_NAME || "royal_moment", collection: "bookings" };

// Every booking not in the recycle bin. A deleted booking normally leaves this
// collection for the recycle bin; the deletedAt filter is a second guard, and
// the dashboard also drops payments whose booking is not in this list.
BookingModelDef.listActive = async function () {
  const res = await api.read({ dbName: this.dbName, collection: this.collection, filter: { deletedAt: { $exists: false } } });
  return res?.result || [];
};

module.exports = { BookingModelDef };
