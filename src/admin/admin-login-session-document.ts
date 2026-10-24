import { ObjectId } from "mongodb";
import { z } from "zod";

export const adminLoginSessionDocumentSchema = z.object({
  _id: z.instanceof(ObjectId).optional(),
  sessionId: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  userId: z.string().min(1),
  securityVersion: z.number().int().nonnegative(),
  createdAt: z.date(),
  lastActivityAt: z.date(),
  expiresAt: z.date(),
}).strict();

export type AdminLoginSessionDocument = z.infer<typeof adminLoginSessionDocumentSchema>;
