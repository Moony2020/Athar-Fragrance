import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { ensureAdminLoginIndexes } from "../src/server/db/indexes";
import { getDatabase } from "../src/server/db/mongodb";

export async function runEnsureAdminLoginIndexes(): Promise<number> {
  if (process.env.MONGODB_DB_NAME !== "athar_stage55_test") {
    console.error("Refusing to create Admin login indexes outside athar_stage55_test.");
    return 1;
  }
  let database: Awaited<ReturnType<typeof getDatabase>> | undefined;
  try {
    database = await getDatabase();
    await ensureAdminLoginIndexes();
    console.log("Admin login indexes verified in the isolated test database.");
    return 0;
  } catch {
    console.error("Admin login indexes could not be verified.");
    return 1;
  } finally {
    await database?.client.close().catch(() => undefined);
  }
}

const entryUrl = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (import.meta.url === entryUrl) {
  void runEnsureAdminLoginIndexes().then((exitCode) => { process.exitCode = exitCode; });
}
