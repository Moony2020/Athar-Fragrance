import "server-only";

import { ObjectId, type ClientSession, type Collection as MongoCollection, type Db, type Filter } from "mongodb";
import { isDeepStrictEqual } from "node:util";

import { databaseCollections } from "@/server/db/collections";
import { getDatabase } from "@/server/db/mongodb";
import type { Brand, Collection, Product } from "@/server/catalog/domain";
import { isPublicCatalogStatus } from "@/server/catalog/visibility";
import {
  toBrand,
  toBrandDocument,
  toCollection,
  toCollectionDocument,
  toProduct,
  toProductDocument,
  type BrandDocument,
  type CollectionDocument,
  type ProductDocument,
  type SeedMetadata,
} from "@/server/catalog/documents";
import {
  brandCreateInputSchema,
  collectionCreateInputSchema,
  objectIdSchema,
  productCreateInputSchema,
  productVariantInputSchema,
  publicProductListQuerySchema,
  slugSchema,
  type BrandCreateInput,
  type CollectionCreateInput,
  type ProductCreateInput,
  type PublicProductListQuery,
} from "@/server/catalog/schemas";

export type SeedWriteResult<T> = {
  action: "created" | "updated" | "unchanged";
  value: T;
};

function assertSeedOwnership(existing: { seed?: SeedMetadata }, seed: SeedMetadata, slug: string): void {
  if (existing.seed?.key !== seed.key) {
    throw new Error(`Seed conflict for slug "${slug}". The existing record is not owned by seed key "${seed.key}".`);
  }
}

/** A real transactional write shared by activation and relationship status writers. */
async function lockRelationship(db: Db, collection: string, id: ObjectId, session: ClientSession, activeOnly: boolean): Promise<boolean> {
  const records = db.collection(collection);
  const token = new ObjectId();
  const filter = { _id: id, __atharRelationLock: { $exists: false }, ...(activeOnly ? { status: "active" } : {}) };
  const result = await records.updateOne(filter, { $set: { __atharRelationLock: token } }, { session });
  if (result.matchedCount !== 1) return false;
  await records.updateOne({ _id: id, __atharRelationLock: token }, { $unset: { __atharRelationLock: "" } }, { session });
  return true;
}

export async function lockActiveProductRelations(db: Db, session: ClientSession, brandId: ObjectId, collectionIds: ObjectId[]): Promise<boolean> {
  if (!await lockRelationship(db, databaseCollections.brands, brandId, session, true)) return false;
  for (const id of [...collectionIds].sort((a, b) => a.toHexString().localeCompare(b.toHexString()))) {
    if (!await lockRelationship(db, databaseCollections.collections, id, session, true)) return false;
  }
  return true;
}

export class ProductRepository {
  constructor(private readonly products: MongoCollection<ProductDocument>) {}

  async listAdmin(after?: ObjectId): Promise<ProductDocument[]> {
    return this.products.find(after ? { _id: { $lt: after } } : {}).sort({ _id: -1 }).limit(101).toArray();
  }

  async getAdmin(id: ObjectId): Promise<ProductDocument | null> {
    return this.products.findOne({ _id: id });
  }

  async createAdmin(document: ProductDocument, session: ClientSession): Promise<void> {
    if (!Array.isArray(document.variants) || document.variants.length < 1 || document.variants.length > 48) throw new Error("Invalid product variants.");
    const variants = document.variants.map(({ id, ...variant }) => ({ ...productVariantInputSchema.parse(variant), id: objectIdSchema.parse(id) }));
    if (new Set(variants.map((variant) => variant.sku)).size !== variants.length || new Set(variants.map((variant) => variant.id.toLowerCase())).size !== variants.length) throw new Error("Product variant identifiers and SKUs must be unique.");
    if (document.status === "active" && !await lockActiveProductRelations(this.products.db, session, document.brandId, document.collectionIds)) throw new Error("Active product requires active relationships.");
    await this.products.insertOne({ ...document, variants }, { session });
  }

  async findAdmin(id: ObjectId, session: ClientSession): Promise<ProductDocument | null> {
    return this.products.findOne({ _id: id }, { session });
  }

  async replaceAdmin(document: ProductDocument, session: ClientSession): Promise<void> {
    if (document.status === "active" && !await lockActiveProductRelations(this.products.db, session, document.brandId, document.collectionIds)) throw new Error("Active product requires active relationships.");
    const fields: Record<string, unknown> = {
      slug: document.slug, name: document.name, brandId: document.brandId,
      description: document.description, audience: document.audience,
      fragranceFamily: document.fragranceFamily, notes: document.notes,
      featured: document.featured, bestseller: document.bestseller,
      collectionIds: document.collectionIds, status: document.status, updatedAt: document.updatedAt,
    };
    for (const key of ["shortDescription", "fragranceType", "launchAt"] as const) {
      if (document[key] !== undefined) fields[key] = document[key];
    }
    document.variants.forEach((variant, index) => {
      fields[`variants.${index}.sizeMl`] = variant.sizeMl;
      fields[`variants.${index}.priceMinor`] = variant.priceMinor;
      fields[`variants.${index}.isActive`] = variant.isActive;
      if (variant.compareAtPriceMinor !== undefined) fields[`variants.${index}.compareAtPriceMinor`] = variant.compareAtPriceMinor;
    });
    const result = await this.products.updateOne({ _id: document._id, seed: { $exists: false } }, { $set: fields }, { session });
    if (result.matchedCount !== 1) throw new Error("Product is unavailable.");
  }

  async create(rawInput: ProductCreateInput): Promise<Product> {
    const input = productCreateInputSchema.parse(rawInput);
    const document = toProductDocument(input);
    const session = this.products.db.client.startSession();
    try {
      return await session.withTransaction(async () => {
        if (document.status === "active" && !await lockActiveProductRelations(this.products.db, session, document.brandId, document.collectionIds)) throw new Error("Active product requires active relationships.");
        await this.products.insertOne(document, { session });
        return toProduct(document);
      });
    } finally { await session.endSession(); }
  }

  async findPublicBySlug(rawSlug: string): Promise<Product | null> {
    const slug = slugSchema.parse(rawSlug);
    const document = await this.products.findOne({ slug, status: "active" });
    return document && isPublicCatalogStatus(document.status) ? toProduct(document) : null;
  }

  async listPublic(rawQuery: PublicProductListQuery = { limit: 24 }): Promise<Product[]> {
    const { limit, audience, brandId, collectionId } = publicProductListQuerySchema.parse(rawQuery);
    const filter: Filter<ProductDocument> = { status: "active" };
    if (audience) filter.audience = audience;
    if (brandId) filter.brandId = new ObjectId(brandId);
    if (collectionId) filter.collectionIds = new ObjectId(collectionId);
    const documents = await this.products.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit).toArray();
    return documents.filter((document) => isPublicCatalogStatus(document.status)).map(toProduct);
  }

  async upsertSeed(rawInput: ProductCreateInput, seed: SeedMetadata): Promise<SeedWriteResult<Product>> {
    const input = productCreateInputSchema.parse(rawInput);
    const session = this.products.db.client.startSession();
    try {
      return await session.withTransaction(async () => {
    const document = toProductDocument(input);
    document.seed = seed;
    if (document.status === "active" && !await lockActiveProductRelations(this.products.db, session, document.brandId, document.collectionIds)) throw new Error("Active product requires active relationships.");
    const existing = await this.products.findOne({ slug: input.slug }, { session });

    if (!existing) {
      await this.products.insertOne(document, { session });
      return { action: "created", value: toProduct(document) };
    }

    assertSeedOwnership(existing, seed, input.slug);
    const variants = document.variants.map((variant) => {
      const previous = existing.variants.find((existingVariant) => existingVariant.sku === variant.sku);
      return { ...variant, id: previous?.id ?? variant.id, inventoryQuantity: previous?.inventoryQuantity ?? variant.inventoryQuantity };
    });
    const ownedFields = { ...document, _id: existing._id, createdAt: existing.createdAt, updatedAt: existing.updatedAt, variants };

    if (isDeepStrictEqual(existing, ownedFields)) {
      return { action: "unchanged", value: toProduct(existing) };
    }

    await this.products.updateOne({ _id: existing._id }, { $set: { ...ownedFields, updatedAt: new Date() } }, { session });
    return { action: "updated", value: toProduct({ ...ownedFields, updatedAt: new Date() }) };
      });
    } finally { await session.endSession(); }
  }
}

export class BrandRepository {
  constructor(private readonly brands: MongoCollection<BrandDocument>) {}

  async create(rawInput: BrandCreateInput): Promise<Brand> {
    const input = brandCreateInputSchema.parse(rawInput);
    const document = toBrandDocument(input);
    await this.brands.insertOne(document);
    return toBrand(document);
  }

  async findPublicBySlug(rawSlug: string): Promise<Brand | null> {
    const slug = slugSchema.parse(rawSlug);
    const document = await this.brands.findOne({ slug, status: "active" });
    return document && isPublicCatalogStatus(document.status) ? toBrand(document) : null;
  }

  async findPublicById(rawId: string): Promise<Brand | null> {
    const id = objectIdSchema.parse(rawId);
    const document = await this.brands.findOne({ _id: new ObjectId(id), status: "active" });
    return document && isPublicCatalogStatus(document.status) ? toBrand(document) : null;
  }

  async listPublic(): Promise<Brand[]> {
    const documents = await this.brands.find({ status: "active" }).sort({ name: 1, _id: 1 }).toArray();
    return documents.filter((document) => isPublicCatalogStatus(document.status)).map(toBrand);
  }

  async upsertSeed(rawInput: BrandCreateInput, seed: SeedMetadata): Promise<SeedWriteResult<Brand>> {
    const input = brandCreateInputSchema.parse(rawInput);
    const session = this.brands.db.client.startSession();
    try { return await session.withTransaction(async () => {
    const existing = await this.brands.findOne({ slug: input.slug }, { session });
    const document = { ...toBrandDocument(input), seed };

    if (!existing) {
      await this.brands.insertOne(document, { session });
      return { action: "created", value: toBrand(document) };
    }

    assertSeedOwnership(existing, seed, input.slug);
    if (!await lockRelationship(this.brands.db, databaseCollections.brands, existing._id, session, false)) throw new Error("Brand is unavailable for update.");
    if (input.status !== "active" && await this.brands.db.collection<ProductDocument>(databaseCollections.products).findOne({ brandId: existing._id, status: "active" }, { session })) throw new Error("Cannot deactivate a brand used by active products.");
    const ownedFields = { ...document, _id: existing._id, createdAt: existing.createdAt, updatedAt: existing.updatedAt };
    if (isDeepStrictEqual(existing, ownedFields)) {
      return { action: "unchanged", value: toBrand(existing) };
    }

    await this.brands.updateOne({ _id: existing._id }, { $set: { ...ownedFields, updatedAt: new Date() } }, { session });
    return { action: "updated", value: toBrand({ ...ownedFields, updatedAt: new Date() }) };
    }); } finally { await session.endSession(); }
  }
}

export class CollectionRepository {
  constructor(private readonly collections: MongoCollection<CollectionDocument>) {}

  async create(rawInput: CollectionCreateInput): Promise<Collection> {
    const input = collectionCreateInputSchema.parse(rawInput);
    const document = toCollectionDocument(input);
    await this.collections.insertOne(document);
    return toCollection(document);
  }

  async findPublicBySlug(rawSlug: string): Promise<Collection | null> {
    const slug = slugSchema.parse(rawSlug);
    const document = await this.collections.findOne({ slug, status: "active" });
    return document && isPublicCatalogStatus(document.status) ? toCollection(document) : null;
  }

  async listPublic(): Promise<Collection[]> {
    const documents = await this.collections.find({ status: "active" }).sort({ sortOrder: 1, _id: 1 }).toArray();
    return documents.filter((document) => isPublicCatalogStatus(document.status)).map(toCollection);
  }

  async upsertSeed(rawInput: CollectionCreateInput, seed: SeedMetadata): Promise<SeedWriteResult<Collection>> {
    const input = collectionCreateInputSchema.parse(rawInput);
    const session = this.collections.db.client.startSession();
    try { return await session.withTransaction(async () => {
    const existing = await this.collections.findOne({ slug: input.slug }, { session });
    const document = { ...toCollectionDocument(input), seed };

    if (!existing) {
      await this.collections.insertOne(document, { session });
      return { action: "created", value: toCollection(document) };
    }

    assertSeedOwnership(existing, seed, input.slug);
    if (!await lockRelationship(this.collections.db, databaseCollections.collections, existing._id, session, false)) throw new Error("Collection is unavailable for update.");
    if (input.status !== "active" && await this.collections.db.collection<ProductDocument>(databaseCollections.products).findOne({ collectionIds: existing._id, status: "active" }, { session })) throw new Error("Cannot deactivate a collection used by active products.");
    const ownedFields = { ...document, _id: existing._id, createdAt: existing.createdAt, updatedAt: existing.updatedAt };
    if (isDeepStrictEqual(existing, ownedFields)) {
      return { action: "unchanged", value: toCollection(existing) };
    }

    await this.collections.updateOne({ _id: existing._id }, { $set: { ...ownedFields, updatedAt: new Date() } }, { session });
    return { action: "updated", value: toCollection({ ...ownedFields, updatedAt: new Date() }) };
    }); } finally { await session.endSession(); }
  }
}

export async function getProductRepository(): Promise<ProductRepository> {
  const database = await getDatabase();
  return new ProductRepository(database.collection<ProductDocument>(databaseCollections.products));
}

export async function getBrandRepository(): Promise<BrandRepository> {
  const database = await getDatabase();
  return new BrandRepository(database.collection<BrandDocument>(databaseCollections.brands));
}

export async function getCollectionRepository(): Promise<CollectionRepository> {
  const database = await getDatabase();
  return new CollectionRepository(database.collection<CollectionDocument>(databaseCollections.collections));
}
