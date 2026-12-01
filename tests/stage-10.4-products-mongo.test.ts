import assert from "node:assert/strict";
import test from "node:test";
import { ObjectId } from "mongodb";
import { ProductRepository } from "../src/server/catalog/repositories";
import { toProductDocument } from "../src/server/catalog/documents";
import { productCreateInputSchema } from "../src/server/catalog/schemas";
import { MongoPrivilegedAuditStore } from "../src/server/admin/privileged-audit-store";
import { databaseCollections } from "../src/server/db/collections";
import { connectStage104FixtureClient, connectStage104RuntimeClient } from "./helpers/stage-10.4-mongo-clients";

// Requires a separately authorized local replica set and a dedicated test database.
test("product update preserves stock and rolls back when the transaction fails", { skip: process.env.ATHAR_STAGE104_MONGO_TEST !== "1" }, async () => {
  const client = await connectStage104RuntimeClient();
  const cleanupClient = await connectStage104FixtureClient();
  const db = client.db("athar_stage104_test");
  const cleanupDb = cleanupClient.db("athar_stage104_test");
  const products = db.collection<ReturnType<typeof toProductDocument>>("products");
  const input = productCreateInputSchema.parse({ slug: `test-${new ObjectId().toHexString()}`, name: "Test", brandId: new ObjectId().toHexString(), description: "Test", audience: "unisex", fragranceFamily: "floral", notes: { top: [], heart: [], base: [] }, media: [], variants: [{ sku: `TEST-${new ObjectId().toHexString()}`, sizeMl: 50, priceMinor: 100, inventoryQuantity: 7, isActive: true }] });
  const doc = toProductDocument(input);
  const audit = new MongoPrivilegedAuditStore(async () => db);
  const event = { eventId: new ObjectId().toHexString().repeat(2), createdAt: new Date(), actor: { actorType: "user" as const, actorId: "u".repeat(43) }, action: "admin.product.created" as const, target: { type: "product" as const, id: doc._id.toHexString() }, outcome: "succeeded" as const, metadata: {} };
  const session = client.startSession();
  try {
    await db.collection("brands").insertOne({ _id: doc.brandId, status: "active" });
    const repository = new ProductRepository(products);
    await assert.rejects(session.withTransaction(async () => {
      await repository.createAdmin(doc, session);
      await audit.append(event, session);
      throw new Error("simulate failure after audit");
    }));
    assert.equal(await products.countDocuments({ _id: doc._id }), 0);
    assert.equal(await cleanupDb.collection(databaseCollections.privilegedAuditEvents).countDocuments({ eventId: event.eventId }), 0);
    await session.withTransaction(async () => { await repository.createAdmin(doc, session); await audit.append(event, session); });
    assert.equal(await cleanupDb.collection(databaseCollections.privilegedAuditEvents).countDocuments({ eventId: event.eventId }), 1);
    await assert.rejects(session.withTransaction(async () => {
      await repository.replaceAdmin({ ...doc, name: "Changed", variants: [{ ...doc.variants[0], priceMinor: 200, inventoryQuantity: 999 }] }, session);
      throw new Error("simulate audit failure");
    }));
    assert.equal((await products.findOne({ _id: doc._id }))?.name, "Test");
    await session.withTransaction(async () => repository.replaceAdmin({ ...doc, name: "Changed", variants: [{ ...doc.variants[0], priceMinor: 200, inventoryQuantity: 999 }] }, session));
    const saved = await products.findOne({ _id: doc._id });
    assert.equal(saved?.variants[0].inventoryQuantity, 7);
    assert.equal(saved?.variants[0].priceMinor, 200);
    for (const [status, action] of [["active", "admin.product.activated"], ["archived", "admin.product.archived"]] as const) {
      const current = await products.findOne({ _id: doc._id });
      assert.ok(current);
      const transitionEvent = { ...event, eventId: new ObjectId().toHexString().repeat(2), action };
      await session.withTransaction(async () => {
        await repository.replaceAdmin({ ...current, status }, session);
        await audit.append(transitionEvent, session);
      });
      assert.equal((await products.findOne({ _id: doc._id }))?.status, status);
      assert.equal(await cleanupDb.collection(databaseCollections.privilegedAuditEvents).countDocuments({ eventId: transitionEvent.eventId }), 1);
    }
    const other = client.startSession();
    try {
      await Promise.all([session, other].map((s, index) => s.withTransaction(async () => {
        const current = await repository.findAdmin(doc._id, s);
        assert.ok(current);
        await repository.replaceAdmin({ ...current, name: `Concurrent ${index}` }, s);
      })));
      assert.equal((await products.findOne({ _id: doc._id }))?.variants[0].inventoryQuantity, 7);
    } finally { await other.endSession(); }
  } finally {
    await session.endSession();
    await cleanupDb.collection("products").deleteOne({ _id: doc._id });
    await cleanupDb.collection("brands").deleteOne({ _id: doc.brandId });
    await cleanupDb.collection(databaseCollections.privilegedAuditEvents).deleteMany({ "target.id": doc._id.toHexString() });
    await cleanupClient.close();
    await client.close();
  }
});
