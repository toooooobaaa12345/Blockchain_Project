import { BrowserProvider, ContractFactory, getAddress, ZeroAddress, formatEther, keccak256 } from "/ethers.js";
import { ownerAddresses, ownerRoles, constructorArgs, sepoliaChainId } from "./deploy-settings.js";

const $ = id => document.getElementById(id);
const wallet = window.ethereum?.providers?.find(p => p.isMetaMask) ?? (window.ethereum?.isMetaMask ? window.ethereum : null);
let quote = null, busy = false, sent = false, connected = false, generation = 0;
const owners = ownerAddresses.map(getAddress);
if (new Set(owners).size !== 5 || owners.includes(ZeroAddress)) throw Error("Invalid owner addresses.");
owners.forEach((address, i) => { const li = document.createElement("li"); li.textContent = `${ownerRoles[i]}: ${address}`; $("owners").append(li); });
const args = [owners, ...constructorArgs.slice(1)];
function message(text) { $("message").textContent = text; }
function controls() {
  $("connect").disabled = busy || sent;
  $("estimate").disabled = busy || sent || !connected;
  $("reviewed").disabled = busy || sent || !quote;
  $("deploy").disabled = busy || sent || !quote || !$("reviewed").checked;
}
function invalidate() {
  generation++; connected = false; quote = null; $("reviewed").checked = false;
  $("estimate-details").textContent = "Wallet changed. Reconnect and estimate again.";
  controls();
}
async function verifiedSigner() {
  if (!wallet) throw Error("MetaMask is required. Open this page in a browser with MetaMask installed.");
  const chain = BigInt(await wallet.request({method:"eth_chainId"}));
  if (chain !== sepoliaChainId) throw Error("Wrong network. Select Ethereum Sepolia (11155111) in MetaMask.");
  const accounts = await wallet.request({method:"eth_accounts"});
  if (!accounts[0] || getAddress(accounts[0]) !== owners[0]) throw Error(`Select the President's wallet: ${owners[0]}`);
  const provider = new BrowserProvider(wallet, undefined, {cacheTimeout:-1});
  const signer = await provider.getSigner(owners[0]);
  return {provider, signer};
}
async function run(action) {
  busy = true; controls();
  try { await action(); } catch(e) {
    quote = null; $("reviewed").checked = false;
    message(e.code === 4001 || e.code === "ACTION_REJECTED" ? "Request rejected in MetaMask. Nothing new was signed by this page." : (e.reason || e.shortMessage || e.message));
  } finally { busy = false; controls(); }
}
$("connect").onclick = () => run(async () => {
  invalidate();
  if (!wallet) throw Error("Install MetaMask to connect.");
  await wallet.request({method:"eth_requestAccounts"});
  await verifiedSigner(); connected = true;
  message(`Connected President: ${owners[0]} on Ethereum Sepolia. Estimate next; no transaction has been sent.`);
});
$("estimate").onclick = () => run(async () => {
  quote = null; $("reviewed").checked = false;
  const version = generation;
  const {provider, signer} = await verifiedSigner();
  const response = await fetch("/deployment-artifact.json", {cache:"no-store"});
  if (!response.ok) throw Error("Compiled artifact unavailable. Restore the existing compiled SocietyVault artifact.");
  const artifact = await response.json();
  if (!/^0x[0-9a-f]+$/i.test(artifact.bytecode) || artifact.bytecode === "0x") throw Error("Invalid deployment bytecode.");
  const factory = new ContractFactory(artifact.abi, artifact.bytecode, signer);
  const request = await factory.getDeployTransaction(...args);
  const gas = await signer.estimateGas(request);
  // Sepolia includes state-creation gas; do not clamp this to the execution-only cap.
  const gasLimit = (gas * 120n + 99n) / 100n;
  const fees = await provider.getFeeData();
  const fee = fees.maxFeePerGas ?? fees.gasPrice;
  if (fee === null) throw Error("RPC did not return fee information. Retry estimation.");
  const feeFields = fees.maxFeePerGas !== null && fees.maxPriorityFeePerGas !== null
    ? {maxFeePerGas:fees.maxFeePerGas, maxPriorityFeePerGas:fees.maxPriorityFeePerGas} : {gasPrice:fee};
  const balance = await provider.getBalance(owners[0]);
  const maximumCost = gasLimit * fee;
  $("estimate-details").textContent = `Deployer: ${owners[0]}\nBalance: ${formatEther(balance)} Sepolia ETH\nEstimated gas: ${gas}\nBuffered gas limit: ${gasLimit}\nEstimated fee at quoted rate: ${formatEther(gas * fee)} ETH\nMaximum fee budget: ${formatEther(maximumCost)} ETH\nBytecode hash: ${keccak256(artifact.bytecode)}`;
  if (balance < maximumCost) throw Error("Insufficient Sepolia ETH for the buffered deployment fee. Do not sign; fund the President account and re-estimate.");
  // eth_call runs the constructor without signing, broadcasting or saving a contract.
  const runtime = await signer.call({...request, gasLimit, ...feeFields});
  if (runtime === "0x") throw Error("Deployment simulation returned no contract code. Do not sign.");
  await verifiedSigner();
  if (generation !== version) throw Error("Wallet changed during estimation. Reconnect.");
  quote = {artifact, gasLimit, feeFields, maximumCost, version, time:Date.now()};
  message("Estimate ready; read-only constructor simulation passed with the buffered gas limit. Review the configuration and fee before requesting signing.");
});
$("reviewed").onchange = controls;
$("deploy").onclick = () => run(async () => {
  const reviewed = quote;
  if (!reviewed || !$("reviewed").checked || sent) throw Error("Estimate and review first.");
  if (Date.now() - reviewed.time > 120000) throw Error("Estimate is over two minutes old. Estimate again before signing.");
  const {provider, signer} = await verifiedSigner();
  if (await provider.getBalance(owners[0]) < reviewed.maximumCost) throw Error("Balance changed. Estimate again.");
  if (generation !== reviewed.version) throw Error("Wallet changed. Reconnect and estimate again.");
  message("Review the contract deployment in MetaMask. It sends zero ETH plus the displayed gas fee.");
  const factory = new ContractFactory(reviewed.artifact.abi, reviewed.artifact.bytecode, signer);
  const contract = await factory.deploy(...args, {chainId:sepoliaChainId, gasLimit:reviewed.gasLimit, ...reviewed.feeFields});
  sent = true; controls();
  const tx = contract.deploymentTransaction();
  $("result").textContent = `Broadcast transaction: ${tx.hash}. Save this hash. Do not submit another deployment.`;
  message("Deployment submitted; waiting for one confirmation.");
  const receipt = await tx.wait(1);
  if (!receipt || receipt.status !== 1 || !receipt.contractAddress) throw Error("Deployment did not confirm successfully. Inspect the transaction hash before retrying.");
  $("result").textContent = `Deployed contract: ${receipt.contractAddress}\nTransaction hash: ${receipt.hash}\nDeployment block: ${receipt.blockNumber}`;
  $("result").style.whiteSpace = "pre-wrap";
  message("Deployment confirmed on Sepolia. Save the address, transaction hash and block number for dashboard configuration.");
});
wallet?.on("accountsChanged", invalidate); wallet?.on("chainChanged", invalidate); wallet?.on("disconnect", invalidate);
controls();
