import { expect, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

test("mocked activation leaves a synthetic Customer cookie untouched and creates no Admin session", async ({ page }) => {
  const baseURL = test.info().project.use.baseURL;
  if (!baseURL) throw new Error("A local BASE_URL is required for this test.");
  const origin = new URL(baseURL).origin;
  const hostname = new URL(origin).hostname;
  if (hostname !== "localhost" && hostname !== "127.0.0.1") {
    throw new Error("This test may only target a loopback development server.");
  }

  const customerCookie = {
    name: "athar_synthetic_customer_session",
    value: "fixture-only-not-an-authjs-token",
    url: origin,
    httpOnly: true,
    secure: false,
    sameSite: "Lax" as const,
  };
  await page.context().addCookies([customerCookie]);
  const before = (await page.context().cookies(origin)).find((cookie) => cookie.name === customerCookie.name);
  expect(before?.value).toBe(customerCookie.value);

  let activationRequests = 0;
  let authRequests = 0;
  let unexpectedRequests = 0;
  let activationSentCookie = false;
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) {
      unexpectedRequests += 1;
      await route.abort();
      return;
    }
    if (url.pathname.startsWith("/api/auth/")) {
      authRequests += 1;
      await route.abort();
      return;
    }
    if (url.pathname === "/api/admin/activate" && request.method() === "POST") {
      activationRequests += 1;
      activationSentCookie = "cookie" in request.headers();
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "success" }) });
      return;
    }
    if (request.method() !== "GET" && request.method() !== "HEAD") {
      unexpectedRequests += 1;
      await route.abort();
      return;
    }
    await route.continue();
  });

  await page.goto(`/admin/activate#token=${"t".repeat(43)}`);
  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill("SyntheticPassphrase123");
  await page.getByLabel("Confirm password", { exact: true }).fill("SyntheticPassphrase123");
  await page.getByRole("button", { name: "Activate Admin account" }).click();

  await expect(page.getByRole("status")).toContainText("Your Admin account is activated.");
  await expect(page).toHaveURL(/\/admin\/activate$/);
  const after = (await page.context().cookies(origin)).find((cookie) => cookie.name === customerCookie.name);
  expect(after).toEqual(before);
  const sessionCookies = (await page.context().cookies(origin)).filter((cookie) =>
    /^(?:__Secure-)?(?:authjs|next-auth)\.session-token$/i.test(cookie.name),
  );
  expect(sessionCookies).toHaveLength(0);
  expect(activationRequests).toBe(1);
  expect(activationSentCookie).toBe(false);
  expect(authRequests).toBe(0);
  expect(unexpectedRequests).toBe(0);
});
