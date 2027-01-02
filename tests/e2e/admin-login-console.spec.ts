import { test, expect } from "@playwright/test";

const ADMIN_BASE = "http://127.0.0.1:5174";

test.describe("Admin login page", () => {
  test("loads with no existing session and with an old/invalid session without console errors", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(String(err.stack || err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") pageErrors.push(`[console.error] ${msg.text()}`);
    });

    await page.goto(`${ADMIN_BASE}/login`);
    await expect(page.getByRole("heading", { name: "Admin Login" })).toBeVisible();
    await expect(page.getByLabel("Phone number / Nambari ya simu")).toBeVisible();
    await expect(page.getByRole("button", { name: "Request OTP" })).toBeVisible();

    await page.evaluate(() => {
      localStorage.setItem("maralink_token", "old.invalid.token");
      localStorage.setItem("maralink_refresh_token", "old-refresh-token");
    });
    await page.goto(`${ADMIN_BASE}/login`);
    await expect(page.getByRole("heading", { name: "Admin Login" })).toBeVisible();
    await expect(page.getByLabel("Phone number / Nambari ya simu")).toBeVisible();
    await expect(page.getByRole("button", { name: "Request OTP" })).toBeVisible();
    await page.getByLabel("Phone number / Nambari ya simu").fill("712345678");
    await expect(page.getByRole("button", { name: "Request OTP" })).toBeEnabled();

    expect(pageErrors, "console/page errors").toEqual([]);
  });
});
