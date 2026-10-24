import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { databaseCollections } from "../src/server/db/collections";
import { getDatabase } from "../src/server/db/mongodb";
import { isApprovedAdminDevelopmentConnectionUri } from "../src/server/env";

const developmentDatabase = "athar_development";
const allowedCollectionNames = new Set<string>([
  databaseCollections.users,
  databaseCollections.userCredentials,
  databaseCollections.privilegedAuditEvents,
  databaseCollections.adminInvitations,
  databaseCollections.adminAuthRateLimits,
  databaseCollections.adminAuthRateLimitAttempts,
  databaseCollections.adminLoginSessions,
  databaseCollections.adminLoginRateLimits,
  databaseCollections.adminLoginAttempts,
]);

/** Exact local opt-in; the .env.development.local file does not enable activation. */
export function isApprovedAdminDevelopmentSetupEnvironment(environment: NodeJS.ProcessEnv): boolean {
  return environment.NODE_ENV === "development" &&
    environment.MONGODB_DB_NAME === developmentDatabase &&
    isApprovedAdminDevelopmentConnectionUri(environment.MONGODB_URI) &&
    environment.NEXT_PUBLIC_SITE_URL === "http://localhost:3000" &&
    environment.ADMIN_ACTIVATION_ALLOWED_ORIGINS === "http://localhost:3000" &&
    environment.ADMIN_ACTIVATION_ENABLED === "0";
}

/** connectionStatus is read-only and must prove the exact authenticated database role. */
export function isApprovedAdminDevelopmentAuthentication(authInfo: unknown): boolean {
  if (!authInfo || typeof authInfo !== "object") return false;
  const authentication = authInfo as {
    authenticatedUsers?: unknown;
    authenticatedUserRoles?: unknown;
  };
  if (!Array.isArray(authentication.authenticatedUsers) ||
    !Array.isArray(authentication.authenticatedUserRoles) ||
    authentication.authenticatedUsers.length !== 1 ||
    authentication.authenticatedUserRoles.length !== 1) return false;

  const [user] = authentication.authenticatedUsers;
  const [role] = authentication.authenticatedUserRoles;
  return user?.user === "athar_dev_user" && user?.db === "admin" &&
    role?.role === "readWrite" && role?.db === developmentDatabase;
}

export function isApprovedAdminDevelopmentCollectionInventory(names: readonly string[]): boolean {
  return names.every((name) => allowedCollectionNames.has(name));
}

/** Read-only preflight. Index creation needs a separate Owner authorization. */
export async function runPrepareAdminDevelopmentDatabase(): Promise<number> {
  if (!isApprovedAdminDevelopmentSetupEnvironment(process.env)) {
    console.error("Refusing Admin development verification: local configuration is not approved.");
    return 1;
  }

  let database: Awaited<ReturnType<typeof getDatabase>> | undefined;
  try {
    database = await getDatabase();
    if (database.databaseName !== developmentDatabase) throw new Error("database mismatch");

    const status = await database.client.db("admin").command({ connectionStatus: 1 });
    if (!isApprovedAdminDevelopmentAuthentication(status.authInfo)) {
      throw new Error("unapproved authenticated user or role");
    }

    const collections = await database.listCollections({}, { nameOnly: true }).toArray();
    const collectionNames = collections.map(({ name }) => name);
    if (!isApprovedAdminDevelopmentCollectionInventory(collectionNames)) throw new Error("unapproved development collection");
    for (const name of collectionNames) {
      if (await database.collection(name).findOne({}, { projection: { _id: 1 } })) {
        throw new Error("development database contains records");
      }
    }

    console.log("Admin development connection and empty database verified; no indexes or records created.");
    return 0;
  } catch {
    console.error("Admin development connection or database identity could not be verified.");
    return 1;
  } finally {
    await database?.client.close().catch(() => undefined);
  }
}

const entryUrl = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (import.meta.url === entryUrl) {
  void runPrepareAdminDevelopmentDatabase().then((exitCode) => { process.exitCode = exitCode; });
}
