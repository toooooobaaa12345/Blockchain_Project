# SocietyVault dashboard

From the repository root, use separate PowerShell terminals:

1. `npm.cmd run compile`
2. `node scripts/local-node.js` (keep running; its accounts are local test accounts only).
3. `node scripts/deploy-local.js`
4. `node scripts/serve-frontend.js`
5. Open http://127.0.0.1:8080.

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

`config.js` contains public read-provider settings. Future Sepolia configuration
requires chain ID 11155111, contract address, deployment block and a public browser-safe
RPC URL. Add only that RPC origin to index.html's CSP connect-src. Never place secret
API keys here. No Sepolia deployment is performed by these scripts.

The server serves only explicitly allowed static assets, the ABI and the installed
Ethers browser bundle; it has no backend API. For other static hosting, export those
same files/routes. CSP allows scripts only from the same origin and local RPC by
default; inline styles remain allowed to preserve the mockup.

Data refreshes every 10 seconds and after confirmations. Countdown/status timestamps
come from the latest block, not the computer clock; local Hardhat time may pause
between transactions. Activity shows only the latest 20 events in a bounded 2,000-block
window, queried in 500-block chunks. Proposal reads cover all proposals and are suited
to this small demonstration, not a large production treasury. Contract checks remain
authoritative if state changes between rendering and signing.
