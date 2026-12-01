import { execFileSync } from "node:child_process";
import { MongoClient } from "mongodb";

const container = "athar-stage103-mongo";
const expectedId = "ec6a4b1b78d250150c25143c36b12523b0dcebf96173d0b4d3060222434ff8a4";
const uri = "mongodb://127.0.0.1:37871/?replicaSet=rs0&directConnection=true";
const database = "athar_stage104_test";
const indexName = "variants_sku_unique";

async function main() {
  const raw = execFileSync("docker", ["inspect", container, "--format", "{{json .}}"], { encoding: "utf8" });
  const info = JSON.parse(raw);
  const bindings = info.HostConfig?.PortBindings?.["37871/tcp"];
  if (info.Id !== expectedId || info.State?.Status !== "running" || info.Config?.Image !== "mongo:7.0" || !Array.isArray(bindings) || bindings.length !== 1 || bindings[0].HostIp !== "127.0.0.1" || bindings[0].HostPort !== "37871") throw new Error("Unexpected container identity or port binding.");
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const hello = await client.db("admin").command({ hello: 1 });
    if (hello.setName !== "rs0" || hello.isWritablePrimary !== true || !Array.isArray(hello.hosts) || hello.hosts.length !== 1 || hello.hosts[0] !== "127.0.0.1:37871") throw new Error("Unexpected replica set identity.");
    const db = client.db(database);
    const collections = await db.listCollections().toArray();
    const expected = new Set(["products", "brands", "collections", "privileged_audit_events"]);
    if (collections.length !== expected.size || collections.some((entry) => !expected.has(entry.name) || entry.type !== "collection")) throw new Error("Unexpected collection set.");
    const productsInfo = collections.find((entry) => entry.name === "products");
    if (productsInfo?.options?.collation && productsInfo.options.collation.locale !== "simple") throw new Error("Unexpected products collation.");
    for (const entry of collections) {
      const collection = db.collection(entry.name);
      if (await collection.countDocuments({}) !== 0) throw new Error("Unexpected data in test database.");
      const indexes = await collection.listIndexes().toArray();
      for (const index of indexes) {
        const isId = index.name === "_id_" && Object.keys(index.key).length === 1 && index.key._id === 1;
        const isSku = entry.name === "products" && index.name === indexName && Object.keys(index.key).length === 1 && index.key["variants.sku"] === 1 && index.unique === true && !index.sparse && !index.partialFilterExpression && (!index.collation || index.collation.locale === "simple");
        if (!isId && !isSku) throw new Error("Unexpected index in test database.");
      }
    }
    const products = db.collection("products");
    const existing = (await products.listIndexes().toArray()).find((index) => index.name === indexName);
    if (!existing) await products.createIndex({ "variants.sku": 1 }, { name: indexName, unique: true, collation: { locale: "simple" } });
    const actual = (await products.listIndexes().toArray()).find((index) => index.name === indexName);
    if (!actual || Object.keys(actual.key).length !== 1 || actual.key["variants.sku"] !== 1 || actual.unique !== true || actual.sparse || actual.partialFilterExpression || (actual.collation && actual.collation.locale !== "simple")) throw new Error("Resulting index definition is not approved.");
    console.log(JSON.stringify({ database, preflight: "empty", index: actual }));
  } finally { await client.close(); }
}

main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : "Index preparation failed."); process.exitCode = 1; });
