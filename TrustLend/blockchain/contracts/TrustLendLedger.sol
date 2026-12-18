// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title TrustLendLedger
 * @notice Immutable audit-proof and simulated loan lifecycle smart contract for TrustLend.
 *         Stores cryptographic keccak256 commitments (never raw PII) for applications,
 *         AI assessments, lender decisions, loan agreements, simulated disbursements,
 *         repayments, and closures. Enforces duplicate disbursement prevention and
 *         overpayment protection directly on-chain.
 */
contract TrustLendLedger {
    address public owner;

    mapping(address => bool) public authorizedOperators;
    mapping(address => bool) public approvedLenders;

    enum LoanState {
        None,
        Submitted,
        Assessed,
        Approved,
        Rejected,
        Disbursed,
        Completed
    }

    struct LoanRecord {
        string applicationCode;
        bytes32 applicationHash;
        bytes32 aiAssessmentHash;
        bytes32 decisionHash;
        bytes32 agreementHash;
        uint256 approvedAmountPaise;
        uint256 totalRepaidPaise;
        uint256 interestRateBps;
        uint256 tenureMonths;
        address approvedBy;
        LoanState state;
        bool disbursed;
        uint256 createdAt;
        uint256 updatedAt;
    }

    mapping(bytes32 => LoanRecord) public loans;
    mapping(bytes32 => bool) public processedReceipts;
    mapping(bytes32 => bytes32) public eventProofHashes;

    event ApplicationRecorded(bytes32 indexed loanKey, string applicationCode, bytes32 recordHash, uint256 timestamp);
    event AIAssessmentRecorded(bytes32 indexed loanKey, bytes32 recordHash, uint256 timestamp);
    event LoanDecisionRecorded(bytes32 indexed loanKey, bool approved, uint256 approvedAmountPaise, bytes32 recordHash, address indexed actor, uint256 timestamp);
    event AgreementAnchored(bytes32 indexed loanKey, bytes32 agreementHash, string ipfsCid, uint256 timestamp);
    event SimulatedDisbursementRecorded(bytes32 indexed loanKey, uint256 amountPaise, bytes32 recordHash, uint256 timestamp);
    event RepaymentRecorded(bytes32 indexed loanKey, bytes32 indexed receiptKey, uint256 amountPaise, uint256 totalRepaidPaise, bytes32 recordHash, uint256 timestamp);
    event LoanClosed(bytes32 indexed loanKey, bytes32 closureHash, uint256 timestamp);
    event LenderAuthorizationUpdated(address indexed lender, bool approved);

    modifier onlyOwner() {
        require(msg.sender == owner, "TrustLend: caller is not owner");
        _;
    }

    modifier onlyOperator() {
        require(msg.sender == owner || authorizedOperators[msg.sender], "TrustLend: unauthorized operator");
        _;
    }

    constructor() {
        owner = msg.sender;
        authorizedOperators[msg.sender] = true;
    }

    function setOperator(address operator, bool active) external onlyOwner {
        require(operator != address(0), "TrustLend: zero address");
        authorizedOperators[operator] = active;
    }

    function setApprovedLender(address lender, bool approved) external onlyOwner {
        require(lender != address(0), "TrustLend: zero address");
        approvedLenders[lender] = approved;
        emit LenderAuthorizationUpdated(lender, approved);
    }

    function computeLoanKey(string memory applicationCode) public pure returns (bytes32) {
        return keccak256(abi.encodePacked(applicationCode));
    }

    function recordApplication(string calldata applicationCode, bytes32 recordHash) external onlyOperator {
        bytes32 key = computeLoanKey(applicationCode);
        require(loans[key].state == LoanState.None, "TrustLend: application already recorded");
        loans[key].applicationCode = applicationCode;
        loans[key].applicationHash = recordHash;
        loans[key].state = LoanState.Submitted;
        loans[key].createdAt = block.timestamp;
        loans[key].updatedAt = block.timestamp;
        eventProofHashes[keccak256(abi.encodePacked(key, "APPLICATION"))] = recordHash;
        emit ApplicationRecorded(key, applicationCode, recordHash, block.timestamp);
    }

    function recordAIAssessment(string calldata applicationCode, bytes32 recordHash) external onlyOperator {
        bytes32 key = computeLoanKey(applicationCode);
        require(loans[key].state != LoanState.None, "TrustLend: unknown application");
        loans[key].aiAssessmentHash = recordHash;
        if (loans[key].state == LoanState.Submitted) {
            loans[key].state = LoanState.Assessed;
        }
        loans[key].updatedAt = block.timestamp;
        eventProofHashes[keccak256(abi.encodePacked(key, "AI_ASSESSMENT"))] = recordHash;
        emit AIAssessmentRecorded(key, recordHash, block.timestamp);
    }

    function recordLoanDecision(
        string calldata applicationCode,
        bool approved,
        uint256 approvedAmountPaise,
        uint256 interestRateBps,
        uint256 tenureMonths,
        bytes32 recordHash
    ) external onlyOperator {
        bytes32 key = computeLoanKey(applicationCode);
        LoanRecord storage rec = loans[key];
        require(rec.state == LoanState.Submitted || rec.state == LoanState.Assessed, "TrustLend: invalid state for decision");
        rec.decisionHash = recordHash;
        rec.approvedBy = msg.sender;
        rec.updatedAt = block.timestamp;
        if (approved) {
            require(approvedAmountPaise > 0 && tenureMonths > 0, "TrustLend: invalid approved terms");
            rec.approvedAmountPaise = approvedAmountPaise;
            rec.interestRateBps = interestRateBps;
            rec.tenureMonths = tenureMonths;
            rec.state = LoanState.Approved;
        } else {
            rec.state = LoanState.Rejected;
        }
        eventProofHashes[keccak256(abi.encodePacked(key, "DECISION"))] = recordHash;
        emit LoanDecisionRecorded(key, approved, approvedAmountPaise, recordHash, msg.sender, block.timestamp);
    }

    function anchorAgreement(string calldata applicationCode, bytes32 agreementHash, string calldata ipfsCid) external onlyOperator {
        bytes32 key = computeLoanKey(applicationCode);
        LoanRecord storage rec = loans[key];
        require(rec.state == LoanState.Approved || rec.state == LoanState.Disbursed, "TrustLend: loan not approved");
        rec.agreementHash = agreementHash;
        rec.updatedAt = block.timestamp;
        eventProofHashes[keccak256(abi.encodePacked(key, "AGREEMENT"))] = agreementHash;
        emit AgreementAnchored(key, agreementHash, ipfsCid, block.timestamp);
    }

    function recordSimulatedDisbursement(string calldata applicationCode, bytes32 recordHash) external onlyOperator {
        bytes32 key = computeLoanKey(applicationCode);
        LoanRecord storage rec = loans[key];
        require(rec.state == LoanState.Approved, "TrustLend: must be approved before disbursement");
        require(!rec.disbursed, "TrustLend: duplicate disbursement prevented");
        rec.disbursed = true;
        rec.state = LoanState.Disbursed;
        rec.updatedAt = block.timestamp;
        eventProofHashes[keccak256(abi.encodePacked(key, "DISBURSEMENT"))] = recordHash;
        emit SimulatedDisbursementRecorded(key, rec.approvedAmountPaise, recordHash, block.timestamp);
    }

    function recordRepayment(
        string calldata applicationCode,
        string calldata receiptNumber,
        uint256 amountPaise,
        uint256 totalPayableCapPaise,
        bytes32 recordHash
    ) external onlyOperator {
        bytes32 key = computeLoanKey(applicationCode);
        bytes32 receiptKey = keccak256(abi.encodePacked(receiptNumber));
        LoanRecord storage rec = loans[key];
        require(rec.state == LoanState.Disbursed, "TrustLend: loan is not active");
        require(amountPaise > 0, "TrustLend: amount must be positive");
        require(!processedReceipts[receiptKey], "TrustLend: duplicate repayment prevented");
        require(rec.totalRepaidPaise + amountPaise <= totalPayableCapPaise, "TrustLend: overpayment prevented");

        processedReceipts[receiptKey] = true;
        rec.totalRepaidPaise += amountPaise;
        rec.updatedAt = block.timestamp;
        eventProofHashes[keccak256(abi.encodePacked(key, "REPAYMENT", receiptKey))] = recordHash;
        emit RepaymentRecorded(key, receiptKey, amountPaise, rec.totalRepaidPaise, recordHash, block.timestamp);
    }

    function closeLoan(string calldata applicationCode, bytes32 closureHash) external onlyOperator {
        bytes32 key = computeLoanKey(applicationCode);
        LoanRecord storage rec = loans[key];
        require(rec.state == LoanState.Disbursed, "TrustLend: loan is not active");
        rec.state = LoanState.Completed;
        rec.updatedAt = block.timestamp;
        eventProofHashes[keccak256(abi.encodePacked(key, "CLOSURE"))] = closureHash;
        emit LoanClosed(key, closureHash, block.timestamp);
    }

    function verifyProof(string calldata applicationCode, string calldata eventLabel, bytes32 candidateHash) external view returns (bool) {
        bytes32 key = computeLoanKey(applicationCode);
        bytes32 stored = eventProofHashes[keccak256(abi.encodePacked(key, eventLabel))];
        return stored != bytes32(0) && stored == candidateHash;
    }
}
