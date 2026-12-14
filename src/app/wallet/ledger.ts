export const projects = {
  solar: { name: 'Deccan Solar', region: 'Karnataka', price: 80 },
  forest: { name: 'Canopy Restoration', region: 'Western Ghats', price: 125 },
  wind: { name: 'Coastal Wind', region: 'Tamil Nadu', price: 100 }
};
export type Project = keyof typeof projects;
export type Action = 'buy' | 'sell' | 'retire';
export type Order = { id: string; action: Action; project: Project; quantity: number; price: number; version: number };
export type Entry = {
  id: string; action: Action | 'grant'; project: Project | ''; quantity: number;
  at: string; balance: number; delta: number; fee: number; price?: number; risk?: string;
  hash?: string;
};
export type Wallet = {
  name: string; balance: number; holdings: Record<Project,number>; retired: number;
  events: Entry[]; version: number; verified?: boolean;
};
export const storageKey = 'carbonx.guest.v1';
export function initial(): Wallet {
  return { name: 'Guest', balance: 10000, holdings: {solar:0,forest:0,wind:0}, retired:0, version:1,
    events:[{id:'opening',action:'grant',project:'',quantity:0,at:new Date().toISOString(),balance:10000,delta:10000,fee:0}] };
}

export function quote(w: Wallet, order: Order) {
  const { action, project, quantity, price } = order;
  if (order.version !== w.version || projects[project]?.price !== price) throw Error('Balance or price changed. Refresh and review again.');
  if (!['buy','sell','retire'].includes(action) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10000)
    throw Error('Enter a positive whole number of credits.');
  const fee = action === 'retire' ? 0 : 1;
  const units = action === 'buy' ? quantity : -quantity;
  const delta = action === 'retire' ? 0 : -units * price - fee;
  if (w.balance + delta < 0) throw Error('Insufficient CXC including the fee.');
  if (w.holdings[project] + units < 0) throw Error('You do not own enough credits in this project.');
  return { balance:w.balance+delta, delta, fee, units };
}

export function settle(w: Wallet, order: Order): Wallet {
  const previous = w.events.find(e => e.id === order.id);
  if (previous) {
    if (previous.action !== order.action || previous.quantity !== order.quantity || previous.project !== order.project || previous.price !== order.price)
      throw Error('This order ID was already used.');
    return w;
  }
  const {balance,delta,fee,units} = quote(w,order);
  const holdings = {...w.holdings, [order.project]:w.holdings[order.project]+units};
  return {...w, balance, holdings, version:w.version+1,
    retired:w.retired+(order.action==='retire' ? order.quantity : 0),
    events:[...w.events,{...order, at:new Date().toISOString(), balance, delta, fee}]};
}

export function guest() {
  const data = localStorage.getItem(storageKey);
  if (data) {
    const saved: Wallet = JSON.parse(data);
    if (!saved.events?.length || saved.verified || saved.version !== saved.events.length) throw Error('Guest history could not be read.');
    return saved;
  }
  const wallet = initial();
  localStorage.setItem(storageKey, JSON.stringify(wallet));
  return wallet;
}

export async function guestTrade(order: Order) {
  const write = () => {
    const updated = settle(guest(),order);
    localStorage.setItem(storageKey, JSON.stringify(updated));
    return updated;
  };
  return navigator.locks ? navigator.locks.request(storageKey,write) : write();
}

export async function account(order?: Order): Promise<Wallet | null> {
  // Preserve the exact order ID and version. The server deduplicates before applying a write.
  const body = order ? JSON.stringify(order) : undefined;
  for (let attempt=0; attempt<2; attempt++) {
    let response:Response|undefined;
    try {
      response = await fetch('/api/staff/wallet', {cache:'no-store', method:order?'POST':'GET',
        headers:{'Content-Type':'application/json'}, body, signal:AbortSignal.timeout(50000)});
    } catch { /* A lost acknowledgement can still mean the order settled. */ }
    if (!response || [408,502,503,504].includes(response.status)) {
      if (!attempt) {
        await new Promise(resolve=>setTimeout(resolve,1000));
        continue;
      }
      break;
    }
    if (response.status === 401 && !order) return null;
    if (response.status === 401) throw Error('Session expired. Sign in again to check your balance.');
    if (response.status === 409) throw Error('Another trade changed this wallet. Refresh and review again.');
    if (response.status === 422) throw Error('Order rejected. Check the amount and your holdings.');
    if (!response.ok) throw Error('Could not verify your account. Refresh before placing another order.');
    const wallet:Wallet = (await response.json()).wallet;
    if (!order || wallet.events.some(e=>e.id===order.id)) return wallet;
    break;
  }
  if (order) {
    const current = await account().catch(()=>null);
    if (current?.events.some(e=>e.id===order.id)) return current;
    throw Error('Settlement is unconfirmed. Retry this same order or refresh your history before placing another.');
  }
  throw Error('The wallet service is taking longer than expected. Try again or open the guest demo.');
}
