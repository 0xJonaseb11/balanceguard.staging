#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
repo_root="$PWD"
scratch="$(mktemp -d "${TMPDIR:-/tmp}/balanceguard-e2e.XXXXXX")"
anvil_pid=
if [[ -f web/next-env.d.ts ]]; then cp -p web/next-env.d.ts "$scratch/next-env.d.ts"; fi
cleanup() {
  if [[ -n "$anvil_pid" ]]; then kill "$anvil_pid" 2>/dev/null || true; fi
  if [[ -f "$scratch/next-env.d.ts" ]]; then
    cp -p "$scratch/next-env.d.ts" "$repo_root/web/next-env.d.ts"
  else
    rm -f "$repo_root/web/next-env.d.ts"
  fi
  rm -rf "$scratch"
}
trap cleanup EXIT

rpc_port="${BALANCEGUARD_RPC_PORT:-18546}"
export BALANCEGUARD_WEB_PORT="${BALANCEGUARD_WEB_PORT:-13003}"
for port in "$rpc_port" "$BALANCEGUARD_WEB_PORT"; do
  if [[ ! "$port" =~ ^[1-9][0-9]{0,4}$ ]] || (( port > 65535 )); then
    echo "Expected valid localhost ports for Anvil and Next.js." >&2
    exit 1
  fi
done
export NEXT_PUBLIC_RPC_URL="http://127.0.0.1:$rpc_port"
export BALANCEGUARD_E2E=1
export NEXT_TELEMETRY_DISABLED=1
export FOUNDRY_CACHE_PATH="$scratch/cache"
export FOUNDRY_OUT="$scratch/out"

wallets="$(cast wallet new-mnemonic --accounts 2 --json | node -e '
  const { mnemonic, accounts: [owner, trader] } = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
  console.log([mnemonic, owner.address, owner.private_key, trader.address].join("\n"));
')"
{
  IFS= read -r mnemonic
  IFS= read -r BALANCEGUARD_E2E_OWNER
  IFS= read -r deployer_key
  IFS= read -r BALANCEGUARD_E2E_TRADER
} <<< "$wallets"
unset wallets
export BALANCEGUARD_E2E_OWNER BALANCEGUARD_E2E_TRADER
anvil --host 127.0.0.1 --port "$rpc_port" --chain-id 1301 --mnemonic "$mnemonic" --silent >"$scratch/anvil.log" 2>&1 &
anvil_pid=$!
unset mnemonic
for attempt in {1..30}; do
  if ! kill -0 "$anvil_pid" 2>/dev/null; then cat "$scratch/anvil.log" >&2; exit 1; fi
  if cast chain-id --rpc-url "$NEXT_PUBLIC_RPC_URL" >/dev/null 2>&1; then break; fi
  sleep 0.2
done
if [[ "$(cast chain-id --rpc-url "$NEXT_PUBLIC_RPC_URL")" != 1301 ]]; then
  echo "The disposable Anvil chain did not start with chain ID 1301." >&2
  exit 1
fi

POOL_MANAGER_ADDRESS="$(forge create lib/v4-core/src/PoolManager.sol:PoolManager \
  --offline --broadcast --rpc-url "$NEXT_PUBLIC_RPC_URL" --unlocked --from "$BALANCEGUARD_E2E_OWNER" --constructor-args "$BALANCEGUARD_E2E_OWNER" \
  | node -e 'const output = require("node:fs").readFileSync(0, "utf8"); const address = output.match(/Deployed to: (0x[0-9a-f]{40})/i)?.[1]; if (!address) throw new Error(output); console.log(address)')"
FOUNDRY_BROADCAST="$scratch/broadcast" POOL_MANAGER_ADDRESS="$POOL_MANAGER_ADDRESS" PRIVATE_KEY="$deployer_key" forge script contracts/script/Deploy.s.sol \
  --offline --no-storage-caching --rpc-url "$NEXT_PUBLIC_RPC_URL" --broadcast
unset deployer_key

cd web
broadcast="$scratch/broadcast/Deploy.s.sol/1301/run-latest.json"
npm run sync:deployment -- "$broadcast" "$scratch/web.env"

node -e '
  const fs = require("node:fs");
  const broadcast = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  broadcast.receipts.pop();
  fs.writeFileSync(process.argv[2], JSON.stringify(broadcast));
' "$broadcast" "$scratch/partial.json"
cp "$scratch/web.env" "$scratch/original.env"
if node dist-scripts/scripts/syncDeployment.js "$scratch/partial.json" "$scratch/web.env" >"$scratch/sync-error" 2>&1; then
  echo "Deployment sync accepted a partial broadcast." >&2
  exit 1
fi
grep -q 'Missing or failed receipt' "$scratch/sync-error"
cmp "$scratch/original.env" "$scratch/web.env"
echo "Verified deployment sync rejects incomplete receipts and preserves the previous configuration."
if NEXT_PUBLIC_RPC_URL="$NEXT_PUBLIC_RPC_URL"$'\n' node dist-scripts/scripts/syncDeployment.js \
  "$broadcast" "$scratch/web.env" >"$scratch/sync-error" 2>&1; then
  echo "Deployment sync accepted a multiline RPC URL." >&2
  exit 1
fi
grep -q 'single environment entry' "$scratch/sync-error"
cmp "$scratch/original.env" "$scratch/web.env"
cast rpc anvil_mine 0x3e8 --rpc-url "$NEXT_PUBLIC_RPC_URL" >/dev/null

# Empty shell values override a developer's local deployment during this build.
(
  export NEXT_PUBLIC_HOOK_ADDRESS= NEXT_PUBLIC_ROUTER_ADDRESS= NEXT_PUBLIC_DEPLOY_BLOCK=
  npm run build
  npx --no-install playwright test e2e/scenario.spec.ts
)

unset NEXT_PUBLIC_HOOK_ADDRESS NEXT_PUBLIC_ROUTER_ADDRESS NEXT_PUBLIC_DEPLOY_BLOCK
run_with_deployment() {
  node -e '
    const { spawnSync } = require("node:child_process");
    const [envFile, ...args] = process.argv.slice(1);
    process.loadEnvFile(envFile);
    const result = spawnSync(process.execPath, args, { stdio: "inherit", shell: false });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  ' "$scratch/web.env" "$@"
}
run_with_deployment ./node_modules/next/dist/bin/next build
run_with_deployment ./node_modules/.bin/playwright test e2e/live.spec.ts
