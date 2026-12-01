import { expect, test } from "@playwright/test";
import { adminProductCreateSchema, adminProductEditSchema, prepareAdminDraft } from "../src/server/catalog/schemas";

const variant = { sku: "TEST-50", sizeMl: 50, priceMinor: 100, isActive: true };
const product = { slug: "test", name: "Test", brandId: "64b64c5f8b0e2d9f4d3b2a10", description: "Test", audience: "unisex", fragranceFamily: "floral", notes: { top: [], heart: [], base: [] }, variants: [variant] };

test("draft preparation assigns zero inventory and draft status on the server", () => {
  const draft = prepareAdminDraft(product);
  expect(draft.status).toBe("draft");
  expect(draft.variants[0].inventoryQuantity).toBe(0);
  expect(draft.media).toEqual([]);
  expect(() => prepareAdminDraft({ ...product, variants: [{ ...variant, inventoryQuantity: 8 }] })).toThrow();
});

test("admin create rejects stock, status, media, duplicate SKUs and invalid prices", () => {
  expect(adminProductCreateSchema.safeParse(product).success).toBe(true);
  expect(adminProductCreateSchema.safeParse({ ...product, status: "active" }).success).toBe(false);
  expect(adminProductCreateSchema.safeParse({ ...product, media: [] }).success).toBe(false);
  expect(adminProductCreateSchema.safeParse({ ...product, variants: [{ ...variant, inventoryQuantity: 2 }] }).success).toBe(false);
  expect(adminProductCreateSchema.safeParse({ ...product, variants: [variant, variant] }).success).toBe(false);
  expect(adminProductCreateSchema.safeParse({ ...product, variants: [{ ...variant, compareAtPriceMinor: 100 }] }).success).toBe(false);
});

test("admin edits do not default omitted fields or accept SKU, currency or inventory", () => {
  expect(adminProductEditSchema.parse({ name: "New" })).toEqual({ name: "New" });
  const edit = { id: "64b64c5f8b0e2d9f4d3b2a10", sizeMl: 50, priceMinor: 100, isActive: true };
  expect(adminProductEditSchema.safeParse({ currency: "SEK" }).success).toBe(false);
  expect(adminProductEditSchema.safeParse({ variants: [{ ...edit, sku: "TEST" }] }).success).toBe(false);
  expect(adminProductEditSchema.safeParse({ variants: [{ ...edit, inventoryQuantity: 0 }] }).success).toBe(false);
  expect(adminProductEditSchema.safeParse({ variants: [edit, edit] }).success).toBe(false);
});
