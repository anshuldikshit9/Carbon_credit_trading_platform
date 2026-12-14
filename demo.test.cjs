// Run against the production server after starting it with the Blueprint command.
const assert = require('node:assert/strict');
async function test() {
  const url = new URL('/api/chain-demo', process.env.CARBONX_URL || 'http://127.0.0.1:3000');
  for (const [path,marker] of Object.entries({
    '/':'Starting demo balance','/wallet':'My wallet','/demo':'Trace a carbon trade',
    '/contact':'Open GitHub Issues','/terms':'Demo terms','/privacy':'Guest activity',
    '/login':'/signup','/signup':'Create'
  })) {
    const page = await fetch(new URL(path,url),{redirect:'error'});
    assert.equal(page.status,200,path);
    assert.ok((await page.text()).includes(marker),path);
  }
  assert.equal((await fetch(new URL('/api/staff/wallet',url))).status,401);
  const ready = await fetch(new URL('/api/backend/ready',url));
  assert.equal(ready.status,200);
  assert.equal((await ready.json()).checks.mongodb.ok,true);
  console.log('Verified public pages, session guard and database readiness.');
  const post = () => fetch(url,{method:'POST',headers:{'x-carbonx-demo':'run'}});
  assert.equal((await fetch(url,{method:'POST'})).status,403);
  const response = await post();
  assert.equal(response.status,200);
  const data = await response.json();
  assert.equal(data.chainId,31337);
  assert.equal(data.remaining,7);
  assert.equal(data.sold,3);
  assert.equal(data.paid,'0.003');
  assert.equal(data.receipts.length,8);
  assert.equal(new Set(data.receipts.map(r=>r.hash)).size,8);
  for (const r of data.receipts) {
    assert.match(r.hash,/^0x[a-f0-9]{64}$/);
    assert.ok(r.gas > 0 && Number(r.fee) > 0);
  }
  assert.equal((await post()).status,429);
  console.log('Verified settlement, eight receipts, gas and request limits.');
}
test().catch(e=>{console.error(e);process.exitCode=1});
