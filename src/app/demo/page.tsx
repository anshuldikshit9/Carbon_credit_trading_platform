'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, Blocks, CheckCircle2, Download } from 'lucide-react';

type Receipt = {label:string; hash:string; block:number; gas:number; fee:string; payer:string};
type Run = {
  at:string; chainId:number; issuer:string; buyer:string; credit:string; token:string;
  remaining:number; sold:number; paid:string; receipts:Receipt[];
};

const storage = 'carbonx.hardhat.runs.v1';
function validRun(value:unknown):value is Run {
  const r=value as Run;
  return r?.chainId===31337 && typeof r.at==='string' && Number.isFinite(Date.parse(r.at)) &&
    [r.buyer,r.issuer,r.credit,r.token,r.paid].every(x=>typeof x==='string') &&
    r.sold===3 && r.remaining===7 && Array.isArray(r.receipts) && r.receipts.length===8 &&
    r.receipts.every(t=>t && typeof t.label==='string' && typeof t.hash==='string' &&
      typeof t.payer==='string' && typeof t.fee==='string' && Number.isInteger(t.block) && Number.isInteger(t.gas));
}

export default function Demo() {
  const [run,setRun] = useState<Run>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [history,setHistory] = useState<Run[]>([]);
  const [storageError,setStorageError] = useState('');
  useEffect(()=>{
    try {
      const data:unknown=JSON.parse(localStorage.getItem(storage) || '[]');
      if (!Array.isArray(data)) throw Error();
      const previous=data.filter(validRun).slice(0,10);
      setHistory(previous);
      setRun(previous[0]);
    } catch {setStorageError('Saved receipts could not be opened. You can still run the demo.');}
  },[]);
  function save(items:Run[]) {
    setHistory(items);
    setRun(items[0]);
    try {
      if (items.length) localStorage.setItem(storage,JSON.stringify(items));
      else localStorage.removeItem(storage);
      setStorageError('');
    } catch {setStorageError('Browser storage is unavailable. Download receipts to keep a copy.');}
  }
  async function start() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/chain-demo',{method:'POST',signal:AbortSignal.timeout(45000),headers:{'x-carbonx-demo':'run'}});
      const data = await response.json().catch(()=>null);
      if (!response.ok || !validRun(data)) throw new Error(data?.error || 'No complete receipt was returned. Please try again.');
      save([data,...history].slice(0,10));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to reach the demo. Please retry.');
    } finally { setBusy(false); }
  }
  return <div className="min-h-screen bg-[#091310] text-zinc-100 px-5 py-10">
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center justify-between text-emerald-300">
        <Link href="/" className="flex gap-2 font-semibold"><Blocks/> VerdiLedger</Link>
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
      {storageError && <p role="status" className="mb-4 text-amber-200">{storageError}</p>}
      {run && history.length>0 && <div className="mb-6 flex flex-wrap items-center gap-4">
        <label className="text-sm text-zinc-300">Recent runs in this browser
          <select className="ml-2 rounded-lg bg-zinc-800 px-3 py-2 text-white" value={run.at} disabled={busy}
            onChange={e=>setRun(history.find(item=>item.at===e.target.value))}>
            {history.map(item=><option key={item.at} value={item.at}>{new Date(item.at).toLocaleString()}</option>)}
          </select>
        </label>
        <button disabled={busy} className="text-sm text-zinc-400 underline" onClick={()=>{
          if(window.confirm('Remove all saved Hardhat receipts from this browser?')) save([]);
        }}>Clear history</button>
      </div>}
      {run ? <section aria-live="polite">
        <p className="flex items-center gap-2 text-emerald-300"><CheckCircle2 size={18}/> Hardhat run · chain {run.chainId} · {new Date(run.at).toLocaleString()}</p>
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
        <p className="text-sm text-zinc-400 mt-4">The temporary network has closed. This browser keeps up to 10 runs when storage is available. Download the JSON for a lasting copy. These hashes are local to this run.</p>
      </section> : <div className="grid sm:grid-cols-3 gap-6">
        {['Issue solar credits','Settle the purchase','Verify the offset'].map((title,i)=><div key={title} className="border-t border-white/20 pt-4">
          <p className="text-emerald-300 text-sm">0{i+1}</p><h2 className="font-semibold mt-2">{title}</h2>
          <p className="text-sm text-zinc-400 mt-2">{['Register Deccan Solar and mint 10 credits.','Check both balances and reject a second purchase of the same lot.','Confirm the offset token burns and inspect gas for all eight transactions.'][i]}</p>
        </div>)}
      </div>}
    </div>
  </div>;
}
