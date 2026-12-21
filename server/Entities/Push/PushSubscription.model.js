const api = require("../api");
const { ensureIndexes, collectionOf } = require("../../utils/ensureIndexes");

// PushSubscriptions: one row per browser/device endpoint, owned by a user (userId).
const PushSubscriptionModelDef = {
    dbName: process.env.DB_NAME || "royal_moment",

    collections: {
        active: "PushSubscriptions",
    },

    fields: {
        userId: { type: "string", required: true },
        endpoint: { type: "string", required: true },
        keys: { type: "object", required: true },
        createdAt: { type: "date", required: true },
    },
};

const rows = (res) => res?.result || [];

PushSubscriptionModelDef.listUsers = async function (userIds) {
    if (!userIds?.length) return [];
    return rows(await api.read({
        dbName: this.dbName, collection: this.collections.active,
        filter: { userId: { $in: userIds.map(String) } },
    }));
};

// One row per endpoint: the latest sign-in on a device owns it.
PushSubscriptionModelDef.upsert = async function (doc) {
    const { endpoint, ...rest } = doc;
    return await api.update({
        dbName: this.dbName, collection: this.collections.active,
        filter: { endpoint }, newData: { ...rest, endpoint },
    });
};

// `userId`, when given, limits the delete to the caller's own row.
PushSubscriptionModelDef.remove = async function (endpoint, userId = null) {
    const filter = { endpoint };
    if (userId) filter.userId = String(userId);
    return await api.delete({ dbName: this.dbName, collection: this.collections.active, filter });
};

// Keeps the user's newest `max` subscriptions; the oldest are deleted.
PushSubscriptionModelDef.trimOwner = async function (userId, max) {
    const list = rows(await api.read({ dbName: this.dbName, collection: this.collections.active, filter: { userId: String(userId) } }));
    if (list.length <= max) return 0;
    const oldest = list.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)).slice(0, list.length - max);
    for (const row of oldest) await this.remove(row.endpoint);
    return oldest.length;
};

const PUSH_SUBSCRIPTION_INDEXES = [{ key: { endpoint: 1 }, options: { unique: true } }];
const ensurePushSubscriptionIndexes = (collection) => ensureIndexes(
    collection || collectionOf({ dbName: PushSubscriptionModelDef.dbName, collection: PushSubscriptionModelDef.collections.active }),
    PUSH_SUBSCRIPTION_INDEXES,
);

module.exports = { PushSubscriptionModelDef, PUSH_SUBSCRIPTION_INDEXES, ensurePushSubscriptionIndexes };
