import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mock, test } from "node:test";
import { Collection as MongoCollection, ObjectId } from "mongodb";
import { toProductDocument } from "../src/server/catalog/documents";
import { productCreateInputSchema } from "../src/server/catalog/schemas";
import { resolveAdminAuthorization } from "../src/server/admin/authorization";
import { MongoUserRepository } from "../src/server/identity/user-repository";
import { connectStage104FixtureClient, connectStage104RuntimeClient } from "./helpers/stage-10.4-mongo-clients";

const uri = process.env.ATHAR_STAGE104_MONGO_URI ?? "";
const enabled = process.env.ATHAR_STAGE104_MONGO_TEST === "1";

test("Stage 10.4 service authorization, lifecycle and audit rollback", { skip: !enabled }, async () => {
  assert.ok(uri);
  assert.equal(process.env.MONGODB_URI, uri);
  assert.equal(process.env.MONGODB_DB_NAME, "athar_stage104_test");
  const client = await connectStage104RuntimeClient();
  const cleanupClient = await connectStage104FixtureClient();
  const hello = await client.db("admin").command({ hello: 1 });
  assert.equal(hello.setName, "rs0");
  assert.equal(hello.isWritablePrimary, true);
  assert.deepEqual(hello.hosts, ["127.0.0.1:37873"]);
  const db = client.db("athar_stage104_test");
  const cleanupDb = cleanupClient.db("athar_stage104_test");
  let sessionUserId: string | undefined;
  const moduleMock = mock.module(new URL("../src/server/admin/current-authorization.ts", import.meta.url), { namedExports: { resolveCurrentAdminAuthorization: async () => sessionUserId
    ? resolveAdminAuthorization({ user: { id: sessionUserId } }, new MongoUserRepository(async () => db))
    : { kind: "unauthenticated" as const } } });
  const service = await import("../src/server/admin/admin-product-management");
  const { MongoPrivilegedAuditStore } = await import("../src/server/admin/privileged-audit-store");
  const { ProductRepository, BrandRepository, CollectionRepository } = await import("../src/server/catalog/repositories");
  const route = await import("../src/app/api/admin/products/route");
  const brand = new ObjectId();
  const collection = new ObjectId();
  const seedMetadata = { key: "relation-test", fingerprint: "test", version: 1 as const };
  const adminUserId = randomBytes(32).toString("base64url");
  const customerUserId = randomBytes(32).toString("base64url");
  const now = new Date();
  const authFixtureIds = [adminUserId, customerUserId];
  const adminApiSlugs: string[] = [];
  const brandInput = { name: "Fixture brand", slug: `brand-${brand.toHexString()}`, status: "active" as const };
  const collectionInput = { name: "Fixture collection", slug: `collection-${collection.toHexString()}`, status: "active" as const, sortOrder: 0 };
  const input = productCreateInputSchema.parse({ slug: `service-${new ObjectId().toHexString()}`, name: "Service fixture", brandId: brand.toHexString(), description: "Fixture", audience: "unisex", fragranceFamily: "floral", notes: { top: [], heart: [], base: [] }, media: [], variants: [{ sku: `SVC-${new ObjectId().toHexString()}`, sizeMl: 50, priceMinor: 100, inventoryQuantity: 7, isActive: true }], collectionIds: [collection.toHexString()] });
  const doc = toProductDocument(input);
  const seed = toProductDocument({ ...input, slug: `seed-${new ObjectId().toHexString()}`, variants: [{ ...input.variants[0], sku: `SVC-${new ObjectId().toHexString().toUpperCase()}` }] });
  const races = [0, 1].map(() => toProductDocument({ ...input, slug: `race-${new ObjectId().toHexString()}`, variants: [{ ...input.variants[0], sku: `SVC-${new ObjectId().toHexString().toUpperCase()}` }] }));
  seed.seed = { key: "test", fingerprint: "test", version: 1 };
  const products = db.collection("products");
  const managedSlug = `managed-${new ObjectId().toHexString()}`;
  try {
    await db.collection("users").insertMany([
      { userId: adminUserId, normalizedEmail: `stage104-admin-${new ObjectId().toHexString()}@example.test`, displayName: "Stage 104 Admin", role: "admin", createdAt: now, updatedAt: now },
      { userId: customerUserId, normalizedEmail: `stage104-customer-${new ObjectId().toHexString()}@example.test`, displayName: "Stage 104 Customer", role: "customer", createdAt: now, updatedAt: now },
    ]);
    await db.collection("brands").insertOne({ _id: brand, ...brandInput, seed: seedMetadata, createdAt: new Date(), updatedAt: new Date() });
    await db.collection("collections").insertOne({ _id: collection, ...collectionInput, seed: seedMetadata, createdAt: new Date(), updatedAt: new Date() });
    await products.insertMany([doc, seed, ...races]);
    const rejectStatus = async (promise: Promise<unknown>, status: number) => assert.rejects(promise, (e: unknown) => e instanceof service.ProductManagementError && e.status === status);
    sessionUserId = undefined;
    await rejectStatus(service.updateAdminProduct(doc._id.toHexString(), { name: "Denied" }), 401);
    sessionUserId = customerUserId;
    await rejectStatus(service.updateAdminProduct(doc._id.toHexString(), { name: "Denied" }), 403);
    sessionUserId = adminUserId;
    const indexInfo = { type: "collection", options: {} };
    const goodIndex = { name: "variants_sku_unique", key: { "variants.sku": 1 }, unique: true };
    assert.equal(service.isApprovedSkuIndex(goodIndex, indexInfo), true);
    for (const index of [undefined, { ...goodIndex, unique: false }, { ...goodIndex, sparse: true }, { ...goodIndex, partialFilterExpression: { status: "active" } }, { ...goodIndex, key: { "variants.sku": 1, status: 1 } }, { ...goodIndex, collation: { locale: "en" } }]) assert.equal(service.isApprovedSkuIndex(index, indexInfo), false);
    assert.equal(service.isApprovedSkuIndex(goodIndex, { type: "collection", options: { collation: { locale: "en" } } }), false);
    const narrowAccess = { authenticatedUsers: [{ user: "test-runtime", db: "athar_stage104_test" }], authenticatedUserPrivileges: [{ resource: { db: "athar_stage104_test", collection: "products" }, actions: ["find", "insert", "listIndexes"] }, { resource: { cluster: true }, actions: ["getCmdLineOpts"] }] };
    assert.equal(service.isApprovedSkuRuntimeAccess(narrowAccess, "test-runtime"), true);
    for (const action of ["createIndex", "dropIndex", "collMod", "dropCollection", "dropDatabase", "grantRole", "anyAction"]) {
      assert.equal(service.isApprovedSkuRuntimeAccess({ ...narrowAccess, authenticatedUserPrivileges: [{ resource: { db: "athar_stage104_test", collection: "products" }, actions: ["find", action] }] }, "test-runtime"), false);
    }
    assert.equal(service.isApprovedSkuRuntimeAccess({ ...narrowAccess, authenticatedUsers: [] }, "test-runtime"), false);
    assert.equal(service.isApprovedSkuRuntimeAccess({ ...narrowAccess, authenticatedUserPrivileges: [{ resource: { db: "", collection: "" }, actions: ["find"] }] }, "test-runtime"), false);
    const priorNodeEnv = process.env.NODE_ENV;
    const priorFlag = process.env.ATHAR_STAGE104_DRAFT_CREATION;
    const priorDatabase = process.env.MONGODB_DB_NAME;
    const priorMongoUri = process.env.MONGODB_URI;
    try {
      process.env.NODE_ENV = "test";
      process.env.ATHAR_STAGE104_DRAFT_CREATION = "1";
      process.env.MONGODB_DB_NAME = "athar_stage104_test";
      process.env.MONGODB_URI = uri;
      const request = (body: unknown) => new Request("http://localhost:3000/api/admin/products", { method: "POST", headers: { origin: "http://localhost:3000", "content-type": "application/json" }, body: JSON.stringify(body) });
      const createBody = (slug: string, sku: string) => ({
        ...input, slug, media: undefined, status: undefined,
        variants: input.variants.map((variant) => ({ sku, sizeMl: variant.sizeMl, priceMinor: variant.priceMinor, compareAtPriceMinor: variant.compareAtPriceMinor, isActive: variant.isActive })),
      });
      const adminApiSlug = `api-draft-${new ObjectId().toHexString()}`;
      const adminApiSku = `API-${new ObjectId().toHexString().toUpperCase()}`;
      adminApiSlugs.push(adminApiSlug);
      sessionUserId = undefined;
      assert.equal((await route.POST(request(createBody(adminApiSlug, adminApiSku)))).status, 401);
      sessionUserId = customerUserId;
      assert.equal((await route.POST(request(createBody(adminApiSlug, adminApiSku)))).status, 403);
      sessionUserId = adminUserId;
      assert.equal((await route.POST(request({})).then((response) => response.status)), 400);
      const post = await route.POST(request(createBody(adminApiSlug, adminApiSku)));
      assert.equal(post.status, 201);
      const createdPayload = await post.json() as { product: { id: string; slug: string; status: string; variants: Array<{ sku: string; inventoryQuantity: number }> } };
      assert.equal(createdPayload.product.slug, adminApiSlug);
      assert.equal(createdPayload.product.status, "draft");
      assert.equal(createdPayload.product.variants[0].sku, adminApiSku);
      assert.equal(createdPayload.product.variants[0].inventoryQuantity, 0);
      const storedDraft = await products.findOne({ slug: adminApiSlug });
      assert.ok(storedDraft);
      assert.equal(storedDraft.variants[0].inventoryQuantity, 0);
      const draftAudit = await cleanupDb.collection("privileged_audit_events").find({ "target.id": createdPayload.product.id, action: "admin.product.created" }).toArray();
      assert.equal(draftAudit.length, 1);

      const duplicateSlug = `api-duplicate-${new ObjectId().toHexString()}`;
      adminApiSlugs.push(duplicateSlug);
      assert.equal((await route.POST(request(createBody(duplicateSlug, adminApiSku))).then((response) => response.status)), 409);
      assert.equal(await products.countDocuments({ "variants.sku": adminApiSku }), 1);

      const collisionSku = `API-RACE-${new ObjectId().toHexString().toUpperCase()}`;
      const collisionSlugs = [0, 1].map(() => `api-race-${new ObjectId().toHexString()}`);
      adminApiSlugs.push(...collisionSlugs);
      const concurrent = await Promise.all(collisionSlugs.map((slug) => route.POST(request(createBody(slug, collisionSku)))));
      assert.deepEqual(concurrent.map((response) => response.status).sort(), [201, 409]);
      const collisionWinners = await products.find({ slug: { $in: collisionSlugs } }).toArray();
      assert.equal(collisionWinners.length, 1);
      assert.equal(collisionWinners[0].variants[0].inventoryQuantity, 0);
      assert.equal(await cleanupDb.collection("privileged_audit_events").countDocuments({ "target.id": collisionWinners[0]._id.toHexString(), action: "admin.product.created" }), 1);

      const rollbackSlug = `api-rollback-${new ObjectId().toHexString()}`;
      adminApiSlugs.push(rollbackSlug);
      let failedAuditTargetId: string | undefined;
      const auditFailure = mock.method(MongoPrivilegedAuditStore.prototype, "append", async (event) => { failedAuditTargetId = event.target.id; throw new Error("simulated audit failure"); });
      const rollbackResponse = await route.POST(request(createBody(rollbackSlug, `API-ROLLBACK-${new ObjectId().toHexString().toUpperCase()}`)));
      auditFailure.mock.restore();
      assert.equal(rollbackResponse.status, 503);
      assert.equal(await products.countDocuments({ slug: rollbackSlug }), 0);
      assert.ok(failedAuditTargetId);
      assert.equal(await cleanupDb.collection("privileged_audit_events").countDocuments({ "target.id": failedAuditTargetId }), 0);

      process.env.ATHAR_STAGE104_DRAFT_CREATION = "0";
      assert.equal((await route.POST(request(createBody(`api-closed-${new ObjectId().toHexString()}`, `API-CLOSED-${new ObjectId().toHexString().toUpperCase()}`)))).status, 503);
      process.env.ATHAR_STAGE104_DRAFT_CREATION = "1";
      process.env.NODE_ENV = "production";
      assert.equal((await route.POST(request(createBody(`api-prod-${new ObjectId().toHexString()}`, `API-PROD-${new ObjectId().toHexString().toUpperCase()}`)))).status, 503);
      process.env.NODE_ENV = "test";
      process.env.MONGODB_DB_NAME = "unknown_test_database";
      assert.equal((await route.POST(request(createBody(`api-db-${new ObjectId().toHexString()}`, `API-DB-${new ObjectId().toHexString().toUpperCase()}`)))).status, 503);
      process.env.MONGODB_DB_NAME = "athar_stage104_test";
      process.env.MONGODB_URI = process.env.ATHAR_STAGE104_CLEANUP_URI ?? "";
      assert.equal((await route.POST(request(createBody(`api-user-${new ObjectId().toHexString()}`, `API-USER-${new ObjectId().toHexString().toUpperCase()}`)))).status, 503);
      process.env.MONGODB_URI = uri.replace(":37873/", ":37874/");
      assert.equal((await route.POST(request(createBody(`api-port-${new ObjectId().toHexString()}`, `API-PORT-${new ObjectId().toHexString().toUpperCase()}`)))).status, 503);
    } finally {
      if (priorNodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = priorNodeEnv;
      if (priorFlag === undefined) delete process.env.ATHAR_STAGE104_DRAFT_CREATION; else process.env.ATHAR_STAGE104_DRAFT_CREATION = priorFlag;
      if (priorDatabase === undefined) delete process.env.MONGODB_DB_NAME; else process.env.MONGODB_DB_NAME = priorDatabase;
      if (priorMongoUri === undefined) delete process.env.MONGODB_URI; else process.env.MONGODB_URI = priorMongoUri;
    }
    await rejectStatus(service.updateAdminProduct(seed._id.toHexString(), { name: "Denied" }), 404);
    await rejectStatus(service.transitionAdminProduct(seed._id.toHexString(), "activated"), 404);
    await rejectStatus(service.transitionAdminProduct(seed._id.toHexString(), "archived"), 404);
    await rejectStatus(service.updateAdminProduct(doc._id.toHexString(), { brandId: new ObjectId().toHexString() }), 400);
    await rejectStatus(service.updateAdminProduct(doc._id.toHexString(), { collectionIds: [new ObjectId().toHexString()] }), 400);
    const variant = doc.variants[0];
    await service.updateAdminProduct(doc._id.toHexString(), { name: "Edited", variants: [{ id: variant.id, sizeMl: 75, priceMinor: 200, isActive: true }] });
    const saved = await products.findOne({ _id: doc._id });
    assert.equal(saved?._id.toHexString(), doc._id.toHexString());
    assert.equal(saved?.variants[0].id, variant.id);
    assert.equal(saved?.variants[0].sku, variant.sku);
    assert.equal(saved?.variants[0].inventoryQuantity, 7);
    const auditCount = await cleanupDb.collection("privileged_audit_events").countDocuments({ "target.id": doc._id.toHexString() });
    const writeMock = mock.method(ProductRepository.prototype, "replaceAdmin", async () => { throw new Error("product write failure"); });
    await assert.rejects(service.updateAdminProduct(doc._id.toHexString(), { name: "Must roll back" }));
    writeMock.mock.restore();
    assert.equal((await products.findOne({ _id: doc._id }))?.name, "Edited");
    assert.equal(await cleanupDb.collection("privileged_audit_events").countDocuments({ "target.id": doc._id.toHexString() }), auditCount);
    await db.collection("brands").updateOne({ _id: brand }, { $set: { status: "draft" } });
    await rejectStatus(service.transitionAdminProduct(doc._id.toHexString(), "activated"), 400);
    await db.collection("brands").updateOne({ _id: brand }, { $set: { status: "active" } });
    await db.collection("collections").updateOne({ _id: collection }, { $set: { status: "archived" } });
    await rejectStatus(service.transitionAdminProduct(doc._id.toHexString(), "activated"), 400);
    await db.collection("collections").updateOne({ _id: collection }, { $set: { status: "active" } });
    for (const [index, collectionName, target] of [[0, "brands", brand], [1, "collections", collection]] as const) {
      const archive = () => collectionName === "brands"
        ? new BrandRepository(db.collection("brands")).upsertSeed({ ...brandInput, status: "archived" }, seedMetadata)
        : new CollectionRepository(db.collection("collections")).upsertSeed({ ...collectionInput, status: "archived" }, seedMetadata);
      const restore = () => collectionName === "brands"
        ? new BrandRepository(db.collection("brands")).upsertSeed(brandInput, seedMetadata)
        : new CollectionRepository(db.collection("collections")).upsertSeed(collectionInput, seedMetadata);
      await archive();
      await rejectStatus(service.transitionAdminProduct(races[index]._id.toHexString(), "activated"), 400);
      await restore();
      let archiveHasLock!: () => void;
      let releaseArchive!: () => void;
      let activationAttempted!: () => void;
      let activationAttempts = 0;
      const archiveLocked = new Promise<void>((resolve) => { archiveHasLock = resolve; });
      const archiveBarrier = new Promise<void>((resolve) => { releaseArchive = resolve; });
      const activationReached = new Promise<void>((resolve) => { activationAttempted = resolve; });
      const updateOriginal = MongoCollection.prototype.updateOne;
      const archiveFirstIntercept = mock.method(MongoCollection.prototype, "updateOne", async function (this: MongoCollection, filter, update, options) {
        const status = (update as { $set?: { status?: string } }).$set?.status;
        if (this.db.client === client && this.collectionName === collectionName && status === "archived") {
          archiveHasLock();
          await archiveBarrier;
        }
        if (this.db.client !== client && this.collectionName === collectionName && "__atharRelationLock" in filter) { activationAttempts++; activationAttempted(); }
        return updateOriginal.call(this, filter, update, options);
      });
      try {
        const archivalFirst = archive();
        await archiveLocked;
        const deniedActivation = rejectStatus(service.transitionAdminProduct(races[index]._id.toHexString(), "activated"), 400);
        await activationReached;
        releaseArchive();
        await archivalFirst;
        await deniedActivation;
        assert.ok(activationAttempts >= 2, "activation transaction retried after conflicting with archival");
        assert.equal((await products.findOne({ _id: races[index]._id }))?.status, "draft");
      } finally {
        releaseArchive();
        archiveFirstIntercept.mock.restore();
        await restore();
      }
      let signalReached!: () => void;
      let release!: () => void;
      const reached = new Promise<void>((resolve) => { signalReached = resolve; });
      const barrier = new Promise<void>((resolve) => { release = resolve; });
      const original = ProductRepository.prototype.replaceAdmin;
      const intercept = mock.method(ProductRepository.prototype, "replaceAdmin", async function (this: InstanceType<typeof ProductRepository>, document, session) {
        signalReached();
        await barrier;
        return original.call(this, document, session);
      });
      let archiveAttempts = 0;
      let signalArchive!: () => void;
      const archiveReached = new Promise<void>((resolve) => { signalArchive = resolve; });
      const originalUpdate = MongoCollection.prototype.updateOne;
      const writeIntercept = mock.method(MongoCollection.prototype, "updateOne", async function (this: MongoCollection, filter, update, options) {
        if (this.db.client === client && this.collectionName === collectionName && "__atharRelationLock" in filter && "$set" in update) {
          archiveAttempts++;
          signalArchive();
        }
        return originalUpdate.call(this, filter, update, options);
      });
      try {
        const activation = service.transitionAdminProduct(races[index]._id.toHexString(), "activated");
        await reached;
        const archival = assert.rejects(archive(), /active products/);
        await archiveReached;
        release();
        await activation;
        await archival;
        assert.ok(archiveAttempts >= 2, "archive transaction retried after conflicting with activation");
        assert.equal((await products.findOne({ _id: races[index]._id }))?.status, "active");
        assert.equal((await db.collection(collectionName).findOne({ _id: target }))?.status, "active");
      } finally {
        release();
        intercept.mock.restore();
        writeIntercept.mock.restore();
        await products.updateOne({ _id: races[index]._id }, { $set: { status: "draft" } });
      }
    }
    const seedProducts = new ProductRepository(db.collection("products"));
    const managedInput = { ...input, slug: managedSlug, status: "draft" as const, variants: [{ ...input.variants[0], sku: `SVC-${new ObjectId().toHexString()}` }] };
    const managedSeed = { key: "managed-product", fingerprint: "test", version: 1 as const };
    const created = await seedProducts.upsertSeed(managedInput, managedSeed);
    await products.updateOne({ slug: managedSlug }, { $set: { "variants.0.inventoryQuantity": 9 } });
    const brandRepo = new BrandRepository(db.collection("brands"));
    const collectionRepo = new CollectionRepository(db.collection("collections"));
    for (const relationName of ["brands", "collections"] as const) {
    let seedHasLock!: () => void;
    let releaseSeed!: () => void;
    let seedArchiveReached!: () => void;
    let archiveStarted = false;
    let seedArchiveAttempts = 0;
    const seedLocked = new Promise<void>((resolve) => { seedHasLock = resolve; });
    const seedBarrier = new Promise<void>((resolve) => { releaseSeed = resolve; });
    const seedArchiveAttempted = new Promise<void>((resolve) => { seedArchiveReached = resolve; });
    const seedUpdateOriginal = MongoCollection.prototype.updateOne;
    const seedIntercept = mock.method(MongoCollection.prototype, "updateOne", async function (this: MongoCollection, filter, update, options) {
      const status = (update as { $set?: { status?: string } }).$set?.status;
      if (this.db.client === client && this.collectionName === "products" && status === "active") { seedHasLock(); await seedBarrier; }
      if (archiveStarted && this.db.client === client && this.collectionName === relationName && "__atharRelationLock" in filter && "$set" in update) { seedArchiveAttempts++; seedArchiveReached(); }
      return seedUpdateOriginal.call(this, filter, update, options);
    });
    try {
      const seedActivation = seedProducts.upsertSeed({ ...managedInput, status: "active" }, managedSeed);
      await seedLocked;
      archiveStarted = true;
      const seedArchive = assert.rejects(relationName === "brands" ? brandRepo.upsertSeed({ ...brandInput, status: "archived" }, seedMetadata) : collectionRepo.upsertSeed({ ...collectionInput, status: "archived" }, seedMetadata), /active products/);
      await seedArchiveAttempted;
      releaseSeed();
      await seedActivation;
      await seedArchive;
      assert.ok(seedArchiveAttempts >= 2, "seed archival retried after conflicting with seed activation");
    } finally { releaseSeed(); seedIntercept.mock.restore(); }
    await seedProducts.upsertSeed(managedInput, managedSeed);
    let seedArchiveLocked!: () => void;
    let releaseSeedArchive!: () => void;
    let seedActivationReached!: () => void;
    let seedActivationAttempts = 0;
    let seedActivationStarted = false;
    const seedArchiveLockReady = new Promise<void>((resolve) => { seedArchiveLocked = resolve; });
    const seedArchiveBarrier = new Promise<void>((resolve) => { releaseSeedArchive = resolve; });
    const seedActivationAttempted = new Promise<void>((resolve) => { seedActivationReached = resolve; });
    const seedArchiveOriginal = MongoCollection.prototype.updateOne;
    const seedArchiveFirstIntercept = mock.method(MongoCollection.prototype, "updateOne", async function (this: MongoCollection, filter, update, options) {
      const status = (update as { $set?: { status?: string } }).$set?.status;
      if (this.db.client === client && this.collectionName === relationName && status === "archived") { seedArchiveLocked(); await seedArchiveBarrier; }
      if (seedActivationStarted && this.db.client === client && this.collectionName === relationName && "__atharRelationLock" in filter && "$set" in update) { seedActivationAttempts++; seedActivationReached(); }
      return seedArchiveOriginal.call(this, filter, update, options);
    });
    try {
      const archivalFirst = relationName === "brands" ? brandRepo.upsertSeed({ ...brandInput, status: "archived" }, seedMetadata) : collectionRepo.upsertSeed({ ...collectionInput, status: "archived" }, seedMetadata);
      await seedArchiveLockReady;
      seedActivationStarted = true;
      const deniedSeedActivation = assert.rejects(seedProducts.upsertSeed({ ...managedInput, status: "active" }, managedSeed), /active relationships/);
      await seedActivationAttempted;
      releaseSeedArchive();
      await archivalFirst;
      await deniedSeedActivation;
      assert.ok(seedActivationAttempts >= 2, "seed activation retried after conflicting with archival");
      assert.equal((await products.findOne({ slug: managedSlug }))?.status, "draft");
    } finally { releaseSeedArchive(); seedArchiveFirstIntercept.mock.restore(); }
    if (relationName === "brands") await brandRepo.upsertSeed(brandInput, seedMetadata);
    else await collectionRepo.upsertSeed(collectionInput, seedMetadata);
    }
    await brandRepo.upsertSeed({ ...brandInput, status: "archived" }, seedMetadata);
    await assert.rejects(seedProducts.upsertSeed({ ...managedInput, status: "active" }, managedSeed), /active relationships/);
    await brandRepo.upsertSeed(brandInput, seedMetadata);
    const activated = await seedProducts.upsertSeed({ ...managedInput, status: "active" }, managedSeed);
    assert.equal(activated.value.id, created.value.id);
    assert.equal(activated.value.variants[0].id, created.value.variants[0].id);
    assert.equal(activated.value.variants[0].inventoryQuantity, 9);
    assert.equal((await seedProducts.upsertSeed({ ...managedInput, status: "active" }, managedSeed)).action, "unchanged");
    await assert.rejects(brandRepo.upsertSeed({ ...brandInput, status: "archived" }, seedMetadata), /active products/);
    await assert.rejects(collectionRepo.upsertSeed({ ...collectionInput, status: "archived" }, seedMetadata), /active products/);
    await cleanupDb.collection("products").deleteOne({ slug: managedSlug });
    const appendMock = mock.method(MongoPrivilegedAuditStore.prototype, "append", async () => { throw new Error("audit failure"); });
    await assert.rejects(service.transitionAdminProduct(doc._id.toHexString(), "activated"));
    assert.equal((await products.findOne({ _id: doc._id }))?.status, "draft");
    assert.equal((await db.collection("brands").findOne({ _id: brand }))?.__atharRelationLock, undefined);
    assert.equal((await db.collection("collections").findOne({ _id: collection }))?.__atharRelationLock, undefined);
    appendMock.mock.restore();
    await service.transitionAdminProduct(doc._id.toHexString(), "activated");
    await rejectStatus(service.transitionAdminProduct(doc._id.toHexString(), "activated"), 409);
    await service.transitionAdminProduct(doc._id.toHexString(), "archived");
    await rejectStatus(service.updateAdminProduct(doc._id.toHexString(), { name: "Denied" }), 409);
    await rejectStatus(service.transitionAdminProduct(doc._id.toHexString(), "activated"), 409);
    const events = await cleanupDb.collection("privileged_audit_events").find({ "target.id": doc._id.toHexString() }).toArray();
    assert.deepEqual(events.map((e) => e.action).sort(), ["admin.product.activated", "admin.product.archived", "admin.product.updated"]);
  } finally {
    moduleMock.restore();
    const fixtureProducts = await cleanupDb.collection("products").find({ $or: [
      { _id: { $in: [doc._id, seed._id, ...races.map((item) => item._id)] } },
      { slug: { $in: [managedSlug, ...adminApiSlugs] } },
    ] }).toArray();
    const fixtureProductIds = [...new Set([
      doc._id.toHexString(), seed._id.toHexString(), ...races.map((item) => item._id.toHexString()),
      ...fixtureProducts.map((item) => item._id.toHexString()),
    ])];
    await cleanupDb.collection("products").deleteMany({ $or: [
      { _id: { $in: [doc._id, seed._id, ...races.map((item) => item._id)] } },
      { slug: { $in: [managedSlug, ...adminApiSlugs] } },
    ] });
    await cleanupDb.collection("brands").deleteOne({ _id: brand });
    await cleanupDb.collection("collections").deleteOne({ _id: collection });
    await cleanupDb.collection("users").deleteMany({ userId: { $in: authFixtureIds } });
    await cleanupDb.collection("privileged_audit_events").deleteMany({ "target.id": { $in: fixtureProductIds } });
    assert.equal(await cleanupDb.collection("products").countDocuments({ $or: [
      { _id: { $in: [doc._id, seed._id, ...races.map((item) => item._id)] } },
      { slug: { $in: [managedSlug, ...adminApiSlugs] } },
    ] }), 0);
    assert.equal(await cleanupDb.collection("users").countDocuments({ userId: { $in: authFixtureIds } }), 0);
    assert.equal(await cleanupDb.collection("privileged_audit_events").countDocuments({ "target.id": { $in: fixtureProductIds } }), 0);
    await cleanupClient.close();
    await client.close();
    const { getMongoClient } = await import("../src/server/db/mongodb");
    await (await getMongoClient()).close();
  }
});
