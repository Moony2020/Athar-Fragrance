"use server";

import { auth } from "@/auth";
import { MongoAdminSessionStore } from "@/server/admin/admin-session-store";

/** Called only by explicit Admin UI actions, never by page reads or polling. */
export async function recordAdminActivity(): Promise<boolean> {
  const session = await auth();
  if (session?.user?.portal !== "admin" || !session.user.id || !session.adminSessionId ||
      typeof session.securityVersion !== "number") return false;
  return new MongoAdminSessionStore().touch({
    sessionId: session.adminSessionId, userId: session.user.id, securityVersion: session.securityVersion,
  });
}
