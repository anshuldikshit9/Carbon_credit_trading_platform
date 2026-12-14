const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
function load(file, aliases = {}) {
  const code = ts.transpileModule(fs.readFileSync(file,'utf8'), {compilerOptions:{target:ts.ScriptTarget.ES2021,module:ts.ModuleKind.CommonJS}}).outputText;
  const out = {};
  new Function('exports','require',code)(out, key=>aliases[key] || require(key));
  return out;
}
const {initial, settle, quote} = load('src/app/wallet/ledger.ts');
const wallet=initial();
const order={id:'1',action:'buy',price:80,project:'solar',quantity:5,version:1};
const bought=settle(wallet,order);
assert.equal(bought.balance,9599);
assert.equal(bought.holdings.solar,5);
assert.equal(settle(bought,order),bought);
assert.throws(()=>settle(bought,{...order,quantity:1}));
assert.throws(()=>quote(bought,order));
for(const quantity of [0,1.2,-1,125,NaN,Infinity])assert.throws(()=>quote(wallet,{...order,quantity}));
assert.throws(()=>quote(wallet,{...order,price:0}));
const sold=settle(bought,{...order,version:2,id:'2',quantity:2,action:'sell'});
const retired=settle(sold,{...order,version:3,id:'3',quantity:3,action:'retire'});
assert.equal(retired.retired,3);
assert.equal(retired.balance,9758);
assert.equal(retired.holdings.solar,0);
assert.equal(retired.events.length,4);
assert.throws(()=>quote(retired,{...order,action:'sell',version:4}));
console.log('Guest wallet lifecycle, fees, replay and limits passed');

async function chainTest(){
  process.chdir('smart_contracts');
  process.env.HARDHAT_CONFIG='hardhat.config.cjs';
  process.env.HARDHAT_NETWORK='hardhat';
  const {network,ethers}=require('./smart_contracts/node_modules/hardhat');
  const {deploy}=require('./smart_contracts/scripts/local.cjs');
  const {credit,token}=await deploy();
  const [,buyer]=await ethers.getSigners();
  await credit.createProject('Solar','Test',20,100,Math.floor(Date.now()/1000)+86400,'India','Solar','');
  await credit.mintCredits(1,8);
  await credit.listCredits(1,3,100);
  await credit.connect(buyer).buyCredits(1,{value:300});
  await token.mint(buyer.address,ethers.parseEther('10'));
  process.env.NEXT_PUBLIC_CHAIN_ID='31337';
  process.env.NEXT_PUBLIC_CONTRACT_ADDRESS=credit.target;
  process.env.NEXT_PUBLIC_ERC20_ADDRESS=token.target;
  const injected={request:async ({method,params})=>{
    if (['eth_accounts','eth_requestAccounts'].includes(method))return [buyer.address];
    return network.provider.send(method,params||[]);
  }};
  global.window={ethereum:injected};
  const config=load('../src/config/contracts.ts');
  const {inspectWallet}=load('../src/app/wallet/chain.ts',{'@/config/contracts':config});
  const result=await inspectWallet();
  assert.equal(result.cxb,'10.0');
  assert.equal(result.holdings[0].amount,'3');
  assert.equal(result.partial,false);
  assert.equal(result.activity.length,2);
  const gas=result.activity.find(t=>t.payer);
  assert.equal(gas.label,'Credits received');
  assert.ok(Number(gas.fee)>0 && Number(gas.gas)>0);
  assert.equal(result.activity.find(t=>!t.payer).label,'CXB received');
  console.log('Hardhat wallet read passed: balances, transfer logs, gas and fee payer');
}
if(process.argv.includes('--chain'))chainTest().catch(e=>{console.error(e);process.exitCode=1});

async function testRecovery() {
  const {account}=load('src/app/wallet/ledger.ts');
  const original=global.fetch;
  const calls=[];
  try {
    global.fetch=async (_,options)=>{
      calls.push(options.body);
      return calls.length===1 ? new Response(null,{status:503}) : Response.json({wallet:bought});
    };
    assert.equal((await account(order)).balance,9599);
    assert.deepEqual(calls,[JSON.stringify(order),JSON.stringify(order)]);
    calls.length=0;
    global.fetch=async (_,options)=>{
      calls.push(options.method);
      if(options.method==='POST') throw Error('Lost acknowledgement');
      return Response.json({wallet:bought});
    };
    assert.equal((await account(order)).version,2);
    assert.deepEqual(calls,['POST','POST','GET']);
    let attempts=0;
    global.fetch=async ()=>{attempts++;return new Response(null,{status:409})};
    await assert.rejects(account(order),/Another trade/);
    assert.equal(attempts,1);
    console.log('Verified safe order replay, reconciliation and conflict handling.');
  } finally { global.fetch=original; }
}
if(!process.argv.includes('--chain')) testRecovery().catch(e=>{console.error(e);process.exitCode=1});
