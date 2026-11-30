import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { normalizeEmail, emailSchema } from "@/identity/contracts";
import { z } from "zod";
import { MongoUserRepository } from "@/server/identity/user-repository";
import { MongoCredentialRepository } from "@/server/identity/credential-repository";
import { MongoPasswordResetRepository } from "@/server/identity/password-reset-repository";
import { BrevoAdminPasswordResetMailer } from "@/server/auth/brevo-mailer";
import { resetAdminPassword } from "@/server/auth/password-reset";
import { getDatabase } from "@/server/db/mongodb";
import { isApprovedAdminDevelopmentAuthentication, isApprovedAdminDevelopmentConnectionUri } from "@/server/env";

export const GENERIC_ADMIN_RESET_MESSAGE = "If an eligible Admin account exists, password reset instructions will be sent.";
export type AdminPasswordResetRequestResult = "accepted" | "not_eligible" | "unavailable";
const ADMIN_DATABASE = "athar_development";
const TOKEN_TTL_MS = 30 * 60 * 1000;
const tokenHash = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");

function hasApprovedLocalEnvironment(): boolean {
  return process.env.NODE_ENV === "development" &&
    process.env.MONGODB_DB_NAME === ADMIN_DATABASE &&
    isApprovedAdminDevelopmentConnectionUri(process.env.MONGODB_URI);
}

async function hasApprovedLocalDatabaseIdentity(): Promise<boolean> {
  if (!hasApprovedLocalEnvironment()) return false;
  try {
    const database = await getDatabase();
    if (database.databaseName !== ADMIN_DATABASE) return false;
    const status = await database.client.db("admin").command({ connectionStatus: 1 });
    return isApprovedAdminDevelopmentAuthentication(status.authInfo);
  } catch {
    return false;
  }
}

function buildResetUrl(siteUrl: string, token: string): string {
  const root = new URL(siteUrl || "");
  if (root.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(root.hostname) || root.username || root.password) {
    throw new Error("Admin password recovery is local-development only.");
  }
  const url = new URL("/admin/reset-password", root.origin);
  url.searchParams.set("token", token);
  return url.toString();
}

export async function requestAdminPasswordReset(input: unknown, localOrigin: string): Promise<AdminPasswordResetRequestResult> {
  const parsed = z.object({ email: emailSchema }).strict().safeParse(input);
  if (!parsed.success) return "not_eligible";
  if (!(await hasApprovedLocalDatabaseIdentity())) {
    console.info("ADMIN_PASSWORD_RESET_BLOCKED_BY_LOCAL_DATABASE_GUARD");
    return "unavailable";
  }

  const email = normalizeEmail(parsed.data.email);
  const users = new MongoUserRepository();
  const user = await users.findByNormalizedEmail(email);
  if (!user || user.role !== "admin") {
    console.info("ADMIN_PASSWORD_RESET_NOT_ELIGIBLE");
    return "not_eligible";
  }

  const credentials = new MongoCredentialRepository();
  const credential = await credentials.findByUserId(user.userId);
  if (!credential || credential.disabledAt) {
    console.info("ADMIN_PASSWORD_RESET_NOT_ELIGIBLE");
    return "not_eligible";
  }

  const token = randomBytes(32).toString("base64url");
  const digest = tokenHash(token);
  const resets = new MongoPasswordResetRepository();
  await resets.replaceForUser({ userId: user.userId, tokenHash: digest, expiresAt: new Date(Date.now() + TOKEN_TTL_MS) });
  try {
    const resetUrl = buildResetUrl(localOrigin, token);
    const mailer = new BrevoAdminPasswordResetMailer();
    await mailer.sendPasswordReset({ to: user.normalizedEmail, resetUrl, expiresMinutes: 30 });
    console.info("ADMIN_PASSWORD_RESET_EMAIL_ACCEPTED_BY_BREVO");
  } catch {
    await resets.removeByHash(digest).catch(() => undefined);
    console.error("ADMIN_PASSWORD_RESET_EMAIL_DELIVERY_FAILED");
    // Keep the response generic and never expose the account, token, or URL.
    return "unavailable";
  }
  return "accepted";
}

export async function resetAdminPasswordLocally(input: unknown): Promise<boolean> {
  if (!(await hasApprovedLocalDatabaseIdentity())) return false;
  return resetAdminPassword(input);
}
