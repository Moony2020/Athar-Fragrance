import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

import { isTrustedAdminLoginOrigin } from "../src/server/auth/admin-login-origin";

const site = "https://athar.example";
const configured = { AUTH_URL: site, NEXT_PUBLIC_SITE_URL: site };

function loadRoutePathMatcher(): (pathname: string) => boolean {
  const routePath = new URL("../src/app/api/auth/[...nextauth]/route.ts", import.meta.url);
  const source = readFileSync(routePath, "utf8");
  const file = ts.createSourceFile(routePath.pathname, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const matcher = file.statements.find((statement): statement is ts.FunctionDeclaration =>
    ts.isFunctionDeclaration(statement) && statement.name?.text === "isAdminCredentialsCallbackPath");
  assert.ok(matcher, "route must define its Admin callback path matcher");
  const javascript = ts.transpile(matcher.getText(file), { module: ts.ModuleKind.None });
  return runInNewContext(`${javascript}; isAdminCredentialsCallbackPath`) as (pathname: string) => boolean;
}

test("Admin login accepts only the canonical configured Origin", () => {
  assert.equal(isTrustedAdminLoginOrigin(site, configured), true);
  assert.equal(isTrustedAdminLoginOrigin("https://attacker.invalid", configured), false);
  assert.equal(isTrustedAdminLoginOrigin("https://athar.example.evil.invalid", configured), false);
  assert.equal(isTrustedAdminLoginOrigin("http://athar.example", configured), false);
});

test("Admin login Origin validation fails closed for missing, null, malformed, or non-origin values", () => {
  for (const origin of [null, "", "null", "not a URL", `${site}/admin`, `${site}/?next=/admin`, `${site}#fragment`,
    "https://user:password@athar.example"]) {
    assert.equal(isTrustedAdminLoginOrigin(origin, configured), false, `Expected rejection for ${String(origin)}`);
  }
});

test("Admin login Origin validation fails closed when trusted origin configuration is missing or inconsistent", () => {
  assert.equal(isTrustedAdminLoginOrigin(site, {}), false);
  assert.equal(isTrustedAdminLoginOrigin(site, { AUTH_URL: "not a URL" }), false);
  assert.equal(isTrustedAdminLoginOrigin(site, { AUTH_URL: site, NEXT_PUBLIC_SITE_URL: "https://other.example" }), false);
  assert.equal(isTrustedAdminLoginOrigin(site, { AUTH_URL: "ftp://athar.example" }), false);
});

test("route path matcher protects Auth.js-equivalent slash variants but not neighboring endpoints", () => {
  const matches = loadRoutePathMatcher();
  for (const pathname of [
    "/api/auth/callback/admin-credentials",
    "/api/auth/callback/admin-credentials/",
    "//api//auth/callback//admin-credentials//",
  ]) {
    assert.equal(matches(pathname), true, `Expected Admin callback match for ${pathname}`);
  }

  for (const pathname of [
    "/API/auth/callback/admin-credentials",
    "/api/auth/callback/credentials",
    "/api/auth/callback/admin-credentials-x",
    "/api/auth/callback/admin-credentials/extra",
    "/api/auth/signin/admin-credentials",
  ]) {
    assert.equal(matches(pathname), false, `Expected non-match for ${pathname}`);
  }
});
