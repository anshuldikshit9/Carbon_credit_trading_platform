"use client";

import Link from "next/link";
import { ConnectButton } from "thirdweb/react";
import { client } from "../app/client";

export default function WalletPanel() {
  if (!client) return (
    <div className="rounded-lg border border-zinc-800 p-6">
      <Link href="/wallet" className="font-semibold text-emerald-300">Open CXC wallet →</Link>
      <p className="mt-2 text-sm text-zinc-400">Trade simulated credits and view your transaction history.</p>
    </div>
  );
  return (
    <div className="bg-zinc-900/50 border border-zinc-800 rounded-lg p-6">
      <h3 className="text-xl font-semibold text-zinc-100 mb-4">Wallet Connection</h3>
      <div className="space-y-4">
        <ConnectButton client={client} />
        <p className="text-zinc-400 text-sm">
          Connect your wallet to start trading carbon credits and managing your portfolio.
        </p>
      </div>
    </div>
  );
}
