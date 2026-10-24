import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import test from "node:test";

import { databaseCollections } from "../src/server/db/collections";
import { ensureIdentityIndexes, ensurePasswordResetIndexes } from "../src/server/db/indexes";
import { getDatabase } from "../src/server/db/mongodb";
import { MongoPasswordResetRepository } from "../src/server/identity/password-reset-repository";
import { requireGate3LocalMongoTarget, verifyGate3LocalMongoReady } from "./helpers/stage-10.2-gate3-local-mongo";

// Preserved from the original Login Mongo test; NOT part of Gate 3 Login acceptance.
test("Customer password reset refuses a persisted Admin role", async () => {
  requireGate3LocalMongoTarget();
  const database = await getDatabase();
  const fixtureId = randomUUID();
  const customerId = `gate3-customer-${fixtureId}`;
  const adminId = `gate3-promoted-${fixtureId}`;
  const tokenHashes = [randomBytes(32).toString("hex"), randomBytes(32).toString("hex")];
  const created = new Date();
  let serverVerified = false;
  try {
    await verifyGate3LocalMongoReady(database);
    serverVerified = true;
    await Promise.all([ensureIdentityIndexes(), ensurePasswordResetIndexes()]);
    const users = database.collection(databaseCollections.users);
    const credentials = database.collection(databaseCollections.userCredentials);
    const tokens = database.collection(databaseCollections.passwordResetTokens);
    const reset = new MongoPasswordResetRepository(() => Promise.resolve(database));
    for (const [userId, suffix] of [[customerId, "customer"], [adminId, "promoted"]]) {
      await users.insertOne({ userId, normalizedEmail: `gate3-${suffix}-${fixtureId}@example.invalid`, role: "customer",
        createdAt: created, updatedAt: created });
      await credentials.insertOne({ userId, passwordHash: "old-fixture-hash", securityVersion: 0,
        disabledAt: null, createdAt: created, updatedAt: created });
    }
    await tokens.insertMany(tokenHashes.map((tokenHash, index) => ({
      tokenHash, userId: index === 0 ? customerId : adminId, createdAt: created,
      expiresAt: new Date(created.getTime() + 30 * 60_000),
    })));
    await users.updateOne({ userId: adminId }, { $set: { role: "admin", updatedAt: new Date(created.getTime() + 1) } });
    assert.equal(await reset.consumeAndChangePassword({ tokenHash: tokenHashes[1], now: created, passwordHash: "new-fixture-hash" }), false);
    assert.equal((await credentials.findOne({ userId: adminId }))?.passwordHash, "old-fixture-hash");
    assert.equal(await reset.consumeAndChangePassword({ tokenHash: tokenHashes[0], now: created, passwordHash: "new-fixture-hash" }), true);
    assert.equal((await credentials.findOne({ userId: customerId }))?.passwordHash, "new-fixture-hash");
  } finally {
    try {
      if (serverVerified) {
        await Promise.all([
          database.collection(databaseCollections.passwordResetTokens).deleteMany({ tokenHash: { $in: tokenHashes } }),
          database.collection(databaseCollections.userCredentials).deleteMany({ userId: { $in: [customerId, adminId] } }),
          database.collection(databaseCollections.users).deleteMany({ userId: { $in: [customerId, adminId] } }),
        ]);
      }
    } finally { await database.client.close(); }
  }
});
