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
    vault = await factory.deploy(owners.map((owner) => owner.address), 3);
    await vault.waitForDeployment();
    amount = ethers.parseEther("1");
  });

  afterEach(async function () {
    await connection.close();
  });

  // Inspect receipts directly so no extra assertion plugin is needed.
  async function expectEvent(transaction, name, args) {
    const receipt = await (await transaction).wait();
    const events = receipt.logs.map((log) => vault.interface.parseLog(log));
    expect(events).to.have.lengthOf(1);
    expect(events[0].name).to.equal(name);
    expect(Array.from(events[0].args)).to.deep.equal(args);
  }

  describe("Initialization", function () {
    it("stores five equal owners and a threshold of three", async function () {
      expect(await vault.getOwnerCount()).to.equal(5n);
      expect(await vault.requiredApprovals()).to.equal(3n);
      for (let i = 0; i < owners.length; i++) {
        expect(await vault.owners(i)).to.equal(owners[i].address);
        expect(await vault.isOwner(owners[i].address)).to.equal(true);
      }
      expect(await vault.isOwner(member.address)).to.equal(false);
      expect(await vault.getProposalCount()).to.equal(0n);
      expect(await vault.getBalance()).to.equal(0n);
    });

    for (const [count, threshold] of [[2, 2], [4, 2], [5, 5]]) {
      it(`supports a configurable ${threshold}-of-${count} treasury`, async function () {
        const other = await factory.deploy(owners.slice(0, count).map((owner) => owner.address), threshold);
        await other.waitForDeployment();
        expect(await other.getOwnerCount()).to.equal(BigInt(count));
        expect(await other.requiredApprovals()).to.equal(BigInt(threshold));
      });
    }

    for (const count of [0, 1]) {
      it(`rejects ${count} owners`, async function () {
        await assert.rejects(
          factory.deploy(owners.slice(0, count).map((owner) => owner.address), 2),
          /At least two owners required/,
        );
      });
    }

    for (const threshold of [0, 1, 6]) {
      it(`rejects an invalid threshold of ${threshold}`, async function () {
        await assert.rejects(
          factory.deploy(owners.map((owner) => owner.address), threshold),
          /Invalid approval threshold/,
        );
      });
    }

    it("rejects duplicate owners, including non-adjacent duplicates", async function () {
      await assert.rejects(
        factory.deploy([owners[0].address, owners[1].address, owners[0].address], 2),
        /Duplicate owner/,
      );
    });

    it("rejects a zero-address owner", async function () {
      await assert.rejects(
        factory.deploy([owners[0].address, ethers.ZeroAddress], 2),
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
    expect(await publicVault.getProposalCount()).to.equal(1n);
    expect(Array.from(await publicVault.proposals(0))).to.deep.equal([
      recipient.address, amount, "Public description", owners[0].address, 1n, false,
    ]);
    expect(await publicVault.approvals(0, owners[0].address)).to.equal(true);
    expect(await publicVault.approvals(0, member.address)).to.equal(false);
    await assert.rejects(publicVault.proposals(1));
  });
});
