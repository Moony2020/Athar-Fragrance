import { expect, test } from "@playwright/test";

test("product writes reject requests without an authenticated admin session", async ({ request }) => {
  const origin = "http://localhost:3000";
  const headers = { origin, "content-type": "application/json" };
  expect((await request.get(`${origin}/api/admin/products`)).status()).toBe(401);
  expect((await request.get(`${origin}/api/admin/products/64b64c5f8b0e2d9f4d3b2a10`)).status()).toBe(401);
  const create = await request.post(`${origin}/api/admin/products`, { headers, data: {} });
  expect(create.status()).toBe(401);
  const update = await request.patch(`${origin}/api/admin/products/64b64c5f8b0e2d9f4d3b2a10`, { headers, data: { name: "No access" } });
  expect(update.status()).toBe(401);
});
