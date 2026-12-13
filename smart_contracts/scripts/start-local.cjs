const { spawn } = require('node:child_process');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
process.chdir(path.resolve(__dirname, '..'));
const node = spawn(process.execPath, [require.resolve('hardhat/internal/cli/cli'), '--config',
  'hardhat.config.cjs', 'node', '--hostname', '127.0.0.1'], {
  stdio: ['ignore', 'ignore', 'inherit'], windowsHide: true,
  env: { ...process.env, HARDHAT_DISABLE_TELEMETRY_PROMPT: 'true' }
});
node.on('exit', code => { process.exitCode = code ?? 1; });
process.on('SIGINT', () => node.kill());
process.on('SIGTERM', () => node.kill());
async function start() {
  for (let i=0; i<90; i++) {
    await delay(500);
    if (node.exitCode !== null) throw new Error('Could not start local Hardhat RPC');
    try {
      const res = await fetch('http://127.0.0.1:8545', {
        method: 'POST', headers: {'content-type':'application/json'},
        body: JSON.stringify({id:1,jsonrpc:'2.0',method:'eth_chainId',params:[]}),
        signal: AbortSignal.timeout(1500)
      });
      if ((await res.json()).result !== '0x7a69') continue;
    } catch { continue; }
    const setup = spawn(process.execPath, ['scripts/local.cjs'], {
      stdio: 'inherit', windowsHide: true,
      env: { ...process.env, HARDHAT_CONFIG:'hardhat.config.cjs', HARDHAT_NETWORK:'localhost' }
    });
    setup.on('exit', code => {
      if (code) node.kill();
      else console.log('CarbonX local RPC ready at http://127.0.0.1:8545 (chain 31337). Keep this terminal open.');
    });
    return;
  }
  throw new Error('Hardhat RPC startup timed out');
}
start().catch(error => { console.error(error.message); node.kill(); process.exitCode=1; });
