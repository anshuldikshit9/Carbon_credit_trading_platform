const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const names = ['CarbonCreditToken', 'CarbonXToken'];
const contracts = names.map(name => {
  const artifact = require(path.join(root, 'artifacts/contracts', name+'.sol', name+'.json'));
  if (!artifact.bytecode.startsWith('0x60') || !artifact.deployedBytecode) throw new Error('Compile contracts first');
  return { name, bytecode: artifact.bytecode, runtime: artifact.deployedBytecode };
});
const lib = path.resolve(path.dirname(require.resolve('ethers')), '../dist/ethers.umd.min.js');
const routes = new Map([
  ['/', ['text/html', fs.readFileSync(path.join(__dirname, 'base-sepolia.html'))]],
  ['/ethers.js', ['text/javascript', fs.readFileSync(lib)]],
  ['/contracts.json', ['application/json', JSON.stringify(contracts)]],
]);
if (process.argv.includes('--check')) {
  console.log('Ready:', names.join(', '));
  process.exit(0);
}
http.createServer((req,res) => {
  const route = routes.get(req.url);
  if (!route || req.method !== 'GET' || req.headers.host !== '127.0.0.1:8787') {
    res.writeHead(404).end(); return;
  }
  res.writeHead(200, {'Content-Type':route[0]+'; charset=utf-8', 'Cache-Control':'no-store',
    'X-Frame-Options':'DENY', 'X-Content-Type-Options':'nosniff'});
  res.end(route[1]);
}).listen(8787, '127.0.0.1', () => console.log('Open http://127.0.0.1:8787 in your MetaMask browser. Ctrl+C to stop.'));
