import hardhatEthers from "@nomicfoundation/hardhat-ethers";
import hardhatMocha from "@nomicfoundation/hardhat-mocha";

export default {
  plugins: [hardhatEthers, hardhatMocha],
  solidity: "0.8.28",
};
