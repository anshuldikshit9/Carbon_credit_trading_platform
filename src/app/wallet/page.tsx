'use client';

import Link from 'next/link';
import { useEffect, useState, useRef } from 'react';
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, ArrowRight, BadgeCheck, Check, ChevronDown, CircleDollarSign, ExternalLink, Flame, Leaf, RefreshCw, Sun, Trees, Wind, WalletCards } from 'lucide-react';
import { account, guest, guestTrade, projects, quote, storageKey, type Action, type Entry, type Order, type Project, type Wallet } from './ledger';
import type { inspectWallet } from './chain';
import { staff } from '@/lib/staff';
import './wallet.css';

const assets = Object.keys(projects) as Project[];
const actions: Action[] = ['buy','sell','retire'];
const icons = {solar:Sun,forest:Trees,wind:Wind};
const label = {buy:'Purchase', sell:'Sale',retire:'Retirement',grant:'Opening grant'};
const fmt = (n:number)=>n.toLocaleString('en-US');
const message = (e:unknown)=>e instanceof Error?e.message:'Request failed. Please retry.';
const date = (s:string|number)=>new Date(s).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'});
const panel='rounded-3xl border border-white/10 bg-[#111716] p-5 sm:p-6';
const btn='rounded-xl px-4 py-3 text-sm font-semibold bg-emerald-300 text-[#062721] hover:bg-emerald-200 disabled:opacity-40';
const short=(id:string)=>id.length>16?id.slice(0,8)+'…'+id.slice(-6):id;

function Asset({asset}:{asset:Project}){
  const Icon=icons[asset];
  return <span className={'cx-asset '+asset}><Icon size={21}/></span>;
}

function Receipt({entry:e}:{entry:Entry}){
  const Icon=e.action==='retire'?Leaf:e.delta<0?ArrowUpRight:ArrowDownLeft;
  const name=e.project?projects[e.project].name:'CXC wallet';
  return <details className="border-t border-white/10 py-4">
    <summary className="flex cursor-pointer items-center gap-3">
      <span className="rounded-full bg-white/5 p-2 text-emerald-200"><Icon size={19}/></span>
      <div className="flex-1"><strong>{label[e.action]}</strong><div className="text-xs text-zinc-400">{name} · {date(e.at)}</div></div>
      <span className={e.delta>=0?'text-emerald-300':'text-white'}>{e.delta>0?'+':''}{fmt(e.delta)} CXC</span><ChevronDown size={16}/>
    </summary>
    <div className="mt-4 space-y-2 rounded-xl bg-black/20 p-4 text-sm">
      <div className="cx-pair"><span>Receipt ID</span><code className="break-all">{e.id}</code></div>
      {e.quantity>0 && <div className="cx-pair"><span>Credits</span>{fmt(e.quantity)} tCO₂e</div>}
      <div className="cx-pair"><span>Demo fee</span>{e.fee} CXC</div>
      <div className="cx-pair"><span>Network gas</span>None · simulated</div>
      <div className="cx-pair"><span>Cash after transaction</span>{fmt(e.balance)} CXC</div>
      {e.risk && <div className="cx-pair"><span>Model risk estimate</span>{e.risk}</div>}
      {e.hash && <p className="text-xs text-zinc-400 break-all">Ledger signature · {e.hash}</p>}
      {e.action==='retire' && <button className="text-emerald-300 underline" onClick={()=>{
        const content=['VERDILEDGER • SIMULATED RETIREMENT',name,fmt(e.quantity)+' tCO₂e',e.at,'Receipt '+e.id,'No verified offset or environmental claim.',e.hash||'Browser demo'].join('\n');
        const url=URL.createObjectURL(new Blob([content],{type:'text/plain'}));
        const a=document.createElement('a'); a.href=url;a.download='retirement-'+e.id+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      }}>Download simulated certificate</button>}
    </div>
  </details>;
}

function MetaMask(){
  const [data,setData]=useState<Awaited<ReturnType<typeof inspectWallet>>>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    const eth=(window as any).ethereum;
    const clear=()=>setData(undefined);
    eth?.on?.('accountsChanged',clear);eth?.on?.('chainChanged',clear);
    return ()=>{eth?.removeListener?.('accountsChanged',clear);eth?.removeListener?.('chainChanged',clear);};
  },[]);
  async function connect(){
    setBusy(true);setError('');
    try{const {inspectWallet}=await import('./chain');setData(await inspectWallet());}
    catch(e){setError(message(e).slice(0,180)); setData(undefined);}
    finally{setBusy(false);}
  }
  return <div className={panel}>
    <div className="flex flex-wrap gap-4 justify-between items-center">
      <div><h2>MetaMask holdings</h2><p className="text-zinc-400 text-sm">Chain {process.env.NEXT_PUBLIC_CHAIN_ID||31337} · Read-only wallet view</p></div>
      <button className={btn} disabled={busy} onClick={connect}>{busy?'Reading network…':data?'Refresh balances':'Connect MetaMask'}</button>
    </div>
    {error && <p role="alert" className="mt-4 text-amber-300">{error}</p>}
    {!data && <p className="mt-6 text-zinc-400">Connect to view ETH, CXB and project credits. Use the CXC demo without a browser extension.</p>}
    {data && <>
      <p className="my-5 font-mono text-sm break-all">{data.address}</p>
      <div className="grid sm:grid-cols-2 gap-3 mb-5">
        {[data.eth+' ETH',data.cxb+' CXB'].map(v=><div key={v} className="p-5 rounded-2xl bg-emerald-300/10 text-2xl text-emerald-200 break-all">{v}</div>)}
      </div>
      {data.holdings.length===0 && <p>No project credits at this address.</p>}
      {data.holdings.map(h=><div className="cx-pair py-3" key={h.tokenId}><span>#{h.tokenId} · {h.name}</span>{h.amount} tCO₂e</div>)}
      <Link href="/marketplace" className="my-5 inline-flex items-center gap-2 text-emerald-300">Open on-chain marketplace <ArrowRight size={16}/></Link>
      <h2>Recent contract activity</h2>
      <p className="text-sm text-zinc-400 mb-4">Up to 20 transfers, listings and project creations in blocks {data.fromBlock}–{data.block}. Execution fees exclude extra L1 data charges.</p>
      {data.partial?<p role="alert">RPC history unavailable or incomplete. Try refreshing.</p>:!data.activity.length && <p>No matching transactions in this range.</p>}
      {data.activity.map(tx=><details className="border-t border-white/10 py-4" key={tx.hash}>
        <summary className="cursor-pointer">{tx.label} · {date(tx.time)} · {short(tx.hash)}</summary>
        <div className="mt-3 space-y-2 text-sm break-all"><p>{tx.hash}</p>
        <p>Gas used {tx.gas} · {tx.price} gwei per gas</p>
        <p>Execution fee {tx.fee} ETH · {tx.payer?'Paid by you':'Paid by sender'}</p></div>
      </details>)}
      {data.explorer && <a target="_blank" rel="noreferrer" className="text-emerald-300 inline-flex gap-2 items-center mt-3" href={data.explorer+'/address/'+data.address}>Full history on BaseScan <ExternalLink size={16}/></a>}
    </>}
  </div>;
}

export default function WalletPage(){
  const [chain,setChain]=useState(false);
  const [w,setWallet]=useState<Wallet|null>(null);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [asset,setAsset]=useState<Project>('solar');
  const [action,setAction]=useState<Action>('buy');
  const [qty,setQty]=useState('5');
  const [review,setReview]=useState<Order|null>(null);
  const [filter,setFilter]=useState('all');
  const [limit,setLimit]=useState(8);
  const lock=useRef(false);
  const dialog=useRef<HTMLDialogElement>(null);
  async function load(local=false){
    setBusy(true);setError('');setNotice('');setReview(null);
    try {setWallet(local?guest():(await account()??guest()));}
    catch(e){setError(message(e));setWallet(null);}
    finally{setBusy(false);}
  }
  useEffect(()=>{void load();},[]);
  useEffect(()=>{
    const sync=(event:StorageEvent)=>{if(w && !w.verified && event.key===storageKey)void load(true);};
    window.addEventListener('storage',sync);return ()=>window.removeEventListener('storage',sync);
  },[w]);
  useEffect(()=>{if(review) dialog.current?.showModal();else dialog.current?.close();},[review]);
  const project=projects[asset];
  const draft:Order={id:'',action,project:asset,quantity:Number(qty),version:w?.version??0,price:project.price};
  let preview,issue='';
  try{if(w)preview=quote(w,draft);}catch(e){issue=message(e);}
  const held=assets.reduce((sum,k)=>sum+(w?.holdings[k]||0),0);
  const value=assets.reduce((sum,k)=>sum+(w?.holdings[k]||0)*projects[k].price,0);
  const history=w?.events.filter(e=>filter==='all'||filter===e.action).reverse()||[];
  async function confirm(){
    if(!review||!w||lock.current)return;
    lock.current=true;setBusy(true);setError('');
    try{
      const next=w.verified?await account(review):await guestTrade(review);
      if(!next)throw Error('Sign in again.');
      setWallet(next);setNotice(label[review.action]+' confirmed · '+review.quantity+' tCO₂e · '+short(review.id));
      setFilter('all');setLimit(8);setReview(null);
    }catch(e){setError(message(e));}
    finally{lock.current=false;setBusy(false);}
  }
  return <div className="cx-wallet">
    <div className="mx-auto max-w-6xl px-4 py-9 sm:py-14">
      <div className="flex flex-wrap justify-between items-center gap-5 mb-7">
        <div><div className="cx-caption flex items-center gap-2"><WalletCards size={16}/> VerdiLedger</div>
          <h1 className="text-4xl font-semibold tracking-tight mt-2">My wallet</h1></div>
        <div className="cx-switch">
          <button aria-pressed={!chain} onClick={()=>setChain(false)}>CXC demo</button>
          {process.env.NEXT_PUBLIC_CONTRACT_ADDRESS && process.env.NEXT_PUBLIC_ERC20_ADDRESS ? <button aria-pressed={chain} onClick={()=>setChain(true)}>MetaMask</button> : <Link className="px-4 py-2 text-sm text-emerald-300" href="/demo">Hardhat demo ↗</Link>}
        </div>
      </div>
      {chain?<MetaMask/>:!w?<section className={panel}>
        {error?<><p role="alert" className="mb-4">{error}</p><button className={btn} onClick={()=>load()}>Retry</button> <button className={btn} onClick={()=>load(true)}>Open guest demo</button></>:<p>Opening wallet… The service may take a moment to wake up.</p>}
      </section>:<>
        <div className="grid lg:grid-cols-[1.35fr_1fr] gap-5 items-start">
          <div className="space-y-5 min-w-0">
            <section className="cx-balance">
              <div className="relative z-10 flex justify-between items-center gap-3">
                <span className="flex gap-2 items-center text-sm"><CircleDollarSign size={19}/>{w.verified?w.name+' · Account':'Guest · This browser'}</span>
                <button aria-label="Refresh wallet" disabled={busy} onClick={()=>load()}><RefreshCw size={17}/></button>
              </div>
              <div className="relative z-10 mt-7"><p className="text-sm">Available balance</p>
                <p className="text-5xl sm:text-6xl font-semibold tracking-tight my-2">{fmt(w.balance)} <span className="text-xl">CXC</span></p>
                <p className="text-sm">Virtual currency · No cash value</p>
              </div>
              <div className="relative z-10 grid grid-cols-3 border-t border-black/20 mt-7 pt-4 gap-2">
                {[[fmt(held),'Held (tCO₂e)'],[fmt(w.retired),'Retired (tCO₂e)'],[fmt(value),'Credit value (CXC)']].map(([n,t])=><div key={t}><strong className="text-xl">{n}</strong><p className="text-xs">{t}</p></div>)}
              </div>
            </section>
            <section className={panel}>
              <h2>Project holdings</h2>
              <p className="text-zinc-400 text-sm mt-1 mb-4">Select a simulated project to trade.</p>
              {assets.map(k=><button key={k} aria-pressed={asset===k} onClick={()=>{setAsset(k);setNotice('');}} className="cx-row">
                <Asset asset={k}/><span className="flex-1"><strong>{projects[k].name}</strong><small>{projects[k].region} · {projects[k].price} CXC/t</small></span>
                <span className="text-right">{fmt(w.holdings[k])} t<small>{fmt(projects[k].price*w.holdings[k])} CXC</small></span>
              </button>)}
            </section>
          </div>
          <section className={panel}>
            <div className="flex items-center justify-between mb-5"><h2>Trade credits</h2><ArrowLeftRight className="text-emerald-300" size={20}/></div>
            <div className="cx-switch w-full mb-5">{actions.map(k=><button className="capitalize flex-1" key={k} aria-pressed={k===action} onClick={()=>{setAction(k);setNotice('');}}>{k}</button>)}</div>
            <label className="block text-sm">Project
              <select className="cx-input" value={asset} onChange={e=>setAsset(e.target.value as Project)}>{assets.map(k=><option key={k} value={k}>{projects[k].name}</option>)}</select>
            </label>
            <label className="block text-sm mt-5">Quantity (tCO₂e)
              <input type="number" min="1" max="10000" step="1" value={qty} className="cx-input" onChange={e=>setQty(e.target.value)}/>
            </label>
            <div className="flex gap-2 my-3">{[1,5,10].map(n=><button className="cx-chip" key={n} onClick={()=>setQty(String(n))}>{n} t</button>)}
              <button className="cx-chip" onClick={()=>setQty(String(action==='buy'?Math.max(0,Math.floor((w.balance-1)/project.price)):w.holdings[asset]))}>Max</button>
            </div>
            <div className="space-y-3 text-sm py-4 my-4 border-y border-white/10">
              <div className="cx-pair"><span>Price per tonne</span>{project.price} CXC</div>
              <div className="cx-pair"><span>Demo fee</span>{action==='retire'?0:1} CXC</div>
              <div className="cx-pair"><span>Network gas</span>None</div>
              <div className="cx-pair"><span>Balance after</span>{preview?fmt(preview.balance)+' CXC':'—'}</div>
            </div>
            {issue && <p role="alert" className="text-sm text-amber-300 mb-3">{issue}</p>}
            <button className={btn+' w-full flex gap-2 items-center justify-center'} disabled={busy||!preview} onClick={()=>{setError('');setNotice('');setReview({...draft,id:crypto.randomUUID()});}}>
              {action==='retire'?<Flame size={17}/>:<ArrowRight size={17}/>} Review {label[action].toLowerCase()}
            </button>
            <p className="text-xs leading-5 mt-3 text-zinc-400">Trades settle against a simulated exchange at fixed prices. Retirement removes credits permanently from this wallet. No real carbon offsets are issued.</p>
            <div className="mt-4 pt-4 border-t border-white/10 text-sm">
              {w.verified?<div className="cx-pair"><span className="flex gap-2 items-center"><BadgeCheck size={18}/>Ledger verified</span><button onClick={async()=>{try{await staff('logout',{});await load(true);}catch{setError('Sign out failed. Retry.');}}}>Sign out</button></div>:<p>Guest activity stays here. <Link href="/login" className="text-emerald-300 underline">Sign in</Link> for a separate saved wallet.</p>}
            </div>
            {notice && <p role="status" className="mt-4 text-sm flex gap-2 text-emerald-200"><Check size={18}/>{notice}</p>}
            {error&&!review && <p role="alert" className="text-amber-300 mt-4">{error}</p>}
          </section>
        </div>
        <section className={panel+' mt-5'}>
          <div className="flex gap-4 flex-wrap justify-between items-center mb-5"><h2>Activity</h2>
            <select aria-label="Filter activity" className="bg-zinc-900 rounded-lg p-2 text-sm" value={filter} onChange={e=>{setFilter(e.target.value);setLimit(8);}}>
              <option value="all">All transactions</option>{actions.map(a=><option key={a} value={a}>{label[a]}</option>)}
            </select>
          </div>
          {!history.length && <p>No matching activity.</p>}
          {history.slice(0,limit).map(e=><Receipt key={e.id} entry={e}/>)}
          {history.length>limit && <button className="text-emerald-300" onClick={()=>setLimit(n=>n+8)}>Show more</button>}
        </section>
        <dialog ref={dialog} onCancel={e=>{if(busy)e.preventDefault();else setReview(null);}} className="rounded-3xl bg-[#111716] text-white p-6 border border-white/10 w-[min(92vw,420px)] backdrop:bg-black/75">
          <h2>Confirm {label[action].toLowerCase()}</h2>
          <p className="my-5">{qty} tCO₂e · {project.name}</p>
          <div className="space-y-3 text-sm">
            <div className="cx-pair"><span>Demo fee included</span>{preview?.fee} CXC</div>
            <div className="cx-pair"><span>Net change</span>{fmt(preview?.delta??0)} CXC</div>
            <div className="cx-pair"><span>New balance</span>{fmt(preview?.balance??0)} CXC</div>
          </div>
          <p className="my-4 text-sm text-zinc-400">{action==='retire'?'Retired demo credits cannot be traded again.':'This simulated trade uses no real funds or gas.'}</p>
          {error && <p role="alert" className="text-amber-300 mb-3">{error}</p>}
          <div className="flex justify-between"><button disabled={busy} onClick={()=>setReview(null)}>Cancel</button><button disabled={busy} className={btn} onClick={confirm}>{busy?'Checking settlement…':error?'Retry same order':'Confirm'}</button></div>
        </dialog>
      </>}
    </div>
  </div>;
}
