import { expect, test } from "@playwright/test";

test("Admin route has a distinct login and accessible password control", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login$/);
  await expect(page.getByRole("heading", { name: "Admin sign in" })).toBeVisible();
  await expect(page.getByLabel("Email")).toBeVisible();
  const password = page.getByLabel("Password", { exact: true });
  await expect(password).toHaveAttribute("type", "password");
  const showPassword = page.getByRole("button", { name: "Show password" });
  await expect(showPassword.locator("svg")).toBeVisible();
  await expect(showPassword).toHaveText("");
  await showPassword.click();
  await expect(password).toHaveAttribute("type", "text");
  const hidePassword = page.getByRole("button", { name: "Hide password" });
  await expect(hidePassword.locator("svg")).toBeVisible();
  await expect(hidePassword).toHaveText("");
  await hidePassword.click();
  await expect(password).toHaveAttribute("type", "password");
  await expect(page.getByText("Administrator password recovery is not available yet.")).toBeVisible();
  await expect(page.locator('a[href="/account/sign-in"]')).toHaveCount(0);
  await expect(page.locator('a[href="/account/forgot-password"]')).toHaveCount(0);
});

test("Admin login form is operable by keyboard alone without submitting credentials", async ({ page }) => {
  await page.goto("/admin/login");
  const email = page.getByLabel("Email");
  const password = page.getByLabel("Password", { exact: true });
  const toggle = page.getByRole("button", { name: "Show password" });
  const submit = page.getByRole("button", { name: "Sign in" });

  await email.focus();
  await expect(email).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(password).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveCSS("outline-style", "solid");
  await expect(toggle).toHaveCSS("outline-width", "3px");
  await page.keyboard.press("Tab");
  await expect(submit).toBeFocused();
  await expect(submit).toHaveCSS("outline-style", "solid");
  await expect(submit).toHaveCSS("outline-width", "3px");

  await page.keyboard.press("Shift+Tab");
  await expect(toggle).toBeFocused();
  await page.keyboard.press("Space");
  await expect(password).toHaveAttribute("type", "text");
  await expect(page.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Enter");
  await expect(password).toHaveAttribute("type", "password");
  await expect(page.getByRole("button", { name: "Show password" })).toHaveAttribute("aria-pressed", "false");

  // Empty required fields: native validation must stop submission, so no request is sent and no credentials are used.
  await email.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/admin\/login$/);
  // Scoped to the form: Next.js adds its own role="alert" route announcer outside it.
  await expect(page.locator("form").getByRole("alert")).toHaveCount(0);
  await expect(email).toBeFocused();
});

// 360px is the smallest supported width: src/styles/globals.css sets `min-width: 360px` on html and body by design.
for (const viewport of [
  { name: "narrowest supported phone", width: 360, height: 640 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1280, height: 800 },
]) {
  test(`Admin login layout fits the ${viewport.name} viewport`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto("/admin/login");
    const email = page.getByLabel("Email");
    const password = page.getByLabel("Password", { exact: true });
    const toggle = page.getByRole("button", { name: "Show password" });
    const submit = page.getByRole("button", { name: "Sign in" });
    await expect(page.getByRole("heading", { name: "Admin sign in" })).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    for (const control of [email, password, toggle, submit]) {
      await control.scrollIntoViewIfNeeded();
      const box = await control.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
    }
    const toggleBox = (await toggle.boundingBox())!;
    expect(toggleBox.width).toBeGreaterThanOrEqual(40);
    expect(toggleBox.height).toBeGreaterThanOrEqual(40);
    const passwordBox = (await password.boundingBox())!;
    expect(toggleBox.x).toBeGreaterThanOrEqual(passwordBox.x);
    expect(toggleBox.x + toggleBox.width).toBeLessThanOrEqual(passwordBox.x + passwordBox.width);
    expect((await submit.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
}
