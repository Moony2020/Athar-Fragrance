import { ObjectId } from "mongodb";
import { z } from "zod";

export const adminLoginRateLimitDocumentSchema = z.object({
  _id: z.instanceof(ObjectId).optional(),
  dimension: z.enum(["email", "ip"]),
  identifierHmac: z.string().regex(/^[a-f0-9]{64}$/),
  windowStart: z.date(),
  count: z.number().int().positive(),
  expiresAt: z.date(),
}).strict();
export type AdminLoginRateLimitDocument = z.infer<typeof adminLoginRateLimitDocumentSchema>;

export const adminLoginAttemptDocumentSchema = z.object({
  _id: z.instanceof(ObjectId).optional(),
  attemptId: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  emailHmac: z.string().regex(/^[a-f0-9]{64}$/),
  ipHmac: z.string().regex(/^[a-f0-9]{64}$/),
  allowed: z.boolean(),
  createdAt: z.date(),
  expiresAt: z.date(),
}).strict();
export type AdminLoginAttemptDocument = z.infer<typeof adminLoginAttemptDocumentSchema>;
