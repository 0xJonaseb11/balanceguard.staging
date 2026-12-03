import { expect, test } from "@playwright/test";

test("scenario works without an RPC or wallet", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Scenario data", { exact: true })).toBeVisible();
  const balance = page.locator("article").filter({ hasText: "Inventory balance" }).locator(".stat-value");
  const before = await balance.innerText();
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(balance).not.toHaveText(before);
  await page.getByRole("link", { name: "Pool Settings" }).click();
  await page.getByRole("button", { name: "Pause to base fee" }).click();
  await expect(page.getByText("Status: Paused")).toBeVisible();
  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(page.getByText("Paused at base fee")).toBeVisible();
});
