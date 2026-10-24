import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";

import argon2 from "argon2";
import { expect, test, type BrowserContext } from "@playwright/test";
import { MongoClient, type Db } from "mongodb";

import { gate3TestDatabaseName, requireGate3LocalMongoTarget, verifyGate3LocalMongoReady } from "./helpers/stage-10.2-gate3-local-mongo";

function requireIsolatedBaseURL(value: string | undefined): string {
  const match = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/.exec(value ?? "");
  const port = match ? Number(match[1]) : 0;
  if (typeof value !== "string" || !match || port < 1024 || port > 65535 || port === 3100 || port === 37871) {
    throw new Error("BLOCKED: A canonical, dynamic IPv4 loopback Gate 3 base URL is required.");
  }
  const parsed = new URL(value);
  if (parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1" ||
      parsed.port !== String(port) || parsed.origin !== value || parsed.pathname !== "/" ||
      parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error("BLOCKED: The Gate 3 base URL must not contain untrusted URL components.");
  }
  return value;
}

/** The external launcher must additionally prove ownership of mongod and the Next listener. */
function requireIsolatedBrowserEnvironment(): { baseURL: string; loginSecret: string } {
  const baseURL = requireIsolatedBaseURL(process.env.BASE_URL);
  if (process.env.ATHAR_GATE3_ISOLATED_RUN !== "1" ||
      process.env.AUTH_URL !== baseURL || process.env.NEXT_PUBLIC_SITE_URL !== baseURL ||
      readdirSync(process.cwd()).some((name) => name === ".git" || name.startsWith(".env"))) {
    throw new Error("BLOCKED: Gate 3 browser verification requires an env-free isolated snapshot and local server.");
  }
  const authSecret = process.env.AUTH_SECRET;
  const loginSecret = process.env.ADMIN_LOGIN_RATE_LIMIT_HMAC_SECRET;
  if (!authSecret?.startsWith("athar-gate3-test-auth-") || Buffer.byteLength(authSecret, "utf8") < 32 ||
      !loginSecret?.startsWith("athar-gate3-test-login-") || Buffer.byteLength(loginSecret, "utf8") < 32 ||
      loginSecret === authSecret || process.env.NEXTAUTH_SECRET ||
      process.env.ADMIN_ACTIVATION_RATE_LIMIT_HMAC_SECRET) {
    throw new Error("BLOCKED: Synthetic, distinct Gate 3 Auth.js and Login HMAC secrets are required.");
  }
  return { baseURL, loginSecret };
}

function loginHmac(secret: string, dimension: "email" | "ip", value: string): string {
  const key = createHmac("sha256", secret).update("athar-admin-login-limiter-key-v1").digest();
  return createHmac("sha256", key).update(`${dimension}:${value}`, "utf8").digest("hex");
}

async function createRequiredIndexes(database: Db): Promise<void> {
  await Promise.all([
    database.collection("users").createIndexes([
      { key: { normalizedEmail: 1 }, name: "users_email_unique", unique: true },
      { key: { userId: 1 }, name: "users_public_id_unique", unique: true },
    ]),
    database.collection("user_credentials").createIndex({ userId: 1 }, { name: "credentials_user_unique", unique: true }),
    database.collection("admin_login_sessions").createIndexes([
      { key: { sessionId: 1 }, name: "admin_login_session_unique", unique: true },
      { key: { expiresAt: 1 }, name: "admin_login_session_expiry_ttl", expireAfterSeconds: 0 },
    ]),
    database.collection("admin_login_rate_limits").createIndexes([
      { key: { dimension: 1, identifierHmac: 1, windowStart: 1 }, name: "admin_login_window_unique", unique: true },
      { key: { expiresAt: 1 }, name: "admin_login_window_expiry_ttl", expireAfterSeconds: 0 },
    ]),
    database.collection("admin_login_attempts").createIndexes([
      { key: { attemptId: 1 }, name: "admin_login_attempt_unique", unique: true },
      { key: { expiresAt: 1 }, name: "admin_login_attempt_expiry_ttl", expireAfterSeconds: 0 },
    ]),
  ]);
}

test("isolated synthetic Admin authenticates through Auth.js without crossing Customer or request boundaries", async ({ browser }) => {
  const { baseURL, loginSecret } = requireIsolatedBrowserEnvironment();
  const uri = requireGate3LocalMongoTarget();
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5_000 });
  const fixtureId = randomUUID();
  const adminId = `gate3-admin-${fixtureId}`;
  const customerId = `gate3-customer-${fixtureId}`;
  const adminEmail = `gate3-admin-${fixtureId}@example.invalid`;
  const customerEmail = `gate3-customer-${fixtureId}@example.invalid`;
  const password = `SyntheticGate3-${randomBytes(16).toString("hex")}!`;
  const openedContexts: BrowserContext[] = [];
  let database: Db | undefined;
  let verifiedDisposableDatabase = false;
  try {
    await client.connect();
    database = client.db(gate3TestDatabaseName);
    await verifyGate3LocalMongoReady(database);
    for (const entry of await database.listCollections().toArray()) {
      if (await database.collection(entry.name).countDocuments({}) !== 0) {
        throw new Error("BLOCKED: Disposable Gate 3 database contains pre-existing records.");
      }
    }
    verifiedDisposableDatabase = true;
    await createRequiredIndexes(database);
    const created = new Date();
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id, timeCost: 3, memoryCost: 65536, parallelism: 4 });
    await database.collection("users").insertMany([
      { userId: adminId, normalizedEmail: adminEmail, role: "admin", createdAt: created, updatedAt: created },
      { userId: customerId, normalizedEmail: customerEmail, role: "customer", createdAt: created, updatedAt: created },
    ]);
    await database.collection("user_credentials").insertMany([adminId, customerId].map((userId) => ({
      userId, passwordHash, disabledAt: null, securityVersion: 0, createdAt: created, updatedAt: created,
    })));

    const openContext = async () => {
      const context = await browser.newContext({ baseURL });
      openedContexts.push(context);
      return context;
    };
    const readSession = async (context: BrowserContext) => {
      const response = await context.request.get(`${baseURL}/api/auth/session`);
      expect(response.ok()).toBe(true);
      // Auth.js answers with JSON null when there is no session.
      return await response.json() as { user?: { id?: string; portal?: string } } | null;
    };
    const signInAdmin = async (context: BrowserContext) => {
      const adminPage = await context.newPage();
      await adminPage.goto("/admin/login");
      await adminPage.getByLabel("Email").fill(adminEmail);
      await adminPage.getByLabel("Password", { exact: true }).fill(password);
      await adminPage.getByRole("button", { name: "Sign in" }).click();
      await expect(adminPage).toHaveURL(`${baseURL}/admin`);
      await expect(adminPage.getByRole("heading", { name: "Admin access verified" })).toBeVisible();
      return adminPage;
    };

    const unauthenticated = await openContext();
    const unauthenticatedPage = await unauthenticated.newPage();
    await unauthenticatedPage.goto("/admin");
    await expect(unauthenticatedPage).toHaveURL(`${baseURL}/admin/login`);

    const customerOnAdmin = await openContext();
    const customerOnAdminPage = await customerOnAdmin.newPage();
    await customerOnAdminPage.goto("/admin/login");
    await customerOnAdminPage.getByLabel("Email").fill(customerEmail);
    await customerOnAdminPage.getByLabel("Password", { exact: true }).fill(password);
    await customerOnAdminPage.getByRole("button", { name: "Sign in" }).click();
    await expect(customerOnAdminPage.getByRole("alert")).toBeVisible();
    expect((await readSession(customerOnAdmin))?.user?.portal).toBeUndefined();

    const adminOnCustomer = await openContext();
    const adminOnCustomerPage = await adminOnCustomer.newPage();
    await adminOnCustomerPage.goto("/account/sign-in");
    await adminOnCustomerPage.getByLabel("Email").fill(adminEmail);
    await adminOnCustomerPage.getByLabel("Password", { exact: true }).fill(password);
    await adminOnCustomerPage.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(adminOnCustomerPage.getByRole("alert")).toBeVisible();
    expect((await readSession(adminOnCustomer))?.user?.portal).toBeUndefined();

    const customer = await openContext();
    const customerPage = await customer.newPage();
    await customerPage.goto("/account/sign-in");
    await customerPage.getByLabel("Email").fill(customerEmail);
    await customerPage.getByLabel("Password", { exact: true }).fill(password);
    await customerPage.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(customerPage).toHaveURL(`${baseURL}/account`);
    expect((await readSession(customer))?.user?.portal).toBe("customer");
    await customerPage.goto("/admin");
    await expect(customerPage.getByRole("heading", { name: "Access denied" })).toBeVisible();

    const noCsrf = await openContext();
    const noCsrfResponse = await noCsrf.request.post(`${baseURL}/api/auth/callback/admin-credentials`, {
      form: { email: adminEmail, password, callbackUrl: `${baseURL}/admin` }, maxRedirects: 0,
      headers: { origin: baseURL },
    });
    expect(noCsrfResponse.status()).not.toBe(403);
    expect((await readSession(noCsrf))?.user?.portal).toBeUndefined();

    const foreignOrigin = await openContext();
    const csrfResponse = await foreignOrigin.request.get(`${baseURL}/api/auth/csrf`);
    expect(csrfResponse.ok()).toBe(true);
    const csrf = await csrfResponse.json() as { csrfToken?: string };
    assert.equal(typeof csrf.csrfToken, "string");
    const foreignResponse = await foreignOrigin.request.post(`${baseURL}/api/auth/callback/admin-credentials`, {
      form: { email: adminEmail, password, csrfToken: csrf.csrfToken!, callbackUrl: `${baseURL}/admin` },
      headers: { origin: "https://attacker.invalid" }, maxRedirects: 0,
    });
    expect(foreignResponse.status()).toBe(403);
    expect(foreignResponse.headers().location ?? "").not.toContain("attacker.invalid");
    expect((await readSession(foreignOrigin))?.user?.portal).toBeUndefined();

    const admin = await openContext();
    const page = await admin.newPage();
    await page.goto("/admin/login?callbackUrl=https%3A%2F%2Fattacker.invalid");
    const callback = page.waitForResponse((response) => response.url().includes("/api/auth/callback/admin-credentials") &&
      response.request().method() === "POST");
    await page.getByLabel("Email").fill(adminEmail);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    expect((await callback).status()).toBeLessThan(400);
    await expect(page).toHaveURL(`${baseURL}/admin`);
    await expect(page.getByRole("heading", { name: "Admin access verified" })).toBeVisible();
    const adminSession = await readSession(page.context());
    expect(adminSession?.user).toMatchObject({ id: adminId, portal: "admin" });
    expect(await database.collection("admin_login_sessions").countDocuments({ userId: adminId })).toBe(1);

    await database.collection("user_credentials").updateOne({ userId: adminId }, { $inc: { securityVersion: 1 } });
    await page.goto("/admin");
    await expect(page).toHaveURL(`${baseURL}/admin/login`);

    const revokedAdmin = await openContext();
    const revokedAdminPage = await signInAdmin(revokedAdmin);
    const revocableSession = await database.collection("admin_login_sessions").findOne({ userId: adminId, securityVersion: 1 });
    assert.ok(revocableSession);
    assert.equal((await database.collection("admin_login_sessions").deleteOne({
      sessionId: revocableSession.sessionId, userId: adminId,
    })).deletedCount, 1);
    await revokedAdminPage.goto("/admin");
    await expect(revokedAdminPage).toHaveURL(`${baseURL}/admin/login`);

    const disabledAdmin = await openContext();
    const disabledAdminPage = await signInAdmin(disabledAdmin);
    assert.ok(await database.collection("admin_login_sessions").findOne({ userId: adminId, securityVersion: 1 }));
    await database.collection("user_credentials").updateOne({ userId: adminId }, { $set: { disabledAt: new Date() } });
    await disabledAdminPage.goto("/admin");
    await expect(disabledAdminPage).toHaveURL(`${baseURL}/admin/login`);
  } finally {
    try {
      const contextResults = await Promise.allSettled(openedContexts.map((context) => context.close()));
      let cleanupFailed = contextResults.some((result) => result.status === "rejected");
      if (database && verifiedDisposableDatabase) {
        const emailHmacs = [adminEmail, customerEmail].map((email) => loginHmac(loginSecret, "email", email));
        const ipHmac = loginHmac(loginSecret, "ip", "local-development-loopback");
        const databaseResults = await Promise.allSettled([
          database.collection("admin_login_attempts").deleteMany({ $or: [
            { emailHmac: { $in: emailHmacs } }, { ipHmac },
          ] }),
          database.collection("admin_login_rate_limits").deleteMany({ identifierHmac: { $in: [...emailHmacs, ipHmac] } }),
          database.collection("admin_login_sessions").deleteMany({ userId: adminId }),
          database.collection("user_credentials").deleteMany({ userId: { $in: [adminId, customerId] } }),
          database.collection("users").deleteMany({ userId: { $in: [adminId, customerId] } }),
        ]);
        cleanupFailed ||= databaseResults.some((result) => result.status === "rejected");
      }
      if (cleanupFailed) throw new Error("BLOCKED: Synthetic Gate 3 fixture cleanup was incomplete.");
    } finally { await client.close(); }
  }
});
