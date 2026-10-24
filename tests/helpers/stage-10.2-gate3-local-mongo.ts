import type { Db } from "mongodb";

export const gate3LocalMongoUri = "mongodb://127.0.0.1:37871/?replicaSet=rs0&directConnection=true";
export const gate3TestDatabaseName = "athar_stage55_test";

/** This guard is additional to, not a replacement for, launcher PID/port ownership checks. */
export function requireGate3LocalMongoTarget(environment: NodeJS.ProcessEnv = process.env): string {
  if (environment.MONGODB_URI !== gate3LocalMongoUri ||
      environment.MONGODB_DB_NAME !== gate3TestDatabaseName) {
    throw new Error("BLOCKED: Gate 3 requires the approved disposable local MongoDB target.");
  }
  return gate3LocalMongoUri;
}

/** Read-only identity check. Call before indexes, fixtures, or any other write. */
export async function verifyGate3LocalMongoReady(database: Db): Promise<void> {
  const hello = await database.admin().command({ hello: 1 });
  if (hello.setName !== "rs0" || hello.isWritablePrimary !== true ||
      !Array.isArray(hello.hosts) || !hello.hosts.includes("127.0.0.1:37871")) {
    throw new Error("BLOCKED: Local MongoDB replica-set identity or PRIMARY status is not verified.");
  }
  const ping = await database.admin().ping();
  if (ping.ok !== 1) throw new Error("BLOCKED: Local MongoDB ping failed.");
}
