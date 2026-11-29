import { BrowserProvider, JsonRpcProvider, Contract, Interface, formatEther, parseEther, isAddress, ZeroAddress } from "/ethers.js";
import { config } from "./config.js";
import { status, permissions } from "./state.js";

const $ = id => document.getElementById(id);
const labels = ["President", "Vice President", "Treasurer", "Student Affairs Representative", "Academic Representative"];
const names = { pending: "Pending approvals", timelocked: "Timelocked", ready: "Ready for execution", executed: "Executed", cancelled: "Cancelled", expired: "Expired" };
const escape = value => String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const short = a => `${a.slice(0, 6)}…${a.slice(-4)}`;
const countdown = seconds => `${seconds > 0n ? seconds : 0n}s`;
let provider, vault, abi, account = null, walletChain = null, busy = false, loading = false, healthy = false;
let owners = [], proposals = [], balance = 0n, now = 0n, settings, filter = "all";
let wallet = window.ethereum?.providers?.find(p => p.isMetaMask) ?? window.ethereum;
function message(text) { $("toast").textContent = text; }
function errorText(e) {
  if (e.code === 4001 || e.code === "ACTION_REJECTED") return "Transaction or connection rejected in MetaMask.";
  return e.reason || e.shortMessage || e.message || "Request failed.";
}
function canWrite() { return healthy && !!account && walletChain === config.chainId && !busy; }
function isOwner() { return owners.some(a => a.toLowerCase() === account?.toLowerCase()); }

function render() {
  $("wallet-role").textContent = account ? (isOwner() ? "Authorized owner" : "Public member") : "Public viewer";
  $("wallet-address").textContent = account ? short(account) : "No wallet connected";
  $("wallet-address").title = account || "";
  $("wallet-initials").textContent = isOwner() ? "OW" : "PV";
  $("network-warning").textContent = account && walletChain !== config.chainId ? `Wrong wallet network. Select ${config.name} (chain ${config.chainId}) in MetaMask. Public reads remain available.` : "";
  $("open-deposit").disabled = !canWrite();
  $("open-proposal").disabled = !canWrite() || !isOwner();
  document.querySelectorAll('form button[type="submit"]').forEach(b => b.disabled = !canWrite());
  if (!settings) return;
  $("balance").textContent = `${formatEther(balance)} ETH`;
  const counts = Object.fromEntries(Object.keys(names).map(s => [s, proposals.filter(p => status(p, now) === s).length]));
  $("active-count").textContent = `${counts.pending + counts.timelocked + counts.ready} / ${proposals.length}`;
  $("active-caption").textContent = `${counts.pending} pending · ${counts.timelocked} timelocked · ${counts.ready} ready`;
  $("spent").textContent = `${formatEther(proposals.filter(p => p.executed).reduce((sum, p) => sum + p.amount, 0n))} ETH`;
  $("spent-caption").textContent = `${counts.executed} executed · ${counts.cancelled} cancelled · ${counts.expired} expired`;
  $("proposal-count").textContent = proposals.length;
  $("owner-count").textContent = owners.length;
  $("rules").textContent = `Below ${formatEther(settings.cutoff)} ETH: ${settings.standard}/${owners.length} approvals. At or above: ${settings.high}/${owners.length}. Timelock: ${settings.delay}s. Lifetime: ${settings.life}s from submission. Only the proposer may cancel during the active waiting period. An owner must explicitly execute an eligible proposal.`;
  $("owners").innerHTML = owners.map((a, i) => `<div class="owner"><span class="avatar">${i + 1}</span><div class="owner-info"><div class="owner-name">${labels[i] || `Owner ${i + 1}`}</div><div class="owner-address mono" title="${a}">${short(a)}</div></div>${a.toLowerCase() === account?.toLowerCase() ? '<span class="you">YOU</span>' : ""}</div>`).join("");
  const shown = proposals.filter(p => filter === "all" || (filter === "active" ? ["pending", "timelocked", "ready"].includes(status(p, now)) : filter === "closed" ? ["cancelled", "expired"].includes(status(p, now)) : status(p, now) === filter));
  $("proposal-list").innerHTML = shown.slice().reverse().map(p => {
    const s = status(p, now), approved = p.votes[owners.findIndex(a => a.toLowerCase() === account?.toLowerCase())] || false;
    const allowed = permissions(p, now, account, canWrite() && isOwner(), approved, balance);
    return `<article class="proposal"><div class="proposal-top"><span class="proposal-id">PROPOSAL #${p.id}</span><span class="status status-${s}">${names[s]}</span></div><div class="proposal-main"><div><h3>Spending proposal #${p.id}</h3><p class="proposal-description">${escape(p.description)}</p></div><div class="amount">${formatEther(p.amount)} <small>ETH</small></div></div><div class="proposal-meta"><span title="${p.proposer}">By ${short(p.proposer)}</span><span title="${p.recipient}">To ${short(p.recipient)}</span></div><div class="proposal-bottom"><div><div class="approval-label"><strong>${p.approvalCount}/${p.approvalsRequired}</strong> approvals</div><div class="approval-dots">${owners.map((a, i) => `<span class="${p.votes[i] ? "on" : ""}" title="${labels[i] || a}: ${p.votes[i] ? "approved" : "not approved"}"></span>`).join("")}</div><details><summary class="small">Individual votes</summary>${owners.map((a,i) => `<div class="small">${labels[i] || short(a)}: ${p.votes[i] ? "Approved" : "Not approved"}</div>`).join("")}</details></div><div class="card-actions">${Object.entries(allowed).map(([action, enabled]) => `<button data-action="${action}" data-id="${p.id}" ${enabled ? "" : "disabled"}>${action}</button>`).join("")}</div></div><div class="timing">${s === "timelocked" ? `Unlocks in ${countdown(p.executeAfter - now)} · ` : ""}Expiry: ${new Date(Number(p.expiresAt) * 1000).toLocaleString()} (${countdown(p.expiresAt - now)})</div></article>`;
  }).join("") || '<div class="empty">No proposals in this view.</div>';
  $("chain-clock").textContent = `Latest block time: ${new Date(Number(now) * 1000).toLocaleString()}. Countdown updates with blockchain blocks.`;
  updateRule();
}
function updateRule() {
  if (!settings) return;
  try { const value = parseEther($("proposal-amount").value || "0"); $("proposal-rule").textContent = `${value >= settings.cutoff ? settings.high : settings.standard}/${owners.length} approvals required. Submission does not cast a vote.`; } catch { $("proposal-rule").textContent = "Enter an ETH amount with at most 18 decimals."; }
}
async function history(block) {
  const from = Math.max(config.deploymentBlock, block - config.eventWindow + 1);
  const logs = [];
  for (let start = from; start <= block; start += config.eventChunk) {
    logs.push(...await provider.getLogs({ address: config.address, fromBlock: start, toBlock: Math.min(block, start + config.eventChunk - 1) }));
  }
  const iface = new Interface(abi);
  $("history-range").textContent = `Latest 20 events · blocks ${from}–${block}`;
  $("log").innerHTML = logs.slice().reverse().slice(0, 20).map(log => {
    const event = iface.parseLog(log);
    if (!event) return "";
    const details = event.fragment.inputs.map((input, i) => `${input.name}: ${input.name === "amount" ? `${formatEther(event.args[i])} ETH` : event.args[i]}`).join(" · ");
    return `<li><span class="log-icon">↗</span><span class="log-text"><strong>${escape(event.name)}</strong><br>${escape(details)}<br><span class="mono small">${log.transactionHash}</span></span><time>Block ${log.blockNumber}</time></li>`;
  }).join("") || '<li>No events in this block window.</li>';
}
async function refresh() {
  if (loading || !vault) return;
  loading = true;
  try {
    const chain = await provider.getNetwork();
    if (Number(chain.chainId) !== config.chainId) throw Error("Configured read RPC is on the wrong network.");
    const block = await provider.getBlock("latest");
    const opts = { blockTag: block.number };
    if (await provider.getCode(config.address, block.number) === "0x") throw Error("No contract at the configured address. Check the selected network and deployment configuration.");
    const [funds, count, ownerCount, standard, high, cutoff, delay, life] = await Promise.all([
      vault.getBalance(opts), vault.getProposalCount(opts), vault.getOwnerCount(opts), vault.requiredApprovals(opts), vault.highValueApprovals(opts), vault.highValueThreshold(opts), vault.timelockDuration(opts), vault.proposalLifetime(opts),
    ]);
    const addresses = [];
    for (let i = 0n; i < ownerCount; i++) addresses.push(await vault.owners(i, opts));
    const loaded = [];
    for (let id = 0n; id < count; id++) {
      const p = await vault.proposals(id, opts);
      const votes = await Promise.all(addresses.map(a => vault.approvals(id, a, opts)));
      loaded.push({ id, recipient:p.recipient, proposer:p.proposer, amount:p.amount, description:p.description, approvalCount:p.approvalCount, approvalsRequired:p.approvalsRequired, executeAfter:p.executeAfter, expiresAt:p.expiresAt, executed:p.executed, cancelled:p.cancelled, votes });
    }
    owners = addresses; proposals = loaded; balance = funds; now = BigInt(block.timestamp);
    settings = { standard, high, cutoff, delay, life }; healthy = true;
    $("read-status").textContent = `Connected to ${config.name} · block ${block.number}`;
    try { await history(block.number); } catch(e) { $("history-range").textContent = `Event query failed: ${errorText(e)}`; $("log").textContent = "History unavailable; try Refresh."; }
  } catch(e) { healthy = false; $("read-status").textContent = `Read unavailable; displayed data may be stale. ${errorText(e)}`; }
  finally { loading = false; render(); }
}
async function syncWallet() {
  account = null; walletChain = null; render();
  if (!wallet) return;
  try { const accounts = await wallet.request({ method:"eth_accounts" }); account = accounts[0] || null; walletChain = Number(await wallet.request({ method:"eth_chainId" })); } catch(e) { message(errorText(e)); }
  render();
}
async function transact(send) {
  if (!canWrite()) return message("Connect MetaMask on the configured network and wait for current contract data.");
  busy = true; render(); message("Confirm the transaction in MetaMask.");
  try {
    const browser = new BrowserProvider(wallet);
    if (Number((await browser.getNetwork()).chainId) !== config.chainId) throw Error("Wrong wallet network.");
    const signer = await browser.getSigner();
    if ((await signer.getAddress()).toLowerCase() !== account.toLowerCase()) throw Error("Account changed; reconnect and retry.");
    const tx = await send(signer); message(`Pending confirmation: ${tx.hash}`);
    const receipt = await tx.wait();
    if (receipt.status !== 1) throw Error("Transaction failed.");
    message(`Confirmed: ${receipt.hash}`);
    document.querySelectorAll("dialog[open]").forEach(d => d.close());
    await refresh();
  } catch(e) { message(errorText(e)); }
  finally { busy = false; await syncWallet(); }
}
function amount(id) { const value = parseEther($(id).value.trim()); if (value <= 0n) throw Error("Amount must be positive."); return value; }
$("connect").onclick = async () => { if (!wallet) return message("Install MetaMask to sign transactions. Public reads do not need a wallet."); try { await wallet.request({method:"eth_requestAccounts"}); await syncWallet(); } catch(e) { message(errorText(e)); } };
wallet?.on("accountsChanged", syncWallet); wallet?.on("chainChanged", syncWallet); wallet?.on("disconnect", () => { account = null; walletChain = null; render(); });
$("refresh").onclick = refresh;
for (const kind of ["deposit", "proposal"]) $("open-" + kind).onclick = () => $(kind + "-dialog").showModal();
document.querySelectorAll("[data-close]").forEach(b => b.onclick = () => $(b.dataset.close).close());
document.querySelectorAll("[data-filter]").forEach(b => b.onclick = () => { filter = b.dataset.filter; document.querySelectorAll("[data-filter]").forEach(x => x.setAttribute("aria-pressed", String(x === b))); render(); });
$("proposal-list").onclick = e => { const b = e.target.closest("button[data-action]"); if (b && !b.disabled) transact(signer => new Contract(config.address, abi, signer)[`${b.dataset.action}Proposal`](b.dataset.id)); };
$("proposal-amount").oninput = updateRule;
$("deposit-form").onsubmit = e => { e.preventDefault(); try { const value = amount("deposit-amount"); transact(signer => signer.sendTransaction({ to:config.address, value })); } catch(e) { message(errorText(e)); } };
$("proposal-form").onsubmit = e => { e.preventDefault(); try { const recipient = $("proposal-recipient").value.trim(), value = amount("proposal-amount"); if (!isAddress(recipient) || recipient === ZeroAddress) throw Error("Enter a valid nonzero recipient address."); if (!isOwner()) throw Error("Only owners may submit proposals."); transact(signer => new Contract(config.address, abi, signer).submitProposal(recipient, value, $("proposal-description").value.trim())); } catch(e) { message(errorText(e)); } };
async function start() {
  if (config.chainId === 31337) { const response = await fetch("./deployment.local.json", {cache:"no-store"}); if (response.ok) Object.assign(config, await response.json()); }
  document.querySelector(".network").textContent = `${config.name} · ${config.chainId}`;
  $("contract-address").textContent = config.address || "Not configured — run local deployment.";
  await syncWallet();
  if (!isAddress(config.address)) throw Error("Configure a contract address or run the local deployment script.");
  const response = await fetch("/abi.json"); if (!response.ok) throw Error("Compile the contract first.");
  abi = await response.json(); provider = new JsonRpcProvider(config.rpcUrl, undefined, { cacheTimeout: -1 }); provider.pollingInterval = 5000;
  vault = new Contract(config.address, abi, provider);
  await refresh(); setInterval(refresh, 10000);
}
render(); start().catch(e => { $("read-status").textContent = errorText(e); });
