import "server-only";

import { createHmac, randomBytes } from "node:crypto";
import { MongoServerError, type Db } from "mongodb";

import type { AdminLoginAttemptDocument, AdminLoginRateLimitDocument } from "@/admin/admin-login-rate-limit-document";
import { databaseCollections } from "@/server/db/collections";
import { getDatabase } from "@/server/db/mongodb";
import { AdminTransactionOutcomeUnknownError, runAdminTransaction } from "@/server/admin/admin-transaction";

export const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const ADMIN_LOGIN_EMAIL_LIMIT = 5;
export const ADMIN_LOGIN_IP_LIMIT = 20;
const RETENTION_MS = 24 * 60 * 60 * 1000;

export type AdminLoginAttemptResult = { allowed: boolean; outcome: "decided" | "unavailable" };

/** Derive purpose-separated identifier digests from the dedicated Login limiter secret. */
export function hmacAdminLoginIdentifier(secret: string, dimension: "email" | "ip", value: string): string {
  if (Buffer.byteLength(secret, "utf8") < 32) throw new Error("Admin login limiter is not configured.");
  const key = createHmac("sha256", secret).update("athar-admin-login-limiter-key-v1").digest();
  return createHmac("sha256", key).update(`${dimension}:${value}`, "utf8").digest("hex");
}

export class MongoAdminLoginRateLimitStore {
  private readonly secret: string | undefined;

  constructor(
    private readonly database: () => Promise<Db> = getDatabase,
    secret?: string,
    private readonly environment: NodeJS.ProcessEnv = process.env,
  ) {
    this.secret = secret ?? environment.ADMIN_LOGIN_RATE_LIMIT_HMAC_SECRET;
  }

  async recordAttempt(input: { email: string; clientIp: string; now?: Date; attemptId?: string }): Promise<AdminLoginAttemptResult> {
    if (!this.secret || Buffer.byteLength(this.secret, "utf8") < 32 ||
        this.secret === this.environment.AUTH_SECRET || this.secret === this.environment.NEXTAUTH_SECRET ||
        this.secret === this.environment.ADMIN_ACTIVATION_RATE_LIMIT_HMAC_SECRET) {
      return { allowed: false, outcome: "unavailable" };
    }
    const now = input.now ?? new Date();
    const attemptId = input.attemptId ?? randomBytes(32).toString("base64url");
    const emailHmac = hmacAdminLoginIdentifier(this.secret, "email", input.email);
    const ipHmac = hmacAdminLoginIdentifier(this.secret, "ip", input.clientIp);
    const windowStart = new Date(Math.floor(now.getTime() / ADMIN_LOGIN_WINDOW_MS) * ADMIN_LOGIN_WINDOW_MS);
    try {
      const database = await this.database();
      const counters = database.collection<AdminLoginRateLimitDocument>(databaseCollections.adminLoginRateLimits);
      const attempts = database.collection<AdminLoginAttemptDocument>(databaseCollections.adminLoginAttempts);
      // Explicit index setup is required. Missing indexes must never silently weaken the limits.
      const [counterIndexes, attemptIndexes] = await Promise.all([counters.listIndexes().toArray(), attempts.listIndexes().toArray()]);
      if (!counterIndexes.some((index) => index.name === "admin_login_window_unique" && index.unique === true) ||
          !attemptIndexes.some((index) => index.name === "admin_login_attempt_unique" && index.unique === true)) {
        return { allowed: false, outcome: "unavailable" };
      }
      const receipt = await attempts.findOne({ attemptId });
      if (receipt) return receipt.emailHmac === emailHmac && receipt.ipHmac === ipHmac
        ? { allowed: receipt.allowed, outcome: "decided" }
        : { allowed: false, outcome: "unavailable" };

      for (let retry = 0; retry < 8; retry += 1) {
        try {
          return await runAdminTransaction(database, async (session) => {
            const previous = await attempts.findOne({ attemptId }, { session });
            if (previous) {
              if (previous.emailHmac !== emailHmac || previous.ipHmac !== ipHmac) throw new Error("Attempt identity mismatch.");
              return { allowed: previous.allowed, outcome: "decided" as const };
            }
            const increment = async (dimension: "email" | "ip", identifierHmac: string) => {
              const record = await counters.findOneAndUpdate(
                { dimension, identifierHmac, windowStart },
                { $inc: { count: 1 }, $setOnInsert: { dimension, identifierHmac, windowStart,
                  expiresAt: new Date(windowStart.getTime() + ADMIN_LOGIN_WINDOW_MS + RETENTION_MS) } },
                { upsert: true, returnDocument: "after", session },
              );
              if (!record) throw new Error("Login limiter counter unavailable.");
              return record.count;
            };
            const emailCount = await increment("email", emailHmac);
            const ipCount = await increment("ip", ipHmac);
            const allowed = emailCount <= ADMIN_LOGIN_EMAIL_LIMIT && ipCount <= ADMIN_LOGIN_IP_LIMIT;
            await attempts.insertOne({ attemptId, emailHmac, ipHmac, allowed, createdAt: now,
              expiresAt: new Date(now.getTime() + RETENTION_MS) }, { session });
            return { allowed, outcome: "decided" as const };
          });
        } catch (error) {
          if (error instanceof AdminTransactionOutcomeUnknownError || error instanceof MongoServerError && error.code === 11000) {
            const committed = await attempts.findOne({ attemptId }).catch(() => null);
            if (committed) return committed.emailHmac === emailHmac && committed.ipHmac === ipHmac
              ? { allowed: committed.allowed, outcome: "decided" }
              : { allowed: false, outcome: "unavailable" };
            if (retry < 7 && error instanceof MongoServerError && error.code === 11000) {
              await new Promise((resolve) => setTimeout(resolve, 10 * (retry + 1)));
              continue;
            }
          }
          if (retry < 7 && error instanceof MongoServerError && error.hasErrorLabel("TransientTransactionError")) {
            await new Promise((resolve) => setTimeout(resolve, 10 * (retry + 1)));
            continue;
          }
          return { allowed: false, outcome: "unavailable" };
        }
      }
    } catch { return { allowed: false, outcome: "unavailable" }; }
    return { allowed: false, outcome: "unavailable" };
  }
}
