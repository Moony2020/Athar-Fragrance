import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { MongoClient } from "mongodb";

import type { UserCredentialDocument } from "../src/identity/credential-documents";
import type { UserDocument } from "../src/identity/documents";
import { databaseCollections } from "../src/server/db/collections";
import { ensureIdentityIndexes, ensurePasswordResetIndexes } from "../src/server/db/indexes";
import { MongoAdminSessionStore } from "../src/server/admin/admin-session-store";
import { MongoCredentialRepository } from "../src/server/identity/credential-repository";
import { MongoPasswordResetRepository } from "../src/server/identity/password-reset-repository";
import { getDatabase } from "../src/server/db/mongodb";
import { hashResetToken, resetAdminPassword } from "../src/server/auth/password-reset";
import { requireGate3LocalMongoTarget, verifyGate3LocalMongoReady } from "./helpers/stage-10.2-gate3-local-mongo";

let sharedMongoClient: MongoClient | undefined;

after(async () => {
  await sharedMongoClient?.close();
});

test("Admin password reset rejects an expired token in disposable Mongo", async () => {
  requireGate3LocalMongoTarget();
  const database = await getDatabase();
  sharedMongoClient ??= database.client;
  const fixtureId = randomUUID();
  const userId = `stage103-admin-reset-expired-${fixtureId}`;
  const email = `stage103-reset-expired-${fixtureId}@example.invalid`;
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  let serverVerified = false;

  try {
    await verifyGate3LocalMongoReady(database);
    serverVerified = true;
    await Promise.all([ensureIdentityIndexes(), ensurePasswordResetIndexes()]);

    await database.collection<UserDocument>(databaseCollections.users).insertOne({
      userId, normalizedEmail: email, role: "admin", createdAt: now, updatedAt: now,
    });
    await database.collection<UserCredentialDocument>(databaseCollections.userCredentials).insertOne({
      userId, passwordHash: "fixture-old-hash", disabledAt: null, securityVersion: 7,
      createdAt: now, updatedAt: now,
    });
    await database.collection(databaseCollections.passwordResetTokens).insertOne({
      userId, tokenHash: hashResetToken(token), expiresAt: now, createdAt: now,
    });

    const reset = new MongoPasswordResetRepository(() => Promise.resolve(database));
    const result = await resetAdminPassword({ token, password: "A valid replacement password 123" }, {
      reset,
      hashPassword: async () => "fixture-new-hash",
      now: () => now,
    });

    assert.equal(result, false);
    assert.deepEqual(await database.collection(databaseCollections.userCredentials)
      .findOne({ userId }, { projection: { _id: 0, passwordHash: 1, securityVersion: 1 } }), {
      passwordHash: "fixture-old-hash", securityVersion: 7,
    });
    assert.equal(await database.collection(databaseCollections.passwordResetTokens)
      .countDocuments({ userId, tokenHash: hashResetToken(token) }), 1);
  } finally {
    if (serverVerified) {
      await Promise.all([
        database.collection(databaseCollections.passwordResetTokens).deleteMany({ userId }),
        database.collection(databaseCollections.userCredentials).deleteMany({ userId }),
        database.collection(databaseCollections.users).deleteMany({ userId }),
      ]);
    }
  }
});

test("Admin reset token is consumed once under concurrency and invalidates prior sessions", async () => {
  requireGate3LocalMongoTarget();
  const database = await getDatabase();
  sharedMongoClient ??= database.client;
  const fixtureId = randomUUID();
  const userId = `stage103-admin-reset-once-${fixtureId}`;
  const email = `stage103-reset-once-${fixtureId}@example.invalid`;
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const oldVersion = 4;
  let serverVerified = false;
  const sessionIds: string[] = [];

  try {
    await verifyGate3LocalMongoReady(database);
    serverVerified = true;
    await Promise.all([ensureIdentityIndexes(), ensurePasswordResetIndexes()]);

    const users = database.collection<UserDocument>(databaseCollections.users);
    const credentials = database.collection<UserCredentialDocument>(databaseCollections.userCredentials);
    const tokens = database.collection(databaseCollections.passwordResetTokens);
    const passwordReset = new MongoPasswordResetRepository(() => Promise.resolve(database));
    const credentialRepository = new MongoCredentialRepository(() => Promise.resolve(database));
    const sessions = new MongoAdminSessionStore(() => Promise.resolve(database));

    await users.insertOne({ userId, normalizedEmail: email, role: "admin", createdAt: now, updatedAt: now });
    await credentials.insertOne({
      userId, passwordHash: "fixture-old-hash", disabledAt: null, securityVersion: oldVersion,
      createdAt: now, updatedAt: now,
    });
    await tokens.insertOne({ userId, tokenHash: hashResetToken(token), expiresAt: new Date(now.getTime() + 30 * 60_000), createdAt: now });

    const priorSessions = await Promise.all([0, 1].map(async () => {
      const sessionId = await sessions.create({ userId, securityVersion: oldVersion, now });
      sessionIds.push(sessionId);
      return sessionId;
    }));

    const results = await Promise.all([
      resetAdminPassword({ token, password: "A first valid replacement password 123" }, {
        reset: passwordReset, hashPassword: async () => "fixture-first-new-hash", now: () => now,
      }),
      resetAdminPassword({ token, password: "A second valid replacement password 456" }, {
        reset: passwordReset, hashPassword: async () => "fixture-second-new-hash", now: () => now,
      }),
    ]);

    assert.equal(results.filter(Boolean).length, 1);
    const updatedCredential = await credentials.findOne({ userId });
    assert.equal(updatedCredential?.securityVersion, oldVersion + 1);
    assert.ok(["fixture-first-new-hash", "fixture-second-new-hash"].includes(updatedCredential?.passwordHash ?? ""));
    assert.equal(await tokens.countDocuments({ userId }), 0);

    for (const sessionId of priorSessions) {
      const credentialCurrent = await credentialRepository.isSessionCurrent(userId, oldVersion);
      const sessionCurrent = await sessions.isCurrent({ sessionId, userId, securityVersion: oldVersion, now });
      assert.equal(sessionCurrent, true, "the session record remains, but its credential version must reject it");
      assert.equal(credentialCurrent && sessionCurrent, false, "Auth.js must reject each prior session after the reset");
    }

    const replay = await resetAdminPassword({ token, password: "A third valid replacement password 789" }, {
      reset: passwordReset, hashPassword: async () => "fixture-replay-hash", now: () => now,
    });
    assert.equal(replay, false);
    assert.equal((await credentials.findOne({ userId }))?.securityVersion, oldVersion + 1);
  } finally {
    if (serverVerified) {
      await Promise.all([
        database.collection(databaseCollections.adminLoginSessions).deleteMany({ sessionId: { $in: sessionIds } }),
        database.collection(databaseCollections.passwordResetTokens).deleteMany({ userId }),
        database.collection(databaseCollections.userCredentials).deleteMany({ userId }),
        database.collection(databaseCollections.users).deleteMany({ userId }),
      ]);
    }
  }
});
