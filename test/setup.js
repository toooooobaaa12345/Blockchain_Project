import { expect } from "chai";
import { network } from "hardhat";

describe("Project setup", function () {
  it("connects Ethers to a local blockchain with funded test accounts", async function () {
    const connection = await network.create();

    try {
      const { ethers } = connection;
      const [account] = await ethers.getSigners();
      const chain = await ethers.provider.getNetwork();
      const balance = await ethers.provider.getBalance(account.address);

      // Hardhat provides local accounts with fake ETH for testing.
      expect(chain.chainId).to.equal(31337n);
      expect(ethers.isAddress(account.address)).to.equal(true);
      expect(balance > 0n).to.equal(true);
    } finally {
      await connection.close();
    }
  });
});
