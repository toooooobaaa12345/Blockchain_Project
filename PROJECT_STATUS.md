# SocietyVault — Development Handoff

## Objective and working rules

SocietyVault is a university-level blockchain treasury for student societies: multiple executive owners approve ETH spending, followed by a mandatory waiting period before an owner executes payment. Members can publicly inspect treasury information without governance permissions.

**Tight deadline:** prioritize simple, beginner-readable, functional and secure code over advanced architecture. Read `AGENTS.md` before working. Use JavaScript, test ETH only, and no React, databases or backend servers. Implement only the requested feature. Never expose credentials. Do not commit, push, merge or switch branches without explicit permission. The roadmap below is planning context, not authorization to execute it.

## Git state at handoff

- Current branch: `feature/testing`, tracking `origin/feature/testing`.
- Remote: `https://github.com/toooooobaaa12345/Blockchain_Project.git`.
- Local `main`, `feature/timelock`, and `feature/testing`, plus their recorded remote-tracking branches, point to `e274c73` (Feature 2). Feature 2 is now on main; the previous handoff's pending-merge note is stale. Formal review status is not established by Git history.
- `feature/core-treasury` remains at `1f679e8` (Feature 1).
- **Feature 3 is implemented but uncommitted**: contract hardening, tests, one test-only receiver, and this updated handoff. Preserve working-tree changes; review and merge require explicit permission.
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

Minimal root setup includes `package.json`, `package-lock.json`, `hardhat.config.js`, `.gitignore`, `AGENTS.md`, and `test/setup.js`. Dependencies are pinned. README and LICENSE were preserved. Dependencies, generated artifacts/caches, environment files and credential paths are ignored. No frontend or Sepolia deployment exists.

Use `npm.cmd` / `npx.cmd` because PowerShell blocks the `.ps1` wrappers. Commands: `npm.cmd run compile`, `npm.cmd test`, `npm.cmd run clean`. Earlier sandbox restrictions blocked Hardhat's Windows user lookup and npm network access; approved execution outside the sandbox succeeded.

## Demonstration governance

Five equal-authority owners represent the President, Vice President, Treasurer, Student Affairs Representative and Academic Representative. These are demonstration labels, not separate on-chain roles.

Demonstration settings: **3 approvals out of 5 owners; 60-second timelock**. Owners, threshold and duration are constructor parameters, not hardcoded. At least two unique nonzero owners and two approvals are required; threshold cannot exceed owner count. Duration must be between 1 and 31,536,000 seconds (365 days), inclusive.

## Completed features and contract API

Single main contract: `contracts/SocietyVault.sol`, currently **146 lines including comments and blank lines**, up from 136. Separate test-only helper: `contracts/test/ReentrantRecipient.sol` (35 lines); never deploy this unrestricted helper outside local tests.

**Feature 1 — Core Treasury:** anyone can deposit ETH; only owners submit, approve or revoke proposals. Proposal IDs start at zero. Submission grants no automatic approval. Duplicate approvals, invalid inputs/IDs and unauthorized actions are rejected. Public reads and events provide transparency.

**Feature 2 — Timelock and Transaction Execution:** reaching the threshold sets `executeAfter = block.timestamp + timelockDuration`. Extra approvals preserve it. Falling below the threshold resets it to zero; regaining the threshold starts a full new wait. An authorized owner must explicitly call execution after the deadline. Expiry does not automatically send ETH.

| Function | Purpose |
|---|---|
| `constructor(initialOwners, threshold, duration)` | Validate and initialize governance |
| `receive()` | Accept ETH and emit a deposit event |
| `submitProposal(recipient, amount, description)` | Create an unapproved proposal |
| `approveProposal(proposalId)` | Record approval and activate the timer at threshold |
| `revokeApproval(proposalId)` | Remove approval and reset the timer if needed |
| `executeProposal(proposalId)` | Check eligibility/funds and transfer ETH once |
| `getBalance()`, `getOwnerCount()`, `getProposalCount()` | Public balance and array lengths |

Important public state: `owners` array, `isOwner` mapping, immutable `requiredApprovals` and `timelockDuration`, `proposals` array, and nested `approvals[proposalId][owner]` mapping. `Proposal` contains recipient, amount, description, proposer, approvalCount, executed and executeAfter. Solidity supplies getters for public state.

Events: `Deposit`, `ProposalSubmitted`, `ProposalApproved`, `ApprovalRevoked`, `TimelockActivated`, `TimelockReset`, `ProposalExecuted`.

## Feature 3 and latest verification

- Added a private boolean `executing` and a short `nonReentrant` modifier on `executeProposal()`. All nested payment executions are rejected while a payment is in progress. The lock clears after success; a revert rolls back the lock automatically. Existing checks-effects-interactions remain intact.
- Added constructor validation limiting timelocks to 365 days; no dependency or configuration changes.
- Successful Solidity 0.8.28 compilation; **68 passing tests**, preserving all 61 existing tests. Seven new cases cover two valid upper-bound durations, two excessive durations, same-proposal and cross-proposal callback attacks, and rejected-callback rollback/retry. Existing tests cover zero and one-second boundaries and the 60-second demonstration.
- Callback tests make the recipient an authorized owner, assert the exact guard error, check balances and proposal states, and prove later execution remains possible. Tests are in `test/SocietyVault.test.js` and `test/setup.js`.
- Installed Hardhat supports coverage and gas reporting. `npx.cmd --no-install hardhat test mocha --coverage --gas-stats` passed all 68 tests and reported **100% line and statement coverage** for both Solidity files. HTML report: `coverage/html` (ignored). This is not branch coverage or proof of complete security.
- Separate normal-build measurement (`npm.cmd test -- --gas-stats`) also passed 68 tests. Gas min/average/max: submitProposal 130,245/144,185/147,489; approveProposal 57,844/71,397/81,832; revokeApproval 34,304/36,719/38,080; executeProposal 73,666/99,653/194,929. Execution samples include malicious receivers, so these are test observations, not fixed transaction costs.
- Execution follows checks-effects-interactions: set `executed` before a checked low-level ETH call. Failed calls revert the flag and transfer. Executed proposals cannot be approved, revoked or executed again.
- Same-proposal reentrancy attempts repeat the current payment; cross-proposal attempts execute a different eligible payment during the callback. Both are now tested and blocked by the guard. Other owner-authorized callbacks (submission, approval, revocation), read-only callbacks, and gas-exhausting recipients remain outside these targeted tests. The guard does not eliminate all callback risks.
- Simple rejecting-recipient transfers and a receiver that rejects after a blocked nested call are tested; both roll back balances and proposal state and allow retry.
- Proposals may exceed current funds; execution checks the balance. Failed execution can be retried. No cancellation, expiry, tiered approvals, dynamic owners or ERC-20 support exists.

## Dependency review

Fresh `npm.cmd audit --json`: **8 affected packages: 5 high, 3 moderate**, originating from three advisories, not eight independent exploits. No dependencies or lockfile were changed.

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

1. Review Feature 3 and merge into `main` with explicit permission; verify any outstanding Feature 2 review.
2. Further security testing as time permits; targeted payment reentrancy and timelock bounds are complete.
3. Selected optional extensions, only if time permits and explicitly requested.
4. Simple HTML, CSS and JavaScript frontend.
5. Sepolia deployment using test ETH only.
6. End-to-end demonstration.
7. Documentation and feasibility assessment.

Resume with `AGENTS.md`, this file, Git status, and the uncommitted Feature 3 diff. Do not start another feature without instructions.
