// Publishes live events to signed-in users by writing LiveEvents rows; each
// user's open stream (in whichever server process) picks them up within a
// poll interval. Blank recipients are skipped and duplicates written once.
function createLiveBus({ model, now = () => new Date() } = {}) {
  const getModel = () => model || require("../Entities/Live/LiveEvent.model").LiveEventModelDef;

  // recipientId: the user id (every user has one; the ID number is optional).
  async function publish(recipientId, type, payload = {}) {
    const id = String(recipientId ?? "").trim();
    if (!id) return;
    await getModel().create({ recipientId: id, type, payload, at: now() });
  }

  async function publishToMany(recipientIds, type, payload = {}) {
    const unique = [...new Set((recipientIds || []).map((id) => String(id ?? "").trim()).filter(Boolean))];
    for (const id of unique) await publish(id, type, payload);
  }

  return { publish, publishToMany };
}

const liveBus = createLiveBus();

module.exports = { ...liveBus, createLiveBus };
