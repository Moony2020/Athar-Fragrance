import { expect, test } from "@playwright/test";
import { privilegedAuditEventSchema } from "../src/admin/privileged-audit-document";

test("product audit events reject unexpected metadata and non-user actors", () => {
  const event = { eventId: "a".repeat(64), createdAt: new Date(), actor: { actorType: "user", actorId: "usr_" + "a".repeat(32) }, action: "admin.product.updated", target: { type: "product", id: "64b64c5f8b0e2d9f4d3b2a10" }, outcome: "succeeded", metadata: {} };
  expect(privilegedAuditEventSchema.safeParse(event).success).toBe(true);
  expect(privilegedAuditEventSchema.safeParse({ ...event, metadata: { price: 1 } }).success).toBe(false);
  expect(privilegedAuditEventSchema.safeParse({ ...event, actor: { actorType: "system", actorId: "admin-bootstrap" } }).success).toBe(false);
});
