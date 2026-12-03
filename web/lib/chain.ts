import { defineChain, isAddress, zeroAddress, type Address, type Hash } from "viem";
import { unichainSepolia as unichainSepoliaBase } from "viem/chains";

const rpcOverride = process.env.NEXT_PUBLIC_RPC_URL;
export const isLocalRpc = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::|\/|$)/i.test(rpcOverride ?? "");

export const unichainSepolia = rpcOverride
  ? defineChain({ ...unichainSepoliaBase, rpcUrls: { default: { http: [rpcOverride] } } })
  : unichainSepoliaBase;

function readAddress(value: string | undefined): Address | undefined {
  if (!value || !isAddress(value) || value === zeroAddress) return undefined;
  return value;
}

function readBlock(value: string | undefined): bigint | undefined {
  if (!value || !/^\d+$/.test(value)) return undefined;
  return BigInt(value);
}

export const hookAddress = readAddress(process.env.NEXT_PUBLIC_HOOK_ADDRESS);

export const routerAddress = readAddress(process.env.NEXT_PUBLIC_ROUTER_ADDRESS);

export const deployBlock = readBlock(process.env.NEXT_PUBLIC_DEPLOY_BLOCK);

const suppliedDeployment = Boolean(
  process.env.NEXT_PUBLIC_HOOK_ADDRESS || process.env.NEXT_PUBLIC_ROUTER_ADDRESS || process.env.NEXT_PUBLIC_DEPLOY_BLOCK,
);
export const deploymentError = suppliedDeployment && (!hookAddress || !routerAddress || deployBlock === undefined)
  ? "The live deployment needs a valid hook address, router address, and deployment block."
  : undefined;

export function addressUrl(address: Address): string {
  return `${unichainSepolia.blockExplorers.default.url}/address/${address}`;
}

export function txUrl(hash: Hash): string {
  return `${unichainSepolia.blockExplorers.default.url}/tx/${hash}`;
}

export function shortAddress(value: string): string {
  return `${value.slice(0, 6)}...${value.slice(-4)}`;
}
