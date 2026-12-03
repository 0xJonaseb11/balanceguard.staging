"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { formatUnits, maxInt128, parseUnits, type Address } from "viem";
import { usePublicClient, useWriteContract } from "wagmi";
import { TradeSteps } from "@/components/TradeSteps";
import { routerAbi, tokenAbi } from "@/lib/abi";
import { txUrl, unichainSepolia } from "@/lib/chain";
import { formatFee } from "@/lib/feeCurve";
import { formatToken } from "@/lib/inventory";
import { useTransaction } from "@/lib/useTransaction";
import { useWalletStatus } from "@/lib/useWalletStatus";
import { walletErrorMessage } from "@/lib/walletError";
import type { ChainPool, PoolToken } from "@/state/useChainPool";
import { useGuard } from "@/state/guard";

const SLIPPAGE_BPS = 100n;
const AMOUNT_PATTERN = /^\d+(\.\d{1,18})?$/;

function parseAmount(value: string): { amountIn?: bigint; error?: string } {
  const trimmed = value.trim();
  if (!AMOUNT_PATTERN.test(trimmed)) return { error: "Enter an amount such as 1 or 2.5." };
  const amount = parseUnits(trimmed, 18);
  if (amount === 0n) return { error: "Enter an amount above zero." };
  if (amount > maxInt128) return { error: "Enter a smaller amount." };
  return { amountIn: amount };
}

function tradeBlocker(pool: ChainPool | undefined, connected: boolean, wrongChain: boolean): string | undefined {
  if (!pool) return "Reading the pool.";
  if (!pool.router) return "Set NEXT_PUBLIC_ROUTER_ADDRESS to trade against the pool.";
  if (!pool.token0 || !pool.token1) return "Reading the pool tokens.";
  if (!connected) return "Connect a wallet to trade.";
  if (wrongChain) return "Switch the wallet to Unichain Sepolia.";
  return undefined;
}

export function TradePanel() {
  const guard = useGuard();
  const pool = guard.pool;
  const wallet = useWalletStatus();
  const client = usePublicClient({ chainId: unichainSepolia.id });
  const write = useWriteContract();
  const tx = useTransaction();
  const [zeroForOne, setZeroForOne] = useState(true);
  const [amount, setAmount] = useState("1");
  const [step, setStep] = useState(0);
  const blocker = tradeBlocker(pool, wallet.connected, wallet.wrongChain);
  const tokenIn = zeroForOne ? pool?.token0 : pool?.token1;
  const tokenOut = zeroForOne ? pool?.token1 : pool?.token0;
  const directionFee = zeroForOne ? guard.quotes.zeroForOne : guard.quotes.oneForZero;
  const router = pool?.router;
  const { amountIn, error: amountError } = parseAmount(amount);
  const preview = useQuery({
    queryKey: ["trade-quote", router, zeroForOne, amountIn?.toString()],
    enabled: Boolean(client && router && amountIn && !tx.busy),
    refetchInterval: 12_000,
    retry: false,
    queryFn: async () => {
      if (!client || !router || !amountIn) throw new Error("The quote is not ready.");
      const { result } = await client.simulateContract({
        address: router,
        abi: routerAbi,
        functionName: "quoteExactIn",
        args: [zeroForOne, amountIn],
      });
      const discounted = (result * (10_000n - SLIPPAGE_BPS)) / 10_000n;
      return { expected: result, minimum: discounted > 0n ? discounted : 1n };
    },
  });
  const balanceError = wallet.ready && amountIn && tokenIn?.balance !== undefined && amountIn > tokenIn.balance
    ? `Not enough ${tokenIn.symbol}. Use Get test tokens first.`
    : undefined;

  async function approveIfNeeded(token: PoolToken, router: Address, account: Address, amountIn: bigint) {
    if ((token.allowance ?? 0n) >= amountIn) return;
    tx.setStatus(`Approve ${token.symbol} in your wallet`);
    await tx.confirm(
      write.mutateAsync({ account, chainId: unichainSepolia.id, address: token.address, abi: tokenAbi, functionName: "approve", args: [router, amountIn] }),
    );
  }

  function claimTokens() {
    const account = wallet.address;
    if (blocker || !account || !pool?.token0 || !pool.token1) return;
    const tokens = [pool.token0, pool.token1];
    void tx.run("Mint test tokens in your wallet", async () => {
      try {
        for (const token of tokens) {
          tx.setStatus(`Mint ${token.symbol} in your wallet`);
          await tx.confirm(write.mutateAsync({ account, chainId: unichainSepolia.id, address: token.address, abi: tokenAbi, functionName: "faucet" }));
        }
      } finally {
        await guard.refresh();
      }
    });
  }

  function trade() {
    const account = wallet.address;
    const quote = preview.data;
    if (blocker || balanceError || preview.error || !client || !router || !account || !tokenIn || !amountIn || !quote) return;
    setStep(0);
    void tx.run("Preparing the trade", async () => {
      try {
        await approveIfNeeded(tokenIn, router, account, amountIn);
        const swap = { account, address: router, abi: routerAbi, functionName: "swapExactIn", args: [zeroForOne, amountIn, quote.minimum] } as const;
        await client.simulateContract(swap);
        tx.setStatus("Confirm the trade in your wallet");
        setStep(1);
        await tx.confirm(write.mutateAsync({ ...swap, chainId: unichainSepolia.id }));
        setStep(2);
      } finally {
        await guard.refresh();
        await preview.refetch();
      }
      setStep(3);
    });
  }

  return (
    <article className="card">
      <div className="card-head">
        <div>
          <h2>Trade playground</h2>
          <p className="muted small">Swap against the live pool and watch the hook move the fee.</p>
        </div>
        <button className="ghost" type="button" disabled={Boolean(blocker) || tx.busy} onClick={claimTokens}>
          Get test tokens
        </button>
      </div>
      <div className="trade-row">
        <label className="field">
          Trade direction
          <select className="plain" value={zeroForOne ? "0" : "1"} disabled={tx.busy} onChange={(event) => setZeroForOne(event.target.value === "0")}>
            <option value="0">Sell {pool?.token0?.symbol ?? "token0"}</option>
            <option value="1">Sell {pool?.token1?.symbol ?? "token1"}</option>
          </select>
        </label>
        <label className="field">
          Amount
          <input inputMode="decimal" value={amount} disabled={tx.busy} onChange={(event) => setAmount(event.target.value)} />
        </label>
        <button className="primary" type="button" disabled={Boolean(blocker || balanceError || preview.error) || !preview.data || tx.busy} onClick={trade}>
          {tx.busy ? "Working" : "Run trade"}
        </button>
      </div>
      <p className="muted small">
        This direction pays {formatFee(directionFee)} now.
        {tokenIn?.balance !== undefined ? ` Balance ${formatToken(tokenIn.balance)} ${tokenIn.symbol}.` : ""}
        {tokenOut ? ` You receive ${tokenOut.symbol}.` : ""}
      </p>
      {preview.data && !preview.error && tokenOut ? (
        <p className="small">
          Expected output {formatUnits(preview.data.expected, 18)} {tokenOut.symbol}. Minimum received {formatUnits(preview.data.minimum, 18)} {tokenOut.symbol} at 1% slippage.
        </p>
      ) : null}
      {amountIn && preview.isLoading ? <p className="muted small">Getting a trade quote.</p> : null}
      {amountError || preview.error || balanceError ? (
        <p className="wallet-error small">{amountError ?? (preview.error ? walletErrorMessage(preview.error) : balanceError)}</p>
      ) : null}
      {blocker ? <p className="muted small">{blocker}</p> : null}
      {tx.status ? <p className="small">{tx.status}.</p> : null}
      {tx.error ? <p className="wallet-error small">{tx.error}</p> : null}
      {tx.hash ? (
        <p className="small">
          <a className="link" href={txUrl(tx.hash)} target="_blank" rel="noreferrer">Last transaction</a>
        </p>
      ) : null}
      <TradeSteps step={step} />
    </article>
  );
}
