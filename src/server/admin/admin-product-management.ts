import "server-only";

import { randomBytes } from "node:crypto";
import { MongoServerError, ObjectId, type Db, type Document, type MongoClient } from "mongodb";
import { resolveCurrentAdminAuthorization } from "@/server/admin/current-authorization";
import { MongoPrivilegedAuditStore } from "@/server/admin/privileged-audit-store";
import { lockActiveProductRelations, ProductRepository } from "@/server/catalog/repositories";
import { toProduct, toProductDocument, type ProductDocument } from "@/server/catalog/documents";
import { adminProductCreateSchema, adminProductEditSchema, objectIdSchema, prepareAdminDraft, productCreateInputSchema, productVariantInputSchema } from "@/server/catalog/schemas";
import { databaseCollections } from "@/server/db/collections";
import { getDatabase, getMongoClient } from "@/server/db/mongodb";

export class ProductManagementError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

async function authorize() {
  const auth = await resolveCurrentAdminAuthorization();
  if (auth.kind !== "authorized") throw new ProductManagementError(auth.kind === "unauthenticated" ? 401 : 403, "Unauthorized");
  return auth.userId;
}

/** Index metadata alone is necessary, never sufficient, to allow creation. */
export function isApprovedSkuIndex(index: Document | undefined, info: Document | undefined): boolean {
  if (!info || info.type !== "collection" || (info.options?.collation && info.options.collation.locale !== "simple")) return false;
  return Boolean(index && index.name === "variants_sku_unique" && index.key && Object.keys(index.key).length === 1 && index.key["variants.sku"] === 1 && index.unique === true && !index.sparse && !index.partialFilterExpression && !index.hidden && (!index.collation || index.collation.locale === "simple"));
}

export function isApprovedSkuRuntimeAccess(auth: Document | undefined, expectedUser: string): boolean {
  if (!Array.isArray(auth?.authenticatedUsers) || auth.authenticatedUsers.length !== 1 || auth.authenticatedUsers[0].user !== expectedUser || auth.authenticatedUsers[0].db !== "athar_stage104_test" || !Array.isArray(auth.authenticatedUserPrivileges) || auth.authenticatedUserPrivileges.length === 0) return false;
  const allowedActions = new Set(["find", "insert", "update", "listIndexes", "listCollections"]);
  const allowedCollections = new Set(["products", "brands", "collections", "privileged_audit_events", "users", "user_credentials", "admin_login_sessions", "admin_login_rate_limits", "admin_login_attempts"]);
  return !auth.authenticatedUserPrivileges.some((privilege: { actions?: unknown; resource?: { cluster?: boolean; db?: string; collection?: string } }) => {
    if (!Array.isArray(privilege.actions) || !privilege.resource) return true;
    if (privilege.resource.cluster === true) return privilege.actions.some((action: unknown) => action !== "getCmdLineOpts");
    if (privilege.resource.db === "athar_stage104_test" && privilege.resource.collection === "") return privilege.actions.some((action: unknown) => action !== "listCollections");
    if (privilege.resource.db !== "athar_stage104_test" || !allowedCollections.has(privilege.resource.collection ?? "")) return true;
    return privilege.actions.some((action: unknown) => typeof action !== "string" || !allowedActions.has(action));
  });
}

/** Fail closed unless this request uses the specifically authorized local test target. */
async function skuEnforcementVerified(): Promise<{ client: MongoClient; db: Db } | null> {
  if (process.env.ATHAR_STAGE104_DRAFT_CREATION !== "1" || !["test", "development"].includes(process.env.NODE_ENV ?? "") || process.env.MONGODB_DB_NAME !== "athar_stage104_test") return null;
  try {
    const uri = new URL(process.env.MONGODB_URI ?? "");
  const expectedHost = "127.0.0.1:37873";
    const expectedUser = "athar_stage104_runtime";
    const permittedOptions = new Set(["replicaSet", "directConnection", "authSource"]);
    if (uri.protocol !== "mongodb:" || uri.hostname !== "127.0.0.1" || uri.port !== "37873" || uri.pathname !== "/" || uri.hash || decodeURIComponent(uri.username) !== expectedUser || !uri.password || [...uri.searchParams.keys()].some((key) => !permittedOptions.has(key)) || uri.searchParams.getAll("replicaSet").length !== 1 || uri.searchParams.get("replicaSet") !== "rs0" || uri.searchParams.getAll("directConnection").length !== 1 || uri.searchParams.get("directConnection") !== "true" || uri.searchParams.getAll("authSource").length !== 1 || uri.searchParams.get("authSource") !== "athar_stage104_test") return null;
    const cached = globalThis.atharMongoClientCache;
    if (cached?.clientPromise && !cached.client) return null;
    if (cached?.client && (cached.client.options.hosts.length !== 1 || cached.client.options.hosts[0].toString() !== expectedHost || cached.client.options.credentials?.username !== expectedUser || cached.client.options.credentials?.source !== "athar_stage104_test")) return null;
    const [client, db] = await Promise.all([getMongoClient(), getDatabase()]);
    if (db.databaseName !== "athar_stage104_test" || db.client !== client || client.options.hosts.length !== 1 || client.options.hosts[0].toString() !== expectedHost || client.options.credentials?.username !== expectedUser || client.options.credentials?.source !== "athar_stage104_test") return null;
    const hello = await client.db("admin").command({ hello: 1 });
    if (hello.setName !== "rs0" || hello.isWritablePrimary !== true || !Array.isArray(hello.hosts) || hello.hosts.length !== 1 || hello.hosts[0] !== expectedHost) return null;
    const connection = await db.command({ connectionStatus: 1, showPrivileges: true });
    if (!isApprovedSkuRuntimeAccess(connection.authInfo, expectedUser)) return null;
    const options = await client.db("admin").command({ getCmdLineOpts: 1 });
    if (options.parsed?.security?.authorization !== "enabled") return null;
    const info = await db.listCollections({ name: databaseCollections.products }).toArray();
    if (info.length !== 1) return null;
    const indexes = await db.collection<ProductDocument>(databaseCollections.products).listIndexes().toArray();
    const index = indexes.find((value) => value.name === "variants_sku_unique");
    return isApprovedSkuIndex(index, info[0]) ? { client, db } : null;
  } catch {
    return null;
  }
}

export async function createAdminProduct(raw: unknown) {
  const actorId = await authorize();
  const input = adminProductCreateSchema.parse(raw);
  const verified = await skuEnforcementVerified();
  if (!verified) throw new ProductManagementError(503, "SKU uniqueness enforcement is not verified.");
  const { client, db } = verified;
  const session = client.startSession();
  try {
    return await session.withTransaction(async () => {
      const brandId = new ObjectId(input.brandId);
      const collectionIds = input.collectionIds.map((id) => new ObjectId(id));
      const brand = await db.collection(databaseCollections.brands).findOne({ _id: brandId, status: { $in: ["draft", "active"] } }, { session });
      const count = await db.collection(databaseCollections.collections).countDocuments({ _id: { $in: collectionIds }, status: { $in: ["draft", "active"] } }, { session });
      if (!brand || count !== collectionIds.length) throw new ProductManagementError(400, "Invalid brand or collections.");
      const skus = input.variants.map((variant) => variant.sku);
      if (await db.collection<ProductDocument>(databaseCollections.products).findOne({ "variants.sku": { $in: skus } }, { session })) throw new ProductManagementError(409, "SKU already exists.");
      const document = toProductDocument(prepareAdminDraft(input));
      await new ProductRepository(db.collection<ProductDocument>(databaseCollections.products)).createAdmin(document, session);
      await new MongoPrivilegedAuditStore(async () => db).append({ eventId: randomBytes(32).toString("hex"), createdAt: new Date(), actor: { actorType: "user", actorId }, action: "admin.product.created", target: { type: "product", id: document._id.toHexString() }, outcome: "succeeded", metadata: {} }, session);
      return toProduct(document);
    });
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) throw new ProductManagementError(409, "Product conflicts with an existing product.");
    throw error;
  } finally { await session.endSession(); }
}

export async function listAdminProducts(rawCursor?: string) {
  await authorize();
  const cursor = rawCursor ? new ObjectId(objectIdSchema.parse(rawCursor)) : undefined;
  const db = await getDatabase();
  const documents = await new ProductRepository(db.collection<ProductDocument>(databaseCollections.products)).listAdmin(cursor);
  const page = documents.slice(0, 100);
  return { products: page.map(toProduct), nextCursor: documents.length > 100 ? page[page.length - 1]._id.toHexString() : null };
}

export async function getAdminProduct(rawId: string) {
  await authorize();
  const id = new ObjectId(objectIdSchema.parse(rawId));
  const db = await getDatabase();
  const document = await new ProductRepository(db.collection<ProductDocument>(databaseCollections.products)).getAdmin(id);
  if (!document) throw new ProductManagementError(404, "Product is unavailable.");
  return toProduct(document);
}

export async function updateAdminProduct(rawId: string, raw: unknown) {
  return mutate(rawId, "updated", adminProductEditSchema.parse(raw));
}

export async function transitionAdminProduct(rawId: string, action: "activated" | "archived") {
  return mutate(rawId, action);
}

async function mutate(rawId: string, action: "updated" | "activated" | "archived", patch?: ReturnType<typeof adminProductEditSchema.parse>) {
  const actorId = await authorize();
  const id = new ObjectId(objectIdSchema.parse(rawId));
  const [client, db] = await Promise.all([getMongoClient(), getDatabase()]);
  const session = client.startSession();
  try {
    return await session.withTransaction(async () => {
      const repository = new ProductRepository(db.collection<ProductDocument>(databaseCollections.products));
      const existing = await repository.findAdmin(id, session);
      if (!existing || existing.seed) throw new ProductManagementError(404, "Product is unavailable.");
      if (existing.status === "archived") throw new ProductManagementError(409, "Archived products are immutable.");
      if (action === "activated" && existing.status !== "draft") throw new ProductManagementError(409, "Only drafts can be activated.");
      if (patch?.slug !== undefined && existing.status !== "draft" && patch.slug !== existing.slug) throw new ProductManagementError(409, "Published slugs are immutable.");
      const brandId = patch?.brandId ? new ObjectId(patch.brandId) : existing.brandId;
      const collectionIds = patch?.collectionIds?.map((value) => new ObjectId(value)) ?? existing.collectionIds;
      if (action !== "archived") {
        if ((action === "activated" || existing.status === "active") && !await lockActiveProductRelations(db, session, brandId, collectionIds)) throw new ProductManagementError(400, "Invalid brand or collections.");
        const status = action === "activated" || existing.status === "active" ? "active" : { $ne: "archived" };
        const brand = await db.collection(databaseCollections.brands).findOne({ _id: brandId, status }, { session });
        const collections = await db.collection(databaseCollections.collections).countDocuments({ _id: { $in: collectionIds }, status }, { session });
        if (!brand || collections !== collectionIds.length) throw new ProductManagementError(400, "Invalid brand or collections.");
      }
      let variants = existing.variants;
      if (patch?.variants) {
        if (patch.variants.length !== existing.variants.length) throw new ProductManagementError(400, "Existing variants must be preserved.");
        variants = existing.variants.map((variant) => {
          const edit = patch.variants?.find((item) => item.id === variant.id);
          if (!edit) throw new ProductManagementError(400, "Existing variants must be preserved.");
          const result = { ...variant, ...edit, sku: variant.sku, inventoryQuantity: variant.inventoryQuantity };
          productVariantInputSchema.parse({ sku: result.sku, sizeMl: result.sizeMl, priceMinor: result.priceMinor, compareAtPriceMinor: result.compareAtPriceMinor, inventoryQuantity: result.inventoryQuantity, isActive: result.isActive });
          return result;
        });
      }
      const { variants: _variants, brandId: _brandId, collectionIds: _collectionIds, ...fields } = patch ?? {};
      void _variants; void _brandId; void _collectionIds;
      const updated: ProductDocument = { ...existing, ...fields, brandId, collectionIds, variants, status: action === "activated" ? "active" : action === "archived" ? "archived" : existing.status, updatedAt: new Date() };
      if (action === "activated") {
        productCreateInputSchema.parse({ slug: updated.slug, name: updated.name, brandId: brandId.toHexString(), shortDescription: updated.shortDescription, fragranceType: updated.fragranceType, description: updated.description, audience: updated.audience, fragranceFamily: updated.fragranceFamily, notes: updated.notes, media: updated.media, variants: variants.map(({ id: _id, ...variant }) => { void _id; return variant; }), status: updated.status, featured: updated.featured, bestseller: updated.bestseller, launchAt: updated.launchAt, collectionIds: collectionIds.map((value) => value.toHexString()), currency: updated.currency });
      }
      await repository.replaceAdmin(updated, session);
      await new MongoPrivilegedAuditStore(async () => db).append({ eventId: randomBytes(32).toString("hex"), createdAt: new Date(), actor: { actorType: "user", actorId }, action: `admin.product.${action}`, target: { type: "product", id: id.toHexString() }, outcome: "succeeded", metadata: {} }, session);
      return toProduct(updated);
    });
  } finally { await session.endSession(); }
}
