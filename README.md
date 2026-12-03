# balanceguard

BalanceGuard is a Uniswap v4 hook and dashboard for a single Unichain Sepolia pool. Before each swap, the hook prices the trade from the spot value of its tracked liquidity position, including accrued fees. The direction that initially moves inventory away from its target pays a higher fee. The direction that initially moves inventory back pays less. Trade size and market activity can still move inventory past the target.

Balanced Growth defaults to a 50% token0 value target and a 0.30% base fee, with a 0.05% floor and a 0.50% cap. The dashboard highlights the 45% to 55% monitoring band. Fees adjust within the band too. Pausing applies the base fee in both directions while the dashboard continues to show measured inventory.

## Previous Unichain Sepolia deployment

Chain ID 1301. Deploy block [68336438](https://sepolia.uniscan.xyz/block/68336438). These addresses are retained as deployment history. Deploy the contracts from this checkout and use the resulting addresses for the current dashboard and its router quotes.

| Contract | Address |
| --- | --- |
| BalanceGuardHook | [0x4d36E194e907988F088f4315627E0428b9486080](https://sepolia.uniscan.xyz/address/0x4d36E194e907988F088f4315627E0428b9486080) |
| GuardRouter | [0xdEF7d174642f3396d5af181dC9A602859db49586](https://sepolia.uniscan.xyz/address/0xdEF7d174642f3396d5af181dC9A602859db49586) |
| PoolSeed | [0xcF8e0CeFeeCa887af0d1421896FB8bAF0697101b](https://sepolia.uniscan.xyz/address/0xcF8e0CeFeeCa887af0d1421896FB8bAF0697101b) |
| GTB token0 | [0x025E35cB1AFE15BA3890fbd08D22195fAf18a1b1](https://sepolia.uniscan.xyz/address/0x025E35cB1AFE15BA3890fbd08D22195fAf18a1b1) |
| GTA token1 | [0x5d46F24109fF5E0f8ef50913Fc673b8CAf30587d](https://sepolia.uniscan.xyz/address/0x5d46F24109fF5E0f8ef50913Fc673b8CAf30587d) |
| PoolManager (Uniswap v4) | [0x00B036B58a818B1BC34d502D3fE730Db729e62AC](https://sepolia.uniscan.xyz/address/0x00B036B58a818B1BC34d502D3fE730Db729e62AC) |

## Layout

- `contracts/` contains the Foundry project. `BalanceGuardHook` binds to one pool and applies the strategy. `Inventory` computes the position’s token amounts and value shares. `PoolSeed` initializes and funds the pool. `GuardRouter` previews and executes full exact-input swaps with minimum-output protection. Each `GuardToken` faucet mints 100 test tokens.
- `web/` contains the Next.js dashboard. Live balances and quotes come from the contracts. The analytics chart shows recorded swap fees and estimates historical inventory from the current position range and historical swap prices. The history view reports its coverage and retains up to 250 swaps across the most recent 50,000 blocks.

## Test

Install Foundry, use Node.js 22, and initialize the pinned dependencies from the repo root.

```bash
git submodule update --init --recursive
forge test
cd web
npm ci
npm run check:fee
npx playwright install chromium
npm run test:e2e
```

The end-to-end suite starts a disposable Anvil chain and deploys a real v4 PoolManager and BalanceGuard. It checks that deployment sync rejects an incomplete broadcast, then runs production builds in scenario and live modes. The browser connects through an injected test wallet and sends actual localhost transactions for faucet claims, approvals, swaps, pause, strategy updates, and resume. It also checks the displayed fees against on-chain receipts. Set `BALANCEGUARD_E2E_CHANNEL=chrome` to use an installed Chrome instead of Playwright’s Chromium.

Run the fork suite separately against the pinned Unichain Sepolia block:

```bash
UNICHAIN_SEPOLIA_RPC_URL=https://sepolia.unichain.org forge test --match-contract BalanceGuardForkTest
```

## Deploy to Unichain Sepolia

Copy `.env.example` to `.env` and set `PRIVATE_KEY` for the funded testnet deployer. The deployer becomes the strategy manager. The script creates the seeder, mines the hook’s CREATE2 address, deploys both faucet tokens, initializes the dynamic-fee pool, and deploys the router.

```bash
forge script contracts/script/Deploy.s.sol --rpc-url https://sepolia.unichain.org --broadcast
cd web
npm run sync:deployment
```

Sync requires successful receipts for the complete broadcast and checks the pool, hook, router, and seeded position on the configured chain before writing `web/.env.local`.

## Dashboard

```bash
cd web
npm ci
npm run dev
```

Open http://localhost:3000. Without deployment variables the dashboard runs a local simulation. With a synced deployment it reads the live pool.

1. Connect a browser wallet and switch to Unichain Sepolia. Fund the wallet with testnet ETH for gas.
2. Choose **Get test tokens** and confirm one faucet transaction for each token.
3. Choose a direction and amount. Review expected output and minimum received, then select **Run trade**. Approve the requested amount if the router needs allowance, then confirm the swap.
4. Check the balance, directional fees, and swap receipt in Activity. An amount the pool cannot fill is rejected in the preview.
5. Use the deployer wallet to edit strategy parameters in **Strategies** and pause or resume adaptive fees in **Pool Settings**.

## Host on Vercel

Set the project root to `web`. Copy `NEXT_PUBLIC_HOOK_ADDRESS`, `NEXT_PUBLIC_ROUTER_ADDRESS`, and `NEXT_PUBLIC_DEPLOY_BLOCK` from the verified environment file into Vercel, then rebuild. These values are compiled into the frontend, so update them together after each deployment. The default RPC is Unichain Sepolia. If setting `NEXT_PUBLIC_RPC_URL`, use a browser-accessible endpoint intended for public use.

## Local fork with a browser wallet

```bash
anvil --fork-url https://sepolia.unichain.org --chain-id 1301
```

In a second terminal, deploy with an Anvil account key:

```bash
FOUNDRY_BROADCAST=broadcast/local FOUNDRY_CACHE_PATH=cache/local PRIVATE_KEY=<anvil-account-key> \
  forge script contracts/script/Deploy.s.sol --rpc-url http://127.0.0.1:8545 --broadcast
cd web
NEXT_PUBLIC_RPC_URL=http://127.0.0.1:8545 npm run sync:deployment -- ../broadcast/local/Deploy.s.sol/1301/run-latest.json
npm run dev
```

Configure localhost RPC on chain ID 1301 in the test wallet and import an Anvil account. The local fork and public testnet share a chain ID, so check the wallet RPC before submitting. To switch the dashboard back to public testnet, sync from the public broadcast and rebuild.
