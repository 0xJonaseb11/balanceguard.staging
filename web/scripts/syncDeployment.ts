import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPublicClient, http, isAddress, isAddressEqual, zeroAddress, type Address } from "viem";
import { unichainSepolia } from "viem/chains";
import { hookAbi, routerAbi } from "../lib/abi";
import { poolKeyId } from "../lib/poolKey";

const BROADCAST_PATH = resolve(__dirname, "../../broadcast/Deploy.s.sol/1301/run-latest.json");
const ENV_PATH = resolve(__dirname, "../.env.local");

type Deployment = {
  hook: Address;
  router: Address;
  seed: Address;
  deployBlock: bigint;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function entriesOf(record: Record<string, unknown>, key: string) {
  const value = record[key];
  if (!Array.isArray(value) || value.length === 0 || !value.every(isRecord)) {
    throw new Error(`The broadcast has no valid ${key}. Finish the deployment before syncing.`);
  }
  return value;
}

function deployedAddress(transactions: Record<string, unknown>[], contractName: string): Address {
  const deployments = transactions.filter((transaction) =>
    transaction.contractName === contractName && ["CREATE", "CREATE2"].includes(String(transaction.transactionType))
  );
  const address = deployments[0]?.contractAddress;
  if (deployments.length !== 1 || typeof address !== "string" || !isAddress(address) || address === zeroAddress) {
    throw new Error(`Expected one valid ${contractName} deployment.`);
  }
  return address;
}

function readDeployment(broadcastPath: string): Deployment {
  const broadcast: unknown = JSON.parse(readFileSync(broadcastPath, "utf8"));
  if (!isRecord(broadcast) || broadcast.chain !== unichainSepolia.id) {
    throw new Error(`Expected broadcast for chain ${unichainSepolia.id}.`);
  }
  const transactions = entriesOf(broadcast, "transactions");
  const receipts = entriesOf(broadcast, "receipts");
  if (Array.isArray(broadcast.pending) && broadcast.pending.length > 0) throw new Error("The broadcast has pending transactions.");
  const receiptsByHash = new Map(receipts.map((receipt) => [receipt.transactionHash, receipt]));
  for (const transaction of transactions) {
    if (typeof transaction.hash !== "string" || receiptsByHash.get(transaction.hash)?.status !== "0x1") {
      throw new Error(`Missing or failed receipt for ${transaction.function ?? transaction.contractName ?? "a deployment transaction"}.`);
    }
  }
  const hook = deployedAddress(transactions, "BalanceGuardHook");
  const seed = deployedAddress(transactions, "PoolSeed");
  const router = deployedAddress(transactions, "GuardRouter");
  const poolOpened = transactions.find((transaction) => transaction.contractAddress === seed
    && transaction.transactionType === "CALL" && String(transaction.function).startsWith("open("));
  const positionSet = transactions.some((transaction) => transaction.contractAddress === hook
    && transaction.transactionType === "CALL" && String(transaction.function).startsWith("setPosition("));
  const block = receiptsByHash.get(poolOpened?.hash)?.blockNumber;
  if (!positionSet || typeof block !== "string" || !/^0x[0-9a-f]+$/i.test(block)) {
    throw new Error("The broadcast is missing a completed pool initialization or position setup.");
  }
  return { hook, router, seed, deployBlock: BigInt(block) };
}

async function verifyWiring(deployment: Deployment, rpcUrl: string | undefined) {
  const client = createPublicClient({ chain: unichainSepolia, transport: http(rpcUrl) });
  if (await client.getChainId() !== unichainSepolia.id) throw new Error("The RPC chain ID does not match the broadcast.");
  const { hook, router, seed } = deployment;
  const [key, routerManager, hookManager, poolId, inventory, initializer] = await Promise.all([
    client.readContract({ address: router, abi: routerAbi, functionName: "poolKey" }),
    client.readContract({ address: router, abi: routerAbi, functionName: "POOL_MANAGER" }),
    client.readContract({ address: hook, abi: hookAbi, functionName: "POOL_MANAGER" }),
    client.readContract({ address: hook, abi: hookAbi, functionName: "poolId" }),
    client.readContract({ address: hook, abi: hookAbi, functionName: "inventory" }),
    client.readContract({ address: hook, abi: hookAbi, functionName: "POOL_INITIALIZER" }),
  ]);
  if (!isAddressEqual(key[4], hook) || !isAddressEqual(routerManager, hookManager)
    || !isAddressEqual(initializer, seed) || poolKeyId(key) !== poolId || inventory[2] === 0n) {
    throw new Error("The hook, seed, router, and initialized position do not match on chain.");
  }
}

async function main() {
  const broadcastPath = process.argv[2] ? resolve(process.argv[2]) : BROADCAST_PATH;
  const outputPath = process.argv[3] ? resolve(process.argv[3]) : ENV_PATH;
  const deployment = readDeployment(broadcastPath);
  const rpcUrl = process.env.NEXT_PUBLIC_RPC_URL || undefined;
  if (rpcUrl) {
    const url = URL.canParse(rpcUrl) ? new URL(rpcUrl) : undefined;
    if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password || /[\s#$]/.test(rpcUrl)) {
      throw new Error("NEXT_PUBLIC_RPC_URL must be a public HTTP(S) URL suitable for a single environment entry.");
    }
  }
  await verifyWiring(deployment, rpcUrl);
  const lines = [
    `NEXT_PUBLIC_HOOK_ADDRESS=${deployment.hook}`,
    `NEXT_PUBLIC_ROUTER_ADDRESS=${deployment.router}`,
    `NEXT_PUBLIC_DEPLOY_BLOCK=${deployment.deployBlock}`,
  ];
  if (rpcUrl) lines.push(`NEXT_PUBLIC_RPC_URL=${rpcUrl}`);
  const temporaryPath = `${outputPath}.${process.pid}.tmp`;
  try {
    writeFileSync(temporaryPath, lines.join("\n") + "\n", { flag: "wx" });
    renameSync(temporaryPath, outputPath);
  } finally {
    rmSync(temporaryPath, { force: true });
  }
  console.log(`Verified deployment and wrote ${outputPath}`);
}

void main().catch((error: unknown) => {
  const message = error instanceof Error && "shortMessage" in error ? error.shortMessage
    : error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
