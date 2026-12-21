// Who did something, as other users see it. req.actor comes from
// middleware/loadActor ({ id, tz, firstName, lastName, name, email, credentialVersion });
// with no actor (a job, a script) the action belongs to the system.
const SYSTEM_ACTOR = "system";
const SYSTEM_ACTOR_NAME = "המערכת";

// The reference stored for the actor (usually their id), or the system's.
const actorRef = (actor, ref) => (actor ? ref : SYSTEM_ACTOR);

const actorDisplayName = (actor) => (actor ? actor.name || String(actor.tz || "") : SYSTEM_ACTOR_NAME);

// Who a lock names to others.
const lockOwner = (actor) => (actor
  ? { name: actor.name, tz: actor.tz }
  : { name: SYSTEM_ACTOR_NAME, tz: "" });

module.exports = { SYSTEM_ACTOR, SYSTEM_ACTOR_NAME, actorRef, actorDisplayName, lockOwner };
