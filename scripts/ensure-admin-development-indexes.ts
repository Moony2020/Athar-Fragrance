import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

import { databaseCollections } from "../src/server/db/collections";
import {
  ensureAdminActivationIndexes,
  ensureAdminInvitationIndexes,
  ensureAdminLoginIndexes,
  ensureIdentityIndexes,
  ensurePasswordResetIndexes,
  ensurePrivilegedAuditEventIndexes,
} from "../src/server/db/indexes";
import { getDatabase } from "../src/server/db/mongodb";
import { isApprovedAdminDevelopmentConnectionUri } from "../src/server/env";

const developmentDatabase = "athar_development";
const developmentUser = "athar_dev_user";
const developmentClusterHost = "athar.axbnmlm.mongodb.net";

const targetCollectionNames = new Set<string>([
  databaseCollections.users,
  databaseCollections.userCredentials,
  databaseCollections.privilegedAuditEvents,
  databaseCollections.adminInvitations,
  databaseCollections.adminAuthRateLimits,
  databaseCollections.adminAuthRateLimitAttempts,
  databaseCollections.passwordResetTokens,
  databaseCollections.adminLoginSessions,
  databaseCollections.adminLoginRateLimits,
  databaseCollections.adminLoginAttempts,
]);

const indexEnsurers = [
  ["identity", ensureIdentityIndexes],
  ["privileged audit", ensurePrivilegedAuditEventIndexes],
  ["admin invitations", ensureAdminInvitationIndexes],
  ["admin activation rate limits", ensureAdminActivationIndexes],
  ["customer password recovery", ensurePasswordResetIndexes],
  ["admin login", ensureAdminLoginIndexes],
] as const;

const indexDefinitionFunctions = [
  "ensureIdentityIndexes",
  "ensurePrivilegedAuditEventIndexes",
  "ensureAdminInvitationIndexes",
  "ensureAdminActivationIndexes",
  "ensurePasswordResetIndexes",
  "ensureAdminLoginIndexes",
] as const;

export type PlannedAdminIndex = {
  collection: string;
  key: Record<string, unknown>;
  options?: Record<string, unknown>;
};

type IndexDatabase = {
  databaseName: string;
  client: {
    db: (name: string) => { command: (command: { connectionStatus: 1 }) => Promise<{ authInfo?: unknown }> };
    close: () => Promise<void>;
  };
  listCollections: (filter: Record<string, never>, options: { nameOnly: true }) => {
    toArray: () => Promise<Array<{ name: string }>>;
  };
  collection: (name: string) => {
    findOne: (filter: Record<string, never>, options: { projection: { _id: 1 } }) => Promise<unknown>;
    listIndexes: () => { toArray: () => Promise<Array<Record<string, unknown>>> };
  };
};

type Dependencies = {
  environment?: NodeJS.ProcessEnv;
  getDatabase?: () => Promise<IndexDatabase>;
  ensureIndexes?: readonly (() => Promise<void>)[];
  readIndexSource?: () => Promise<string>;
  stdout?: (message: string) => void;
  stderr?: (message: string) => void;
};

function propertyName(name: ts.PropertyName | undefined): string | undefined {
  if (!name) return undefined;
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) return name.text;
  return undefined;
}

function readStaticValue(node: ts.Expression): unknown {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(node.operand)) {
    return -Number(node.operand.text);
  }
  if (ts.isArrayLiteralExpression(node)) return node.elements.map((element) => readStaticValue(element as ts.Expression));
  if (ts.isObjectLiteralExpression(node)) {
    const entries = node.properties.map((property) => {
      if (!ts.isPropertyAssignment(property)) throw new Error("Unsupported index definition syntax.");
      const key = propertyName(property.name);
      if (key === undefined) throw new Error("Unsupported index property name.");
      return [key, readStaticValue(property.initializer)] as const;
    });
    return Object.fromEntries(entries);
  }
  throw new Error("Index definitions must use static literal values for safe dry-run inspection.");
}

function collectionForIndexCall(call: ts.CallExpression): string {
  if (!ts.isPropertyAccessExpression(call.expression) || !ts.isCallExpression(call.expression.expression)) {
    throw new Error("Could not determine the collection for an index definition.");
  }
  const collectionCall = call.expression.expression;
  if (!ts.isPropertyAccessExpression(collectionCall.expression) || collectionCall.expression.name.text !== "collection") {
    throw new Error("Could not determine the collection for an index definition.");
  }
  const [collectionArgument] = collectionCall.arguments;
  if (!collectionArgument || !ts.isPropertyAccessExpression(collectionArgument) ||
    !ts.isIdentifier(collectionArgument.expression) || collectionArgument.expression.text !== "databaseCollections") {
    throw new Error("Index definitions must use a named databaseCollections entry.");
  }
  const key = collectionArgument.name.text as keyof typeof databaseCollections;
  const collection = databaseCollections[key];
  if (!collection || !targetCollectionNames.has(collection)) {
    throw new Error("Index definition targets a collection outside the approved Admin development scope.");
  }
  return collection;
}

/** Extract the actual index specs from the existing ensure* functions without connecting to MongoDB. */
export function buildAdminDevelopmentIndexPlan(source: string): PlannedAdminIndex[] {
  const sourceFile = ts.createSourceFile("indexes.ts", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  if (sourceFile.parseDiagnostics.length > 0) throw new Error("Could not parse the existing index definitions.");

  const functions = new Map<string, ts.FunctionDeclaration>();
  for (const statement of sourceFile.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name) functions.set(statement.name.text, statement);
  }

  const plan: PlannedAdminIndex[] = [];
  for (const functionName of indexDefinitionFunctions) {
    const declaration = functions.get(functionName);
    if (!declaration?.body) throw new Error(`Missing index definition function: ${functionName}.`);

    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
        const method = node.expression.name.text;
        if (method === "createIndexes" || method === "createIndex") {
          const collection = collectionForIndexCall(node);
          const [definition, options] = node.arguments;
          if (!definition) throw new Error("An index definition is missing.");
          const definitions = method === "createIndexes"
            ? (ts.isArrayLiteralExpression(definition) ? definition.elements : undefined)
            : [definition];
          if (!definitions) throw new Error("createIndexes must receive a static array for safe dry-run inspection.");

          for (const element of definitions) {
            if (!ts.isObjectLiteralExpression(element)) throw new Error("Index definitions must be static object literals.");
            if (method === "createIndexes") {
              const descriptor = readStaticValue(element) as Record<string, unknown>;
              const key = descriptor.key;
              if (!key || typeof key !== "object" || Array.isArray(key)) throw new Error("createIndexes entry is missing a key object.");
              const parsedOptions = Object.fromEntries(Object.entries(descriptor).filter(([name]) => name !== "key"));
              plan.push({ collection, key: key as Record<string, unknown>, ...(Object.keys(parsedOptions).length ? { options: parsedOptions } : {}) });
            } else {
              const parsedOptions = options ? readStaticValue(options) as Record<string, unknown> : undefined;
              plan.push({
                collection,
                key: readStaticValue(element) as Record<string, unknown>,
                ...(parsedOptions ? { options: parsedOptions } : {}),
              });
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(declaration.body);
  }

  if (plan.length === 0) throw new Error("No Admin development indexes were found.");
  return plan;
}

export function parseAdminDevelopmentIndexMode(argumentsList: readonly string[]): "dry-run" | "execute" | "invalid" {
  if (argumentsList.length === 0 || (argumentsList.length === 1 && argumentsList[0] === "--dry-run")) return "dry-run";
  if (argumentsList.length === 1 && argumentsList[0] === "--execute") return "execute";
  return "invalid";
}

export function isApprovedAdminDevelopmentIndexEnvironment(environment: NodeJS.ProcessEnv): boolean {
  if (environment.NODE_ENV !== "development" || environment.MONGODB_DB_NAME !== developmentDatabase ||
    !isApprovedAdminDevelopmentConnectionUri(environment.MONGODB_URI)) return false;

  try {
    const uri = new URL(environment.MONGODB_URI!);
    return uri.hostname.toLowerCase() === developmentClusterHost &&
      decodeURIComponent(uri.username) === developmentUser;
  } catch {
    return false;
  }
}

export function isApprovedAdminDevelopmentIndexAuthentication(authInfo: unknown): boolean {
  if (!authInfo || typeof authInfo !== "object") return false;
  const authentication = authInfo as { authenticatedUsers?: unknown; authenticatedUserRoles?: unknown };
  if (!Array.isArray(authentication.authenticatedUsers) || !Array.isArray(authentication.authenticatedUserRoles) ||
    authentication.authenticatedUsers.length !== 1 || authentication.authenticatedUserRoles.length !== 1) return false;
  const [user] = authentication.authenticatedUsers;
  const [role] = authentication.authenticatedUserRoles;
  return user?.user === developmentUser && user?.db === "admin" &&
    role?.role === "readWrite" && role?.db === developmentDatabase;
}

export function isApprovedAdminDevelopmentIndexInventory(
  existingCollectionNames: readonly string[],
  plannedCollectionNames: readonly string[],
): boolean {
  const planned = new Set(plannedCollectionNames);
  return planned.size > 0 &&
    [...planned].every((name) => targetCollectionNames.has(name)) &&
    existingCollectionNames.every((name) => planned.has(name));
}

function comparableIndexSpec(index: Record<string, unknown>): string {
  const serverFields = new Set(["v", "ns", "background"]);
  const sortRecursively = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(sortRecursively);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !serverFields.has(key))
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => [key, sortRecursively(entry)]));
  };
  return JSON.stringify(sortRecursively(index));
}

/** Existing non-_id indexes must exactly match a current declared spec before any createIndex call. */
export function areExistingAdminDevelopmentIndexesCompatible(
  plan: readonly PlannedAdminIndex[],
  existingIndexesByCollection: Readonly<Record<string, readonly Record<string, unknown>[]>>,
): boolean {
  for (const [collection, indexes] of Object.entries(existingIndexesByCollection)) {
    if (!targetCollectionNames.has(collection)) return false;
    for (const existing of indexes) {
      if (existing.name === "_id_" && comparableIndexSpec(existing) === comparableIndexSpec({ name: "_id_", key: { _id: 1 } })) continue;
      const matchesPlan = plan.some((planned) => planned.collection === collection &&
        comparableIndexSpec({ key: planned.key, ...planned.options }) === comparableIndexSpec(existing));
      if (!matchesPlan) return false;
    }
  }
  return true;
}

const defaultReadIndexSource = async (): Promise<string> =>
  readFile(resolve(fileURLToPath(new URL("../src/server/db/indexes.ts", import.meta.url))), "utf8");

/** Defaults to a static dry run. Mongo writes require the explicit --execute flag and all live preflights. */
export async function runEnsureAdminDevelopmentIndexes(
  argumentsList: readonly string[],
  dependencies: Dependencies = {},
): Promise<number> {
  const stdout = dependencies.stdout ?? console.log;
  const stderr = dependencies.stderr ?? console.error;
  const mode = parseAdminDevelopmentIndexMode(argumentsList);
  if (mode === "invalid") {
    stderr("Usage: ensure-admin-development-indexes.ts [--dry-run | --execute]");
    return 1;
  }

  let plan: PlannedAdminIndex[];
  try {
    plan = buildAdminDevelopmentIndexPlan(await (dependencies.readIndexSource ?? defaultReadIndexSource)());
  } catch {
    stderr("Admin development index plan could not be read safely.");
    return 1;
  }

  if (plan.some(({ collection }) => !targetCollectionNames.has(collection))) {
    stderr("Admin development index plan includes an unapproved collection.");
    return 1;
  }

  if (mode === "dry-run") {
    stdout(`DRY RUN — ${plan.length} indexes across ${new Set(plan.map(({ collection }) => collection)).size} collections; no MongoDB connection or writes performed.`);
    stdout(JSON.stringify(plan, null, 2));
    return 0;
  }

  if (!isApprovedAdminDevelopmentIndexEnvironment(dependencies.environment ?? process.env)) {
    stderr("Refusing Admin development index creation: approved local connection is not configured.");
    return 1;
  }

  let database: IndexDatabase | undefined;
  try {
    database = await (dependencies.getDatabase ?? (getDatabase as unknown as () => Promise<IndexDatabase>))();
    if (database.databaseName !== developmentDatabase) throw new Error("database mismatch");

    const status = await database.client.db("admin").command({ connectionStatus: 1 });
    if (!isApprovedAdminDevelopmentIndexAuthentication(status.authInfo)) throw new Error("identity mismatch");

    const collections = await database.listCollections({}, { nameOnly: true }).toArray();
    const existingNames = collections.map(({ name }) => name);
    const plannedNames = [...new Set(plan.map(({ collection }) => collection))];
    if (!isApprovedAdminDevelopmentIndexInventory(existingNames, plannedNames)) throw new Error("unexpected collection");

    const existingIndexesByCollection: Record<string, Record<string, unknown>[]> = {};
    for (const name of existingNames) {
      existingIndexesByCollection[name] = await database.collection(name).listIndexes().toArray();
    }
    if (!areExistingAdminDevelopmentIndexesCompatible(plan, existingIndexesByCollection)) {
      throw new Error("existing index conflict");
    }

    for (const name of existingNames) {
      if (await database.collection(name).findOne({}, { projection: { _id: 1 } })) throw new Error("collection contains records");
    }

    for (const [label, ensureIndexes] of dependencies.ensureIndexes
      ? indexEnsurers.map(([name], index) => [name, dependencies.ensureIndexes![index]] as const)
      : indexEnsurers) {
      if (!ensureIndexes) throw new Error("missing index setup function");
      await ensureIndexes();
      stdout(`Created or verified ${label} indexes.`);
    }

    stdout(`Admin development indexes created or verified: ${plan.length} indexes across ${plannedNames.length} collections.`);
    return 0;
  } catch {
    stderr("Admin development index creation was refused or could not be completed safely.");
    return 1;
  } finally {
    await database?.client.close().catch(() => undefined);
  }
}

const entryUrl = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (import.meta.url === entryUrl) {
  void runEnsureAdminDevelopmentIndexes(process.argv.slice(2)).then((exitCode) => { process.exitCode = exitCode; });
}
