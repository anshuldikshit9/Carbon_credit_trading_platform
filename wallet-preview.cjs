// Build a guest-only preview from the real wallet component without secrets or network calls.
const fs = require('fs');
const ts = require('typescript');
const read = p=>fs.readFileSync(p,'utf8');
function compile(source){
  return ts.transpileModule(source,{fileName:'preview.tsx',compilerOptions:{
    target:ts.ScriptTarget.ES2021,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React
  }}).outputText;
}
async function build(){
  const ledger = read('src/app/wallet/ledger.ts').split('export async function account(')[0];
  let page = read('src/app/wallet/page.tsx');
  const cut=(from,to,value)=> {
    const i=page.indexOf(from), j=page.indexOf(to,i);
    if(i<0||j<i)throw Error('Wallet changed. Check preview inputs.');
    page=page.slice(0,i)+value+page.slice(j);
  };
  cut('function MetaMask()', 'export default function WalletPage()', 'function MetaMask(){return null;}\n');
  page=page.replace(/\{process\.env\.NEXT_PUBLIC_CONTRACT_ADDRESS[^\n]+/, '<button disabled>Offline preview</button>');
  cut('<p>Guest activity stays here.', '</p>', '<p>Guest activity stays in this browser. Account sync and MetaMask are available in the full app.');
  page=page.replace('local?guest():(await account()??guest())','guest()')
           .replace('w.verified?await account(review):await guestTrade(review)','await guestTrade(review)');
  const base=await require('postcss')([require('tailwindcss')({content:[{raw:page,extension:'tsx'}]})])
    .process('@tailwind base;@tailwind utilities;',{from:undefined});
  const scripts = [
    read('node_modules/react/umd/react.production.min.js'),
    read('node_modules/react-dom/umd/react-dom.production.min.js'),
    'window.react=React;',
    read('node_modules/lucide-react/dist/umd/lucide-react.min.js'),
    'const ledger={};(function(exports){'+compile(ledger)+'})(ledger);',
    "const view={};(function(exports,require){"+compile(page)+"})(view,k=>({'react':React,'lucide-react':LucideReact,'./ledger':ledger}[k]||{}));",
    "ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(view.default));"
  ];
  const licenses = ['react','react-dom','lucide-react'].map(name=>read('node_modules/'+name+'/LICENSE')).join('\n');
  const html = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'"><title>CarbonX · Guest wallet</title><style>'+base.css+read('src/app/wallet/wallet.css')+'</style><body><div id="root"></div>'+
    scripts.map(s=>'<script>'+s.replace(/<\/script/gi,'<\\/script')+'</script>').join('\n')+'<!--'+licenses.replace(/--/g,'—')+'--></body></html>';
  for(const s of scripts)new Function(s);
  fs.writeFileSync('CarbonX-Wallet.html',html);
  console.log('Guest preview built',html.length);
}
build().catch(e=>{console.error(e);process.exitCode=1});
