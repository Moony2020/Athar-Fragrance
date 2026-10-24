import assert from "node:assert/strict";
import test from "node:test";
import type { Db } from "mongodb";

import { MongoAdminLoginRateLimitStore } from "../src/server/admin/admin-login-rate-limit-store";

test("Admin login limiter fails closed when Mongo reports an unknown transaction commit outcome", async () => {
  let commitAttempts = 0;
  let sessionEnded = false;
  const session = {
    startTransaction() {},
    async commitTransaction() {
      commitAttempts += 1;
      throw { hasErrorLabel: (label: string) => label === "UnknownTransactionCommitResult" };
    },
    async abortTransaction() {},
    async endSession() { sessionEnded = true; },
  };
  const requiredIndexes = {
    async toArray() {
      return [{ name: "admin_login_window_unique", unique: true }, { name: "admin_login_attempt_unique", unique: true }];
    },
  };
  const attempts = {
    listIndexes: () => requiredIndexes,
    async findOne() { return null; },
    async insertOne() { return { acknowledged: true }; },
  };
  const counters = {
    listIndexes: () => requiredIndexes,
    async findOneAndUpdate(_filter: unknown, _update: unknown, options: { returnDocument?: string }) {
      assert.equal(options.returnDocument, "after");
      return { count: 1 };
    },
  };
  const database = {
    client: { startSession: () => session },
    collection(name: string) {
      if (name === "admin_login_attempts") return attempts;
      if (name === "admin_login_rate_limits") return counters;
      throw new Error(`Unexpected collection: ${name}`);
    },
  } as unknown as Db;
  const limiter = new MongoAdminLoginRateLimitStore(async () => database, "l".repeat(48), {});

  const result = await limiter.recordAttempt({ email: "synthetic@example.invalid", clientIp: "synthetic-ip", attemptId: "unknown-commit" });

  assert.deepEqual(result, { allowed: false, outcome: "unavailable" });
  assert.equal(commitAttempts, 3);
  assert.equal(sessionEnded, true);
});
