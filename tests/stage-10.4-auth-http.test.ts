import { createHmac, randomBytes } from "node:crypto";
import { test, expect, chromium, request as playwrightRequest, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { MongoClient, ObjectId } from "mongodb";
import argon2 from "argon2";

const baseURL = "http://localhost:3104";
const dbName = "athar_stage104_test";
const runtimeUri = process.env.ATHAR_STAGE104_V2_RUNTIME_URI!;
const cleanupUri = process.env.ATHAR_STAGE104_V2_CLEANUP_URI!;
const adminEmail = `stage104-http-admin-${randomBytes(8).toString("hex")}@example.invalid`;
const customerEmail = `stage104-http-customer-${randomBytes(8).toString("hex")}@example.invalid`;
const password = `Test-${randomBytes(24).toString("base64url")}!`;
const adminId = randomBytes(32).toString("base64url");
const customerId = randomBytes(32).toString("base64url");
const brandId = new ObjectId();
const suffix = randomBytes(8).toString("hex").toUpperCase();
const slug = `stage104-http-${suffix.toLowerCase()}`;
const duplicateSlug = `${slug}-duplicate`;
const sku = `S10-${suffix}`;
const now = new Date();
let runtime: MongoClient | undefined;
let cleanup: MongoClient | undefined;
let browser: Browser | undefined;
let adminContext: BrowserContext | undefined;
let customerContext: BrowserContext | undefined;
let anonymousContext: BrowserContext | undefined;
let productId: string | undefined;

function digest(secret: string, dimension: "email" | "ip", value: string) {
  const key = createHmac("sha256", secret).update("athar-admin-login-limiter-key-v1").digest();
  return createHmac("sha256", key).update(`${dimension}:${value}`, "utf8").digest("hex");
}

async function authenticate(provider: "admin-credentials" | "credentials", email: string, userId: string, portal: "admin" | "customer") {
  const context = await playwrightRequest.newContext({ baseURL });
  try {
    const csrfResponse = await context.get("/api/auth/csrf");
    expect(csrfResponse.status()).toBe(200);
    const csrf = await csrfResponse.json();
    const callback = await context.post(`/api/auth/callback/${provider}`, {
      form: { csrfToken: csrf.csrfToken, email, password, callbackUrl: baseURL },
      headers: { origin: baseURL },
      maxRedirects: 0,
    });
    expect([302, 303]).toContain(callback.status());
    const state = await context.storageState();
    expect(state.cookies.some((cookie) => /authjs\.session-token/.test(cookie.name))).toBe(true);
    const sessionResponse = await context.get("/api/auth/session");
    expect(sessionResponse.status()).toBe(200);
    const session = await sessionResponse.json();
    expect(session.user?.portal).toBe(portal);
    expect(session.user?.id).toBe(userId);
    return { state, session };
  } finally { await context.dispose(); }
}
function payload(productSlug: string, productSku: string) {
  return {
    slug: productSlug,
    name: "Stage 10.4 HTTP fixture",
    brandId: brandId.toHexString(),
    description: "Synthetic local HTTP test product",
    audience: "unisex",
    fragranceFamily: "floral",
    notes: { top: [], heart: [], base: [] },
    variants: [{ sku: productSku, sizeMl: 50, priceMinor: 100, isActive: true }],
    collectionIds: [],
  };
}

async function sameOriginPost(page: Page, body: unknown) {
  return page.evaluate(async (requestBody) => {
    const response = await fetch("/api/admin/products", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody),
    });
    return { status: response.status, body: await response.json() };
  }, body);
}

test("same-origin browser requests enforce real Auth.js Admin and Customer sessions", async () => {
  expect(process.env.ATHAR_STAGE104_HTTP_RUNNER).toBe("1");
  expect(process.env.NODE_ENV).toBe("development");
  expect(process.env.AUTH_URL).toBe(baseURL);
  expect(process.env.NEXT_PUBLIC_SITE_URL).toBe(baseURL);
  expect(process.env.MONGODB_URI).toBe(runtimeUri);
  expect(process.env.MONGODB_DB_NAME).toBe(dbName);
  expect(process.env.ATHAR_STAGE104_DRAFT_CREATION).toBe("1");
  expect(process.env.ATHAR_STAGE104_MONGO_URI).toBe(runtimeUri);
  expect(process.env.ATHAR_STAGE104_CLEANUP_URI).toBe(cleanupUri);
  const runtimeUrl = new URL(runtimeUri);
  const cleanupUrl = new URL(cleanupUri);
  expect(runtimeUrl.hostname).toBe("127.0.0.1");
  expect(runtimeUrl.port).toBe("37873");
  expect(decodeURIComponent(runtimeUrl.username)).toBe("athar_stage104_runtime");
  expect(cleanupUrl.hostname).toBe("127.0.0.1");
  expect(cleanupUrl.port).toBe("37873");
  expect(decodeURIComponent(cleanupUrl.username)).toBe("athar_stage104_fixture_cleanup");
  expect(runtimeUrl.searchParams.get("replicaSet")).toBe("rs0");
  expect(runtimeUrl.searchParams.get("directConnection")).toBe("true");
  expect(runtimeUrl.searchParams.get("authSource")).toBe(dbName);

  runtime = await new MongoClient(runtimeUri, { serverSelectionTimeoutMS: 8000 }).connect();
  cleanup = await new MongoClient(cleanupUri, { serverSelectionTimeoutMS: 8000 }).connect();
  const hello = await runtime.db("admin").command({ hello: 1 });
  expect(hello.setName).toBe("rs0");
  expect(hello.isWritablePrimary).toBe(true);
  expect(hello.hosts).toEqual(["127.0.0.1:37873"]);
  const db = runtime.db(dbName);
  const status = await db.command({ connectionStatus: 1, showPrivileges: true });
  expect(status.authInfo.authenticatedUsers).toEqual([{ user: "athar_stage104_runtime", db: dbName }]);
  expect(status.authInfo.authenticatedUserPrivileges).toEqual(expect.arrayContaining([
    expect.objectContaining({ resource: expect.objectContaining({ db: dbName, collection: "users" }) }),
  ]));
  const skuIndexes = await db.collection("products").listIndexes().toArray();
  expect(skuIndexes).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: "variants_sku_unique", unique: true, key: { "variants.sku": 1 } }),
  ]));

  const hash = await argon2.hash(password, { type: argon2.argon2id, timeCost: 3, memoryCost: 65536, parallelism: 4 });
  await db.collection("users").insertMany([
    { userId: adminId, normalizedEmail: adminEmail, displayName: "Stage 10.4 HTTP Admin", role: "admin", createdAt: now, updatedAt: now },
    { userId: customerId, normalizedEmail: customerEmail, displayName: "Stage 10.4 HTTP Customer", role: "customer", createdAt: now, updatedAt: now },
  ]);
  await db.collection("user_credentials").insertMany([
    { userId: adminId, passwordHash: hash, disabledAt: null, securityVersion: 0, createdAt: now, updatedAt: now },
    { userId: customerId, passwordHash: hash, disabledAt: null, securityVersion: 0, createdAt: now, updatedAt: now },
  ]);
  await db.collection("brands").insertOne({ _id: brandId, name: "Stage 10.4 HTTP Brand", slug: `stage104-http-brand-${suffix.toLowerCase()}`, status: "active", createdAt: now, updatedAt: now });

  browser = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true });
  const adminAuth = await authenticate("admin-credentials", adminEmail, adminId, "admin");
  const customerAuth = await authenticate("credentials", customerEmail, customerId, "customer");
  adminContext = await browser.newContext({ storageState: adminAuth.state });
  customerContext = await browser.newContext({ storageState: customerAuth.state });
  anonymousContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  const customerPage = await customerContext.newPage();
  const anonymousPage = await anonymousContext.newPage();
  for (const page of [adminPage, customerPage, anonymousPage]) await page.goto(baseURL, { waitUntil: "domcontentloaded" });

  try {
    expect((await adminPage.evaluate(async () => (await fetch("/api/auth/session")).json())).user?.portal).toBe("admin");
    expect((await customerPage.evaluate(async () => (await fetch("/api/auth/session")).json())).user?.portal).toBe("customer");

    let observedRequest: { url: string; method: string; headers: Record<string, string> } | undefined;
    anonymousPage.on("request", async (request) => { if (request.url().endsWith("/api/admin/products") && request.method() === "POST") observedRequest = { url: request.url(), method: request.method(), headers: await request.allHeaders() }; });
    const anon = await sameOriginPost(anonymousPage, payload(slug, sku));
    await anonymousPage.waitForTimeout(50);
    expect(observedRequest?.method).toBe("POST");
    expect(observedRequest?.url).toBe(`${baseURL}/api/admin/products`);
    expect(observedRequest?.headers.origin).toBe(baseURL);
    expect(observedRequest?.headers.host).toBe("localhost:3104");
    expect(observedRequest?.headers["content-type"]?.toLowerCase().startsWith("application/json")).toBe(true);
    expect(anon.status, JSON.stringify(anon.body)).toBe(401);
    const customer = await sameOriginPost(customerPage, payload(slug, sku));
    expect(customer.status, JSON.stringify(customer.body)).toBe(403);

    const created = await sameOriginPost(adminPage, payload(slug, sku));
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    productId = created.body.product.id;
    expect(created.body.product.status).toBe("draft");
    expect(created.body.product.variants).toHaveLength(1);
    expect(created.body.product.variants[0].sku).toBe(sku);
    expect(created.body.product.variants[0].inventoryQuantity).toBe(0);

    const products = db.collection("products");
    const persisted = await products.findOne({ slug });
    expect(persisted?._id.toHexString()).toBe(productId);
    expect(persisted?.status).toBe("draft");
    expect(persisted?.variants[0].inventoryQuantity).toBe(0);
    expect(persisted?.variants[0].id).toBeTruthy();
    const observerDb = cleanup!.db(dbName);
    const audit = observerDb.collection("privileged_audit_events");
    expect((await audit.find({ action: "admin.product.created", "target.id": productId }).toArray()).length).toBe(1);

    const duplicate = await sameOriginPost(adminPage, payload(duplicateSlug, sku));
    expect(duplicate.status, JSON.stringify(duplicate.body)).toBe(409);
    expect((await observerDb.collection("products").find({ "variants.sku": sku }).toArray()).length).toBe(1);
    expect((await observerDb.collection("products").find({ slug: duplicateSlug }).toArray()).length).toBe(0);
    expect((await audit.find({ action: "admin.product.created", "target.id": productId }).toArray()).length).toBe(1);

    const malformed = await playwrightRequest.newContext({ baseURL });
    try {
      const badOrigin = await malformed.post("/api/admin/products", { data: payload(`${slug}-bad-origin`, `${sku}-O`), headers: { origin: "http://attacker.invalid", "content-type": "application/json" } });
      expect(badOrigin.status()).toBe(403);
      expect(await badOrigin.json()).toEqual({ error: "Invalid request" });
      const badContentType = await malformed.post("/api/admin/products", { data: JSON.stringify(payload(`${slug}-bad-type`, `${sku}-T`)), headers: { origin: baseURL, "content-type": "text/plain" } });
      expect(badContentType.status()).toBe(403);
      expect(await badContentType.json()).toEqual({ error: "Invalid request" });
    } finally { await malformed.dispose(); }
  } finally {
    await anonymousContext.close();
    await customerContext.close();
    await adminContext.close();
  }
});

test.afterAll(async () => {
  await browser?.close();
  const client = cleanup;
  if (client) {
    const db = client.db(dbName);
    const products = db.collection("products");
    const productDocs = await products.find({ slug: { $in: [slug, duplicateSlug, `${slug}-bad-origin`, `${slug}-bad-type`] } }, { projection: { _id: 1 } }).toArray();
    const ids = productDocs.map((product) => product._id.toHexString());
    if (productId) ids.push(productId);
    await db.collection("privileged_audit_events").deleteMany({ "target.id": { $in: ids } });
    await products.deleteMany({ slug: { $in: [slug, duplicateSlug, `${slug}-bad-origin`, `${slug}-bad-type`] } });
    await db.collection("brands").deleteOne({ _id: brandId });
    await db.collection("admin_login_sessions").deleteMany({ userId: { $in: [adminId, customerId] } });
    await db.collection("user_credentials").deleteMany({ userId: { $in: [adminId, customerId] } });
    await db.collection("users").deleteMany({ userId: { $in: [adminId, customerId] } });
    const limiterSecret = process.env.ADMIN_LOGIN_RATE_LIMIT_HMAC_SECRET!;
    const emailDigest = digest(limiterSecret, "email", adminEmail);
    const ipDigest = digest(limiterSecret, "ip", "local-development-loopback");
    await db.collection("admin_login_attempts").deleteMany({ $or: [{ emailHmac: emailDigest }, { ipHmac: ipDigest }] });
    await db.collection("admin_login_rate_limits").deleteMany({ identifierHmac: { $in: [emailDigest, ipDigest] } });
    const [remainingProducts, remainingBrands, remainingUsers, remainingCredentials, remainingSessions, remainingAudits, remainingAttempts, remainingCounters] = await Promise.all([
      db.collection("products").find({ slug: { $in: [slug, duplicateSlug, `${slug}-bad-origin`, `${slug}-bad-type`] } }).toArray().then((docs) => docs.length),
      db.collection("brands").find({ _id: brandId }).toArray().then((docs) => docs.length),
      db.collection("users").find({ userId: { $in: [adminId, customerId] } }).toArray().then((docs) => docs.length),
      db.collection("user_credentials").find({ userId: { $in: [adminId, customerId] } }).toArray().then((docs) => docs.length),
      db.collection("admin_login_sessions").find({ userId: { $in: [adminId, customerId] } }).toArray().then((docs) => docs.length),
      db.collection("privileged_audit_events").find({ "target.id": { $in: ids } }).toArray().then((docs) => docs.length),
      db.collection("admin_login_attempts").find({ $or: [{ emailHmac: emailDigest }, { ipHmac: ipDigest }] }).toArray().then((docs) => docs.length),
      db.collection("admin_login_rate_limits").find({ identifierHmac: { $in: [emailDigest, ipDigest] } }).toArray().then((docs) => docs.length),
    ]);
    expect({ remainingProducts, remainingBrands, remainingUsers, remainingCredentials, remainingSessions, remainingAudits, remainingAttempts, remainingCounters }).toEqual({ remainingProducts: 0, remainingBrands: 0, remainingUsers: 0, remainingCredentials: 0, remainingSessions: 0, remainingAudits: 0, remainingAttempts: 0, remainingCounters: 0 });
  }
  await runtime?.close();
  await client?.close();
});






