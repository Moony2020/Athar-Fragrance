import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { getDatabase } from "../src/server/db/mongodb";
import {
  isApprovedAdminProvisionEnvironment,
  isApprovedAdminProvisionIdentity,
} from "./provision-admin";

const passMessage =
  "Admin provisioning identity verified; no action was requested.";
const blockedMessage =
  "Admin provisioning identity could not be verified; no action was requested.";

type ProvisionDatabase = Awaited<ReturnType<typeof getDatabase>>;

type VerificationDependencies = {
  environment?: NodeJS.ProcessEnv;
  getDatabase?: () => Promise<ProvisionDatabase>;
  stdout?: (message: string) => void;
  stderr?: (message: string) => void;
};

export async function runAdminProvisionIdentityVerification(
  dependencies: VerificationDependencies = {},
): Promise<number> {
  const environment = dependencies.environment ?? process.env;
  const loadDatabase = dependencies.getDatabase ?? getDatabase;
  const stdout = dependencies.stdout ?? console.log;
  const stderr = dependencies.stderr ?? console.error;

  if (!isApprovedAdminProvisionEnvironment(environment)) {
    stderr(blockedMessage);
    return 1;
  }

  let database: ProvisionDatabase | undefined;

  try {
    const approved = await isApprovedAdminProvisionIdentity(async () => {
      database = await loadDatabase();
      return database;
    });

    if (!approved) {
      stderr(blockedMessage);
      return 1;
    }

    stdout(passMessage);
    return 0;
  } catch {
    stderr(blockedMessage);
    return 1;
  } finally {
    await database?.client.close().catch(() => undefined);
  }
}

const invokedPath = process.argv[1];

if (
  invokedPath &&
  import.meta.url === pathToFileURL(resolve(invokedPath)).href
) {
  void runAdminProvisionIdentityVerification().then((exitCode) => {
    process.exitCode = exitCode;
  });
}
