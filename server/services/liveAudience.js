// Who on the live stream may receive a `change` or `lock` event. There is one
// role (every user is a manager), so every signed-in user receives every
// event; only an unknown event type, or no actor, reaches nobody.
const TYPES = new Set(["change", "lock"]);

// type: "change" | "lock"; payload: { entity, id } | { key }.
function mayReceive(actor, type) {
  return Boolean(actor) && TYPES.has(type);
}

module.exports = { mayReceive };
