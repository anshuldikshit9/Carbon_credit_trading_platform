# CarbonX free test deployment

Use Node 22.17 or later. Keep the project and backend environment files private.
The local development chain and public testnet are separate.

## Wallet setup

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
3. On the frontend set NEXT_PUBLIC_API_BASE to the backend HTTPS origin without /api or trailing slash. Set NEXT_PUBLIC_TEMPLATE_CLIENT_ID to your thirdweb client ID and GROQ_API_KEY as a server variable. Copy the four wallet settings from step 4. Never place RENDER_API_KEY or a wallet key in frontend variables.
4. If final service names are assigned after provisioning, correct both URLs and rebuild the frontend. Public Next.js settings are compiled at build time.
5. Verify the backend /ready returns HTTP 200, then test signup, login and /marketplace in a fresh browser. Assign auditor or admin only to trusted users through a database administrator. Models use synthetic training data. Monitor memory during ML requests and expect cold starts.
