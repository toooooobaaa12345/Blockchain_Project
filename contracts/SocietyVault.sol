// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

contract SocietyVault {
    struct Proposal {
        address recipient;
        uint256 amount;
        string description;
        address proposer;
        uint256 approvalCount;
        bool executed;
    }

    address[] public owners;
    mapping(address => bool) public isOwner;
    uint256 public immutable requiredApprovals;
    Proposal[] public proposals;
    // Each owner can contribute at most one approval to each proposal.
    mapping(uint256 => mapping(address => bool)) public approvals;

    event Deposit(address indexed sender, uint256 amount);
    event ProposalSubmitted(
        uint256 indexed proposalId,
        address indexed proposer,
        address indexed recipient,
        uint256 amount,
        string description
    );
    event ProposalApproved(uint256 indexed proposalId, address indexed owner);
    event ApprovalRevoked(uint256 indexed proposalId, address indexed owner);

    modifier onlyOwner() {
        require(isOwner[msg.sender], "Only owners");
        _;
    }

    constructor(address[] memory initialOwners, uint256 threshold) {
        require(initialOwners.length >= 2, "At least two owners required");
        require(threshold >= 2 && threshold <= initialOwners.length, "Invalid approval threshold");

        for (uint256 i = 0; i < initialOwners.length; i++) {
            address owner = initialOwners[i];
            require(owner != address(0), "Owner cannot be zero address");
            require(!isOwner[owner], "Duplicate owner");
            isOwner[owner] = true;
            owners.push(owner);
        }
        requiredApprovals = threshold;
    }

    // Anyone can fund the treasury; depositing does not grant governance rights.
    receive() external payable {
        emit Deposit(msg.sender, msg.value);
    }

    function submitProposal(address recipient, uint256 amount, string calldata description) external onlyOwner {
        require(recipient != address(0), "Recipient cannot be zero address");
        require(amount > 0, "Amount must be greater than zero");

        uint256 proposalId = proposals.length;
        // Submission does not count as an approval, including for the proposer.
        proposals.push(Proposal(recipient, amount, description, msg.sender, 0, false));
        emit ProposalSubmitted(proposalId, msg.sender, recipient, amount, description);
    }

    function approveProposal(uint256 proposalId) external onlyOwner {
        require(proposalId < proposals.length, "Invalid proposal ID");
        Proposal storage proposal = proposals[proposalId];
        require(!proposal.executed, "Proposal already executed");
        require(!approvals[proposalId][msg.sender], "Already approved");

        approvals[proposalId][msg.sender] = true;
        proposal.approvalCount++;
        emit ProposalApproved(proposalId, msg.sender);
    }

    function revokeApproval(uint256 proposalId) external onlyOwner {
        require(proposalId < proposals.length, "Invalid proposal ID");
        Proposal storage proposal = proposals[proposalId];
        require(!proposal.executed, "Proposal already executed");
        require(approvals[proposalId][msg.sender], "No approval to revoke");

        approvals[proposalId][msg.sender] = false;
        proposal.approvalCount--;
        emit ApprovalRevoked(proposalId, msg.sender);
    }

    function getBalance() external view returns (uint256) {
        return address(this).balance;
    }

    // Public array getters expose entries by index, but not their lengths.
    function getOwnerCount() external view returns (uint256) {
        return owners.length;
    }

    function getProposalCount() external view returns (uint256) {
        return proposals.length;
    }
}
