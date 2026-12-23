// Who did something, as other users see it. req.actor comes from
// middleware/loadActor ({ id, phone, tz, firstName, lastName, name, email, ... });
// with no actor (a job, a script) the action belongs to the system.
const { showPhone } = require("./phone");
const SYSTEM_ACTOR = "system";
const SYSTEM_ACTOR_NAME = "המערכת";

// The reference stored for the actor (usually their id), or the system's.
const actorRef = (actor, ref) => (actor ? ref : SYSTEM_ACTOR);

// The root user (systemAdmin, created at setup) is never named to others:
// loadActor marks it hidden, and its name shows nowhere.
const shownName = (actor) => (actor?.hidden ? "" : String(actor?.name || ""));

const actorDisplayName = (actor) => (actor ? (actor.hidden ? "" : actor.name || showPhone(actor.phone)) : SYSTEM_ACTOR_NAME);

// Who a lock names to others: the name only.
const lockOwner = (actor) => ({ name: actor ? shownName(actor) : SYSTEM_ACTOR_NAME });

module.exports = { SYSTEM_ACTOR, SYSTEM_ACTOR_NAME, actorRef, actorDisplayName, lockOwner, shownName };
