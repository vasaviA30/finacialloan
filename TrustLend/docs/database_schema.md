# Database Schema Documentation

TrustLend uses **25 core normalized PostgreSQL tables** (plus `user_sessions` and `platform_config` in the Express runtime):

| # | Table | Purpose |
|---|-------|---------|
| 1 | `profiles` | Core user profile, verification statuses, account state |
| 2 | `user_roles` | Authoritative 1:1 role assignment (`borrower`, `lender`, `admin`, `auditor`) |
| 3 | `borrower_profiles` | Employment details and synthetic ID reference |
| 4 | `organizations` | Institutional lender registration details |
| 5 | `lender_profiles` | Individual/institutional category, admin approval status, demo balances |
| 6 | `identity_verifications` | Hashed 6-digit OTP codes, expiry, attempt counters, provider metadata |
| 7 | `background_verifications` | Dual-sided verification checklist & reviewer notes |
| 8 | `loan_products` | 7 structured loan categories with limits, rates, required/optional docs |
| 9 | `loan_applications` | Full 12-status lifecycle, financial inputs, canonical hash, timeline JSONB |
| 10 | `loan_documents` | Encrypted file metadata, SHA-256 digest, IV/auth tag, IPFS CID/status |
| 11 | `missing_documents` | Per-application missing or requested documents |
| 12 | `loan_offers` | Structured lender offers with computed EMI |
| 13 | `loan_decisions` | Immutable accept/reject decisions with reasons and record hashes |
| 14 | `borrower_financial_profiles` | Point-in-time DTI and disposable income snapshots |
| 15 | `credit_assessments` | ML probability, 300–900 score, SHAP JSONB, EN/TE explanations, metrics |
| 16 | `fraud_assessments` | Separate fraud signals & review workflow |
| 17 | `duplicate_detection_records` | Masked duplicate signals routed to manual review |
| 18 | `repayment_schedules` | Monthly reducing-balance amortization installments |
| 19 | `repayments` | Simulated EMI payment receipts with duplicate/overpayment protection |
| 20 | `blockchain_transactions` | Genesis-chained `keccak256` event ledger with optional EVM tx hashes |
| 21 | `ipfs_documents` | Pinning provider, ciphertext SHA-256, pin status, error details |
| 22 | `notifications` | Role-scoped real-time notification feed |
| 23 | `disputes` | Borrower/lender rejection appeals and clarifications |
| 24 | `audit_logs` | Immutable action log including every Auditor read |
| 25 | `file_access_logs` | Every upload, preview, download, replace, verify, and denied access |
