import "server-only";

import { randomBytes } from "node:crypto";
import type { Db } from "mongodb";

import type { AdminLoginSessionDocument } from "@/admin/admin-login-session-document";
import { databaseCollections } from "@/server/db/collections";
import { getDatabase } from "@/server/db/mongodb";

export const ADMIN_IDLE_MS = 2 * 60 * 60 * 1000;
export const ADMIN_ABSOLUTE_MS = 12 * 60 * 60 * 1000;

export class MongoAdminSessionStore {
  constructor(private readonly database: () => Promise<Db> = getDatabase) {}

  async create(input: { userId: string; securityVersion: number; now?: Date }): Promise<string> {
    const now = input.now ?? new Date();
    const sessionId = randomBytes(32).toString("base64url");
    const document: AdminLoginSessionDocument = {
      sessionId, userId: input.userId, securityVersion: input.securityVersion,
      createdAt: now, lastActivityAt: now,
      expiresAt: new Date(now.getTime() + ADMIN_ABSOLUTE_MS),
    };
    await (await this.database()).collection<AdminLoginSessionDocument>(databaseCollections.adminLoginSessions).insertOne(document);
    return sessionId;
  }

  async isCurrent(input: { sessionId: string; userId: string; securityVersion: number; now?: Date }): Promise<boolean> {
    const now = input.now ?? new Date();
    const document = await (await this.database()).collection<AdminLoginSessionDocument>(databaseCollections.adminLoginSessions).findOne({
      sessionId: input.sessionId, userId: input.userId, securityVersion: input.securityVersion,
      expiresAt: { $gt: now }, lastActivityAt: { $gt: new Date(now.getTime() - ADMIN_IDLE_MS) },
    });
    return Boolean(document);
  }

  async touch(input: { sessionId: string; userId: string; securityVersion: number; now?: Date }): Promise<boolean> {
    const now = input.now ?? new Date();
    const result = await (await this.database()).collection<AdminLoginSessionDocument>(databaseCollections.adminLoginSessions).updateOne({
      sessionId: input.sessionId, userId: input.userId, securityVersion: input.securityVersion,
      expiresAt: { $gt: now }, lastActivityAt: { $gt: new Date(now.getTime() - ADMIN_IDLE_MS) },
    }, { $max: { lastActivityAt: now } });
    return result.matchedCount === 1;
  }
}
