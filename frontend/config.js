// Public settings only. Reading Sepolia requires no wallet or secret API key.
const networks = {
  sepolia: {
    name: "Ethereum Sepolia", chainId: 11155111,
    rpcUrl: "https://ethereum-sepolia-rpc.publicnode.com",
    address: "0xF02c676C3BF6128B7BB5C13C5a0c64f9074CBBcc", deploymentBlock: 12236882,
  },
  local: {
    name: "Hardhat local", chainId: 31337, rpcUrl: "http://127.0.0.1:8545",
    address: "", deploymentBlock: 0, // app.js loads deployment.local.json only in local mode.
  },
};
const selected = new URLSearchParams(globalThis.location?.search ?? "").get("network") || "sepolia";
if (!Object.hasOwn(networks, selected)) throw Error("Use ?network=sepolia or ?network=local.");
export const config = { ...networks[selected], eventWindow: 2000, eventChunk: 500 };
