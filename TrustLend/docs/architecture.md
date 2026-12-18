# TrustLend System Architecture

```text
[React + Vite + TypeScript + R3F 3D + Recharts]
         |  HTTPS / Bearer Auth (in-memory session or Firebase ID token)
         v
[Express + Drizzle ORM API (server.ts)]  <-->  [Optional FastAPI Reference Service]
   |-- Auth & RBAC Middleware (borrower | lender | admin | auditor)
   |-- ML Scoring Engine (trained credit_risk_model.json + exact linear SHAP)
   |-- Fraud & Duplicate Review Service (separated from credit risk)
   |-- AES-256-GCM Encrypted Vault + Honest IPFS Pinner (Pinata / Kubo)
   |-- Cryptographic Ledger (ethers v6 keccak256 + optional Hardhat/EVM JSON-RPC)
   |-- Server-Side Bilingual AI Tutor (@google/genai Interactions API + KB fallback)
   |-- Zero-Dependency PDF Generator (Agreements & Receipts) + ZIP Exporter
         |
         v
[PostgreSQL (25 core normalized tables + sessions + config)]
```

## Design Principles
- **Separation of Concerns:** Credit risk scoring is strictly decoupled from fraud/duplicate checks.
- **Human-in-the-Loop Decisions:** AI scores and SHAP factors advise lenders; final approval/rejection requires an administrator-approved lender.
- **Defense in Depth:** Magic-byte validation, AES-256-GCM encryption at rest, authenticated blob streaming (zero unrestricted public file URLs), and read-only Auditor enforcement logged in `audit_logs`.
