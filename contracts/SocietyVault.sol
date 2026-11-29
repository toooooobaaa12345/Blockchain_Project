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
        uint256 executeAfter;
    }

    address[] public owners;
    mapping(address => bool) public isOwner;
    uint256 public immutable requiredApprovals;
    uint256 public immutable timelockDuration;
    bool private executing;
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
    event TimelockActivated(uint256 indexed proposalId, uint256 executeAfter);
    event TimelockReset(uint256 indexed proposalId);
    event ProposalExecuted(uint256 indexed proposalId, address indexed executor, address indexed recipient, uint256 amount);

    modifier onlyOwner() {
        require(isOwner[msg.sender], "Only owners");
        _;
    }

    // Lock all payment execution while a recipient's callback is running.
    modifier nonReentrant() {
        require(!executing, "Reentrant execution");
        executing = true;
        _;
        executing = false;
    }

    constructor(address[] memory initialOwners, uint256 threshold, uint256 duration) {
        require(initialOwners.length >= 2, "At least two owners required");
        require(threshold >= 2 && threshold <= initialOwners.length, "Invalid approval threshold");
        require(duration > 0, "Timelock duration must be greater than zero");
        require(duration <= 365 days, "Timelock duration exceeds 365 days");

        for (uint256 i = 0; i < initialOwners.length; i++) {
            address owner = initialOwners[i];
            require(owner != address(0), "Owner cannot be zero address");
            require(!isOwner[owner], "Duplicate owner");
            isOwner[owner] = true;
            owners.push(owner);
        }
        requiredApprovals = threshold;
        timelockDuration = duration;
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
        proposals.push(Proposal(recipient, amount, description, msg.sender, 0, false, 0));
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

        // Start the wait only when approvals reach the threshold, not on extra approvals.
        if (proposal.approvalCount == requiredApprovals) {
            proposal.executeAfter = block.timestamp + timelockDuration;
            emit TimelockActivated(proposalId, proposal.executeAfter);
        }
    }

    function revokeApproval(uint256 proposalId) external onlyOwner {
        require(proposalId < proposals.length, "Invalid proposal ID");
        Proposal storage proposal = proposals[proposalId];
        require(!proposal.executed, "Proposal already executed");
        require(approvals[proposalId][msg.sender], "No approval to revoke");

        approvals[proposalId][msg.sender] = false;
        proposal.approvalCount--;
        emit ApprovalRevoked(proposalId, msg.sender);

        // Losing enough approvals cancels the wait; regaining them starts a fresh wait.
        if (proposal.approvalCount < requiredApprovals && proposal.executeAfter != 0) {
            proposal.executeAfter = 0;
            emit TimelockReset(proposalId);
        }
    }

    function executeProposal(uint256 proposalId) external onlyOwner nonReentrant {
        require(proposalId < proposals.length, "Invalid proposal ID");
        Proposal storage proposal = proposals[proposalId];
        require(!proposal.executed, "Proposal already executed");
        require(proposal.approvalCount >= requiredApprovals, "Not enough approvals");
        require(proposal.executeAfter != 0, "Timelock not activated");
        require(block.timestamp >= proposal.executeAfter, "Timelock has not expired");
        require(address(this).balance >= proposal.amount, "Insufficient treasury balance");

        // Mark executed before calling the recipient, preventing the same proposal being reentered.
        proposal.executed = true;
        (bool success, ) = proposal.recipient.call{value: proposal.amount}("");
        // Reverting also rolls back the executed flag and the ETH transfer.
        require(success, "ETH transfer failed");
        emit ProposalExecuted(proposalId, msg.sender, proposal.recipient, proposal.amount);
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
