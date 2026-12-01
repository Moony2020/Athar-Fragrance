import assert from "node:assert/strict";
import test from "node:test";
import { ObjectId } from "mongodb";
import { ProductRepository } from "../src/server/catalog/repositories";
import { MongoPrivilegedAuditStore } from "../src/server/admin/privileged-audit-store";
import { toProductDocument } from "../src/server/catalog/documents";
import { productCreateInputSchema } from "../src/server/catalog/schemas";
import { connectStage104FixtureClient, connectStage104RuntimeClient } from "./helpers/stage-10.4-mongo-clients";

const uri = process.env.ATHAR_STAGE104_MONGO_URI ?? "";
test("SKU writes enforce canonical uniqueness across concurrent writers and roll back audit", { skip: process.env.ATHAR_STAGE104_MONGO_TEST !== "1" }, async () => {
  assert.ok(uri);
  assert.equal(process.env.MONGODB_URI, uri);
  const client = await connectStage104RuntimeClient();
  const cleanupClient = await connectStage104FixtureClient();
  const hello = await client.db("admin").command({ hello: 1 });
  assert.equal(hello.setName, "rs0");
  assert.equal(hello.isWritablePrimary, true);
  assert.deepEqual(hello.hosts, ["127.0.0.1:37873"]);
  const db = client.db("athar_stage104_test");
  const cleanupDb = cleanupClient.db("athar_stage104_test");
  const products = db.collection("products");
  const index = (await products.listIndexes().toArray()).find((value) => value.name === "variants_sku_unique");
  assert.ok(index?.unique && index.key["variants.sku"] === 1 && !index.sparse && !index.partialFilterExpression);
  const repo = new ProductRepository(products);
  const audit = new MongoPrivilegedAuditStore(async () => db);
  const actorId = "u".repeat(43);
  try {
    for (const [left, right] of [["admin", "admin"], ["admin", "seed"], ["seed", "seed"]] as const) {
      const suffix = new ObjectId().toHexString();
      const sku = `COLLISION-${suffix.toUpperCase()}`;
      const slugs = [`sku-${suffix}-a`, `sku-${suffix}-b`];
      const inputs = slugs.map((slug) => productCreateInputSchema.parse({ slug, name: "SKU fixture", brandId: new ObjectId().toHexString(), description: "Fixture", audience: "unisex", fragranceFamily: "floral", notes: { top: [], heart: [], base: [] }, media: [], variants: [{ sku: ` ${sku.toLowerCase()} `, sizeMl: 50, priceMinor: 100, inventoryQuantity: 0, isActive: true }] }));
      const docs = inputs.map((input) => toProductDocument(input));
      docs.forEach((doc) => { doc.variants[0].sku = ` ${sku.toLowerCase()} `; });
      const write = async (kind: "admin" | "seed", position: number) => {
        if (kind === "seed") return repo.upsertSeed(inputs[position], { key: `test-${position}`, fingerprint: "test", version: 1 });
        const session = client.startSession();
        try {
          return await session.withTransaction(async () => {
            await repo.createAdmin(docs[position], session);
            await audit.append({ eventId: new ObjectId().toHexString().repeat(2), createdAt: new Date(), actor: { actorType: "user", actorId }, action: "admin.product.created", target: { type: "product", id: docs[position]._id.toHexString() }, outcome: "succeeded", metadata: {} }, session);
          });
        } finally { await session.endSession(); }
      };
      try {
        const results = await Promise.allSettled([write(left, 0), write(right, 1)]);
        assert.equal(results.filter((item) => item.status === "fulfilled").length, 1, `${left} vs ${right}: exactly one succeeds`);
        const failure = results.find((item) => item.status === "rejected");
        assert.ok(failure && failure.status === "rejected");
        assert.equal(failure.reason.code, 11000);
        const persisted = await products.find({ slug: { $in: slugs } }).toArray();
        assert.equal(persisted.length, 1);
        assert.equal(persisted[0].variants[0].sku, sku);
        assert.equal(persisted[0].variants[0].inventoryQuantity, 0);
        const events = await cleanupDb.collection("privileged_audit_events").find({ "target.id": { $in: docs.map((doc) => doc._id.toHexString()) } }).toArray();
        const winnerIsAdmin = docs.some((doc, position) => doc._id.equals(persisted[0]._id) && [left, right][position] === "admin");
        if (winnerIsAdmin) {
          const winner = docs.find((doc) => doc._id.equals(persisted[0]._id));
          assert.equal(persisted[0].variants[0].id, winner?.variants[0].id);
        }
        assert.equal(events.length, winnerIsAdmin ? 1 : 0);
      } finally {
        await cleanupDb.collection("products").deleteMany({ slug: { $in: slugs } });
        await cleanupDb.collection("privileged_audit_events").deleteMany({ "target.id": { $in: docs.map((doc) => doc._id.toHexString()) } });
      }
    }
    const rollbackSuffix = new ObjectId().toHexString();
    const rollbackSlugs = [`sku-${rollbackSuffix}-owner`, `sku-${rollbackSuffix}-duplicate`];
    const rollbackInput = productCreateInputSchema.parse({ slug: rollbackSlugs[0], name: "Rollback fixture", brandId: new ObjectId().toHexString(), description: "Fixture", audience: "unisex", fragranceFamily: "floral", notes: { top: [], heart: [], base: [] }, media: [], variants: [{ sku: `ROLLBACK-${rollbackSuffix.toUpperCase()}`, sizeMl: 50, priceMinor: 100, inventoryQuantity: 0, isActive: true }] });
    const rollbackDoc = toProductDocument({ ...rollbackInput, slug: rollbackSlugs[1] });
    const rollbackSession = client.startSession();
    try {
      await repo.upsertSeed(rollbackInput, { key: "rollback-owner", fingerprint: "test", version: 1 });
      await assert.rejects(rollbackSession.withTransaction(async () => {
        await audit.append({ eventId: new ObjectId().toHexString().repeat(2), createdAt: new Date(), actor: { actorType: "user", actorId }, action: "admin.product.created", target: { type: "product", id: rollbackDoc._id.toHexString() }, outcome: "succeeded", metadata: {} }, rollbackSession);
        await repo.createAdmin(rollbackDoc, rollbackSession);
      }), (error: unknown) => typeof error === "object" && error !== null && "code" in error && error.code === 11000);
      assert.equal(await products.countDocuments({ _id: rollbackDoc._id }), 0);
      assert.equal(await cleanupDb.collection("privileged_audit_events").countDocuments({ "target.id": rollbackDoc._id.toHexString() }), 0);
    } finally {
      await rollbackSession.endSession();
      await cleanupDb.collection("products").deleteMany({ slug: { $in: rollbackSlugs } });
      await cleanupDb.collection("privileged_audit_events").deleteMany({ "target.id": rollbackDoc._id.toHexString() });
    }
    const sample = toProductDocument(productCreateInputSchema.parse({ slug: `validation-${new ObjectId().toHexString()}`, name: "Validation", brandId: new ObjectId().toHexString(), description: "Fixture", audience: "unisex", fragranceFamily: "floral", notes: { top: [], heart: [], base: [] }, media: [], variants: [{ sku: "VALID-50", sizeMl: 50, priceMinor: 100, inventoryQuantity: 0, isActive: true }] }));
    const session = client.startSession();
    try {
      for (const sku of [undefined, null, "BAD SPACE", "!!"]) {
        const invalid = { ...sample, variants: [{ ...sample.variants[0], sku }] };
        await assert.rejects(repo.createAdmin(invalid as never, session));
      }
      const duplicate = { ...sample, variants: [sample.variants[0], { ...sample.variants[0], id: new ObjectId().toHexString(), sku: " valid-50 " }] };
      await assert.rejects(repo.createAdmin(duplicate, session));
      assert.equal(await products.countDocuments({ _id: sample._id }), 0);
    } finally { await session.endSession(); }
  } finally { await cleanupClient.close(); await client.close(); }
});
