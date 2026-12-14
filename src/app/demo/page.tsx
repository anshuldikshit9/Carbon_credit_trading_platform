'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, Blocks, CheckCircle2, Download } from 'lucide-react';

type Receipt = {label:string; hash:string; block:number; gas:number; fee:string; payer:string};
type Run = {
  at:string; chainId:number; issuer:string; buyer:string; credit:string; token:string;
  remaining:number; sold:number; paid:string; receipts:Receipt[];
};

export default function Demo() {
  const [run,setRun] = useState<Run>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function start() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/chain-demo',{method:'POST',headers:{'x-carbonx-demo':'run'}});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setRun(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to reach the demo. Please retry.');
    } finally { setBusy(false); }
  }
  return <main className="min-h-screen bg-[#091310] text-zinc-100 px-5 py-10">
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center justify-between text-emerald-300">
        <Link href="/" className="flex gap-2 font-semibold"><Blocks/> CarbonX</Link>
        <Link href="/wallet">CXC wallet ↗</Link>
      </div>
      <div className="my-10 rounded-3xl border border-emerald-200/20 bg-gradient-to-br from-emerald-900/50 to-transparent p-6 sm:p-10">
        <p className="uppercase tracking-widest text-xs text-emerald-200">Hardhat · Temporary network</p>
        <h1 className="text-4xl sm:text-5xl tracking-tight font-semibold mt-4">Trace a carbon trade</h1>
        <p className="my-5 max-w-xl text-zinc-300">Deploy two Solidity contracts, buy 3 of 10 solar credits and retire a separate offset token. Each run starts fresh with test ETH and leaves your CXC wallet unchanged.</p>
        <button disabled={busy} onClick={start} className="flex gap-3 items-center bg-emerald-300 hover:bg-emerald-200 text-emerald-950 font-semibold rounded-xl px-5 py-3 disabled:opacity-60">
          {busy?'Executing contracts…':run?'Run again':'Run Hardhat demo'} <ArrowRight size={18}/>
        </button>
        {error && <p role="alert" className="mt-4 text-amber-200">{error}</p>}
      </div>
      {run ? <section aria-live="polite">
        <p className="flex items-center gap-2 text-emerald-300"><CheckCircle2 size={18}/> Verified on chain {run.chainId} · {new Date(run.at).toLocaleString()}</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-6">
          {[['Issuer credits',run.remaining],['Buyer credits',run.sold],['Test ETH paid',run.paid],['Total gas',run.receipts.reduce((s,r)=>s+r.gas,0).toLocaleString()]].map(([name,value])=>
            <div key={name} className="rounded-2xl p-4 bg-white/5"><p className="text-sm text-zinc-400">{name}</p><p className="text-xl mt-2 font-semibold">{value}</p></div>)}
        </div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xl font-semibold">Receipts</h2>
          <a className="flex gap-2 items-center text-emerald-300" download="carbonx-receipts.json" href={'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(run,null,2))}><Download size={16}/> Save JSON</a>
        </div>
        {run.receipts.map(r=><details key={r.hash} className="border-t border-white/10 py-4">
          <summary className="cursor-pointer"><span className="text-zinc-500 mr-2">#{r.block}</span>{r.label} <span className="block sm:float-right text-emerald-200 tabular-nums">{r.gas.toLocaleString()} gas</span></summary>
          <p className="mt-3 text-sm">{r.payer} paid {r.fee} test ETH in gas</p>
          <code className="text-xs break-all text-zinc-400">{r.hash}</code>
        </details>)}
        <details className="mt-5 p-5 rounded-xl bg-white/5"><summary className="cursor-pointer">Wallet and contract addresses</summary>
          {(['issuer','buyer','credit','token'] as const).map(k=><p key={k} className="mt-2 capitalize">{k} <code className="normal-case break-all text-xs">{run[k]}</code></p>)}
        </details>
        <p className="text-sm text-zinc-400 mt-4">The temporary network has closed. Save the receipts before leaving this page. These hashes are local to this run.</p>
      </section> : <div className="grid sm:grid-cols-3 gap-6">
        {['Issue solar credits','Settle the purchase','Verify the offset'].map((title,i)=><div key={title} className="border-t border-white/20 pt-4">
          <p className="text-emerald-300 text-sm">0{i+1}</p><h2 className="font-semibold mt-2">{title}</h2>
          <p className="text-sm text-zinc-400 mt-2">{['Register Deccan Solar and mint 10 credits.','Check both balances and reject a second purchase of the same lot.','Confirm the offset token burns and inspect gas for all eight transactions.'][i]}</p>
        </div>)}
      </div>}
    </div>
  </main>;
}
