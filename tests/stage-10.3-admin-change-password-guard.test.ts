import assert from "node:assert/strict";
import test from "node:test";
import { MongoClient } from "mongodb";

import { changeAdminPasswordLocally } from "../src/server/admin/admin-change-password";

test("protected Admin password change rejects an unauthorized database before Mongo connection", async (t) => {
  const previous = {
    nodeEnv: process.env.NODE_ENV,
    databaseName: process.env.MONGODB_DB_NAME,
    mongoUri: process.env.MONGODB_URI,
  };
  let connectionAttempts = 0;
  t.mock.method(MongoClient.prototype, "connect", async function (this: MongoClient) {
    connectionAttempts += 1;
    throw new Error("Mongo connection must not be attempted by this guard test.");
  });

  try {
    process.env.NODE_ENV = "development";
    process.env.MONGODB_DB_NAME = "athar_stage55_test";
    process.env.MONGODB_URI = "mongodb+srv://legacy-user:fixture-only@athar.axbnmlm.mongodb.net/athar_stage55_test";

    assert.equal(await changeAdminPasswordLocally("nonexistent-admin", {
      currentPassword: "Current password fixture 123",
      newPassword: "New replacement password fixture 456",
    }), "unavailable");
    assert.equal(connectionAttempts, 0, "the environment guard must reject before MongoDB connection");
  } finally {
    if (previous.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous.nodeEnv;
    if (previous.databaseName === undefined) delete process.env.MONGODB_DB_NAME; else process.env.MONGODB_DB_NAME = previous.databaseName;
    if (previous.mongoUri === undefined) delete process.env.MONGODB_URI; else process.env.MONGODB_URI = previous.mongoUri;
  }
});
