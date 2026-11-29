import assert from "node:assert/strict";
import { JsonRpcProvider, Contract, parseEther } from "ethers";
import { status } from "../frontend/state.js";
const base = "http://127.0.0.1:8080";
for (const path of ["/", "/app.js", "/config.js", "/state.js", "/ethers.js"]) {
  assert.equal((await fetch(base + path)).status, 200, path);
}
assert.equal((await fetch(base + "/.env")).status, 404);
assert.equal((await fetch(base + "/package.json")).status, 404);
const abi = await (await fetch(base + "/abi.json")).json();
const { address } = await (await fetch(base + "/deployment.local.json")).json();
const provider = new JsonRpcProvider("http://127.0.0.1:8545", undefined, { cacheTimeout: -1 });
assert.equal((await provider.getNetwork()).chainId, 31337n);
const vault = new Contract(address, abi, provider);
assert.equal(await vault.getOwnerCount(), 5n);
const owners = await Promise.all([0,1,2].map(i => provider.getSigner(i)));
const member = await provider.getSigner(6), recipient = await member.getAddress();
assert.equal(await vault.isOwner(recipient), false);
const before = await vault.getBalance();
await (await member.sendTransaction({ to:address, value:parseEther("0.1") })).wait();
assert.equal(await vault.getBalance(), before + parseEther("0.1"));
const start = await vault.getProposalCount();
for (const action of ["cancelProposal", "executeProposal"]) {
  const id = await vault.getProposalCount();
  await (await vault.connect(owners[0]).submitProposal(recipient, parseEther("0.01"), "Local integration verification")).wait();
  for (const owner of owners) await (await vault.connect(owner).approveProposal(id)).wait();
  if (action === "executeProposal") {
    await provider.send("evm_increaseTime", [61]); await provider.send("evm_mine", []);
  }
  await (await vault.connect(owners[0])[action](id)).wait();
  const p = await vault.proposals(id), block = await provider.getBlock("latest");
  assert.equal(status(p, BigInt(block.timestamp)), action === "cancelProposal" ? "cancelled" : "executed");
}
assert.equal(await vault.getProposalCount(), start + 2n);
assert.equal(await vault.getBalance(), before + parseEther("0.09"));
assert.ok((await provider.getLogs({ address, fromBlock:0, toBlock:"latest" })).length > 0);
provider.destroy();
console.log("PASS: static allowlist, served ABI, public reads, non-owner deposit, owner proposals, approvals, cancellation, execution, balances, and events.");
