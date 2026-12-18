# Deployment Guide

## Required Environment Variables (Set via Platform Secrets — Never Commit)
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` — PostgreSQL connection parameters.
- `GEMINI_API_KEY` — Optional; enables live Gemini API responses in the Bilingual AI Tutor.
- `DOCUMENT_ENCRYPTION_KEY` — Optional 64-char hex (32-byte) key for persistent AES-256-GCM decryption across restarts.
- `ADMIN_PASSCODE`, `AUDITOR_PASSCODE` — Optional environment overrides for privileged logins (otherwise claim once via the first-run setup UI).
- `PINATA_JWT` or `IPFS_API_URL` — Optional; enables real encrypted IPFS pinning.
- `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` — Optional; enables real SMS OTP delivery.
- `BLOCKCHAIN_RPC_URL`, `BLOCKCHAIN_OPERATOR_PRIVATE_KEY`, `BLOCKCHAIN_CONTRACT_ADDRESS` — Optional; dispatches ledger transactions to a live Hardhat/EVM node.

## Build & Run
```bash
npm install
npm run build
npm run start
```
