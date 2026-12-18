# Testing Guide

## 1. Machine Learning Model Training & Verification
```bash
python3 TrustLend/ai-engine/training/train_model.py
python3 TrustLend/ai-engine/evaluation/evaluate.py
```
Expected held-out test metrics (481 samples): Accuracy ~0.844, ROC-AUC ~0.928.

## 2. Smart Contract Unit Tests (Local Node)
```bash
cd TrustLend/blockchain
npm install
npx hardhat test
```

## 3. End-to-End Platform Verification Checklist
1. Confirm `POST /api/auth/register` rejects `role: "admin"` and `role: "auditor"` with HTTP `403`.
2. Register a Borrower, verify Dev Mode Email & Mobile OTP (confirm wrong code increments attempts).
3. Upload a valid PDF and verify a spoofed text file labelled `application/pdf` returns HTTP `400`.
4. Submit an Education Loan missing a required document → status becomes `Documents Missing`; upload the missing category → status transitions to `Under Review`.
5. Register a Lender → confirm unapproved lender cannot approve loans (`403`) until Admin approves.
6. Approve a loan, run Simulated Disbursement once (`200`), and retry (`409` duplicate blocked).
7. Record a simulated EMI (`201`), retry the same installment (`409`), and try paying above balance (`400`).
8. Sign in as Auditor → confirm read-only access and HTTP `403` on all write actions.
9. Run Tamper Detection → full chain `INTACT`, simulated amount edit `POSSIBLE_INTEGRITY_VIOLATION`.
10. Download Admin → Project Files ZIPs and verify `.env` and `firebase-applet-config.json` are excluded.
