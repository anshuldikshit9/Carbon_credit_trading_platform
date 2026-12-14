"use client";

import Link from "next/link";
import { ConnectButton } from "thirdweb/react";
import { client } from "../app/client";

export default function MetaMaskConnect() {
  if (!client) return (
    <div className="rounded-lg border border-zinc-800 p-6">
      <Link href="/demo" className="font-semibold text-emerald-300">Run Hardhat demo →</Link>
      <p className="mt-2 text-sm text-zinc-400">Inspect a test purchase, contract addresses and gas receipts.</p>
    </div>
  );
  return (
    <div className="bg-zinc-900/50 border border-zinc-800 rounded-lg p-6">
      <h3 className="text-xl font-semibold text-zinc-100 mb-4">Connect Wallet</h3>
      <div className="space-y-4">
        <ConnectButton client={client} />
        <div className="text-xs text-zinc-400">
          <p>• Connect your MetaMask wallet</p>
          <p>• Access your carbon credit portfolio</p>
          <p>• Start trading and investing</p>
        </div>
      </div>
    </div>
  );
}