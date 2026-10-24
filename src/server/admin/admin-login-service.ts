import "server-only";

import { normalizeEmail } from "@/identity/contracts";
import { verifyPassword } from "@/server/auth/passwords";
import { MongoCredentialRepository } from "@/server/identity/credential-repository";
import { MongoUserRepository } from "@/server/identity/user-repository";
import { MongoAdminLoginRateLimitStore } from "@/server/admin/admin-login-rate-limit-store";
import { resolveAdminLoginClientIp } from "@/server/admin/admin-login-request-security";
import { MongoAdminSessionStore } from "@/server/admin/admin-session-store";

// A valid Argon2id comparison also runs for nonexistent identities. This is not an account credential.
const dummyHash = "$argon2id$v=19$m=65536,t=3,p=4$bW9ja0R1bW15U2FsdA$kzS6mdKkM1Kyd6p8CrLW6iaCZ3Uc/ZNRabgUQhTcQ8o";

export async function authorizeAdminLogin(
  email: string,
  password: string,
  request: Request,
  dependencies: {
    users: Pick<MongoUserRepository, "findByNormalizedEmail">;
    credentials: Pick<MongoCredentialRepository, "findByUserId">;
    limiter: Pick<MongoAdminLoginRateLimitStore, "recordAttempt">;
    sessions: Pick<MongoAdminSessionStore, "create">;
    resolveClientIp: typeof resolveAdminLoginClientIp;
  } = {
    users: new MongoUserRepository(), credentials: new MongoCredentialRepository(),
    limiter: new MongoAdminLoginRateLimitStore(), sessions: new MongoAdminSessionStore(),
    resolveClientIp: resolveAdminLoginClientIp,
  },
) {
  const clientIp = dependencies.resolveClientIp(request);
  if (!clientIp || !password) return null;
  let normalizedEmail: string;
  try { normalizedEmail = normalizeEmail(email); } catch { return null; }
  try {
    const decision = await dependencies.limiter.recordAttempt({ email: normalizedEmail, clientIp });
    if (decision.outcome !== "decided" || !decision.allowed) return null;
    const user = await dependencies.users.findByNormalizedEmail(normalizedEmail);
    const credential = user ? await dependencies.credentials.findByUserId(user.userId) : null;
    const passwordValid = await verifyPassword(credential?.passwordHash ?? dummyHash, password);
    if (!user || user.role !== "admin" || !credential || credential.disabledAt || !passwordValid) return null;
    const adminSessionId = await dependencies.sessions.create({ userId: user.userId, securityVersion: credential.securityVersion });
    return { id: user.userId, email: user.normalizedEmail, securityVersion: credential.securityVersion,
      portal: "admin" as const, adminSessionId };
  } catch { return null; }
}
