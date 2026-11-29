// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import "../SocietyVault.sol";

// Test-only recipient. Never use this unrestricted helper in a real deployment.
contract ReentrantRecipient {
    SocietyVault public vault;
    uint256 public targetProposal;
    bool public rejectPayment;
    bool public attempted;
    bool public nestedSucceeded;
    bytes public failureData;

    function configure(SocietyVault target, uint256 proposalId, bool reject) external {
        vault = target;
        targetProposal = proposalId;
        rejectPayment = reject;
        attempted = false;
        nestedSucceeded = false;
        delete failureData;
    }

    receive() external payable {
        // Stop recursive attempts if the vault's protection is broken.
        if (!attempted) {
            attempted = true;
            (nestedSucceeded, failureData) = address(vault).call(
                abi.encodeCall(SocietyVault.executeProposal, (targetProposal))
            );
        }
        // Either catch the rejected callback or reject the whole payment.
        require(!rejectPayment, "Recipient rejected payment");
    }
}
