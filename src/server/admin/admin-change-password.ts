import "server-only";

import { hashPassword, verifyPassword } from "@/server/auth/passwords";
import { getDatabase } from "@/server/db/mongodb";
import { isApprovedAdminDevelopmentAuthentication, isApprovedAdminDevelopmentConnectionUri } from "@/server/env";
import { changeAdminPasswordInDatabase, parseAdminPasswordChangeInput } from "@/server/admin/admin-change-password-operation";

async function hasApprovedLocalDatabaseIdentity(): Promise<boolean> {
  if (process.env.NODE_ENV !== "development" || process.env.MONGODB_DB_NAME !== "athar_development" ||
      !isApprovedAdminDevelopmentConnectionUri(process.env.MONGODB_URI)) return false;
  try {
    const database = await getDatabase();
    if (database.databaseName !== "athar_development") return false;
    const status = await database.client.db("admin").command({ connectionStatus: 1 });
    return isApprovedAdminDevelopmentAuthentication(status.authInfo);
  } catch {
    return false;
  }
}

export async function changeAdminPasswordLocally(userId: string, input: unknown): Promise<"changed" | "invalid" | "unavailable"> {
  const parsed = parseAdminPasswordChangeInput(input);
  if (!parsed.success) return "invalid";
  if (!(await hasApprovedLocalDatabaseIdentity())) return "unavailable";

  const database = await getDatabase();
  return changeAdminPasswordInDatabase(database, userId, parsed.data, {
    verifyPassword,
    hashPassword,
    now: () => new Date(),
  });
}
