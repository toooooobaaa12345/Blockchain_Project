import { network } from "hardhat";
// Local test RPC only; unlike the CLI banner this does not print account keys.
const server = await network.createServer(undefined, "127.0.0.1", 8545);
await server.listen();
console.log("Local Hardhat RPC: http://127.0.0.1:8545 (chain 31337)");
