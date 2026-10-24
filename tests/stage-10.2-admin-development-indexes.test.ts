import assert from "node:assert/strict";
import test from "node:test";

import {
  buildAdminDevelopmentIndexPlan,
  areExistingAdminDevelopmentIndexesCompatible,
  isApprovedAdminDevelopmentIndexAuthentication,
  isApprovedAdminDevelopmentIndexEnvironment,
  isApprovedAdminDevelopmentIndexInventory,
  parseAdminDevelopmentIndexMode,
  runEnsureAdminDevelopmentIndexes,
} from "../scripts/ensure-admin-development-indexes";
import { databaseCollections } from "../src/server/db/collections";

const fixtureUri = "mongodb+srv://athar_dev_user:fixture.invalid@athar.axbnmlm.mongodb.net/athar_development?authSource=admin";
const approvedEnvironment = {
  NODE_ENV: "development",
  MONGODB_DB_NAME: "athar_development",
  MONGODB_URI: fixtureUri,
};
const approvedAuthInfo = {
  authenticatedUsers: [{ user: "athar_dev_user", db: "admin" }],
  authenticatedUserRoles: [{ role: "readWrite", db: "athar_development" }],
};

const targetNames = [
  databaseCollections.users,
  databaseCollections.userCredentials,
  databaseCollections.privilegedAuditEvents,
  databaseCollections.adminInvitations,
  databaseCollections.adminAuthRateLimits,
  databaseCollections.adminAuthRateLimitAttempts,
  databaseCollections.passwordResetTokens,
  databaseCollections.adminLoginSessions,
  databaseCollections.adminLoginRateLimits,
  databaseCollections.adminLoginAttempts,
];

function indexesSource(): string {
  return `
    export async function ensureIdentityIndexes() {
      await database.collection(databaseCollections.users).createIndexes([
        { key: { normalizedEmail: 1 }, name: "users_email_unique", unique: true },
        { key: { userId: 1 }, name: "users_public_id_unique", unique: true },
      ]);
      await database.collection(databaseCollections.userCredentials).createIndex({ userId: 1 }, { name: "credentials_user_unique", unique: true });
    }
    export async function ensurePrivilegedAuditEventIndexes() {
      await database.collection(databaseCollections.privilegedAuditEvents).createIndexes([
        { key: { eventId: 1 }, name: "privileged_audit_event_id_unique", unique: true },
        { key: { "target.id": 1, createdAt: -1 }, name: "privileged_audit_target_created" },
        { key: { action: 1, createdAt: -1 }, name: "privileged_audit_action_created" },
      ]);
    }
    export async function ensureAdminInvitationIndexes() {
      await database.collection(databaseCollections.adminInvitations).createIndexes([
        { key: { invitationId: 1 }, name: "admin_invitation_id_unique", unique: true },
        { key: { tokenHash: 1 }, name: "admin_invitation_token_hash_unique", unique: true },
        { key: { normalizedEmail: 1 }, name: "admin_invitation_pending_email_unique", unique: true, partialFilterExpression: { status: "pending" } },
        { key: { normalizedEmail: 1, createdAt: -1 }, name: "admin_invitation_email_created" },
        { key: { purgeAt: 1 }, name: "admin_invitation_cleanup_ttl", expireAfterSeconds: 0 },
      ]);
    }
    export async function ensureAdminActivationIndexes() {
      await database.collection(databaseCollections.adminAuthRateLimits).createIndexes([
        { key: { dimension: 1, identifierHmac: 1, windowStart: 1 }, name: "admin_auth_rate_limit_window_unique", unique: true },
        { key: { expiresAt: 1 }, name: "admin_auth_rate_limit_expiry_ttl", expireAfterSeconds: 0 },
      ]);
      await database.collection(databaseCollections.adminAuthRateLimitAttempts).createIndexes([
        { key: { attemptId: 1 }, name: "admin_auth_rate_limit_attempt_unique", unique: true },
        { key: { expiresAt: 1 }, name: "admin_auth_rate_limit_attempt_expiry_ttl", expireAfterSeconds: 0 },
      ]);
    }
    export async function ensurePasswordResetIndexes() {
      await database.collection(databaseCollections.passwordResetTokens).createIndexes([
        { key: { userId: 1 }, name: "password_reset_user_unique", unique: true },
        { key: { tokenHash: 1 }, name: "password_reset_token_hash_unique", unique: true },
        { key: { expiresAt: 1 }, name: "password_reset_expiry_ttl", expireAfterSeconds: 0 },
      ]);
    }
    export async function ensureAdminLoginIndexes() {
      await database.collection(databaseCollections.adminLoginSessions).createIndexes([
        { key: { sessionId: 1 }, name: "admin_login_session_unique", unique: true },
        { key: { expiresAt: 1 }, name: "admin_login_session_expiry_ttl", expireAfterSeconds: 0 },
      ]);
      await database.collection(databaseCollections.adminLoginRateLimits).createIndexes([
        { key: { dimension: 1, identifierHmac: 1, windowStart: 1 }, name: "admin_login_window_unique", unique: true },
        { key: { expiresAt: 1 }, name: "admin_login_window_expiry_ttl", expireAfterSeconds: 0 },
      ]);
      await database.collection(databaseCollections.adminLoginAttempts).createIndexes([
        { key: { attemptId: 1 }, name: "admin_login_attempt_unique", unique: true },
        { key: { expiresAt: 1 }, name: "admin_login_attempt_expiry_ttl", expireAfterSeconds: 0 },
      ]);
    }
  `;
}

test("index plan is extracted from existing definitions and totals 24 indexes across 10 collections", () => {
  const plan = buildAdminDevelopmentIndexPlan(indexesSource());
  assert.equal(plan.length, 24);
  assert.equal(new Set(plan.map(({ collection }) => collection)).size, 10);
  assert.equal(plan.filter(({ options }) => options?.unique === true).length, 14);
  assert.equal(plan.filter(({ options }) => options?.expireAfterSeconds === 0).length, 7);
  assert.equal(plan.find(({ options }) => options?.name === "admin_invitation_pending_email_unique")?.options?.partialFilterExpression !== undefined, true);
});

test("index extraction rejects dynamic syntax and collections outside the allowlist", () => {
  assert.throws(() => buildAdminDevelopmentIndexPlan(indexesSource().replace("normalizedEmail: 1", "normalizedEmail: dynamicValue")));
  assert.throws(() => buildAdminDevelopmentIndexPlan(indexesSource().replace("databaseCollections.users", "databaseCollections.orders")));
});

test("mode defaults to dry run and requires an explicit execute flag", () => {
  assert.equal(parseAdminDevelopmentIndexMode([]), "dry-run");
  assert.equal(parseAdminDevelopmentIndexMode(["--dry-run"]), "dry-run");
  assert.equal(parseAdminDevelopmentIndexMode(["--execute"]), "execute");
  assert.equal(parseAdminDevelopmentIndexMode(["--execute", "--dry-run"]), "invalid");
  assert.equal(parseAdminDevelopmentIndexMode(["--force"]), "invalid");
});

test("live environment requires the exact development user, cluster, and database", () => {
  assert.equal(isApprovedAdminDevelopmentIndexEnvironment(approvedEnvironment), true);
  assert.equal(isApprovedAdminDevelopmentIndexEnvironment({ ...approvedEnvironment, MONGODB_DB_NAME: "athar_stage55_test" }), false);
  assert.equal(isApprovedAdminDevelopmentIndexEnvironment({ ...approvedEnvironment, NODE_ENV: "production" }), false);
  assert.equal(isApprovedAdminDevelopmentIndexEnvironment({ ...approvedEnvironment, MONGODB_URI: fixtureUri.replace("athar_dev_user", "mymoon676_db_user") }), false);
  assert.equal(isApprovedAdminDevelopmentIndexEnvironment({ ...approvedEnvironment, MONGODB_URI: fixtureUri.replace("athar.axbnmlm.mongodb.net", "other.mongodb.net") }), false);
});

test("live authentication requires one scoped readWrite role and rejects extra roles", () => {
  assert.equal(isApprovedAdminDevelopmentIndexAuthentication(approvedAuthInfo), true);
  assert.equal(isApprovedAdminDevelopmentIndexAuthentication({ ...approvedAuthInfo, authenticatedUsers: [{ user: "other", db: "admin" }] }), false);
  assert.equal(isApprovedAdminDevelopmentIndexAuthentication({ ...approvedAuthInfo, authenticatedUserRoles: [...approvedAuthInfo.authenticatedUserRoles, { role: "read", db: "athar_stage55_test" }] }), false);
  assert.equal(isApprovedAdminDevelopmentIndexAuthentication(undefined), false);
});

test("inventory rejects unexpected and non-target collections", () => {
  assert.equal(isApprovedAdminDevelopmentIndexInventory([], targetNames), true);
  assert.equal(isApprovedAdminDevelopmentIndexInventory(["orders"], targetNames), false);
  assert.equal(isApprovedAdminDevelopmentIndexInventory([], [...targetNames, "orders"]), false);
});

test("existing indexes must match the current definition, while MongoDB's default _id index is allowed", () => {
  const plan = buildAdminDevelopmentIndexPlan(indexesSource());
  const expected = plan.find(({ options }) => options?.name === "users_email_unique");
  assert.ok(expected);
  assert.equal(areExistingAdminDevelopmentIndexesCompatible(plan, {
    users: [
      { name: "_id_", key: { _id: 1 }, v: 2 },
      { name: "users_email_unique", key: expected.key, unique: true, v: 2, ns: "athar_development.users" },
    ],
  }), true);
  assert.equal(areExistingAdminDevelopmentIndexesCompatible(plan, {
    users: [{ name: "users_email_unique", key: { normalizedEmail: 1 }, unique: false }],
  }), false);
  assert.equal(areExistingAdminDevelopmentIndexesCompatible(plan, {
    users: [{ name: "owner_created_custom", key: { createdAt: -1 } }],
  }), false);
});

test("default dry run prints the extracted index settings without connecting to MongoDB", async () => {
  const output: string[] = [];
  let databaseConnections = 0;
  const result = await runEnsureAdminDevelopmentIndexes([], {
    readIndexSource: async () => indexesSource(),
    getDatabase: async () => { databaseConnections += 1; throw new Error("must not connect"); },
    stdout: (message) => output.push(message),
    stderr: (message) => output.push(message),
  });
  assert.equal(result, 0);
  assert.equal(databaseConnections, 0);
  assert.match(output[0] ?? "", /DRY RUN — 24 indexes across 10 collections/);
  assert.match(output[1] ?? "", /"expireAfterSeconds": 0/);
  assert.match(output[1] ?? "", /"partialFilterExpression"/);
});

test("explicit execution refuses an unapproved environment before opening MongoDB", async () => {
  const errors: string[] = [];
  let databaseConnections = 0;
  const result = await runEnsureAdminDevelopmentIndexes(["--execute"], {
    environment: { ...approvedEnvironment, MONGODB_URI: fixtureUri.replace("athar_dev_user", "mymoon676_db_user") },
    readIndexSource: async () => indexesSource(),
    getDatabase: async () => { databaseConnections += 1; throw new Error("must not connect"); },
    stdout: () => undefined,
    stderr: (message) => errors.push(message),
  });
  assert.equal(result, 1);
  assert.equal(databaseConnections, 0);
  assert.match(errors.join(" "), /Refusing/);
});

test("explicit execution refuses wrong identity, extra role, wrong database, unexpected collections, and records", async (context) => {
  const scenarios = [
    { name: "wrong database", databaseName: "athar_stage55_test", authInfo: approvedAuthInfo, collections: [], record: false, indexes: [] },
    { name: "wrong user", databaseName: "athar_development", authInfo: { ...approvedAuthInfo, authenticatedUsers: [{ user: "other", db: "admin" }] }, collections: [], record: false, indexes: [] },
    { name: "extra role", databaseName: "athar_development", authInfo: { ...approvedAuthInfo, authenticatedUserRoles: [...approvedAuthInfo.authenticatedUserRoles, { role: "read", db: "athar_stage55_test" }] }, collections: [], record: false, indexes: [] },
    { name: "unexpected collection", databaseName: "athar_development", authInfo: approvedAuthInfo, collections: ["orders"], record: false, indexes: [] },
    { name: "existing record", databaseName: "athar_development", authInfo: approvedAuthInfo, collections: [databaseCollections.users], record: true, indexes: [] },
    { name: "conflicting existing index", databaseName: "athar_development", authInfo: approvedAuthInfo, collections: [databaseCollections.users], record: false, indexes: [{ name: "users_email_unique", key: { normalizedEmail: 1 }, unique: false }] },
  ];

  for (const scenario of scenarios) {
    await context.test(scenario.name, async () => {
      let ensureCalls = 0;
      const errors: string[] = [];
      const database = {
        databaseName: scenario.databaseName,
        client: {
          db: () => ({ command: async () => ({ authInfo: scenario.authInfo }) }),
          close: async () => undefined,
        },
        listCollections: () => ({ toArray: async () => scenario.collections.map((name) => ({ name })) }),
        collection: () => ({
          findOne: async () => scenario.record ? { _id: "fixture" } : null,
          listIndexes: () => ({ toArray: async () => scenario.indexes }),
        }),
      };
      const result = await runEnsureAdminDevelopmentIndexes(["--execute"], {
        environment: approvedEnvironment,
        getDatabase: async () => database,
        ensureIndexes: Array.from({ length: 6 }, () => async () => { ensureCalls += 1; }),
        readIndexSource: async () => indexesSource(),
        stdout: () => undefined,
        stderr: (message) => errors.push(message),
      });
      assert.equal(result, 1);
      assert.equal(ensureCalls, 0);
      assert.match(errors.join(" "), /refused|safely/);
    });
  }
});

test("valid simulated execution calls only the six index ensure functions", async () => {
  const invoked: number[] = [];
  const database = {
    databaseName: "athar_development",
    client: {
      db: () => ({ command: async () => ({ authInfo: approvedAuthInfo }) }),
      close: async () => undefined,
    },
    listCollections: () => ({ toArray: async () => targetNames.map((name) => ({ name })) }),
    collection: () => ({ findOne: async () => null, listIndexes: () => ({ toArray: async () => [] }) }),
  };
  const result = await runEnsureAdminDevelopmentIndexes(["--execute"], {
    environment: approvedEnvironment,
    getDatabase: async () => database,
    ensureIndexes: Array.from({ length: 6 }, (_, index) => () => { invoked.push(index); return Promise.resolve(); }),
    readIndexSource: async () => indexesSource(),
    stdout: () => undefined,
    stderr: () => undefined,
  });
  assert.equal(result, 0);
  assert.deepEqual(invoked, [0, 1, 2, 3, 4, 5]);
});
