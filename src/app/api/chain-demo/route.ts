import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
let busy = false;
let nextRun = 0;

export async function POST(request: Request) {
  if (request.headers.get('x-carbonx-demo') !== 'run') {
    return NextResponse.json({error:'Open the demo to start a run.'},{status:403});
  }
  if (busy || Date.now() < nextRun) {
    return NextResponse.json({error:'The demo is busy. Try again in 10 seconds.'},
      {status:429,headers:{'Retry-After':'10'}});
  }
  busy = true;
  nextRun = Date.now()+10000;
  try {
    const env:NodeJS.ProcessEnv = {NODE_ENV:'production',RAYON_NUM_THREADS:'1',TOKIO_WORKER_THREADS:'1',HARDHAT_DISABLE_TELEMETRY_PROMPT:'true'};
    for (const key of ['PATH','SystemRoot','HOME','USERPROFILE','LOCALAPPDATA','APPDATA','TEMP','TMP']) {
      const value = process.env[key];
      if (value) env[key] = value;
    }
    const {stdout} = await promisify(execFile)(process.execPath,
      ['--max-old-space-size=160','scripts/receipt-demo.cjs'], {
        cwd:process.env.CARBONX_CONTRACTS_DIR || resolve(process.cwd(),'smart_contracts'),
        env,timeout:30000,maxBuffer:65536,windowsHide:true,encoding:'utf8'
      });
    return NextResponse.json(JSON.parse(stdout),{headers:{'Cache-Control':'no-store'}});
  } catch {
    return NextResponse.json({error:'Hardhat could not finish this run. Please retry later.'},{status:503});
  } finally {
    busy = false;
  }
}
