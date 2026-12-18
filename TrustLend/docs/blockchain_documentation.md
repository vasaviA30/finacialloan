# Blockchain Ledger & Tamper Detection Documentation

TrustLend anchors cryptographic hashes (`ethers.keccak256` over deterministic sorted-key canonical JSON) for every critical lifecycle event:
- `APPLICATION_RECORDED`
- `AI_ASSESSMENT_RECORDED`
- `LENDER_DECISION_RECORDED`
- `DOCUMENT_ANCHORED`
- `AGREEMENT_ANCHORED`
- `DISBURSEMENT_RECORDED`
- `REPAYMENT_RECORDED`
- `LOAN_CLOSED`

## Dual-Mode Execution
1. **Default Local Hash-Chained Ledger:** When `BLOCKCHAIN_RPC_URL` and `BLOCKCHAIN_OPERATOR_PRIVATE_KEY` are unset, every block chains `prevBlockHash` from the `0x000…000` genesis hash, computes `txHash` via `keccak256`, and records an HMAC commitment.
2. **Optional Live Hardhat / EVM JSON-RPC:** Configure `BLOCKCHAIN_RPC_URL`, `BLOCKCHAIN_OPERATOR_PRIVATE_KEY`, and `BLOCKCHAIN_CONTRACT_ADDRESS` after deploying `TrustLend/blockchain/contracts/TrustLendLedger.sol`.

## Tamper Verification
- `GET /api/admin/blockchain/verify` recomputes every source record's `keccak256` digest from live PostgreSQL rows and checks every parent block hash link.
- `POST /api/admin/blockchain/verify-payload` lets Auditors and Admins test non-destructive edits against a block's recorded digest without mutating any row, reporting `POSSIBLE_INTEGRITY_VIOLATION` on mismatch.
