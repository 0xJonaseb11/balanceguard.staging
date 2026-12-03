"use client";

import { useGuard } from "@/state/guard";
import { deploymentError } from "@/lib/chain";

export function ChainNotice() {
  const guard = useGuard();
  if (guard.mode === "scenario") {
    return (
      <p className="notice small">
        Simulation mode uses a sample position and a fixed price. Trades run in your browser.
      </p>
    );
  }
  if (guard.error) {
    return (
      <div className="notice error small">
        Could not refresh live pool data. {guard.error}{" "}
        {!deploymentError ? <button className="ghost" type="button" onClick={() => void guard.refresh()}>Retry</button> : null}
      </div>
    );
  }
  if (!guard.ready) {
    return <p className="notice small">Reading the hook on Unichain Sepolia.</p>;
  }
  return null;
}
