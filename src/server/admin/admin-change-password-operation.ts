import "server-only";

import type { Db } from "mongodb";
import { z } from "zod";

import { passwordSchema } from "@/identity/contracts";
import type { UserCredentialDocument } from "@/identity/credential-documents";
import type { UserDocument } from "@/identity/documents";
import { databaseCollections } from "@/server/db/collections";

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
}).strict();

export type AdminPasswordChangeInput = z.infer<typeof changePasswordSchema>;
export type AdminPasswordChangeDependencies = {
  verifyPassword: (passwordHash: string, password: string) => Promise<boolean>;
  hashPassword: (password: string) => Promise<string>;
  now: () => Date;
};

export function parseAdminPasswordChangeInput(input: unknown) {
  return changePasswordSchema.safeParse(input);
}

/** Internal transaction operation. Callers must supply an already-authorized database. */
export async function changeAdminPasswordInDatabase(
  database: Db,
  userId: string,
  input: AdminPasswordChangeInput,
  dependencies: AdminPasswordChangeDependencies,
): Promise<"changed" | "invalid"> {
  const credentials = database.collection<UserCredentialDocument>(databaseCollections.userCredentials);
  const credential = await credentials.findOne({ userId, disabledAt: null });
  if (!credential || !(await dependencies.verifyPassword(credential.passwordHash, input.currentPassword))) return "invalid";

  const nextPasswordHash = await dependencies.hashPassword(input.newPassword);
  const now = dependencies.now();
  const session = database.client.startSession();
  try {
    let changed = false;
    await session.withTransaction(async () => {
      const users = database.collection<UserDocument>(databaseCollections.users);
      const user = await users.findOne({ userId, role: "admin" }, { session });
      if (!user) return;

      // Force a write conflict with a concurrent role change, as the reset flow does.
      const guardedAt = new Date(Math.max(now.getTime(), user.updatedAt.getTime() + 1));
      const guarded = await users.updateOne(
        { userId, role: "admin", updatedAt: user.updatedAt },
        { $set: { updatedAt: guardedAt } },
        { session },
      );
      if (guarded.modifiedCount !== 1) throw new Error("Admin identity changed during password update.");

      const replaced = await credentials.updateOne(
        { userId, disabledAt: null, passwordHash: credential.passwordHash, securityVersion: credential.securityVersion },
        { $set: { passwordHash: nextPasswordHash, updatedAt: now }, $inc: { securityVersion: 1 } },
        { session },
      );
      if (replaced.modifiedCount !== 1) throw new Error("Admin credential changed during password update.");

      await database.collection(databaseCollections.passwordResetTokens).deleteMany({ userId }, { session });
      changed = true;
    });
    return changed ? "changed" : "invalid";
  } finally {
    await session.endSession();
  }
}
