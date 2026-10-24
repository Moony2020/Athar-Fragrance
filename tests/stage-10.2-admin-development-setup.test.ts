import assert from "node:assert/strict";
import test from "node:test";

import {
  isApprovedAdminDevelopmentCollectionInventory,
  isApprovedAdminDevelopmentAuthentication,
  isApprovedAdminDevelopmentSetupEnvironment,
} from "../scripts/prepare-admin-development-db";
import { getServerEnvironment, isApprovedAdminDevelopmentConnectionUri, ServerEnvironmentError } from "../src/server/env";

const fixtureUri = "mongodb+srv://athar_dev_user:fixture.invalid@athar.axbnmlm.mongodb.net/";

const approvedEnvironment = {
  NODE_ENV: "development",
  MONGODB_DB_NAME: "athar_development",
  MONGODB_URI: fixtureUri,
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
  ADMIN_ACTIVATION_ALLOWED_ORIGINS: "http://localhost:3000",
  ADMIN_ACTIVATION_ENABLED: "0",
};

test("development connection verification requires exact local configuration and disabled activation", () => {
  assert.equal(isApprovedAdminDevelopmentSetupEnvironment(approvedEnvironment), true);
  assert.equal(isApprovedAdminDevelopmentSetupEnvironment({ ...approvedEnvironment, NODE_ENV: "production" }), false);
  assert.equal(isApprovedAdminDevelopmentSetupEnvironment({ ...approvedEnvironment, MONGODB_DB_NAME: "athar_stage55_test" }), false);
  assert.equal(isApprovedAdminDevelopmentSetupEnvironment({ ...approvedEnvironment, MONGODB_DB_NAME: "production" }), false);
  assert.equal(isApprovedAdminDevelopmentSetupEnvironment({ ...approvedEnvironment, ADMIN_ACTIVATION_ENABLED: "1" }), false);
  assert.equal(isApprovedAdminDevelopmentSetupEnvironment({ ...approvedEnvironment, ADMIN_ACTIVATION_ALLOWED_ORIGINS: "https://athar.example" }), false);
  assert.equal(isApprovedAdminDevelopmentSetupEnvironment({ ...approvedEnvironment, MONGODB_URI: "" }), false);
  assert.equal(isApprovedAdminDevelopmentSetupEnvironment({ ...approvedEnvironment, MONGODB_URI: fixtureUri.replace("athar_dev_user", "mymoon676_db_user") }), false);
  assert.equal(isApprovedAdminDevelopmentSetupEnvironment({ ...approvedEnvironment, MONGODB_URI: fixtureUri.replace("athar.axbnmlm.mongodb.net", "other.mongodb.net") }), false);
});

test("development URI guard rejects broad or unrelated connections", () => {
  assert.equal(isApprovedAdminDevelopmentConnectionUri(fixtureUri), true);
  assert.equal(isApprovedAdminDevelopmentConnectionUri(fixtureUri.replace("athar_dev_user", "mymoon676_db_user")), false);
  assert.equal(isApprovedAdminDevelopmentConnectionUri(fixtureUri.replace("athar.axbnmlm.mongodb.net", "other.mongodb.net")), false);
  assert.equal(isApprovedAdminDevelopmentConnectionUri(fixtureUri.replace("mongodb+srv", "mongodb")), false);
  assert.equal(isApprovedAdminDevelopmentConnectionUri(`${fixtureUri}other_database`), false);
  assert.equal(isApprovedAdminDevelopmentConnectionUri(undefined), false);
});

test("server environment fails closed instead of using the inherited broad connection", () => {
  const keys = ["NODE_ENV", "MONGODB_DB_NAME", "MONGODB_URI"] as const;
  const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    process.env.NODE_ENV = "development";
    process.env.MONGODB_DB_NAME = "athar_development";
    process.env.MONGODB_URI = fixtureUri.replace("athar_dev_user", "mymoon676_db_user");
    assert.throws(() => getServerEnvironment(), ServerEnvironmentError);
    process.env.MONGODB_URI = fixtureUri;
    assert.equal(getServerEnvironment().MONGODB_DB_NAME, "athar_development");
    process.env.NODE_ENV = "production";
    assert.throws(() => getServerEnvironment(), ServerEnvironmentError);
  } finally {
    for (const key of keys) {
      const value = original[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("development authentication requires the exact user and only the scoped readWrite role", () => {
  const approvedAuthInfo = {
    authenticatedUsers: [{ user: "athar_dev_user", db: "admin" }],
    authenticatedUserRoles: [{ role: "readWrite", db: "athar_development" }],
  };
  assert.equal(isApprovedAdminDevelopmentAuthentication(approvedAuthInfo), true);
  assert.equal(isApprovedAdminDevelopmentAuthentication({ ...approvedAuthInfo, authenticatedUsers: [{ user: "mymoon676_db_user", db: "admin" }] }), false);
  assert.equal(isApprovedAdminDevelopmentAuthentication({ ...approvedAuthInfo, authenticatedUserRoles: [{ role: "readWriteAnyDatabase", db: "admin" }] }), false);
  assert.equal(isApprovedAdminDevelopmentAuthentication({ ...approvedAuthInfo, authenticatedUserRoles: [...approvedAuthInfo.authenticatedUserRoles, { role: "read", db: "athar_stage55_test" }] }), false);
  assert.equal(isApprovedAdminDevelopmentAuthentication(undefined), false);
});

test("development preflight refuses unexpected or populated application collections", () => {
  assert.equal(isApprovedAdminDevelopmentCollectionInventory([]), true);
  assert.equal(isApprovedAdminDevelopmentCollectionInventory(["users", "admin_invitations", "admin_login_sessions"]), true);
  assert.equal(isApprovedAdminDevelopmentCollectionInventory(["orders"]), false);
});
