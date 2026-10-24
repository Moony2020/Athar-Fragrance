import assert from "node:assert/strict";
import test from "node:test";

import { authorizeAdminLogin } from "../src/server/admin/admin-login-service";
import { MongoAdminLoginRateLimitStore, hmacAdminLoginIdentifier } from "../src/server/admin/admin-login-rate-limit-store";
import { resolveAdminLoginClientIp } from "../src/server/admin/admin-login-request-security";
import { hashPassword } from "../src/server/auth/passwords";
import { authorizeCredentials } from "../src/server/auth/credentials";
import { requestPasswordReset } from "../src/server/auth/password-reset";
import { customerCommerceUserId } from "../src/server/commerce/customer-session-boundary";

const secret = "s".repeat(48);
const request = new Request("http://localhost:3000/api/auth/callback/admin-credentials");

test("login HMAC is keyed and domain-separated; production has no approved client IP", () => {
  const email = hmacAdminLoginIdentifier(secret, "email", "admin@example.invalid");
  const ip = hmacAdminLoginIdentifier(secret, "ip", "admin@example.invalid");
  assert.match(email, /^[a-f0-9]{64}$/);
  assert.notEqual(email, ip);
  assert.notEqual(email, hmacAdminLoginIdentifier("t".repeat(48), "email", "admin@example.invalid"));
  assert.equal(email.includes("admin@example.invalid"), false);
  assert.equal(resolveAdminLoginClientIp(request, { NODE_ENV: "development" }), "local-development-loopback");
  assert.equal(resolveAdminLoginClientIp(request, { NODE_ENV: "production" }), null);
  assert.equal(resolveAdminLoginClientIp(new Request("https://example.invalid/api/auth/callback/admin-credentials", {
    headers: { "x-forwarded-for": "127.0.0.1" },
  }), { NODE_ENV: "development" }), null);
});

test("Login limiter fails closed for missing, short, or reused HMAC secrets before database access", async () => {
  const authSecret = "a".repeat(48);
  const nextAuthSecret = "n".repeat(48);
  const activationSecret = "v".repeat(48);
  const environment = { AUTH_SECRET: authSecret, NEXTAUTH_SECRET: nextAuthSecret,
    ADMIN_ACTIVATION_RATE_LIMIT_HMAC_SECRET: activationSecret };
  const candidates = [undefined, "short", authSecret, nextAuthSecret, activationSecret];
  let databaseCalls = 0;
  for (const candidate of candidates) {
    const limiter = new MongoAdminLoginRateLimitStore(async () => {
      databaseCalls += 1;
      throw new Error("Database must not be accessed with an invalid Login HMAC secret.");
    }, candidate, environment);
    assert.deepEqual(await limiter.recordAttempt({ email: "admin@example.invalid", clientIp: "test-ip" }),
      { allowed: false, outcome: "unavailable" });
  }
  assert.equal(databaseCalls, 0);
});

test("independent Login HMAC secret passes configuration guard without granting access on database failure", async () => {
  let databaseCalls = 0;
  const environment = { ADMIN_LOGIN_RATE_LIMIT_HMAC_SECRET: "l".repeat(48),
    AUTH_SECRET: "a".repeat(48), NEXTAUTH_SECRET: "n".repeat(48),
    ADMIN_ACTIVATION_RATE_LIMIT_HMAC_SECRET: "v".repeat(48) };
  const limiter = new MongoAdminLoginRateLimitStore(async () => {
    databaseCalls += 1;
    throw new Error("Synthetic database failure.");
  }, undefined, environment);
  assert.deepEqual(await limiter.recordAttempt({ email: "admin@example.invalid", clientIp: "test-ip" }),
    { allowed: false, outcome: "unavailable" });
  assert.equal(databaseCalls, 1);
});

test("invalid Login HMAC configuration denies Admin login before identity lookup or session creation", async () => {
  let databaseCalls = 0;
  let identityLookups = 0;
  let sessions = 0;
  const limiter = new MongoAdminLoginRateLimitStore(async () => {
    databaseCalls += 1;
    throw new Error("Database must not be accessed.");
  }, "a".repeat(48), { AUTH_SECRET: "a".repeat(48) });
  const result = await authorizeAdminLogin("admin@example.invalid", "SyntheticPassword123", request, {
    users: { async findByNormalizedEmail() { identityLookups += 1; return null; } },
    credentials: { async findByUserId() { throw new Error("Credential must not be read."); } },
    limiter,
    sessions: { async create() { sessions += 1; return "unused"; } },
    resolveClientIp() { return "local-development-loopback"; },
  });
  assert.equal(result, null);
  assert.equal(databaseCalls, 0);
  assert.equal(identityLookups, 0);
  assert.equal(sessions, 0);
});

test("Admin provider accepts only active persisted Admin after limiter allows", async () => {
  const passwordHash = await hashPassword("SecureAdminPassword123");
  let role: "admin" | "customer" = "admin";
  let disabledAt: Date | null = null;
  let allow = true;
  let sessions = 0;
  let attempts = 0;
  const dependencies = {
    users: { async findByNormalizedEmail() { return { userId: "admin-id", normalizedEmail: "admin@example.invalid", role,
      createdAt: new Date(), updatedAt: new Date() }; } },
    credentials: { async findByUserId() { return { userId: "admin-id", passwordHash, disabledAt,
      securityVersion: 3, createdAt: new Date(), updatedAt: new Date() }; } },
    limiter: { async recordAttempt() { attempts += 1; return { allowed: allow, outcome: "decided" as const }; } },
    sessions: { async create() { sessions += 1; return "x".repeat(43); } },
    resolveClientIp() { return "local-development-loopback"; },
  };
  const login = (password: string) => authorizeAdminLogin("ADMIN@example.invalid", password, request, dependencies);
  assert.equal((await login("SecureAdminPassword123"))?.portal, "admin");
  assert.equal(sessions, 1);
  role = "customer";
  assert.equal(await login("SecureAdminPassword123"), null);
  role = "admin";
  disabledAt = new Date();
  assert.equal(await login("SecureAdminPassword123"), null);
  disabledAt = null;
  assert.equal(await login("incorrect"), null);
  allow = false;
  assert.equal(await login("SecureAdminPassword123"), null);
  assert.equal(sessions, 1);
  assert.equal(attempts, 5);
});

test("Customer credentials provider refuses a persisted Admin identity", async () => {
  const passwordHash = await hashPassword("SecureAdminPassword123");
  const result = await authorizeCredentials("admin@example.invalid", "SecureAdminPassword123", {
    users: { async findByNormalizedEmail() { return { userId: "admin-id", normalizedEmail: "admin@example.invalid",
      role: "admin", createdAt: new Date(), updatedAt: new Date() }; } },
    credentials: { async findByUserId() { return { userId: "admin-id", passwordHash, disabledAt: null,
      securityVersion: 0, createdAt: new Date(), updatedAt: new Date() }; } },
  });
  assert.equal(result, null);
});

test("Admin session is rejected at the central commerce boundary, never treated as Guest", () => {
  assert.throws(() => customerCommerceUserId({ user: { id: "admin-id", portal: "admin" } }));
  assert.throws(() => customerCommerceUserId({ user: { id: "untagged-id" } }));
  assert.equal(customerCommerceUserId({ user: { id: "customer-id", portal: "customer" } }), "customer-id");
  assert.equal(customerCommerceUserId(null), null);
});

test("Customer reset request never issues a token for persisted Admin", async () => {
  let issued = 0;
  let sent = 0;
  const result = await requestPasswordReset({ email: "admin@example.invalid" }, {
    users: { async findByNormalizedEmail() { return { userId: "admin-id", normalizedEmail: "admin@example.invalid",
      role: "admin" as const, createdAt: new Date(), updatedAt: new Date() }; } },
    credentials: { async findByUserId() { throw new Error("Admin credential must not be read."); } },
    resets: { async replaceForUser() { issued += 1; }, async removeByHash() {} },
    mailer: { async sendPasswordReset() { sent += 1; } },
  });
  assert.equal(typeof result, "string");
  assert.equal(issued, 0);
  assert.equal(sent, 0);
});
