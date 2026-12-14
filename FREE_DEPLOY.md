# CarbonX free test deployment

Use Node 22.17 or later. Keep the project and backend environment files private.
The local development chain and public testnet are separate.

## Try the CXC demo first

Open /wallet and buy five Deccan Solar credits. The 10,000 CXC grant becomes 9,599 CXC after 400 CXC principal and one CXC fee. Sell two and retire three. The result is 9,758 CXC, zero credits held and three retired. Expand the retirement row to download the simulated certificate. The guest demo is stored in this browser, with no API or wallet requirement for trading. Run `node wallet-preview.cjs` to generate a guest-only HTML preview.

Signed-in users get separate MongoDB wallets. The exchange is simulated and prices are fixed. The API checks the authenticated user, order ID, quoted price, ledger signature chain and wallet version. Concurrent writes use a single document version check. Each account is capped at 5,000 entries including the opening grant. Set WALLET_LEDGER_SECRET once and keep it stable across deployments. Without it the backend uses JWT_SECRET. Changing the signing key without migration prevents reading prior history. Anomaly labels use synthetic data and are informational only.

The MetaMask tab reads the configured ERC-1155 and ERC-20 contracts, independently of the demo. It shows up to 20 matching transactions over 2,000 blocks. On Base Sepolia, use the address explorer link for full history. ETH execution cost is separate from rollup data fees.

Run `node staff.test.cjs`, `node wallet.test.cjs`, and `node wallet.test.cjs --chain` after compiling the contracts. From backend, run `python -m unittest discover -s tests -p test_ledger.py`.

## Live Hardhat demonstration

The frontend runs a fixed scenario at /demo. Each POST starts a new in-memory Hardhat chain, verifies both token contracts and returns eight receipts. Gas is measured in the local EVM. There is no public RPC or external signing key. Each run is separate from the CXC ledger. The buyer retains three solar credits and burns one separate offset token. The browser keeps the latest ten runs locally. Export JSON for a portable copy.

Run the first three npm commands below, then run `npm run dev`. Open /demo on localhost. Run `node demo.test.cjs` against a running server, or set CARBONX_URL to its HTTPS origin. Wait ten seconds after a previous demo before testing.

## Optional testnet setup

1. Create a separate MetaMask account for testing. Never use a published Hardhat account on a shared network.
2. Sign in at https://faucet.chainstack.com and request Base Sepolia test ETH for the public wallet address. No real ETH is required for this workflow. See https://docs.base.org/get-started/get-funds for other faucets.
3. From a clean checkout, run these commands in PowerShell. On the original Windows checkout, the contracts are already compiled, so start with the last command.

```powershell
npm.cmd ci --legacy-peer-deps
npm.cmd --prefix smart_contracts ci
npm.cmd --prefix smart_contracts run build
npm.cmd run chain:sepolia
```

4. Open http://127.0.0.1:8787 in the browser with MetaMask. Connect the test wallet and check the chain ID is 84532. Approve CarbonCreditToken and wait for confirmation. Then approve CarbonXToken. Both deployments have zero transfer value and require test gas. Do not approve mainnet transactions. The wallet owns both contracts. Save the displayed settings after both addresses appear. Stop the helper with Ctrl+C.
5. On a fresh deployment there are no listings. The owner can create and mint a demo project. Only a listed lot is available to buy. Use a different test account to buy it. Test credits have no real offset value.

## Render

1. Push the project to your GitHub repository. In Render choose New, Blueprint and connect the repository containing render.yaml. Verify that both web services show Free before applying. Do not upgrade if you reach a limit.
2. On the backend set MONGODB_URI from backend/.env, GROQ_API_KEY and ALLOWED_ORIGINS to the exact frontend origin without a trailing slash. Set MONGODB_DB_NAME if it differs from carbonx. The Blueprint generates JWT_SECRET. Allow the backend's Render outbound IPs in Atlas. Restrict the database user to this database.
3. On the frontend set NEXT_PUBLIC_API_BASE to the backend HTTPS origin without /api or trailing slash. Set GROQ_API_KEY as a server variable. Omit Thirdweb, RPC and contract settings for the included demo. Only configure external wallet settings after deploying your own external contracts. Never place RENDER_API_KEY or a wallet key in frontend variables.
4. If final service names are assigned after provisioning, correct both URLs and rebuild the frontend. Public Next.js settings are compiled at build time.
5. Verify the backend /ready returns HTTP 200, then test signup, login and /marketplace in a fresh browser. Assign auditor or admin only to trusted users through a database administrator. Models use synthetic training data. Monitor memory during ML requests and expect cold starts.
