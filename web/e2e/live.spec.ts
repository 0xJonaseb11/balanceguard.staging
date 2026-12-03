import { expect, test, type Page } from "@playwright/test";
import { createPublicClient, http, parseEventLogs, type Address, type Hash } from "viem";
import { hookAbi, routerAbi, swapEvent, tokenAbi } from "../lib/abi";
import { formatFee } from "../lib/feeCurve";

const owner = process.env.BALANCEGUARD_E2E_OWNER as Address;
const trader = process.env.BALANCEGUARD_E2E_TRADER as Address;
const rpc = process.env.NEXT_PUBLIC_RPC_URL!;
const hook = process.env.NEXT_PUBLIC_HOOK_ADDRESS as Address;
const router = process.env.NEXT_PUBLIC_ROUTER_ADDRESS as Address;
const client = createPublicClient({ transport: http(rpc) });
const quote = (zeroForOne: boolean) => client.readContract({ address: hook, abi: hookAbi, functionName: "quoteFee", args: [zeroForOne] });

async function installWallet(page: Page, account: Address, initialNetwork: string) {
  await page.addInitScript(({ account, rpc, initialNetwork }) => {
    type Listener = (value: unknown) => void;
    const listeners = new Map<string, Set<Listener>>();
    let chainId = initialNetwork;
    let connected = false;
    let rejectNext = false;
    const provider = {
      on(event: string, listener: Listener) {
        if (!listeners.has(event)) listeners.set(event, new Set());
        listeners.get(event)!.add(listener);
      },
      removeListener(event: string, listener: Listener) {
        listeners.get(event)?.delete(listener);
      },
      async request({ method, params }: { method: string; params?: unknown[] }) {
        if (method === "eth_chainId") return chainId;
        if (method === "eth_accounts") return connected ? [account] : [];
        if (method === "eth_requestAccounts") {
          connected = true;
          return [account];
        }
        if (method === "wallet_switchEthereumChain") {
          chainId = (params?.[0] as { chainId: string }).chainId;
          for (const listener of listeners.get("chainChanged") ?? []) listener(chainId);
          return null;
        }
        if (method === "eth_sendTransaction" && rejectNext) {
          rejectNext = false;
          throw Object.assign(new Error("User rejected"), { code: 4001 });
        }
        const response = await fetch(rpc, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: params ?? [] }),
        });
        const { result, error } = await response.json();
        if (error) throw Object.assign(new Error(error.message), { code: error.code, data: error.data });
        return result;
      },
    };
    Object.defineProperty(window, "ethereum", { value: provider });
    Object.defineProperty(window, "rejectNextBalanceGuardWrite", { value: () => { rejectNext = true; } });
  }, { account, rpc, initialNetwork });
}

async function connect(page: Page) {
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("menuitem", { name: "Browser wallet" }).click();
  await expect(page.getByText("Connected", { exact: true })).toBeVisible();
}

async function recordedSwap(page: Page, manager: Address, expectedFee: number) {
  const link = await page.getByRole("link", { name: "Last transaction" }).getAttribute("href");
  const hash = link?.split("/").at(-1) as Hash;
  const receipt = await client.getTransactionReceipt({ hash });
  const swaps = parseEventLogs({ abi: [swapEvent], logs: receipt.logs.filter((log) => log.address.toLowerCase() === manager.toLowerCase()), strict: true });
  expect(swaps).toHaveLength(1);
  expect(swaps[0].args.fee).toBe(expectedFee);
  await expect(page.locator(".activity a").filter({ hasText: formatFee(expectedFee) }).first()).toHaveAttribute("href", new RegExp(hash));
  return swaps[0].args;
}

test("trader and manager complete the documented live flow", async ({ page, browser }) => {
  const [token0, token1] = await client.readContract({ address: router, abi: routerAbi, functionName: "poolKey" });
  const manager = await client.readContract({ address: hook, abi: hookAbi, functionName: "POOL_MANAGER" });
  const balanceOf = (token: Address) => client.readContract({
    address: token, abi: tokenAbi, functionName: "balanceOf", args: [trader],
  });
  const initial = await quote(true);
  expect(initial[0]).toBe(3000);
  expect(initial[1]).toBe(5n * 10n ** 17n);
  await installWallet(page, trader, "0x1");
  await page.goto("/");
  await expect(page.getByText("Live pool", { exact: true })).toBeVisible();
  await expect(page.getByText(/Expected output .*Minimum received/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Swap", exact: true })).toBeDisabled();
  await connect(page);
  await expect.poll(() => page.evaluate(() => Reflect.get(window, "ethereum").request({ method: "eth_chainId" }))).toBe("0x515");
  await expect(page.getByText(/Not enough .*Get test tokens first/)).toBeVisible();

  await page.evaluate(() => Reflect.apply(Reflect.get(window, "rejectNextBalanceGuardWrite"), null, []));
  await page.getByRole("button", { name: "Get test tokens" }).click();
  await expect(page.getByText("The request was rejected in the wallet.")).toBeVisible();
  expect(await balanceOf(token0)).toBe(0n);
  await page.getByRole("button", { name: "Get test tokens" }).click();
  await expect(page.getByText(/Balance 100 /)).toBeVisible();
  expect(await balanceOf(token0)).toBe(100n * 10n ** 18n);
  expect(await balanceOf(token1)).toBe(100n * 10n ** 18n);

  const amount = page.getByLabel("Amount");
  await amount.fill("100");
  await expect(page.getByText("The pool cannot fill this amount. Enter a smaller amount.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Swap", exact: true })).toBeDisabled();
  await amount.fill("3");
  await page.getByRole("button", { name: "Swap", exact: true }).click();
  await expect(page.locator(".step.on")).toHaveCount(3);
  const first = await recordedSwap(page, manager, initial[0]);
  expect(first.amount0).toBe(-3n * 10n ** 18n);
  expect(await balanceOf(token0)).toBe(97n * 10n ** 18n);
  expect(await balanceOf(token1)).toBe(100n * 10n ** 18n + first.amount1);
  const worsening = await quote(true);
  const restoring = await quote(false);
  expect(worsening[0]).toBeGreaterThan(initial[0]);
  expect(restoring[0]).toBeLessThan(initial[0]);
  expect(worsening[1]).toBeGreaterThan(initial[1]);

  await page.getByLabel("Trade direction").selectOption("1");
  await amount.fill("2");
  await page.getByRole("button", { name: "Swap", exact: true }).click();
  await expect(page.locator(".step.on")).toHaveCount(3);
  const second = await recordedSwap(page, manager, restoring[0]);
  expect(second.amount1).toBe(-2n * 10n ** 18n);
  const afterRestore = await quote(true);
  expect(afterRestore[1]).toBeGreaterThan(initial[1]);
  expect(afterRestore[1]).toBeLessThan(worsening[1]);
  await page.getByRole("link", { name: "Analytics" }).click();
  await expect(page.getByText(/Recorded swap fee/)).toBeVisible();
  await page.getByRole("button", { name: "30d" }).click();
  await expect(page.getByText(/History available since/)).toBeVisible();
  await page.getByRole("link", { name: "Activity", exact: true }).click();
  await expect(page.locator(".activity a")).toHaveCount(2);
  await page.getByRole("link", { name: "Pool Settings", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pause to base fee" })).toBeDisabled();

  const adminContext = await browser.newContext();
  try {
    const admin = await adminContext.newPage();
    await installWallet(admin, owner, "0x515");
    await admin.goto(new URL("/settings", page.url()).href);
    await connect(admin);
    await admin.getByRole("button", { name: "Pause to base fee" }).click();
    await expect(admin.getByText("Status: Paused")).toBeVisible();
    expect(await quote(true)).toEqual([3000, afterRestore[1]]);
    expect(await quote(false)).toEqual([3000, afterRestore[1]]);
    await admin.getByRole("link", { name: "Dashboard" }).click();
    const weight = `${(Number(afterRestore[1]) / 1e16).toFixed(1)}%`;
    await expect(admin.locator("article").filter({ hasText: "Inventory balance" }).locator(".stat-value")).toContainText(weight);
    await expect(admin.getByText("Paused at base fee")).toBeVisible();

    await admin.getByRole("link", { name: "Strategies" }).click();
    await admin.getByLabel("Base fee (%)", { exact: true }).fill("0.35");
    await admin.getByRole("button", { name: "Save strategy" }).click();
    await expect.poll(async () => (await quote(true))[0]).toBe(3500);
    await admin.getByRole("link", { name: "Pool Settings", exact: true }).click();
    await admin.getByRole("button", { name: "Resume adaptive fees" }).click();
    await expect(admin.getByText("Status: Adaptive fees on")).toBeVisible();
    expect((await quote(true))[0]).toBeGreaterThan(3500);
    expect((await quote(false))[0]).toBeLessThan(3500);
  } finally {
    await adminContext.close();
  }
});
