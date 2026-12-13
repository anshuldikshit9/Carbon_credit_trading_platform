import { Contract, formatEther, formatUnits, id, zeroPadValue } from 'ethers';
import { NETWORK_CONFIG, CONTRACTS, connectCredits } from '@/config/contracts';

export async function inspectWallet() {
  const wallet = (window as any).ethereum;
  if (!wallet) throw Error('Open this page in a browser with MetaMask enabled.');
  const [address] = await wallet.request({method:'eth_requestAccounts'});
  const provider = await connectCredits(wallet, true);
  const credit = CONTRACTS.CarbonCreditToken.address;
  const token = CONTRACTS.CarbonXToken.address;
  const erc1155 = new Contract(credit,[
    'function getCurrentTokenId() view returns(uint256)',
    'function balanceOfBatch(address[],uint256[]) view returns(uint256[])',
    'function projects(uint256) view returns(string name,string,uint256,uint256,uint256,string,string,address,bool,string)'
  ],provider);
  const erc20 = new Contract(token,['function balanceOf(address) view returns(uint256)','function decimals() view returns(uint8)'],provider);
  const [block,eth,count,cxb,decimals] = await Promise.all([
    provider.getBlockNumber(),provider.getBalance(address),erc1155.getCurrentTokenId(),erc20.balanceOf(address),erc20.decimals()
  ]);
  const holdings: {name:string; amount:string; tokenId:number}[]=[];
  for (let i=1;i<=Number(count);i+=100) {
    const ids=Array.from({length:Math.min(100,Number(count)-i+1)},(_,n)=>n+i);
    const balances:bigint[]=await erc1155.balanceOfBatch(ids.map(()=>address),ids);
    for (const [n,amount] of balances.entries()) {
      if (amount>0n) holdings.push({name:(await erc1155.projects(ids[n])).name,amount:String(amount), tokenId:ids[n]});
    }
  }
  const fromBlock=Math.max(0,block-1999);
  const activity:{hash:string; label:string; fee:string; gas:string; price:string; time:number; payer:boolean}[]=[];
  let partial=false;
  try {
    const topic=zeroPadValue(address,32);
    const transfer=id('Transfer(address,address,uint256)');
    const multi=[id('TransferSingle(address,address,address,uint256,uint256)'),id('TransferBatch(address,address,address,uint256[],uint256[])')];
    const events=new Map<string,string>();
    const filters=[
      {address:credit,topics:[multi,null,topic], label:'Credits sent'},
      {address:credit,topics:[multi,null,null,topic], label:'Credits received'},
      {address:token,topics:[transfer,topic],label:'CXB sent or burned'},
      {address:token,topics:[transfer,null,topic],label:'CXB received'},
      {address:credit,topics:[id('CreditsListed(uint256,uint256,address,uint256,uint256)'),null,null,topic],label:'Listed credits'},
      {address:credit,topics:[id('ProjectCreated(uint256,string,address,uint256,uint256)'),null,topic],label:'Created project'}
    ];
    for (const {label,...filter} of filters) {
      const logs=await provider.getLogs({...filter,fromBlock,toBlock:block});
      for(const log of logs) events.set(log.transactionHash,label);
    }
    const receipts=await Promise.all(Array.from(events, async ([hash,label])=>{
      const receipt=await provider.getTransactionReceipt(hash);
      if (!receipt) throw Error('Receipt unavailable');
      return {receipt,hash,label};
    }));
    for(const {receipt,hash,label} of receipts.sort((a,b)=>b.receipt.blockNumber-a.receipt.blockNumber || b.receipt.index-a.receipt.index).slice(0,20)){
      const mined=await receipt.getBlock();
      activity.push({hash,label,fee:formatEther(receipt.fee),gas:receipt.gasUsed.toString(),
        price:formatUnits(receipt.gasPrice,'gwei'),time:mined.timestamp*1000,
        payer:receipt.from.toLowerCase()===address.toLowerCase()});
    }
  } catch { partial=true; }
  const [current]=await wallet.request({method:'eth_accounts'});
  if (current?.toLowerCase()!==address.toLowerCase() || Number(await wallet.request({method:'eth_chainId'}))!==NETWORK_CONFIG.chainId)
    throw Error('Wallet changed. Reconnect to refresh.');
  return {address:String(address),block,fromBlock,eth:formatEther(eth),cxb:formatUnits(cxb,decimals),holdings,activity,partial,
    explorer:NETWORK_CONFIG.chainId===84532?'https://sepolia.basescan.org':''};
}
