// In-memory fan-out of instant events to the open streams of THIS process.
//   staff subscribers get `change` and `lock` (broadcastStaff) of their own
//   hall only: each subscriber has the hall its screen works in.
// Events carry only ids, never data. A subscriber whose send() throws is
// dropped, so one dead stream never blocks the others.
function createLiveHub() {
  const subscribers = new Set();

  function subscribe(kind, id, send, hallId = "") {
    const subscriber = { kind, id: String(id), send, hallId: String(hallId || "") };
    subscribers.add(subscriber);
    return () => { subscribers.delete(subscriber); };
  }

  function deliver(subscriber, type, payload) {
    try {
      subscriber.send(type, payload);
    } catch {
      subscribers.delete(subscriber);
    }
  }

  function broadcastStaff(type, payload, hallId = "") {
    const hall = String(hallId || "");
    for (const subscriber of [...subscribers]) {
      if (subscriber.kind === "staff" && subscriber.hallId === hall) deliver(subscriber, type, payload);
    }
  }

  return { subscribe, broadcastStaff };
}

const liveHub = createLiveHub();

const notifyChange = (entity, id, hallId) => liveHub.broadcastStaff("change", { entity, id }, hallId);

module.exports = { createLiveHub, liveHub, notifyChange };
