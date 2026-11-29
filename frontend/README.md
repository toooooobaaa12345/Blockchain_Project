# SocietyVault dashboard

## Use the deployed Sepolia dashboard

Run `node scripts/serve-frontend.js 8081` and open
http://127.0.0.1:8081/?network=sepolia. Sepolia is the default; local Hardhat uses
`?network=local`. Public reads do not require MetaMask or a running Hardhat node.
The existing deployment and Etherscan links are recorded in [README.md](../README.md).
Do not redeploy. The deployment-page instructions below are historical preparation.

## Sepolia deployment page (manual signing only)

The existing compiled SocietyVault artifact is served without recompilation.
From the repository root run `node scripts/serve-frontend.js`, then open
http://127.0.0.1:8080/deploy.html in a browser with MetaMask installed.
No local Hardhat node is needed for this page.
If port 8080 is occupied, use `node scripts/serve-frontend.js 8081` and open
http://127.0.0.1:8081/deploy.html instead. Restart an older server to load new routes.

1. Select Ethereum Sepolia and the President account in MetaMask.
2. Click **Connect MetaMask**. The page rejects any other network or deployer.
3. Click **Estimate deployment**. Review the exact five owner addresses, settings,
   live balance, estimated gas, and fee budget (including a 20% gas buffer).
4. Only when you intend to deploy, tick the review checkbox and click
   **Request deployment signing**, then review and confirm in MetaMask.
5. Save the confirmed contract address, transaction hash and deployment block.

Estimation does not send a transaction. The approximate 0.05 Sepolia ETH balance
is not assumed sufficient; live fees and balance are checked. Re-estimate after
two minutes or any account/network change. If confirmation is interrupted, inspect
the displayed transaction hash on Sepolia before attempting another deployment.
The page does not automatically update dashboard configuration or save credentials.
Use the confirmed address/block in config.js with a browser-safe Sepolia RPC and
its exact CSP origin when configuring the dashboard later.

Offline preparation test: `node --test frontend/deploy-settings.test.js`.
No actual Sepolia signing or deployment is part of automated verification.

### Gas estimate investigation (29 November 2026)

The 18,851,835 gas estimate was reproduced directly with PublicNode, independently
of MetaMask. It is consistent with Sepolia's [Glamsterdam upgrade](https://blog.ethereum.org/en/2026/09/17/glamsterdam-testnet-announcement)
and its increased state-creation charges. [EIP-8037](https://eips.ethereum.org/EIPS/eip-8037)
applies the 16,777,216 cap to execution gas, not the combined execution/state budget.
Do not replace the estimate with that cap or the older local-chain measurement.

The existing unoptimized Solidity 0.8.28 artifact matches the unchanged source and
compiler output: 14,122 bytes of creation code, 11,154 bytes of runtime code and
384 bytes of constructor arguments (14,506 bytes total deployment data).
It is not coverage-instrumented. Local `debug_traceCall` consumed 2,742,503 gas
without deploying; earlier local deployment measurements were approximately
2.74 million gas. Those local gas rules differ from upgraded Sepolia.

Restart the frontend server, reload `/deploy.html`, connect and estimate again.
The page now requires a successful read-only constructor simulation using the
quoted buffered limit before enabling signing. Keep the live estimate and 20%
buffer. With the reported fee rate, the buffered budget is approximately 0.0226222
Sepolia ETH; fees and balance are checked again on the page. If MetaMask rejects
the total solely because it exceeds 16,777,216, stop and use a wallet/RPC version
supporting Glamsterdam; do not force a lower gas limit. No deployment was sent
during this investigation.

## Local dashboard

From the repository root, use separate PowerShell terminals:

1. `npm.cmd run compile`
2. `node scripts/local-node.js` (keep running; its accounts are local test accounts only).
3. `node scripts/deploy-local.js`
4. `node scripts/serve-frontend.js`
5. Open http://127.0.0.1:8080/?network=local.

Public inspection works without MetaMask. For signing, configure MetaMask for RPC
http://127.0.0.1:8545, chain ID 31337, currency ETH, and use a local Hardhat test
account. Never reuse a real wallet's seed/private key. The first five local accounts
are owners in the displayed role order; other accounts can deposit but cannot govern.
After restarting Hardhat, rerun deployment and reload the page. No mock proposals
are inserted. Create proposals and fund the treasury through the connected wallet.

Verification: `npm.cmd test` and `node --test frontend/state.test.js`.
With both local servers running and a local deployment, run
`node scripts/test-frontend-local.js` for an integration smoke test. This sends real
transactions on the disposable local chain and advances its clock by 61 seconds.
Restart the local node and rerun deployment for a clean demonstration afterward.

`config.js` contains separate public Sepolia and local read-provider settings.
Sepolia uses the confirmed address and block with PublicNode; the CSP permits that
exact HTTPS RPC origin alongside local RPC. Never place secret API keys here.

The server serves only explicitly allowed static assets, the ABI and the installed
Ethers browser bundle; it has no backend API. For other static hosting, export those
same files/routes. CSP allows scripts only from the same origin and connections to
the configured public/local RPC origins; inline styles preserve the mockup.

Data refreshes every 10 seconds and after confirmations. Countdown/status timestamps
come from the latest block, not the computer clock; local Hardhat time may pause
between transactions. Activity shows only the latest 20 events in a bounded 2,000-block
window, queried in 500-block chunks. Proposal reads cover all proposals and are suited
to this small demonstration, not a large production treasury. Contract checks remain
authoritative if state changes between rendering and signing.
