import { expect, test } from "@playwright/test";

test("scenario works without an RPC or wallet", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Simulation", { exact: true })).toBeVisible();
  const balance = page.locator("article").filter({ hasText: "Inventory balance" }).locator(".stat-value");
  await expect(balance).toHaveText("52.1% / 47.9%");
  await expect(page.getByText("Simulated trades appear here.")).toBeVisible();
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(balance).toHaveText("54.1% / 45.9%");
  await expect(page.getByText(/Simulated sale of token0/)).toBeVisible();
  await page.getByLabel("Trade direction").selectOption("1");
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(balance).toHaveText("52.1% / 47.9%");
  await page.getByRole("link", { name: "Pool Settings" }).click();
  await page.getByRole("button", { name: "Pause to base fee" }).click();
  await expect(page.getByText("Status: Paused")).toBeVisible();
  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(page.getByText("Paused at base fee")).toBeVisible();
  await expect(balance).toHaveText("52.1% / 47.9%");
  await expect(page.getByText("Sell token0 fee").locator("..")).toContainText("0.30%");
  await expect(page.getByText("Sell token1 fee").locator("..")).toContainText("0.30%");
});
