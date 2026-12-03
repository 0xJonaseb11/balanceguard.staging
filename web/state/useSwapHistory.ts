"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Address, Hash, Hex } from "viem";
import { usePublicClient } from "wagmi";
import { swapEvent } from "@/lib/abi";
import { deployBlock, unichainSepolia } from "@/lib/chain";

const LOOKBACK_BLOCKS = 50_000n;
const PAGE_SIZE = 1_000n;
const PARALLEL_PAGES = 4;
const REORG_BLOCKS = 12n;
const MAX_SWAPS = 250;

export type SwapRecord = {
  id: string;
  txHash: Hash;
  blockNumber: bigint;
  timestamp: number;
  zeroForOne: boolean;
  amountIn: bigint;
  fee: number;
  sqrtPriceX96: bigint;
};

export type SwapHistory = {
  latestBlock: bigint;
  coverageBlock: bigint;
  coverageStartSeconds: number;
  nowSeconds: number;
  swaps: SwapRecord[];
};

function laterBlock(a: bigint, b: bigint): bigint {
  return a > b ? a : b;
}

export function useSwapHistory(manager: Address | undefined, poolId: Hex | undefined) {
  const client = usePublicClient({ chainId: unichainSepolia.id });
  const cache = useQueryClient();
  const queryKey = ["swaps", manager, poolId] as const;
  return useQuery({
    queryKey,
    enabled: Boolean(client && manager && poolId && deployBlock !== undefined),
    refetchInterval: 15_000,
    queryFn: async ({ signal }): Promise<SwapHistory> => {
      if (!client || !manager || !poolId || deployBlock === undefined) throw new Error("Pool history is not configured.");
      const latest = await client.getBlock();
      if (latest.number < deployBlock) throw new Error("The RPC is behind the configured deployment block.");
      const previous = cache.getQueryData<SwapHistory>(queryKey);
      const windowStart = laterBlock(deployBlock, latest.number - LOOKBACK_BLOCKS + 1n);
      const reuse = previous && previous.latestBlock <= latest.number;
      const fromBlock = reuse ? laterBlock(windowStart, previous.latestBlock - REORG_BLOCKS + 1n) : windowStart;
      const retained = reuse ? previous.swaps.filter((swap) => swap.blockNumber >= windowStart && swap.blockNumber < fromBlock) : [];
      const latestLogs = [];
      let truncated = false;
      for (let start = fromBlock; start <= latest.number;) {
        signal.throwIfAborted();
        const pages = [];
        for (let index = 0; index < PARALLEL_PAGES && start <= latest.number; index++) {
          const end = start + PAGE_SIZE - 1n;
          pages.push(client.getLogs({
            address: manager,
            event: swapEvent,
            args: { id: poolId },
            fromBlock: start,
            toBlock: end < latest.number ? end : latest.number,
            strict: true,
          }));
          start += PAGE_SIZE;
        }
        for (const logs of await Promise.all(pages)) {
          if (latestLogs.length + logs.length > MAX_SWAPS) truncated = true;
          latestLogs.push(...logs.slice(-MAX_SWAPS));
          if (latestLogs.length > MAX_SWAPS) latestLogs.splice(0, latestLogs.length - MAX_SWAPS);
        }
      }
      const fetched = latestLogs;
      const droppedRecords = truncated || retained.length + latestLogs.length > MAX_SWAPS;
      const kept = retained.slice(Math.max(0, retained.length + fetched.length - MAX_SWAPS));
      const oldestKeptBlock = kept[0]?.blockNumber ?? fetched[0]?.blockNumber;
      const coverageBlock = oldestKeptBlock !== undefined && droppedRecords
        ? oldestKeptBlock
        : reuse ? laterBlock(windowStart, previous.coverageBlock) : windowStart;
      const times = new Map<bigint, number>([[latest.number, Number(latest.timestamp)]]);
      if (reuse && previous.coverageBlock === coverageBlock && coverageBlock < fromBlock) {
        times.set(coverageBlock, previous.coverageStartSeconds);
      }
      for (const swap of kept) times.set(swap.blockNumber, swap.timestamp);
      const needed = [...new Set([coverageBlock, ...fetched.map((log) => log.blockNumber)])].filter((block) => !times.has(block));
      for (let index = 0; index < needed.length; index += 10) {
        signal.throwIfAborted();
        await Promise.all(needed.slice(index, index + 10).map(async (blockNumber) => {
          const block = await client.getBlock({ blockNumber });
          times.set(blockNumber, Number(block.timestamp));
        }));
      }
      const swaps = [...kept, ...fetched.map((log): SwapRecord => ({
        id: `${log.transactionHash}-${log.logIndex}`,
        txHash: log.transactionHash,
        blockNumber: log.blockNumber,
        timestamp: times.get(log.blockNumber)!,
        zeroForOne: log.args.amount0 < 0n,
        amountIn: log.args.amount0 < 0n ? -log.args.amount0 : -log.args.amount1,
        fee: log.args.fee,
        sqrtPriceX96: log.args.sqrtPriceX96,
      }))];
      return {
        latestBlock: latest.number,
        coverageBlock,
        coverageStartSeconds: times.get(coverageBlock)!,
        nowSeconds: Number(latest.timestamp),
        swaps,
      };
    },
  });
}
