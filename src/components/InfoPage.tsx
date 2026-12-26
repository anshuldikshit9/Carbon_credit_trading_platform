import Link from "next/link";

export default function InfoPage({title, intro, sections, contact=false}: {
  title:string; intro:string; sections:string[][]; contact?:boolean;
}) {
  return <article className="mx-auto max-w-3xl px-6 py-16 text-zinc-100">
    <Link href="/" className="text-sm text-emerald-300">← VerdiLedger</Link>
    <h1 className="mt-8 text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
    <p className="mt-5 mb-10 text-lg leading-8 text-zinc-300">{intro}</p>
    {sections.map(([name,body])=><section key={name} className="border-t border-white/10 py-6">
      <h2 className="text-xl font-semibold">{name}</h2>
      <p className="mt-2 leading-7 text-zinc-300">{body}</p>
    </section>)}
    {contact && <a className="mt-4 inline-block rounded-xl bg-emerald-300 px-5 py-3 font-semibold text-emerald-950" href="https://github.com/anshuldikshit9/Carbon_credit_trading_platform/issues">Open GitHub Issues ↗</a>}
    <nav className="mt-10 flex gap-6 text-emerald-300"><Link href="/wallet">Demo wallet</Link><Link href="/demo">Hardhat receipts</Link></nav>
  </article>;
}
