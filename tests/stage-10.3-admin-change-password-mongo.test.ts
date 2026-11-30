import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import type { UserCredentialDocument } from "../src/identity/credential-documents";
import type { UserDocument } from "../src/identity/documents";
import { databaseCollections } from "../src/server/db/collections";
import { ensureAdminLoginIndexes, ensureIdentityIndexes } from "../src/server/db/indexes";
import { changeAdminPasswordInDatabase, parseAdminPasswordChangeInput } from "../src/server/admin/admin-change-password-operation";
import { hashPassword, verifyPassword } from "../src/server/auth/passwords";
import { MongoAdminSessionStore } from "../src/server/admin/admin-session-store";
import { MongoCredentialRepository } from "../src/server/identity/credential-repository";
import { getDatabase } from "../src/server/db/mongodb";
import { requireGate3LocalMongoTarget, verifyGate3LocalMongoReady } from "./helpers/stage-10.2-gate3-local-mongo";

test("Admin password change invalidates two prior sessions in disposable Mongo", async () => {
  requireGate3LocalMongoTarget();
  const database = await getDatabase();
  const fixtureId = randomUUID();
  const userId = `stage103-admin-change-${fixtureId}`;
  const email = `stage103-change-${fixtureId}@example.invalid`;
  const currentPassword = "Current Admin Password 123";
  const newPassword = "New Admin Password Replacement 456";
  const now = new Date();
  const oldVersion = 9;
  let serverVerified = false;
  const sessionIds: string[] = [];

  try {
    await verifyGate3LocalMongoReady(database);
    serverVerified = true;
    await Promise.all([ensureAdminLoginIndexes(), ensureIdentityIndexes()]);

    const users = database.collection<UserDocument>(databaseCollections.users);
    const credentials = database.collection<UserCredentialDocument>(databaseCollections.userCredentials);
    const credentialRepository = new MongoCredentialRepository(() => Promise.resolve(database));
    const sessions = new MongoAdminSessionStore(() => Promise.resolve(database));
    await users.insertOne({ userId, normalizedEmail: email, role: "admin", createdAt: now, updatedAt: now });
    await credentials.insertOne({
      userId, passwordHash: await hashPassword(currentPassword), disabledAt: null, securityVersion: oldVersion,
      createdAt: now, updatedAt: now,
    });
    await database.collection(databaseCollections.passwordResetTokens).insertOne({
      userId, tokenHash: `fixture-reset-${fixtureId}`, expiresAt: new Date(now.getTime() + 30 * 60_000), createdAt: now,
    });

    const priorSessionIds = await Promise.all([0, 1].map(async () => {
      const sessionId = await sessions.create({ userId, securityVersion: oldVersion, now });
      sessionIds.push(sessionId);
      return sessionId;
    }));
    const parsed = parseAdminPasswordChangeInput({
      currentPassword,
      newPassword,
    });
    assert.equal(parsed.success, true);
    if (!parsed.success) return;

    const wrongPasswordResult = await changeAdminPasswordInDatabase(database, userId, {
      ...parsed.data, currentPassword: "Incorrect current password 123",
    }, {
      verifyPassword,
      hashPassword,
      now: () => now,
    });
    assert.equal(wrongPasswordResult, "invalid");
    assert.equal((await credentials.findOne({ userId }))?.securityVersion, oldVersion);
    assert.equal(await database.collection(databaseCollections.passwordResetTokens).countDocuments({ userId }), 1);

    const result = await changeAdminPasswordInDatabase(database, userId, parsed.data, {
      verifyPassword,
      hashPassword,
      now: () => now,
    });

    assert.equal(result, "changed");
    const updatedCredential = await credentials.findOne({ userId });
    assert.equal(await verifyPassword(updatedCredential?.passwordHash ?? "", newPassword), true);
    assert.equal(updatedCredential?.securityVersion, oldVersion + 1);
    assert.equal(await database.collection(databaseCollections.passwordResetTokens).countDocuments({ userId }), 0);

    for (const sessionId of priorSessionIds) {
      const credentialCurrent = await credentialRepository.isSessionCurrent(userId, oldVersion);
      const sessionRecordCurrent = await sessions.isCurrent({ sessionId, userId, securityVersion: oldVersion, now });
      assert.equal(sessionRecordCurrent, true, "the old record exists but must fail the combined Auth.js check");
      assert.equal(credentialCurrent && sessionRecordCurrent, false, "each previous Admin session must be rejected");
    }
  } finally {
    if (serverVerified) {
      await Promise.all([
        database.collection(databaseCollections.adminLoginSessions).deleteMany({ sessionId: { $in: sessionIds } }),
        database.collection(databaseCollections.passwordResetTokens).deleteMany({ userId }),
        database.collection(databaseCollections.userCredentials).deleteMany({ userId }),
        database.collection(databaseCollections.users).deleteMany({ userId }),
      ]);
    }
    await database.client.close();
  }
});
