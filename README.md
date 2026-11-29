# SocietyVault

A student-society ETH treasury with multisignature approvals, timelock governance,
proposal cancellation, expiry and higher approval requirements for larger payments.
Plain HTML/CSS/JavaScript dashboard, Ethers v6, Solidity 0.8.28 and Hardhat 3.
Use test ETH only. Keep code simple, beginner-readable and focused on the deadline.

## Objectives and features

The academic objective is to demonstrate shared control of student-society funds,
transparent spending records and a review period before payments. Society members
can inspect the treasury without receiving governance permissions.

- Anyone can deposit ETH; only authorized owners submit, approve, revoke or execute proposals.
- Owners have equal authority. Submission does not automatically approve a proposal.
- Reaching the applicable threshold starts the timelock; falling below it resets the timer.
- Only the original proposer can cancel during an active, unelapsed timelock.
- Proposals expire from their original submission time; voting never extends expiry.
- Higher-value payments require more approvals, including payments exactly at the cutoff.
- Execution uses checks-effects-interactions, a reentrancy guard and rollback on failed transfers.
- The dashboard displays public state, individual votes, blockchain-based statuses and bounded event history.

## Architecture

| Component | Responsibility |
|---|---|
| `contracts/SocietyVault.sol` | Single 175-line production contract; funds, owners, proposals, approvals and governance rules |
| `test/` and `contracts/test/ReentrantRecipient.sol` | Mocha/Chai contract tests and test-only malicious receiver |
| `frontend/index.html`, `app.js`, `state.js` | Plain HTML/CSS/JavaScript dashboard and status/action rules |
| `frontend/config.js` | Separate public Sepolia and local Hardhat settings |
| `scripts/serve-frontend.js` | Loopback-only static server with explicit file allowlist; serves compiled ABI and installed Ethers bundle |
| `frontend/deploy.*`, `deploy-settings.js` | Existing manual MetaMask deployment utility; not needed to use the deployed treasury |

Public reads flow from the browser through Ethers v6 and a public RPC to the
contract. Signing flows through MetaMask; keys remain in the wallet. The contract
is authoritative even when dashboard data becomes stale. There is no database,
backend API, React, proxy or upgrade mechanism. The static server stores no wallet data.

## Confirmed Sepolia deployment

| Item | Value |
|---|---|
| Network | Ethereum Sepolia, chain ID `11155111` |
| Contract | [0xF02c676C3BF6128B7BB5C13C5a0c64f9074CBBcc](https://sepolia.etherscan.io/address/0xF02c676C3BF6128B7BB5C13C5a0c64f9074CBBcc) |
| Transaction | [0x9a612b7ee6b2411da78a5a0c95c5c4fb0f2bd8b5fa1cbf18252024c96cba613b](https://sepolia.etherscan.io/tx/0x9a612b7ee6b2411da78a5a0c95c5c4fb0f2bd8b5fa1cbf18252024c96cba613b) |
| Deployment block | [12236882](https://sepolia.etherscan.io/block/12236882) |
| Approvals | Below 1 ETH: 3/5; at or above 1 ETH: 4/5 |
| Timelock / lifetime | 60 seconds / 1800 seconds from submission |

The successful receipt, exact deployment bytecode and constructor arguments,
runtime code (accounting for immutable values), owner membership and settings were
checked through public RPC. This is not a claim of Etherscan source-code verification.
Deployment used 18,702,237 gas and cost 0.018702237299235792 Sepolia ETH.

| Owner (deployment order) | Address |
|---|---|
| President | `0xD9b755E1a4D956c1cB2AC295EFf5C137a47dC060` |
| Vice President | `0xcf432Dd1d8399DA7836199f9C5354C4FDd2eA380` |
| Treasurer | `0x89077B7B47D99ADD2c2d19d8CC613F28CB39D8ea` |
| Student Affairs Representative | `0x528a952669C4bD941763366a17524573343A3e88` |
| Academic Representative | `0x6BD9384F3F59B3ACCCB762dCEC27Fd0Dac3fDf82` |

## Installation

Install Git and Node.js **24.x** (includes npm). The tested environment used Node
24.22.0 and npm 11.19.1. MetaMask is optional for public reads and required for signing.
From PowerShell:

```powershell
git clone https://github.com/toooooobaaa12345/Blockchain_Project.git
cd Blockchain_Project
npm.cmd ci
npm.cmd run compile
```

The lockfile pins the dependency tree. Direct dependencies are Hardhat 3.23.0,
hardhat-ethers 4.2.3, hardhat-mocha 4.0.2, Ethers 6.17.0, Mocha 12.0.3 and Chai 6.3.0.
Compilation uses Solidity 0.8.28. On non-Windows shells use `npm` instead of `npm.cmd`.
No environment file, RPC secret, private key or recovery phrase is required.

## Launch the dashboard

From the repository root in PowerShell:

```powershell
node scripts/serve-frontend.js 8081
```

Open **http://127.0.0.1:8081/?network=sepolia** (Sepolia is also the default).
Restart an older server if needed. No Hardhat node, wallet connection or deployment
is needed for public reads. The installed Ethers bundle and existing compiled ABI
are served locally. If artifacts are missing, run `npm.cmd run compile` first.

MetaMask is only needed to sign transactions; select Sepolia before connecting.
Do not open the deployment page or redeploy to use this dashboard.
The public RPC has no secret key and may be temporarily unavailable or rate-limited.
History shows at most 2000 recent blocks and 20 events; it is not a full archive.

Local Hardhat remains available at **http://127.0.0.1:8081/?network=local**.
It loads `frontend/deployment.local.json`; Sepolia never uses that local address.
For a separate local test chain, run `node scripts/local-node.js`, then
`node scripts/deploy-local.js`. These local-only setup steps are unnecessary for Sepolia.
See [frontend instructions](frontend/README.md) for details.

## Testing and verification

After installation and compilation:

```powershell
npm.cmd test
node --test frontend/state.test.js frontend/deploy-settings.test.js
```

Contract tests use disposable in-memory Hardhat accounts and state, not Sepolia.
The frontend tests require no wallet or network transactions. Final submission
checks on 29 November 2026: compilation passed, **106 contract/setup tests passed**
and **3 frontend tests passed**. JavaScript syntax checks passed.

Coverage from the earlier Feature 4 run was **100% lines and statements** for the
production contract and test helper. It was not rerun during submission finalization;
it is not branch coverage or proof of complete security. To reproduce it separately:

```powershell
npx.cmd --no-install hardhat test mocha --coverage
npm.cmd run compile -- --force
```

The second command restores normal artifacts after coverage instrumentation.
Earlier local integration checks exercised deposits, voting, cancellation and
execution. Sepolia receipt/code/settings and the actual dashboard public-read path
were verified with live RPC, a minimal DOM harness and CORS checks. These do not
constitute rendered-browser or end-to-end MetaMask signing tests. Live governance
transactions are reserved for the recorded demonstration.

## Known limitations

- This is an academic testnet prototype, not an independently audited treasury for real funds.
- Same-proposal and cross-proposal payment reentrancy are tested. Other authorized callbacks,
  read-only callbacks and gas-exhausting recipients have not been comprehensively tested.
- Owners and governance settings are immutable; there is no owner recovery, dynamic owner
  management, ERC-20 support or automatic execution. Losing enough owner keys can strand funds.
- Late approvals can make a proposal expire before execution becomes eligible. Cancellation
  is unavailable before activation, after a reset or at/after eligibility.
- The dashboard loads every proposal and limits history to the latest 2000 blocks/20 events.
  Public RPC availability and rate limits affect reads; signing requires a compatible wallet.
- Local Hardhat gas rules differ from upgraded Sepolia. Local gas figures are not Sepolia fee estimates.
- The last dependency audit (Feature 3) reported **8 affected packages: 5 high, 3 moderate**.
  These are tooling availability risks inherited from Zod, glob and minimatch; they are not
  deployed Solidity code. No direct credential-exfiltration mechanism was identified in those
  advisories. The audit was not refreshed for submission, and no dependencies were changed.
  See [PROJECT_STATUS.md](PROJECT_STATUS.md) for package/advisory details. Do not force audit fixes.
- Etherscan source publication, comprehensive security review and the recorded end-to-end
  demonstration remain outstanding. Deployment was confirmed by the user and independently
  checked on-chain; not every MetaMask rejection/account/network-change path has been manually tested.

Generated artifacts, local deployment metadata, environment files and credentials are
excluded from version control. Public contract/owner addresses and transaction hashes
are intentionally documented. No private keys or recovery phrases belong in this repository.
