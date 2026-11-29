// Public settings only. For Sepolia, set chainId 11155111, a public RPC URL,
// the deployed address and deployment block; also allow its RPC origin in the CSP.
export const config = {
  name: "Hardhat local", chainId: 31337, rpcUrl: "http://127.0.0.1:8545",
  address: "", deploymentBlock: 0, eventWindow: 2000, eventChunk: 500,
};
