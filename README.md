# BalanceGuard

[Live dashboard](https://balanceguard.vercel.app)

**Inventory-aware swap fees for Uniswap v4 on Unichain Sepolia.**

A fixed-fee pool charges the same rate in both directions, even when one trade would worsen an inventory imbalance and the reverse trade would help correct it. BalanceGuard uses the swap fee to create a price incentive for trades that move a tracked liquidity position closer to its target allocation.

## How it works

1. **Measure the position.** Before a swap, the hook reads the tracked position’s token amounts and accrued fees. It converts both sides to a common value using the pool’s spot price and calculates token0’s share.
2. **Price the direction.** If token0 is above target, selling token0 into the pool increases the imbalance, so the hook raises that fee. Selling token1 into the pool moves inventory toward the target, so the hook discounts that fee. The directions reverse when token0 is below target.
3. **Apply the fee on-chain.** The adjustment grows with the distance from target and stays within the strategy’s fee bounds. The hook returns the fee to Uniswap v4’s PoolManager before execution, so the policy applies at the pool level. [Hook](contracts/src/BalanceGuardHook.sol) · [Fee curve](contracts/src/libraries/FeeCurve.sol)

The default **Balanced Growth** strategy targets a **50% token0 value share**, with a **0.30% base fee** and bounds of **0.05% to 0.50%**. At a **52.1%** token0 share, for example, the default quotes are **0.35%** to sell token0 and **0.25%** to sell token1. Quotes use the inventory before the swap, so a large trade can overshoot the target.

## What to look for in the dashboard

- **Directional quotes.** Compare the fee for each swap direction at the same inventory weight. After a swap moves the position farther from target, the difference between the quotes grows until the fee bounds apply.
- **Swap and receipt.** The router executes exact-input swaps with minimum-output protection. **Activity** links each live swap to its transaction and displays the fee recorded by the PoolManager. The analytics chart labels historical inventory as estimated. [Router](contracts/src/GuardRouter.sol)
- **Strategy controls.** The manager can tune the target, base fee, bounds, and sensitivity. Pausing adaptive pricing brings both directions back to the base fee while the dashboard continues to show the position’s measured inventory.

Foundry covers the fee curve, inventory math, and contract behavior on a pinned Unichain Sepolia fork. Browser tests exercise wallet connection, faucet claims, swaps in both directions, and manager controls against a local v4 PoolManager. [Contract tests](contracts/test) · [Browser tests](web/e2e)

## Deployed contracts

Unichain Sepolia · Chain ID **1301** · [Deployment block 68336438](https://sepolia.uniscan.xyz/block/68336438)

| Contract | Address |
| --- | --- |
| BalanceGuardHook | [0x4d36E194e907988F088f4315627E0428b9486080](https://sepolia.uniscan.xyz/address/0x4d36E194e907988F088f4315627E0428b9486080) |
| GuardRouter | [0xdEF7d174642f3396d5af181dC9A602859db49586](https://sepolia.uniscan.xyz/address/0xdEF7d174642f3396d5af181dC9A602859db49586) |
| PoolSeed | [0xcF8e0CeFeeCa887af0d1421896FB8bAF0697101b](https://sepolia.uniscan.xyz/address/0xcF8e0CeFeeCa887af0d1421896FB8bAF0697101b) |
| GTB token0 | [0x025E35cB1AFE15BA3890fbd08D22195fAf18a1b1](https://sepolia.uniscan.xyz/address/0x025E35cB1AFE15BA3890fbd08D22195fAf18a1b1) |
| GTA token1 | [0x5d46F24109fF5E0f8ef50913Fc673b8CAf30587d](https://sepolia.uniscan.xyz/address/0x5d46F24109fF5E0f8ef50913Fc673b8CAf30587d) |
| PoolManager (Uniswap v4) | [0x00B036B58a818B1BC34d502D3fE730Db729e62AC](https://sepolia.uniscan.xyz/address/0x00B036B58a818B1BC34d502D3fE730Db729e62AC) |
