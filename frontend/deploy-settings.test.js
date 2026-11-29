import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ContractFactory, getAddress, ZeroAddress, AbiCoder } from "ethers";
import { ownerAddresses, constructorArgs, sepoliaChainId } from "./deploy-settings.js";

test("Sepolia owners and deployment parameters encode correctly without signing", async () => {
  assert.equal(sepoliaChainId,11155111n);
  assert.equal(ownerAddresses.length,5);
  assert.equal(new Set(ownerAddresses.map(a => a.toLowerCase())).size,5);
  for (const a of ownerAddresses) { assert.equal(getAddress(a),a); assert.notEqual(a,ZeroAddress); }
  const artifact = JSON.parse(await readFile(new URL("../artifacts/contracts/SocietyVault.sol/SocietyVault.json",import.meta.url),"utf8"));
  assert.equal(artifact.contractName,"SocietyVault");
  assert.match(artifact.bytecode,/^0x[0-9a-f]+$/i);
  const build = JSON.parse(await readFile(new URL(`../artifacts/build-info/${artifact.buildInfoId}.json`,import.meta.url),"utf8"));
  const output = JSON.parse(await readFile(new URL(`../artifacts/build-info/${artifact.buildInfoId}.output.json`,import.meta.url),"utf8"));
  const source = await readFile(new URL("../contracts/SocietyVault.sol",import.meta.url),"utf8");
  assert.equal(build.input.sources[artifact.inputSourceName].content,source,"Use current, non-instrumented source");
  assert.equal(artifact.bytecode,"0x" + output.output.contracts[artifact.inputSourceName].SocietyVault.evm.bytecode.object);
  const factory = new ContractFactory(artifact.abi,artifact.bytecode);
  const tx = await factory.getDeployTransaction(...constructorArgs);
  assert.equal(tx.to,undefined);
  const encoded = "0x" + tx.data.slice(artifact.bytecode.length);
  const decoded = AbiCoder.defaultAbiCoder().decode(["address[]","uint256","uint256","uint256","uint256","uint256"],encoded);
  assert.deepEqual(Array.from(decoded[0]),ownerAddresses);
  assert.deepEqual(Array.from(decoded).slice(1),[3n,60n,1800n,1000000000000000000n,4n]);
});
