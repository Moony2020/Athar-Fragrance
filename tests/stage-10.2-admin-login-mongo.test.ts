import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import { MongoServerError } from "mongodb";

import { databaseCollections } from "../src/server/db/collections";
import { ensureAdminLoginIndexes } from "../src/server/db/indexes";
import { getDatabase } from "../src/server/db/mongodb";
import { MongoAdminLoginRateLimitStore, hmacAdminLoginIdentifier } from "../src/server/admin/admin-login-rate-limit-store";
import { MongoAdminSessionStore, ADMIN_ABSOLUTE_MS, ADMIN_IDLE_MS } from "../src/server/admin/admin-session-store";
import { requireGate3LocalMongoTarget, verifyGate3LocalMongoReady } from "./helpers/stage-10.2-gate3-local-mongo";

test("Gate 3 Mongo limiter and Admin session boundaries", async () => {
  requireGate3LocalMongoTarget();
  const database = await getDatabase();
  const fixtureId = randomUUID();
  const secret = randomBytes(32).toString("hex");
  const email = `gate3-${fixtureId}@example.invalid`;
  const ip = `test-ip-${fixtureId}`;
  const now = new Date(Date.now() - 5_000);
  const limiter = new MongoAdminLoginRateLimitStore(() => Promise.resolve(database), secret);
  const sessions = new MongoAdminSessionStore(() => Promise.resolve(database));
  const attemptIds: string[] = [];
  const sessionIds: string[] = [];
  const emailHmac = hmacAdminLoginIdentifier(secret, "email", email);
  const ipHmac = hmacAdminLoginIdentifier(secret, "ip", ip);
  const counterHmacs = [emailHmac, ipHmac];
  let serverVerified = false;
  try {
    await verifyGate3LocalMongoReady(database);
    serverVerified = true;
    await ensureAdminLoginIndexes();
    for (let index = 0; index < 5; index += 1) {
      const attemptId = randomBytes(32).toString("base64url");
      attemptIds.push(attemptId);
      assert.deepEqual(await limiter.recordAttempt({ email, clientIp: ip, now, attemptId }),
        { allowed: true, outcome: "decided" });
    }
    const deniedId = randomBytes(32).toString("base64url");
    attemptIds.push(deniedId);
    assert.deepEqual(await limiter.recordAttempt({ email, clientIp: ip, now, attemptId: deniedId }),
      { allowed: false, outcome: "decided" });
    assert.deepEqual(await limiter.recordAttempt({ email, clientIp: ip, now, attemptId: deniedId }),
      { allowed: false, outcome: "decided" });
    assert.equal(await database.collection(databaseCollections.adminLoginAttempts).countDocuments({ attemptId: deniedId }), 1);
    const freshWindowId = randomBytes(32).toString("base64url");
    attemptIds.push(freshWindowId);
    assert.deepEqual(await limiter.recordAttempt({ email, clientIp: ip, now: new Date(now.getTime() + 15 * 60_000), attemptId: freshWindowId }),
      { allowed: true, outcome: "decided" });
    for (let index = 0; index < 14; index += 1) {
      const otherEmail = `gate3-${index}-${fixtureId}@example.invalid`;
      counterHmacs.push(hmacAdminLoginIdentifier(secret, "email", otherEmail));
      const attemptId = randomBytes(32).toString("base64url");
      attemptIds.push(attemptId);
      assert.equal((await limiter.recordAttempt({ email: otherEmail, clientIp: ip, now, attemptId })).allowed, true);
    }
    const blockedIpEmail = `gate3-ip-block-${fixtureId}@example.invalid`;
    counterHmacs.push(hmacAdminLoginIdentifier(secret, "email", blockedIpEmail));
    const blockedIpAttempt = randomBytes(32).toString("base64url");
    attemptIds.push(blockedIpAttempt);
    assert.deepEqual(await limiter.recordAttempt({ email: blockedIpEmail, clientIp: ip, now, attemptId: blockedIpAttempt }),
      { allowed: false, outcome: "decided" });
    const concurrentEmail = `gate3-concurrent-${fixtureId}@example.invalid`;
    const concurrentIp = `concurrent-ip-${fixtureId}`;
    counterHmacs.push(hmacAdminLoginIdentifier(secret, "email", concurrentEmail),
      hmacAdminLoginIdentifier(secret, "ip", concurrentIp));
    const concurrentIds = Array.from({ length: 6 }, () => randomBytes(32).toString("base64url"));
    attemptIds.push(...concurrentIds);
    const decisions = await Promise.all(concurrentIds.map((attemptId) => limiter.recordAttempt({
      email: concurrentEmail, clientIp: concurrentIp, now, attemptId,
    })));
    assert.equal(decisions.filter((decision) => decision.outcome === "decided" && decision.allowed).length, 5);
    assert.equal(decisions.filter((decision) => decision.outcome === "decided" && !decision.allowed).length, 1);

    // This test requires the external Gate 3 runner's disposable Mongo dbpath.
    // Removing one required index must deny the decision, and the index is restored immediately.
    const missingIndexAttemptId = randomBytes(32).toString("base64url");
    await database.collection(databaseCollections.adminLoginRateLimits).dropIndex("admin_login_window_unique");
    try {
      assert.deepEqual(await limiter.recordAttempt({
        email: `gate3-no-index-${fixtureId}@example.invalid`, clientIp: `no-index-${fixtureId}`,
        now, attemptId: missingIndexAttemptId,
      }), { allowed: false, outcome: "unavailable" });
      assert.equal(await database.collection(databaseCollections.adminLoginAttempts)
        .countDocuments({ attemptId: missingIndexAttemptId }), 0);
    } finally {
      await ensureAdminLoginIndexes();
    }

    // Live fail-closed proofs against the disposable mongod, which the Gate 3 runner starts with enableTestCommands=1.
    // Every fail point is switched off in `finally`, even when an assertion fails.
    const failPoints = database.client.db("admin");
    const armFailPoint = (data: Record<string, unknown>) => failPoints.command({ configureFailPoint: "failCommand", mode: "alwaysOn", data });
    const disarmFailPoint = () => failPoints.command({ configureFailPoint: "failCommand", mode: "off" });

    // 1. Unknown transaction commit outcome: the limiter must deny, record nothing, and decide normally once the fault is gone.
    const unknownCommitEmail = `gate3-unknown-commit-${fixtureId}@example.invalid`;
    const unknownCommitIp = `unknown-commit-${fixtureId}`;
    const unknownCommitAttemptId = randomBytes(32).toString("base64url");
    attemptIds.push(unknownCommitAttemptId);
    counterHmacs.push(hmacAdminLoginIdentifier(secret, "email", unknownCommitEmail),
      hmacAdminLoginIdentifier(secret, "ip", unknownCommitIp));
    const unknownCommitInput = { email: unknownCommitEmail, clientIp: unknownCommitIp, now, attemptId: unknownCommitAttemptId };
    try {
      await armFailPoint({ failCommands: ["commitTransaction"], errorCode: 91, errorLabels: ["UnknownTransactionCommitResult"] });
      // Direct probe: proves the fail point is armed and surfaces an unknown commit result from the real server.
      const probe = database.client.startSession();
      try {
        probe.startTransaction();
        await database.collection(databaseCollections.adminLoginSessions).findOne({ sessionId: "gate3-commit-probe" }, { session: probe });
        const probeError = await probe.commitTransaction().then(() => null, (error: unknown) => error);
        assert.ok(probeError instanceof MongoServerError, "The commit fail point was not hit.");
        assert.equal(probeError.hasErrorLabel("UnknownTransactionCommitResult"), true);
      } finally { await probe.endSession(); }
      assert.deepEqual(await limiter.recordAttempt(unknownCommitInput), { allowed: false, outcome: "unavailable" });
    } finally { await disarmFailPoint(); }
    assert.equal(await database.collection(databaseCollections.adminLoginAttempts)
      .countDocuments({ attemptId: unknownCommitAttemptId }), 0);
    assert.deepEqual(await limiter.recordAttempt(unknownCommitInput), { allowed: true, outcome: "decided" });

    // 2. Session-store read failure during an existing session: the lookup must reject, never answer `true`.
    // The Auth.js jwt callback awaits this lookup, so a rejection grants no Admin access.
    const readFailureUserId = `gate3-read-failure-${fixtureId}`;
    const readFailureSessionId = await sessions.create({ userId: readFailureUserId, securityVersion: 1 });
    sessionIds.push(readFailureSessionId);
    const readFailureInput = { sessionId: readFailureSessionId, userId: readFailureUserId, securityVersion: 1 };
    assert.equal(await sessions.isCurrent(readFailureInput), true);
    try {
      await armFailPoint({ failCommands: ["find"], errorCode: 2 });
      await assert.rejects(sessions.isCurrent(readFailureInput), MongoServerError);
    } finally { await disarmFailPoint(); }
    assert.equal(await sessions.isCurrent(readFailureInput), true);

    const created = new Date();
    const sessionId = await sessions.create({ userId: fixtureId, securityVersion: 2, now: created });
    sessionIds.push(sessionId);
    assert.equal(await sessions.isCurrent({ sessionId, userId: fixtureId, securityVersion: 2, now: created }), true);
    assert.equal(await sessions.isCurrent({ sessionId, userId: fixtureId, securityVersion: 3, now: created }), false);
    assert.equal(await sessions.touch({ sessionId, userId: fixtureId, securityVersion: 2,
      now: new Date(created.getTime() + ADMIN_IDLE_MS - 1000) }), true);
    assert.deepEqual(await Promise.all([500, 800].map((offset) => sessions.touch({
      sessionId, userId: fixtureId, securityVersion: 2,
      now: new Date(created.getTime() + ADMIN_IDLE_MS - offset),
    }))), [true, true]);
    assert.equal(await sessions.isCurrent({ sessionId, userId: fixtureId, securityVersion: 2,
      now: new Date(created.getTime() + ADMIN_IDLE_MS + 1000) }), true);
    assert.equal(await sessions.touch({ sessionId, userId: fixtureId, securityVersion: 2,
      now: new Date(created.getTime() + ADMIN_ABSOLUTE_MS) }), false);
    const expired = await sessions.create({ userId: fixtureId, securityVersion: 2,
      now: new Date(created.getTime() - ADMIN_IDLE_MS - 1000) });
    sessionIds.push(expired);
    assert.equal(await sessions.touch({ sessionId: expired, userId: fixtureId, securityVersion: 2, now: created }), false);

  } finally {
    try {
      if (serverVerified) {
        await Promise.all([
          database.collection(databaseCollections.adminLoginAttempts).deleteMany({ attemptId: { $in: attemptIds } }),
          database.collection(databaseCollections.adminLoginRateLimits).deleteMany({ identifierHmac: { $in: counterHmacs } }),
          database.collection(databaseCollections.adminLoginSessions).deleteMany({ sessionId: { $in: sessionIds } }),
        ]);
      }
    } finally { await database.client.close(); }
  }
});
