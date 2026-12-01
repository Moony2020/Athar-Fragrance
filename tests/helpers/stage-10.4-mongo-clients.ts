import assert from "node:assert/strict";
import { MongoClient } from "mongodb";

const databaseName = "athar_stage104_test";
const expectedHost = "127.0.0.1:37873";

function assertLocalUri(value: string | undefined, expectedUser: string): asserts value is string {
  assert.ok(value, "Stage 10.4 test URI must be supplied outside source control");
  const uri = new URL(value);
  assert.equal(uri.protocol, "mongodb:");
  assert.equal(uri.hostname, "127.0.0.1");
  assert.equal(uri.port, "37873");
  assert.equal(uri.pathname, "/");
  assert.equal(decodeURIComponent(uri.username), expectedUser);
  assert.ok(uri.password);
  assert.equal(uri.searchParams.get("replicaSet"), "rs0");
  assert.equal(uri.searchParams.get("directConnection"), "true");
  assert.equal(uri.searchParams.get("authSource"), databaseName);
  assert.deepEqual([...uri.searchParams.keys()].sort(), ["authSource", "directConnection", "replicaSet"]);
}

async function connect(uri: string, user: string, allowedActions: Set<string>, allowedCollections: Set<string>) {
  const client = await new MongoClient(uri, { serverSelectionTimeoutMS: 8000 }).connect();
  try {
    const hello = await client.db("admin").command({ hello: 1 });
    assert.equal(hello.setName, "rs0");
    assert.equal(hello.isWritablePrimary, true);
    assert.deepEqual(hello.hosts, [expectedHost]);
    const db = client.db(databaseName);
    const status = await db.command({ connectionStatus: 1, showPrivileges: true });
    assert.deepEqual(status.authInfo.authenticatedUsers, [{ user, db: databaseName }]);
    assert.ok(Array.isArray(status.authInfo.authenticatedUserPrivileges));
    assert.ok(status.authInfo.authenticatedUserPrivileges.length > 0);
    for (const privilege of status.authInfo.authenticatedUserPrivileges) {
      assert.ok(privilege.resource);
      assert.ok(Array.isArray(privilege.actions));
      assert.ok(privilege.actions.length > 0);
      if (privilege.resource.cluster === true) {
        assert.ok(privilege.actions.every((action: string) => action === "getCmdLineOpts"));
      } else {
        assert.equal(privilege.resource.db, databaseName);
        assert.ok(privilege.resource.collection !== undefined && allowedCollections.has(privilege.resource.collection));
        assert.ok(privilege.actions.every((action: string) => allowedActions.has(action)));
      }
    }
    return client;
  } catch (error) {
    await client.close();
    throw error;
  }
}

export async function connectStage104RuntimeClient(): Promise<MongoClient> {
  const uri = process.env.ATHAR_STAGE104_MONGO_URI;
  assertLocalUri(uri, "athar_stage104_runtime");
  return connect(uri, "athar_stage104_runtime", new Set(["find", "insert", "update", "listIndexes", "listCollections"]), new Set([
    "", "products", "brands", "collections", "privileged_audit_events", "users", "user_credentials", "admin_login_sessions", "admin_login_rate_limits", "admin_login_attempts",
  ]));
}

/** Test-only observer/cleanup connection. Never use it to perform application writes. */
export async function connectStage104FixtureClient(): Promise<MongoClient> {
  const uri = process.env.ATHAR_STAGE104_CLEANUP_URI;
  assertLocalUri(uri, "athar_stage104_fixture_cleanup");
  return connect(uri, "athar_stage104_fixture_cleanup", new Set(["find", "remove"]), new Set([
    "products", "brands", "collections", "privileged_audit_events", "users", "user_credentials", "admin_login_sessions", "admin_login_rate_limits", "admin_login_attempts",
  ]));
}
