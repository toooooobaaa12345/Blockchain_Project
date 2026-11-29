import assert from "node:assert/strict";
import { expect } from "chai";
import { network } from "hardhat";

describe("SocietyVault", function () {
  let connection, ethers, owners, member, recipient, factory, vault, amount;

  beforeEach(async function () {
    connection = await network.create();
    ethers = connection.ethers;
    const accounts = await ethers.getSigners();
    owners = accounts.slice(0, 5);
    [member, recipient] = accounts.slice(5, 7);
    factory = await ethers.getContractFactory("SocietyVault");
    vault = await deployVault(owners.map((owner) => owner.address), 3, 60);
    await vault.waitForDeployment();
    amount = ethers.parseEther("0.1");
  });

  afterEach(async function () {
    await connection.close();
  });

  // Defaults match the demo; individual tests can override constructor settings.
  function deployVault(addresses, threshold, duration, lifetime = 1800, cutoff = ethers.parseEther("1"), higher = threshold + 1) {
    return factory.deploy(addresses, threshold, duration, lifetime, cutoff, higher);
  }

  // Inspect receipts directly so no extra assertion plugin is needed.
  async function expectEvent(transaction, name, args) {
    const receipt = await (await transaction).wait();
    const events = receipt.logs.map((log) => vault.interface.parseLog(log)).filter((event) => event?.name === name);
    expect(events).to.have.lengthOf(1);
    expect(events[0].name).to.equal(name);
    expect(Array.from(events[0].args)).to.deep.equal(args);
    return receipt;
  }

  describe("Initialization", function () {
    it("stores five equal owners and a threshold of three", async function () {
      expect(await vault.getOwnerCount()).to.equal(5n);
      expect(await vault.requiredApprovals()).to.equal(3n);
      expect(await vault.timelockDuration()).to.equal(60n);
      for (let i = 0; i < owners.length; i++) {
        expect(await vault.owners(i)).to.equal(owners[i].address);
        expect(await vault.isOwner(owners[i].address)).to.equal(true);
      }
      expect(await vault.isOwner(member.address)).to.equal(false);
      expect(await vault.getProposalCount()).to.equal(0n);
      expect(await vault.getBalance()).to.equal(0n);
    });

    for (const [count, threshold] of [[3, 2], [4, 2], [5, 4]]) {
      it(`supports a configurable ${threshold}-of-${count} treasury`, async function () {
        const other = await deployVault(owners.slice(0, count).map((owner) => owner.address), threshold, 60);
        await other.waitForDeployment();
        expect(await other.getOwnerCount()).to.equal(BigInt(count));
        expect(await other.requiredApprovals()).to.equal(BigInt(threshold));
      });
    }

    for (const count of [0, 1]) {
      it(`rejects ${count} owners`, async function () {
        await assert.rejects(
          deployVault(owners.slice(0, count).map((owner) => owner.address), 2, 60),
          /At least two owners required/,
        );
      });
    }

    for (const threshold of [0, 1, 6]) {
      it(`rejects an invalid threshold of ${threshold}`, async function () {
        await assert.rejects(
          deployVault(owners.map((owner) => owner.address), threshold, 60),
          /Invalid approval threshold/,
        );
      });
    }

    it("rejects duplicate owners, including non-adjacent duplicates", async function () {
      await assert.rejects(
        deployVault([owners[0].address, owners[1].address, owners[0].address], 2, 60),
        /Duplicate owner/,
      );
    });

    it("rejects a zero-address owner", async function () {
      await assert.rejects(
        deployVault([owners[0].address, ethers.ZeroAddress], 2, 60),
        /Owner cannot be zero address/,
      );
    });
  });

  describe("Funding", function () {
    it("accepts ETH from members and owners and emits deposit events", async function () {
      for (const sender of [member, owners[0]]) {
        await expectEvent(
          sender.sendTransaction({ to: await vault.getAddress(), value: amount }),
          "Deposit", [sender.address, amount],
        );
      }
      expect(await vault.getBalance()).to.equal(amount * 2n);
      expect(await ethers.provider.getBalance(await vault.getAddress())).to.equal(amount * 2n);
      expect(await vault.isOwner(member.address)).to.equal(false);
    });
  });

  describe("Proposals", function () {
    it("stores proposal details with zero approvals and emits a submission event", async function () {
      await expectEvent(
        vault.submitProposal(recipient.address, amount, "Student event"),
        "ProposalSubmitted", [0n, owners[0].address, recipient.address, amount, "Student event"],
      );
      const proposal = await vault.proposals(0);
      expect(proposal.recipient).to.equal(recipient.address);
      expect(proposal.amount).to.equal(amount);
      expect(proposal.description).to.equal("Student event");
      expect(proposal.proposer).to.equal(owners[0].address);
      expect(proposal.approvalCount).to.equal(0n);
      expect(proposal.executed).to.equal(false);
      expect(proposal.executeAfter).to.equal(0n);
      expect(await vault.approvals(0, owners[0].address)).to.equal(false);
      expect(await vault.getProposalCount()).to.equal(1n);
    });

    it("lets every owner submit and assigns sequential IDs starting at zero", async function () {
      for (let i = 0; i < owners.length; i++) {
        await expectEvent(
          vault.connect(owners[i]).submitProposal(recipient.address, amount, "Supplies"),
          "ProposalSubmitted", [BigInt(i), owners[i].address, recipient.address, amount, "Supplies"],
        );
        expect((await vault.proposals(i)).proposer).to.equal(owners[i].address);
      }
      expect(await vault.getProposalCount()).to.equal(5n);
    });

    it("allows proposals before the treasury is funded", async function () {
      await (await vault.submitProposal(recipient.address, amount, "Future funding")).wait();
      expect(await vault.getBalance()).to.equal(0n);
      expect((await vault.proposals(0)).amount).to.equal(amount);
    });

    it("rejects a zero amount", async function () {
      await assert.rejects(vault.submitProposal(recipient.address, 0, "Invalid"), /Amount must be greater than zero/);
      expect(await vault.getProposalCount()).to.equal(0n);
    });

    it("rejects a zero-address recipient", async function () {
      await assert.rejects(vault.submitProposal(ethers.ZeroAddress, amount, "Invalid"), /Recipient cannot be zero address/);
      expect(await vault.getProposalCount()).to.equal(0n);
    });

    it("rejects submission by a non-owner", async function () {
      await assert.rejects(vault.connect(member).submitProposal(recipient.address, amount, "Invalid"), /Only owners/);
      expect(await vault.getProposalCount()).to.equal(0n);
    });
  });

  describe("Approvals and revocations", function () {
    beforeEach(async function () {
      await (await vault.submitProposal(recipient.address, amount, "Student event")).wait();
    });

    it("records individual approvals and emits an event", async function () {
      await expectEvent(vault.connect(owners[1]).approveProposal(0), "ProposalApproved", [0n, owners[1].address]);
      expect(await vault.approvals(0, owners[1].address)).to.equal(true);
      expect(await vault.approvals(0, owners[0].address)).to.equal(false);
      expect((await vault.proposals(0)).approvalCount).to.equal(1n);
    });

    it("reaches three approvals without executing or transferring ETH", async function () {
      await (await member.sendTransaction({ to: await vault.getAddress(), value: amount })).wait();
      const recipientBalance = await ethers.provider.getBalance(recipient.address);
      for (let i = 0; i < 3; i++) {
        await (await vault.connect(owners[i]).approveProposal(0)).wait();
        expect((await vault.proposals(0)).approvalCount).to.equal(BigInt(i + 1));
      }
      const proposal = await vault.proposals(0);
      expect(proposal.approvalCount).to.equal(await vault.requiredApprovals());
      expect(proposal.executed).to.equal(false);
      expect(await vault.getBalance()).to.equal(amount);
      expect(await ethers.provider.getBalance(recipient.address)).to.equal(recipientBalance);
    });

    it("allows all five equal owners to approve independently", async function () {
      for (const owner of owners) {
        await (await vault.connect(owner).approveProposal(0)).wait();
        expect(await vault.approvals(0, owner.address)).to.equal(true);
      }
      expect((await vault.proposals(0)).approvalCount).to.equal(5n);
    });

    it("rejects duplicate approval without changing the count", async function () {
      await (await vault.approveProposal(0)).wait();
      await assert.rejects(vault.approveProposal(0), /Already approved/);
      expect((await vault.proposals(0)).approvalCount).to.equal(1n);
      expect(await vault.approvals(0, owners[0].address)).to.equal(true);
    });

    it("revokes approval, emits an event, and permits later reapproval", async function () {
      await (await vault.approveProposal(0)).wait();
      await expectEvent(vault.revokeApproval(0), "ApprovalRevoked", [0n, owners[0].address]);
      expect(await vault.approvals(0, owners[0].address)).to.equal(false);
      expect((await vault.proposals(0)).approvalCount).to.equal(0n);
      await assert.rejects(vault.revokeApproval(0), /No approval to revoke/);
      await (await vault.approveProposal(0)).wait();
      expect(await vault.approvals(0, owners[0].address)).to.equal(true);
      expect((await vault.proposals(0)).approvalCount).to.equal(1n);
    });

    it("can fall below the threshold after a revocation", async function () {
      for (const owner of owners.slice(0, 3)) {
        await (await vault.connect(owner).approveProposal(0)).wait();
      }
      await (await vault.connect(owners[1]).revokeApproval(0)).wait();
      expect((await vault.proposals(0)).approvalCount).to.equal(2n);
      expect(await vault.approvals(0, owners[1].address)).to.equal(false);
      expect(await vault.approvals(0, owners[0].address)).to.equal(true);
    });

    it("rejects revocation by an owner who did not approve", async function () {
      await (await vault.approveProposal(0)).wait();
      await assert.rejects(vault.connect(owners[1]).revokeApproval(0), /No approval to revoke/);
      expect((await vault.proposals(0)).approvalCount).to.equal(1n);
      expect(await vault.approvals(0, owners[0].address)).to.equal(true);
    });

    it("keeps approvals separate for different proposals", async function () {
      await (await vault.submitProposal(recipient.address, amount, "Second event")).wait();
      await (await vault.approveProposal(0)).wait();
      expect(await vault.approvals(1, owners[0].address)).to.equal(false);
      expect((await vault.proposals(1)).approvalCount).to.equal(0n);
      await assert.rejects(vault.revokeApproval(1), /No approval to revoke/);
      await (await vault.approveProposal(1)).wait();
      await (await vault.revokeApproval(0)).wait();
      expect((await vault.proposals(0)).approvalCount).to.equal(0n);
      expect((await vault.proposals(1)).approvalCount).to.equal(1n);
    });

    for (const action of ["approveProposal", "revokeApproval"]) {
      it(`rejects non-owner access to ${action}`, async function () {
        await assert.rejects(vault.connect(member)[action](0), /Only owners/);
        expect((await vault.proposals(0)).approvalCount).to.equal(0n);
      });

      for (const id of [1n, 999n]) {
        it(`rejects invalid proposal ID ${id} for ${action}`, async function () {
          await assert.rejects(vault[action](id), /Invalid proposal ID/);
          expect((await vault.proposals(0)).approvalCount).to.equal(0n);
        });
      }
    }
  });

  describe("Timelock configuration", function () {
    for (const duration of [365 * 24 * 60 * 60 - 1, 365 * 24 * 60 * 60]) {
      it(`accepts duration ${duration} at the upper boundary`, async function () {
        const other = await deployVault(owners.map((owner) => owner.address), 3, duration, 63072000);
        await other.waitForDeployment();
        expect(await other.timelockDuration()).to.equal(BigInt(duration));
      });
    }

    for (const duration of [31536001n, (1n << 256n) - 1n]) {
      it(`rejects duration ${duration} above the maximum`, async function () {
        await assert.rejects(
          deployVault(owners.map((owner) => owner.address), 3, duration, 63072000),
          /Timelock duration exceeds 365 days/,
        );
      });
    }

    for (const duration of [1, 120, 3600]) {
      it(`accepts a configurable duration of ${duration} seconds`, async function () {
        const other = await deployVault(owners.map((owner) => owner.address), 3, duration, 63072000);
        await other.waitForDeployment();
        expect(await other.timelockDuration()).to.equal(BigInt(duration));
      });
    }

    it("rejects a zero timelock duration", async function () {
      await assert.rejects(
        deployVault(owners.map((owner) => owner.address), 3, 0),
        /Timelock duration must be greater than zero/,
      );
    });

    it("uses the configured duration and threshold when activating a timelock", async function () {
      const other = await deployVault(owners.slice(0, 3).map((owner) => owner.address), 2, 120);
      await other.waitForDeployment();
      await (await other.submitProposal(recipient.address, amount, "Custom configuration")).wait();
      await (await other.approveProposal(0)).wait();
      expect((await other.proposals(0)).executeAfter).to.equal(0n);
      const receipt = await (await other.connect(owners[1]).approveProposal(0)).wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);
      expect((await other.proposals(0)).executeAfter).to.equal(BigInt(block.timestamp) + 120n);
    });
  });

  describe("Timelock and execution", function () {
    beforeEach(async function () {
      await (await member.sendTransaction({ to: await vault.getAddress(), value: amount * 2n })).wait();
      await (await vault.submitProposal(recipient.address, amount, "Student event")).wait();
    });

    async function approveThreshold(proposalId = 0) {
      let receipt;
      for (const owner of owners.slice(0, 3)) {
        receipt = await (await vault.connect(owner).approveProposal(proposalId)).wait();
      }
      return receipt;
    }

    // Move the local blockchain clock instantly; no real-time waiting is needed.
    async function mineAt(timestamp) {
      await ethers.provider.send("evm_setNextBlockTimestamp", [Number(timestamp)]);
      await ethers.provider.send("evm_mine", []);
    }

    it("activates the timelock only at the threshold and emits both events", async function () {
      for (const owner of owners.slice(0, 2)) {
        const receipt = await expectEvent(
          vault.connect(owner).approveProposal(0), "ProposalApproved", [0n, owner.address],
        );
        expect(receipt.logs).to.have.lengthOf(1);
        expect((await vault.proposals(0)).executeAfter).to.equal(0n);
      }
      const receipt = await (await vault.connect(owners[2]).approveProposal(0)).wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);
      const deadline = BigInt(block.timestamp) + 60n;
      const events = receipt.logs.map((log) => vault.interface.parseLog(log));
      expect(events.map((event) => event.name)).to.deep.equal(["ProposalApproved", "TimelockActivated"]);
      expect(Array.from(events[0].args)).to.deep.equal([0n, owners[2].address]);
      expect(Array.from(events[1].args)).to.deep.equal([0n, deadline]);
      expect((await vault.proposals(0)).executeAfter).to.equal(deadline);
    });

    it("keeps the deadline unchanged for additional approvals", async function () {
      await approveThreshold();
      const deadline = (await vault.proposals(0)).executeAfter;
      await mineAt(deadline - 30n);
      for (const owner of owners.slice(3)) {
        const receipt = await expectEvent(vault.connect(owner).approveProposal(0), "ProposalApproved", [0n, owner.address]);
        expect(receipt.logs).to.have.lengthOf(1);
        expect((await vault.proposals(0)).executeAfter).to.equal(deadline);
      }
    });

    for (const count of [0, 1, 2]) {
      it(`rejects execution with only ${count} approvals`, async function () {
        for (const owner of owners.slice(0, count)) {
          await (await vault.connect(owner).approveProposal(0)).wait();
        }
        await assert.rejects(vault.executeProposal(0), /Not enough approvals/);
        expect((await vault.proposals(0)).executed).to.equal(false);
      });
    }

    it("rejects execution one second before the deadline", async function () {
      await approveThreshold();
      const deadline = (await vault.proposals(0)).executeAfter;
      await mineAt(deadline - 1n);
      await assert.rejects(vault.executeProposal.staticCall(0), /Timelock has not expired/);
      expect((await vault.proposals(0)).executed).to.equal(false);
      expect(await vault.getBalance()).to.equal(amount * 2n);
    });

    it("allows an explicit owner transaction exactly at the deadline", async function () {
      await approveThreshold();
      const deadline = (await vault.proposals(0)).executeAfter;
      await ethers.provider.send("evm_setNextBlockTimestamp", [Number(deadline)]);
      // Supply gas so estimation against the earlier block does not reject the transaction.
      const receipt = await (await vault.executeProposal(0, { gasLimit: 300000 })).wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);
      expect(BigInt(block.timestamp)).to.equal(deadline);
      expect((await vault.proposals(0)).executed).to.equal(true);
    });

    it("waits for explicit execution, transfers the exact amount, and emits an event", async function () {
      await approveThreshold();
      await mineAt((await vault.proposals(0)).executeAfter + 10n);
      expect((await vault.proposals(0)).executed).to.equal(false);
      expect(await vault.getBalance()).to.equal(amount * 2n);
      const recipientBalance = await ethers.provider.getBalance(recipient.address);
      // Any owner may execute, even one who did not approve this proposal.
      await expectEvent(
        vault.connect(owners[4]).executeProposal(0), "ProposalExecuted",
        [0n, owners[4].address, recipient.address, amount],
      );
      expect(await vault.getBalance()).to.equal(amount);
      expect(await ethers.provider.getBalance(recipient.address)).to.equal(recipientBalance + amount);
      expect((await vault.proposals(0)).executed).to.equal(true);
    });

    it("resets an active timelock when support falls below the threshold", async function () {
      await approveThreshold();
      const receipt = await expectEvent(vault.revokeApproval(0), "TimelockReset", [0n]);
      const events = receipt.logs.map((log) => vault.interface.parseLog(log));
      expect(events.map((event) => event.name)).to.deep.equal(["ApprovalRevoked", "TimelockReset"]);
      expect(Array.from(events[0].args)).to.deep.equal([0n, owners[0].address]);
      expect((await vault.proposals(0)).executeAfter).to.equal(0n);
      expect((await vault.proposals(0)).approvalCount).to.equal(2n);
      const laterReceipt = await expectEvent(
        vault.connect(owners[1]).revokeApproval(0), "ApprovalRevoked", [0n, owners[1].address],
      );
      expect(laterReceipt.logs).to.have.lengthOf(1);
    });

    it("preserves the timelock when revocation leaves enough approvals", async function () {
      await approveThreshold();
      const deadline = (await vault.proposals(0)).executeAfter;
      await (await vault.connect(owners[3]).approveProposal(0)).wait();
      const receipt = await expectEvent(vault.revokeApproval(0), "ApprovalRevoked", [0n, owners[0].address]);
      expect(receipt.logs).to.have.lengthOf(1);
      expect((await vault.proposals(0)).approvalCount).to.equal(3n);
      expect((await vault.proposals(0)).executeAfter).to.equal(deadline);
      await mineAt(deadline);
      await (await vault.executeProposal(0)).wait();
      expect((await vault.proposals(0)).executed).to.equal(true);
    });

    it("starts a full new waiting period after revocation and reapproval", async function () {
      await approveThreshold();
      const oldDeadline = (await vault.proposals(0)).executeAfter;
      await mineAt(oldDeadline - 30n);
      await (await vault.revokeApproval(0)).wait();
      const receipt = await (await vault.approveProposal(0)).wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);
      const newDeadline = (await vault.proposals(0)).executeAfter;
      expect(newDeadline).to.equal(BigInt(block.timestamp) + 60n);
      expect(newDeadline > oldDeadline).to.equal(true);
      const activation = receipt.logs.map((log) => vault.interface.parseLog(log)).find((event) => event.name === "TimelockActivated");
      expect(Array.from(activation.args)).to.deep.equal([0n, newDeadline]);
      await mineAt(oldDeadline);
      await assert.rejects(vault.executeProposal.staticCall(0), /Timelock has not expired/);
      await mineAt(newDeadline);
      await (await vault.executeProposal(0)).wait();
      expect((await vault.proposals(0)).executed).to.equal(true);
    });

    it("resets an already elapsed timelock if approvals are revoked", async function () {
      await approveThreshold();
      await mineAt((await vault.proposals(0)).executeAfter);
      await (await vault.revokeApproval(0)).wait();
      expect((await vault.proposals(0)).executeAfter).to.equal(0n);
      await assert.rejects(vault.executeProposal(0), /Not enough approvals/);
      await (await vault.approveProposal(0)).wait();
      await assert.rejects(vault.executeProposal(0), /Timelock has not expired/);
    });

    it("keeps timelocks independent across proposals", async function () {
      await approveThreshold();
      const firstDeadline = (await vault.proposals(0)).executeAfter;
      await (await vault.submitProposal(recipient.address, amount, "Second event")).wait();
      await approveThreshold(1);
      const secondDeadline = (await vault.proposals(1)).executeAfter;
      expect(secondDeadline > firstDeadline).to.equal(true);
      await (await vault.revokeApproval(0)).wait();
      expect((await vault.proposals(0)).executeAfter).to.equal(0n);
      expect((await vault.proposals(1)).executeAfter).to.equal(secondDeadline);
    });

    for (const action of ["executeProposal", "approveProposal", "revokeApproval"]) {
      it(`rejects ${action} after execution`, async function () {
        await approveThreshold();
        await mineAt((await vault.proposals(0)).executeAfter);
        await (await vault.executeProposal(0)).wait();
        await assert.rejects(vault[action](0), /Proposal already executed/);
        expect((await vault.proposals(0)).approvalCount).to.equal(3n);
        expect(await vault.getBalance()).to.equal(amount);
      });
    }

    it("rejects execution by a non-owner even when the proposal is ready", async function () {
      await approveThreshold();
      await mineAt((await vault.proposals(0)).executeAfter);
      await assert.rejects(vault.connect(member).executeProposal(0), /Only owners/);
      expect((await vault.proposals(0)).executed).to.equal(false);
    });

    for (const id of [1n, 999n]) {
      it(`rejects execution of invalid proposal ID ${id}`, async function () {
        await assert.rejects(vault.executeProposal(id), /Invalid proposal ID/);
      });
    }

    it("rejects insufficient funds and allows retry after funding", async function () {
      await (await vault.submitProposal(recipient.address, amount * 3n, "Larger event")).wait();
      await approveThreshold(1);
      const deadline = (await vault.proposals(1)).executeAfter;
      await mineAt(deadline);
      await assert.rejects(vault.executeProposal(1), /Insufficient treasury balance/);
      expect((await vault.proposals(1)).executed).to.equal(false);
      expect((await vault.proposals(1)).executeAfter).to.equal(deadline);
      await (await member.sendTransaction({ to: await vault.getAddress(), value: amount })).wait();
      await (await vault.executeProposal(1)).wait();
      expect(await vault.getBalance()).to.equal(0n);
    });

    it("rolls back a failed recipient transfer and permits a later retry", async function () {
      await approveThreshold();
      const deadline = (await vault.proposals(0)).executeAfter;
      await mineAt(deadline);
      const recipientBalance = await ethers.provider.getBalance(recipient.address);
      // Test-only EVM code: PUSH1 0, PUSH1 0, REVERT. This recipient rejects every payment.
      await ethers.provider.send("hardhat_setCode", [recipient.address, "0x60006000fd"]);
      await assert.rejects(async () => {
        // Supply gas to send the reverting transaction instead of stopping at gas estimation.
        await (await vault.executeProposal(0, { gasLimit: 300000 })).wait();
      }, /ETH transfer failed/);
      expect((await vault.proposals(0)).executed).to.equal(false);
      expect((await vault.proposals(0)).executeAfter).to.equal(deadline);
      expect((await vault.proposals(0)).approvalCount).to.equal(3n);
      expect(await vault.getBalance()).to.equal(amount * 2n);
      expect(await ethers.provider.getBalance(recipient.address)).to.equal(recipientBalance);
      await ethers.provider.send("hardhat_setCode", [recipient.address, "0x"]);
      await (await vault.executeProposal(0)).wait();
      expect((await vault.proposals(0)).executed).to.equal(true);
      expect(await vault.getBalance()).to.equal(amount);
    });
  });

  describe("Governance extensions", function () {
    const actions = ["approveProposal", "revokeApproval", "cancelProposal", "executeProposal"];

    async function approve(id = 0, count = 3) {
      for (const owner of owners.slice(0, count)) {
        await (await vault.connect(owner).approveProposal(id)).wait();
      }
    }

    async function mineAt(timestamp) {
      await ethers.provider.send("evm_setNextBlockTimestamp", [Number(timestamp)]);
      await ethers.provider.send("evm_mine", []);
    }

    beforeEach(async function () {
      await (await member.sendTransaction({ to: await vault.getAddress(), value: ethers.parseEther("5") })).wait();
      await (await vault.submitProposal(recipient.address, amount, "Extension test")).wait();
    });

    it("stores demonstration settings and submission-time expiry publicly", async function () {
      expect(await vault.proposalLifetime()).to.equal(1800n);
      expect(await vault.highValueThreshold()).to.equal(ethers.parseEther("1"));
      expect(await vault.highValueApprovals()).to.equal(4n);
      const receipt = await (await vault.submitProposal(recipient.address, amount, "Timestamp")).wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);
      const proposal = await vault.connect(member).proposals(1);
      expect(proposal.expiresAt).to.equal(BigInt(block.timestamp) + 1800n);
      expect(proposal.cancelled).to.equal(false);
      expect(proposal.approvalsRequired).to.equal(3n);
    });

    for (const lifetime of [0, 59, 60, 63072001]) {
      it(`rejects lifetime ${lifetime}`, async function () {
        await assert.rejects(deployVault(owners.map((o) => o.address), 3, 60, lifetime), /Invalid proposal lifetime/);
      });
    }
    for (const lifetime of [61, 63072000]) {
      it(`accepts lifetime boundary ${lifetime}`, async function () {
        const other = await deployVault(owners.map((o) => o.address), 3, 60, lifetime);
        await other.waitForDeployment();
        expect(await other.proposalLifetime()).to.equal(BigInt(lifetime));
      });
    }
    for (const higher of [0, 2, 3, 6]) {
      it(`rejects higher approval requirement ${higher}`, async function () {
        await assert.rejects(deployVault(owners.map((o) => o.address), 3, 60, 1800, 1, higher), /Invalid high value approvals/);
      });
    }
    it("rejects a zero spending cutoff", async function () {
      await assert.rejects(deployVault(owners.map((o) => o.address), 3, 60, 1800, 0, 4), /High value threshold must be positive/);
    });
    for (const count of [2, 5]) {
      it(`rejects a standard threshold equal to all ${count} owners`, async function () {
        await assert.rejects(deployVault(owners.slice(0, count).map((o) => o.address), count, 60), /Invalid high value approvals/);
      });
    }

    it("allows only the original proposer to cancel during the wait and preserves history", async function () {
      await approve();
      const before = await vault.proposals(0);
      await assert.rejects(vault.connect(member).cancelProposal(0), /Only owners/);
      await assert.rejects(vault.connect(owners[1]).cancelProposal(0), /Only proposer can cancel/);
      await expectEvent(vault.cancelProposal(0), "ProposalCancelled", [0n, owners[0].address]);
      const after = await vault.proposals(0);
      expect(after.cancelled).to.equal(true);
      expect(after.approvalCount).to.equal(3n);
      expect(after.executeAfter).to.equal(before.executeAfter);
      expect(after.expiresAt).to.equal(before.expiresAt);
      for (const owner of owners.slice(0, 3)) expect(await vault.approvals(0, owner.address)).to.equal(true);
      expect(await vault.getBalance()).to.equal(ethers.parseEther("5"));
    });
    it("rejects cancellation before activation and after a reset", async function () {
      await assert.rejects(vault.cancelProposal(0), /Cancellation requires active timelock/);
      await approve();
      await (await vault.revokeApproval(0)).wait();
      await assert.rejects(vault.cancelProposal(0), /Cancellation requires active timelock/);
    });
    for (const offset of [0n, 1n]) {
      it(`rejects cancellation at eligibility plus ${offset} seconds`, async function () {
        await approve();
        await mineAt((await vault.proposals(0)).executeAfter + offset);
        await assert.rejects(vault.cancelProposal.staticCall(0), /Cancellation requires active timelock/);
      });
    }
    it("allows cancellation one second before eligibility", async function () {
      await approve();
      await ethers.provider.send("evm_setNextBlockTimestamp", [Number((await vault.proposals(0)).executeAfter - 1n)]);
      await (await vault.cancelProposal(0, { gasLimit: 300000 })).wait();
      expect((await vault.proposals(0)).cancelled).to.equal(true);
    });
    it("rejects cancellation of an invalid proposal", async function () {
      await assert.rejects(vault.cancelProposal(999), /Invalid proposal ID/);
    });

    for (const action of actions) {
      it(`rejects ${action} on cancelled proposals even after expiry`, async function () {
        await approve();
        await (await vault.cancelProposal(0)).wait();
        await assert.rejects(vault[action](0), /Proposal cancelled/);
        await mineAt((await vault.proposals(0)).expiresAt);
        await assert.rejects(vault[action].staticCall(0), /Proposal cancelled/);
      });
      it(`rejects ${action} at and after expiry without a state-changing expiry transaction`, async function () {
        await approve();
        const before = Array.from(await vault.proposals(0));
        await mineAt((await vault.proposals(0)).expiresAt);
        await assert.rejects(vault[action].staticCall(0), /Proposal expired/);
        await ethers.provider.send("evm_mine", []);
        await assert.rejects(vault[action].staticCall(0), /Proposal expired/);
        expect(Array.from(await vault.connect(member).proposals(0))).to.deep.equal(before);
        expect(await vault.approvals(0, owners[0].address)).to.equal(true);
      });
      it(`reports executed before expired for ${action}`, async function () {
        await approve();
        await mineAt((await vault.proposals(0)).executeAfter);
        await (await vault.executeProposal(0)).wait();
        await mineAt((await vault.proposals(0)).expiresAt);
        await assert.rejects(vault[action].staticCall(0), /Proposal already executed/);
      });
    }
    it("executes one second before expiry", async function () {
      await approve();
      await ethers.provider.send("evm_setNextBlockTimestamp", [Number((await vault.proposals(0)).expiresAt - 1n)]);
      await (await vault.executeProposal(0, { gasLimit: 300000 })).wait();
      expect((await vault.proposals(0)).executed).to.equal(true);
    });
    it("does not extend expiry when late reapproval puts eligibility beyond expiry", async function () {
      await approve();
      const expiry = (await vault.proposals(0)).expiresAt;
      await mineAt(expiry - 30n);
      await (await vault.revokeApproval(0)).wait();
      await (await vault.approveProposal(0)).wait();
      const proposal = await vault.proposals(0);
      expect(proposal.expiresAt).to.equal(expiry);
      expect(proposal.executeAfter > expiry).to.equal(true);
      await assert.rejects(vault.executeProposal(0), /Timelock has not expired/);
      await mineAt(expiry);
      await assert.rejects(vault.executeProposal.staticCall(0), /Proposal expired/);
    });

    for (const offset of [-1n, 0n, 1n]) {
      it(`assigns the correct tier at cutoff plus ${offset} wei`, async function () {
        const value = ethers.parseEther("1") + offset;
        await (await vault.submitProposal(recipient.address, value, "Tier boundary")).wait();
        const required = offset < 0n ? 3n : 4n;
        expect((await vault.proposals(1)).approvalsRequired).to.equal(required);
        await approve(1);
        if (required === 4n) {
          expect((await vault.proposals(1)).executeAfter).to.equal(0n);
          await assert.rejects(vault.executeProposal(1), /Not enough approvals/);
          const receipt = await (await vault.connect(owners[3]).approveProposal(1)).wait();
          const block = await ethers.provider.getBlock(receipt.blockNumber);
          expect((await vault.proposals(1)).executeAfter).to.equal(BigInt(block.timestamp) + 60n);
        }
        await mineAt((await vault.proposals(1)).executeAfter);
        await (await vault.executeProposal(1)).wait();
        expect((await vault.proposals(1)).executed).to.equal(true);
        expect(await vault.getBalance()).to.equal(ethers.parseEther("5") - value);
      });
    }
    it("preserves the high-tier timer at four votes and resets at three without extending expiry", async function () {
      await (await vault.submitProposal(recipient.address, ethers.parseEther("1"), "High tier")).wait();
      await approve(1, 4);
      const before = await vault.proposals(1);
      await (await vault.connect(owners[4]).approveProposal(1)).wait();
      expect((await vault.proposals(1)).executeAfter).to.equal(before.executeAfter);
      await (await vault.connect(owners[4]).revokeApproval(1)).wait();
      expect((await vault.proposals(1)).executeAfter).to.equal(before.executeAfter);
      await expectEvent(vault.connect(owners[3]).revokeApproval(1), "TimelockReset", [1n]);
      expect((await vault.proposals(1)).executeAfter).to.equal(0n);
      await (await vault.connect(owners[3]).approveProposal(1)).wait();
      const after = await vault.proposals(1);
      expect(after.executeAfter > before.executeAfter).to.equal(true);
      expect(after.expiresAt).to.equal(before.expiresAt);
      expect(after.approvalsRequired).to.equal(4n);
    });
  });

  describe("Reentrancy protection", function () {
    let attacker, attackerAddress;

    beforeEach(async function () {
      attacker = await ethers.deployContract("ReentrantRecipient");
      await attacker.waitForDeployment();
      attackerAddress = await attacker.getAddress();
      // The recipient is an actual owner, so onlyOwner cannot mask a missing guard.
      vault = await deployVault([...owners.slice(0, 4).map((owner) => owner.address), attackerAddress], 3, 60);
      await vault.waitForDeployment();
      await (await member.sendTransaction({ to: await vault.getAddress(), value: amount * 3n })).wait();
      await (await vault.submitProposal(attackerAddress, amount, "Callback recipient")).wait();
      await (await vault.submitProposal(recipient.address, amount, "Second eligible payment")).wait();
      for (const id of [0, 1]) {
        for (const owner of owners.slice(0, 3)) {
          await (await vault.connect(owner).approveProposal(id)).wait();
        }
      }
      await ethers.provider.send("evm_setNextBlockTimestamp", [Number((await vault.proposals(1)).executeAfter)]);
      await ethers.provider.send("evm_mine", []);
    });

    for (const target of [0, 1]) {
      it(`blocks ${target === 0 ? "same-proposal" : "cross-proposal"} reentry while allowing the outer payment`, async function () {
        await (await attacker.configure(await vault.getAddress(), target, false)).wait();
        const recipientBalance = await ethers.provider.getBalance(recipient.address);
        const secondBefore = Array.from(await vault.proposals(1));
        await expectEvent(vault.executeProposal(0), "ProposalExecuted", [0n, owners[0].address, attackerAddress, amount]);
        expect(await attacker.attempted()).to.equal(true);
        expect(await attacker.nestedSucceeded()).to.equal(false);
        const error = vault.interface.parseError(await attacker.failureData());
        expect(error.name).to.equal("Error");
        expect(error.args[0]).to.equal("Reentrant execution");
        expect((await vault.proposals(0)).executed).to.equal(true);
        expect(Array.from(await vault.proposals(1))).to.deep.equal(secondBefore);
        expect(await vault.getBalance()).to.equal(amount * 2n);
        expect(await ethers.provider.getBalance(attackerAddress)).to.equal(amount);
        expect(await ethers.provider.getBalance(recipient.address)).to.equal(recipientBalance);

        // The lock releases after success: a later, separate execution must work.
        await (await vault.executeProposal(1)).wait();
        expect((await vault.proposals(1)).executed).to.equal(true);
        expect(await vault.getBalance()).to.equal(amount);
        expect(await ethers.provider.getBalance(recipient.address)).to.equal(recipientBalance + amount);
      });
    }

    it("rolls back rejected callbacks and releases the lock after failure", async function () {
      await (await attacker.configure(await vault.getAddress(), 1, true)).wait();
      const before = Array.from(await vault.proposals(0));
      await assert.rejects(async () => {
        await (await vault.executeProposal(0, { gasLimit: 500000 })).wait();
      }, /ETH transfer failed/);
      expect(Array.from(await vault.proposals(0))).to.deep.equal(before);
      expect((await vault.proposals(1)).executed).to.equal(false);
      expect(await attacker.attempted()).to.equal(false);
      expect(await vault.getBalance()).to.equal(amount * 3n);
      expect(await ethers.provider.getBalance(attackerAddress)).to.equal(0n);

      await (await attacker.configure(await vault.getAddress(), 1, false)).wait();
      await (await vault.executeProposal(0)).wait();
      expect((await vault.proposals(0)).executed).to.equal(true);
      expect((await vault.proposals(1)).executed).to.equal(false);
      expect(await vault.getBalance()).to.equal(amount * 2n);
      expect(await ethers.provider.getBalance(attackerAddress)).to.equal(amount);
    });
  });

  it("rejects approval and revocation when no proposals exist", async function () {
    await assert.rejects(vault.approveProposal(0), /Invalid proposal ID/);
    await assert.rejects(vault.revokeApproval(0), /Invalid proposal ID/);
  });

  it("lets non-owners publicly inspect all treasury information", async function () {
    await (await member.sendTransaction({ to: await vault.getAddress(), value: amount })).wait();
    await (await vault.submitProposal(recipient.address, amount, "Public description")).wait();
    await (await vault.approveProposal(0)).wait();
    const publicVault = vault.connect(member);
    expect(await publicVault.getBalance()).to.equal(amount);
    expect(await publicVault.getOwnerCount()).to.equal(5n);
    for (let i = 0; i < owners.length; i++) {
      expect(await publicVault.owners(i)).to.equal(owners[i].address);
      expect(await publicVault.isOwner(owners[i].address)).to.equal(true);
    }
    expect(await publicVault.requiredApprovals()).to.equal(3n);
    expect(await publicVault.timelockDuration()).to.equal(60n);
    expect(await publicVault.getProposalCount()).to.equal(1n);
    expect(Array.from(await publicVault.proposals(0))).to.deep.equal([
      recipient.address, amount, "Public description", owners[0].address, 1n, false, 0n, false, (await vault.proposals(0)).expiresAt, 3n,
    ]);
    expect(await publicVault.approvals(0, owners[0].address)).to.equal(true);
    expect(await publicVault.approvals(0, member.address)).to.equal(false);
    await assert.rejects(publicVault.proposals(1));
  });
});
