# SocietyVault — Development Handoff

## Submission verification (29 November 2026)

- Reviewed all pending deployment changes on `feature/sepolia-deployment`: manual deployment utility/settings/test, static serving routes, Sepolia/local dashboard selection, CSP and documentation. No production Solidity, dependency or Hardhat configuration changes were needed.
- README now documents objectives, features, architecture, installation, launch/testing commands, verified Sepolia deployment and owners, historical coverage, dependency findings and known limitations. Earlier sections below are development history, not the current Git status or instructions to redeploy.
- Final verification passed: `npm.cmd run compile` (normal artifacts already current), `npm.cmd test` (**106 passing** including setup), frontend state/deployment tests (**3 passing**) and JavaScript syntax checks. Tests used only disposable in-memory Hardhat state; no transactions were sent to Sepolia or a running local RPC. The existing 175-line production contract is unchanged.
- The earlier 100% line/statement coverage and eight npm audit findings remain historical; neither coverage nor audit was rerun for finalization. Public-read Sepolia verification from the previous task remains recorded below. Browser/MetaMask governance demonstration and optional Etherscan source publication are still outstanding.
- Reviewed submission files for credentials and sensitive filenames; none were identified. Only public owner/contract addresses and transaction/bytecode hashes are included. Environment files, credential paths, dependencies, artifacts, coverage and local deployment metadata remain excluded from version control.
- Release target is `main`. The user explicitly authorized committing deployment changes, merging this feature branch into main and pushing main to GitHub. Consult `git log -1`, `git status --short --branch` and the remote main ref for the exact release commit and synchronization state; older branch snapshots below are historical.
- No features were added and no contract was redeployed. Live transactions are reserved for the video recording. Keep the remaining scope focused on demonstration and academic assessment.

## Sepolia deployed and dashboard connected (29 November 2026)

- Current branch: `feature/sepolia-deployment`. Preserve uncommitted work; no commit, push, merge or branch switch was performed. Earlier sections below describe historical stages.
- User deployed SocietyVault on Ethereum Sepolia, chain `11155111`: [contract 0xF02c676C3BF6128B7BB5C13C5a0c64f9074CBBcc](https://sepolia.etherscan.io/address/0xF02c676C3BF6128B7BB5C13C5a0c64f9074CBBcc), [transaction 0x9a612b7ee6b2411da78a5a0c95c5c4fb0f2bd8b5fa1cbf18252024c96cba613b](https://sepolia.etherscan.io/tx/0x9a612b7ee6b2411da78a5a0c95c5c4fb0f2bd8b5fa1cbf18252024c96cba613b), [block 12236882](https://sepolia.etherscan.io/block/12236882).
- Read-only RPC verification passed: receipt status 1, correct contract address, President as deployer, 233 confirmations at the receipt check, exact compiled creation bytecode/constructor data, and matching runtime with immutable locations accounted for. Gas used: 18,702,237; fee: 0.018702237299235792 Sepolia ETH. This does not claim Etherscan source publication/verification.
- All five owner addresses and `isOwner` memberships match deploy-settings.js in the requested order: President, Vice President, Treasurer, Student Affairs Representative, Academic Representative. Full addresses are in root README.md. On-chain settings match: standard 3, higher 4, cutoff 1 ETH, timelock 60 seconds, lifetime 1800 seconds.
- Dashboard defaults to Sepolia using the public, key-free PublicNode RPC. `?network=local` retains Hardhat and loads only the local deployment JSON. CSP adds only the exact Sepolia RPC HTTPS origin. Corrected the missing-contract error so it does not suggest redeploying Sepolia.
- Launch from the root: `node scripts/serve-frontend.js 8081`, then http://127.0.0.1:8081/?network=sepolia. No wallet or Hardhat node is needed for public reads. Do not redeploy. The user may connect MetaMask on Sepolia for separately authorized actions.
- Verification: three existing frontend preparation/state tests passed; syntax and diff checks passed. The actual served app.js public-read path ran with live RPC and a minimal DOM test harness (no wallet), showing 0 ETH, 0 proposals, five owners, correct rules and successful bounded history queries at block 12237126. Only chain/block/code/call/log RPC methods were used. Sepolia/local URL selection and RPC CORS preflight passed; static HTML/config/app/ABI routes served correctly. No rendered-browser or new MetaMask signing QA is claimed. Contract tests remain at the prior 106-pass baseline and were not rerun for this configuration change.
- Files changed in this task: frontend/config.js, frontend/index.html, frontend/app.js, frontend/README.md, README.md and PROJECT_STATUS.md. Production Solidity, dependencies and Hardhat configuration remain unchanged. No redeployment or paid transaction occurred. Remaining work: owner-driven end-to-end demonstration, optional Etherscan source verification, documentation/feasibility assessment and code review/merge only with permission. Public RPC availability/rate limits and the previously recorded security limitations remain.

## Sepolia gas investigation (historical, 29 November 2026)

- Root cause: Sepolia's Glamsterdam state-creation repricing, not coverage instrumentation or incorrect constructor encoding. The installed local Hardhat network defaults to Osaka and does not reproduce these newer gas costs. [Upgrade announcement](https://blog.ethereum.org/en/2026/09/17/glamsterdam-testnet-announcement), [EIP-8037](https://eips.ethereum.org/EIPS/eip-8037).
- Existing normal, unoptimized Solidity 0.8.28 artifact matches source and compiler output: creation code 14,122 bytes, runtime 11,154 bytes, constructor arguments 384 bytes. Creation-bytecode keccak256: `0x94b18f99c3f776b01379a81aefd3f92a9a8fe81ba4c5f4b7ba0c5eb1a357d992`.
- Exact configured constructor consumed 2,742,503 gas in a disposable local `debug_traceCall` simulation (no deployment). PublicNode Sepolia independently returned the reported 18,851,835 estimate. Ethers `eth_call` with the exact 22,622,202 buffered limit and fee fields succeeded, returning 11,154 runtime bytes. An estimate constrained to 16,777,216 failed with out-of-gas. Code-deposit state gas alone is 17,065,620 under the new pricing. The execution-only cap must not be used to clamp the combined gas budget.
- Minimal changes: deploy.js now requires read-only constructor simulation before enabling signing; deploy.html explains total versus execution gas; deploy-settings.test.js additionally checks normal source/compiler-output consistency; frontend/README.md records findings and relaunch instructions. Solidity, configuration, dependencies and the 20% buffer remain unchanged.
- Verification: three frontend preparation/state tests pass, JavaScript syntax and diff checks pass, mocked page checks confirm simulation success enables review and simulation failure blocks signing. Live read-only Ethers estimate/simulation passed. Other public RPCs were unavailable/restricted, so independent-provider consensus and MetaMask signing are not claimed. Existing 106 contract tests were not rerun for this frontend-only adjustment. No transaction was signed or sent, and no contract was deployed locally or on Sepolia during this investigation.
- Restart `node scripts/serve-frontend.js 8081`, reload http://127.0.0.1:8081/deploy.html, then connect and estimate. Keep the live estimate and buffer. If wallet tooling rejects the total using the old cap, use Glamsterdam-compatible tooling; do not lower the limit. Deployment still requires separate deliberate user signing.

## Sepolia deployment preparation

- Current branch verified: `feature/sepolia-deployment`. Earlier branch snapshots below are historical.
- Added frontend/deploy.html, deploy.js, deploy-settings.js and deploy-settings.test.js; extended the static server allowlist to serve the compiled deployment ABI/bytecode and accept an optional port argument. Instructions are in frontend/README.md.
- All five supplied addresses passed Ethers checksum, uniqueness and nonzero checks; exact order is President, Vice President, Treasurer, Student Affairs Representative, Academic Representative. Public addresses are recorded in deploy-settings.js.
- Constructor settings: 3 standard approvals, 4 high-value approvals, 1 ETH cutoff, 60-second timelock, 1800-second lifetime. Required signer is President on Sepolia chain 11155111.
- Connect and Estimate only read wallet/RPC data. Deployment requires a reviewed estimate, explicit signing button and MetaMask confirmation. Live balance, 20% gas-limit buffer, fee budget, two-minute quote age, account/network checks and explicit transaction chain ID are enforced. No private keys or recovery phrases are accessed or stored.
- Preparation test passes: owner normalization and exact constructor encoding using existing compiled artifact, without any broadcast. JavaScript syntax checks pass. Deployment HTML/scripts/artifact/Ethers routes returned HTTP 200 on port 8081. Browser/MetaMask interaction and live Sepolia fee estimation remain unverified here.
- No Sepolia deployment occurred. Solidity, dependencies and Hardhat configuration are unchanged. To launch: `node scripts/serve-frontend.js 8081`, then http://127.0.0.1:8081/deploy.html. Port 8080 was already occupied; its server was left alone. Save transaction hash/address/block after a future successful manual deployment; dashboard configuration is a separate step.

## Objective and working rules

SocietyVault is a university-level blockchain treasury for student societies: multiple executive owners approve ETH spending, followed by a mandatory waiting period before an owner executes payment. Members can publicly inspect treasury information without governance permissions.

**Tight deadline:** prioritize simple, beginner-readable, functional and secure code over advanced architecture. Read `AGENTS.md` before working. Use JavaScript, test ETH only, and no React, databases or backend servers. Implement only the requested feature. Never expose credentials. Do not commit, push, merge or switch branches without explicit permission. The roadmap below is planning context, not authorization to execute it.

## Git state at handoff

- Current branch: `feature/interface`, tracking `origin/feature/interface`.
- Remote: `https://github.com/toooooobaaa12345/Blockchain_Project.git`.
- Local main, feature/extensions and feature/interface (and recorded remote-tracking counterparts) point to f47af7f: Feature 4. Features 1-4 are on main.
- `feature/core-treasury` remains at `1f679e8` (Feature 1).
- Feature 5 frontend and local scripts are uncommitted. Preserve the supplied frontend/SocietyVault.html reference; it is not served. Review and merge require explicit permission.
- `feature/first-practice` and its remote-tracking branch remain from earlier Git practice.
- Recheck Git state when resuming; remote-tracking information has not been refreshed for this handoff.

## Stack and completed setup

Windows PowerShell; Node.js `24.22.0`, npm `11.19.1`; JavaScript ES modules; Solidity `0.8.28`.

| Installed development dependency | Version |
|---|---|
| `hardhat` | 3.23.0 |
| `@nomicfoundation/hardhat-ethers` | 4.2.3 |
| `@nomicfoundation/hardhat-mocha` | 4.0.2 |
| `ethers` | 6.17.0 |
| `mocha` | 12.0.3 |
| `chai` | 6.3.0 |

Minimal root setup includes `package.json`, `package-lock.json`, `hardhat.config.js`, `.gitignore`, `AGENTS.md`, and `test/setup.js`. Dependencies are pinned. LICENSE is preserved; README now includes the verified deployment and launch instructions. Dependencies, generated artifacts/caches, environment files and credential paths are ignored. The frontend supports both local Hardhat and the confirmed Sepolia deployment above.

Use `npm.cmd` / `npx.cmd` because PowerShell blocks the `.ps1` wrappers. Commands: `npm.cmd run compile`, `npm.cmd test`, `npm.cmd run clean`. Earlier sandbox restrictions blocked Hardhat's Windows user lookup and npm network access; approved execution outside the sandbox succeeded.

## Demonstration governance

Five equal-authority owners represent the President, Vice President, Treasurer, Student Affairs Representative and Academic Representative. These are demonstration labels, not separate on-chain roles.

Demonstration settings: **below 1 ETH: 3-of-5 approvals; at least 1 ETH: 4-of-5; 60-second timelock; 1,800-second proposal lifetime**. All settings are constructor-configurable. Standard approvals must be at least two; higher approvals must exceed standard approvals and not exceed owner count, so valid tiered configurations require at least three owners. Duration is 1 through 31,536,000 seconds (365 days). Lifetime must exceed duration and be at most 63,072,000 seconds (730 days). The positive amount cutoff is in wei.

## Completed features and contract API

Single main contract: `contracts/SocietyVault.sol`, currently **175 lines including comments and blank lines**, up from the Feature 3 baseline of 146. Separate unchanged test-only helper: `contracts/test/ReentrantRecipient.sol` (35 lines); never deploy this unrestricted helper outside local tests.

**Feature 1 — Core Treasury:** anyone can deposit ETH; only owners submit, approve or revoke proposals. Proposal IDs start at zero. Submission grants no automatic approval. Duplicate approvals, invalid inputs/IDs and unauthorized actions are rejected. Public reads and events provide transparency.

**Feature 2 — Timelock and Transaction Execution:** reaching the threshold sets `executeAfter = block.timestamp + timelockDuration`. Extra approvals preserve it. Falling below the threshold resets it to zero; regaining the threshold starts a full new wait. An authorized owner must explicitly call execution after the deadline. Expiry does not automatically send ETH.

| Function | Purpose |
|---|---|
| `constructor(initialOwners, threshold, duration, lifetime, valueCutoff, higherApprovals)` | Validate and initialize governance |
| `receive()` | Accept ETH and emit a deposit event |
| `submitProposal(recipient, amount, description)` | Create an unapproved proposal |
| `approveProposal(proposalId)` | Record approval and activate the timer at threshold |
| `revokeApproval(proposalId)` | Remove approval and reset the timer if needed |
| `executeProposal(proposalId)` | Check eligibility/funds and transfer ETH once |
| `cancelProposal(proposalId)` | Original owner/proposer cancels during an active, unelapsed timelock |
| `getBalance()`, `getOwnerCount()`, `getProposalCount()` | Public balance and array lengths |

Important public state: `owners`, `isOwner`, immutable `requiredApprovals`, `timelockDuration`, `proposalLifetime`, `highValueThreshold`, `highValueApprovals`, `proposals`, and `approvals[proposalId][owner]`. `Proposal` contains recipient, amount, description, proposer, approvalCount, executed, executeAfter, cancelled, expiresAt and approvalsRequired. Solidity supplies public getters. The private execution lock is retained.

Events: `Deposit`, `ProposalSubmitted`, `ProposalApproved`, `ApprovalRevoked`, `TimelockActivated`, `TimelockReset`, `ProposalExecuted`, `ProposalCancelled`.

## Feature 3 baseline (historical verification)

- Added a private boolean `executing` and a short `nonReentrant` modifier on `executeProposal()`. All nested payment executions are rejected while a payment is in progress. The lock clears after success; a revert rolls back the lock automatically. Existing checks-effects-interactions remain intact.
- Added constructor validation limiting timelocks to 365 days; no dependency or configuration changes.
- Successful Solidity 0.8.28 compilation; **68 passing tests**, preserving all 61 existing tests. Seven new cases cover two valid upper-bound durations, two excessive durations, same-proposal and cross-proposal callback attacks, and rejected-callback rollback/retry. Existing tests cover zero and one-second boundaries and the 60-second demonstration.
- Callback tests make the recipient an authorized owner, assert the exact guard error, check balances and proposal states, and prove later execution remains possible. Tests are in `test/SocietyVault.test.js` and `test/setup.js`.
- Installed Hardhat supports coverage and gas reporting. `npx.cmd --no-install hardhat test mocha --coverage --gas-stats` passed all 68 tests and reported **100% line and statement coverage** for both Solidity files. HTML report: `coverage/html` (ignored). This is not branch coverage or proof of complete security.
- Separate normal-build measurement (`npm.cmd test -- --gas-stats`) also passed 68 tests. Gas min/average/max: submitProposal 130,245/144,185/147,489; approveProposal 57,844/71,397/81,832; revokeApproval 34,304/36,719/38,080; executeProposal 73,666/99,653/194,929. Execution samples include malicious receivers, so these are test observations, not fixed transaction costs.
- Execution follows checks-effects-interactions: set `executed` before a checked low-level ETH call. Failed calls revert the flag and transfer. Executed proposals cannot be approved, revoked or executed again.
- Same-proposal reentrancy attempts repeat the current payment; cross-proposal attempts execute a different eligible payment during the callback. Both are now tested and blocked by the guard. Other owner-authorized callbacks (submission, approval, revocation), read-only callbacks, and gas-exhausting recipients remain outside these targeted tests. The guard does not eliminate all callback risks.
- Simple rejecting-recipient transfers and a receiver that rejects after a blocked nested call are tested; both roll back balances and proposal state and allow retry.
- Proposals may exceed current funds; execution checks the balance. Failed execution can be retried while the proposal remains active. Dynamic owners and ERC-20 support are absent.

## Feature 4: governance extensions

- Cancellation: only the original authorized proposer can cancel while `executeAfter != 0` and `block.timestamp < executeAfter`. Cancellation sets a boolean and emits `ProposalCancelled`; it preserves votes, counts and timestamps. Cancelled proposals reject further voting, cancellation and execution.
- Expiry: `expiresAt` is fixed at submission plus the immutable lifetime. No transaction is needed to expire a proposal. All proposal governance actions reject at or after expiry; reads remain public. Executed and cancelled states take precedence over expiry. Expiry is derived rather than stored as another boolean.
- Tiers: `approvalsRequired` is stored at submission using `amount >= highValueThreshold` for the higher tier. Activation, reset and execution use this proposal-specific value.
- A shared `activeProposal` modifier centralizes ID/status/expiry checks. Execution retains owner checks, the reentrancy lock, checks-effects-interactions and checked ETH transfer rollback.
- Compatibility: constructor has three new arguments and the public proposal tuple has three new fields. Two-owner treasuries and standard unanimity are no longer valid because a strictly higher tier is mandatory. Their old successful initialization cases were replaced with valid configurable tiers and explicit rejection tests. Other baseline tests use 0.1 ETH to retain their standard-tier behavior.
- Compilation succeeded with Solidity 0.8.28. **106 tests pass** (68 adapted baseline cases plus 38 new cases). Tests cover cancellation authorization/windows/history, expiry equality and status precedence, immutable expiry under resets, tier configuration and exact cutoff, higher-tier activation/reset, and retained execution/reentrancy safeguards.
- Full coverage run (`npx.cmd --no-install hardhat test mocha --coverage`) also passed all 106 tests: **100% lines and statements** for the main contract and unchanged test helper. Report: `coverage/html`. No branch-coverage or complete-security claim is implied.
- Normal-build gas (`npm.cmd test -- --gas-stats`), min/average/max: submit 177,060/191,556/194,304; approve 64,811/78,228/88,799; revoke 40,225/43,516/45,025; cancel 59,426/59,426/59,426; execute 79,276/96,012/201,986. These are local test observations, including callback cases, not fixed transaction costs.
- Design limits: late approvals can produce eligibility after expiry; such proposals cannot execute and must be resubmitted. Cancellation is unavailable before activation, after a reset, or at/after eligibility. Cancelled/expired records are never deleted. Read-only and other owner-authorized callbacks and gas-exhausting recipients remain outside targeted security testing; this is not a comprehensive audit.

## Dependency review

Last audit (Feature 3; not refreshed for Feature 4): **8 affected packages: 5 high, 3 moderate**, originating from three advisories, not eight independent exploits. No dependencies or lockfile were changed.

| Affected package (installed) | Severity | Advisory source |
|---|---|---|
| zod 3.25.76 | High | GHSA-mrhx-c7xc-m3w5 |
| hardhat 3.23.0 | High | Inherits Zod advisory |
| @nomicfoundation/hardhat-zod-utils 3.0.9 | High | Inherits Zod advisory |
| @nomicfoundation/hardhat-ethers 4.2.3 | High | Inherits Zod/Hardhat findings |
| @nomicfoundation/hardhat-mocha 4.0.2 | High | Inherits Zod/Hardhat and Mocha findings |
| glob 13.0.7 | Moderate | GHSA-3g3m-2fjr-6pw4; also inherits minimatch |
| minimatch 10.2.6 | Moderate | GHSA-g3hv-75wg-m249 |
| mocha 12.0.3 | Moderate | Inherits glob/minimatch findings |

- [Zod advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5): excessive validation memory usage; patched in 4.6.6. Hardhat/plugins require Zod ^3.23.8.
- [glob advisory](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4): directory traversal continues after cancellation, consuming resources; patched in 14.0.2. Mocha requires glob ^13.0.0.
- [minimatch advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249): malicious patterns can amplify CPU/memory use; patched in 11.0.1. Mocha/glob require ^10.2.2.
- Patched versions are outside current dependency ranges; no compatible complete fix is offered by this audit. Its hardhat-ethers 4.0.13 downgrade suggestion is marked breaking and does not resolve the full graph. Do not force overrides or run `npm audit fix --force`.
- Practical assessment: availability risks to local/CI testing and potentially Hardhat deployment processes when processing untrusted input. The packages are not part of deployed Solidity bytecode. These advisories identify no direct credential-exfiltration mechanism; this does not guarantee all tooling is safe. Keep secrets out of untrusted test/CI jobs, use isolated test-only deployment credentials, and review coordinated upstream upgrades before deployment. Re-audit and rerun tests when an approved upgrade is available.

## Remaining roadmap

1. Review Feature 5, complete browser/MetaMask validation, and merge with explicit permission.
2. Further security testing as time permits; targeted payment reentrancy and timelock bounds are complete.
3. Cancellation, expiry and tiered approvals are implemented; further extensions require explicit scope and available time.
4. Plain HTML/CSS/JavaScript frontend implemented; browser signing QA remains.
5. Sepolia deployment complete; public-read dashboard verified. Optional explorer source verification remains.
6. End-to-end demonstration.
7. Documentation and feasibility assessment.

Resume with `AGENTS.md`, this file, Git status, and the uncommitted Feature 5 files. Do not start another feature without instructions.

## Feature 5: frontend handoff

- Functional dashboard: frontend/index.html preserves the supplied mockup CSS/layout/colors, with app.js for Ethers v6 interactions, config.js for public network settings, and state.js for status/action rules. No simulated roles, funds, proposals or approvals are used. Owner labels follow deployment order, including Student Affairs Representative and Academic Representative.
- Public RPC reads work without a wallet. MetaMask signs deposits and owner actions; account/network changes and wrong-chain messages are handled. Owner permissions, cancellation window, terminal-status precedence, expiry, per-proposal approval requirements and funds checks match the contract; on-chain validation remains authoritative.
- Dashboard refreshes every 10 seconds and after confirmation. Countdown uses latest blockchain time, not a simulated clock. History is the latest 20 events in at most 2,000 blocks with 500-block queries. All proposals are read for accurate totals; this is appropriate for the small demonstration, not a large treasury.
- CSP uses same-origin scripts and only same-origin/local RPC connections by default. Future Sepolia needs a public RPC URL and its exact origin added to connect-src. No private keys or secret API credentials are stored.
- scripts/serve-frontend.js is a local-only static allowlist server, including routes for the existing Ethers browser bundle and compiled ABI. No backend API or added dependency. scripts/local-node.js starts local Hardhat without printing keys; scripts/deploy-local.js deploys only on chain 31337 and writes ignored public deployment.local.json.
- Launch from repository root: npm.cmd run compile; then node scripts/local-node.js in one terminal; node scripts/deploy-local.js in another; node scripts/serve-frontend.js in a third. Open http://127.0.0.1:8080. See frontend/README.md for MetaMask and future network configuration.
- Verification: npm.cmd test passed all 106 contract tests; node --test frontend/state.test.js passed 2 status/permissions tests; node --check frontend/app.js passed. Static HTTP returned 200. node scripts/test-frontend-local.js passed real local deployment/read/deposit/proposal/approval/cancel/execute/balance/event and static allowlist checks.
- Browser automation host was unavailable. Rendered visual QA and interactive MetaMask connection, rejection, account/network switching and signing remain unverified. Code handles these paths, but they require manual browser testing. No claim of end-to-end MetaMask validation.
- Only local test-chain deployment was performed. Local verification services were stopped after testing; restart and redeploy for your demonstration. Production Solidity, dependencies, Hardhat configuration and existing tests are unchanged. Prior coverage and audit figures remain historical; neither was rerun for the frontend.
