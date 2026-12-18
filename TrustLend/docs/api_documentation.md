# REST API Documentation

All protected routes require `Authorization: Bearer <token>` (either an in-memory `tl_*` session token or a Firebase ID token).

## Authentication (`/api/auth`)
- `GET /bootstrap-status` — Reports whether one-time Admin/Auditor password claim is available.
- `POST /claim-privileged` — Atomically claims initial Admin or Auditor password on first run.
- `POST /register` — Public registration (**Borrower & Lender only**; returns `403` for Admin/Auditor).
- `POST /login` — Email/username + password sign-in with constant-time env passcode override support.
- `POST /firebase-sync` — Synchronizes Firebase Google Sign-In with PostgreSQL profile & onboarding.
- `GET /me`, `PUT /profile`, `POST /logout`
- `POST /verification/send`, `POST /verification/verify` — Email/phone OTP with expiry & max attempts (Twilio SMS when configured; Development Mode otherwise).
- `POST /forgot-password`, `POST /reset-password`

## Loans, AI & Repayments (`/api`)
- `GET /products` — Lists the 7 loan products and required document checklists.
- `GET /ai/model-info` — Trained model artifact metadata, metrics, and confusion matrix.
- `POST /ai/simulate` — Interactive what-if credit risk & exact linear SHAP prediction.
- `POST /ai/tutor` — Bilingual financial literacy tutor (`en`, `te`, `bilingual`).
- `GET /dashboard/borrower`, `GET /dashboard/lender`
- `GET /applications`, `GET /applications/:id`, `POST /applications`
- `GET /offers`, `POST /applications/:id/offers`, `POST /applications/:id/offers/:offerId/accept`
- `POST /applications/:id/decision` — Accept, reject with reason, or request more documents (approved lender only).
- `POST /applications/:id/disburse` — Transactional simulated disbursement (blocks duplicates with `409`).
- `POST /applications/:id/repay` — Transactional simulated EMI payment (blocks duplicates `409` and overpayment `400`).
- `GET /repayments/mine`, `GET /repayments/:id/receipt.pdf`, `GET /applications/:id/agreement.pdf`
- `POST /disputes`, `GET /disputes/mine`, `GET /notifications`, `PATCH /notifications/read-all`

## Document Center (`/api/documents`)
- `GET /`, `GET /ipfs-status`, `POST /upload`, `PUT /:id/replace`, `POST /:id/retry-ipfs`, `PATCH /:id/status`, `DELETE /:id`, `GET /:id/content` (authenticated preview/download).

## Governance, Audit & Downloads (`/api/admin`)
- `GET /overview`, `GET /users`, `PATCH /lenders/:userId/approval`, `PATCH /users/:userId/state`, `POST /auditors`
- `GET /verifications`, `PATCH /verifications/:id`, `GET /duplicates`, `PATCH /duplicates/:id`
- `GET /fraud-alerts`, `PATCH /fraud-alerts/:id`, `GET /disputes`, `PATCH /disputes/:id`
- `GET /decisions`, `GET /assessments`, `GET /repayments`, `GET /audit-logs`
- `GET /blockchain`, `GET /blockchain/verify`, `POST /blockchain/verify-payload`
- `GET /reports/:kind` (`applications`, `blockchain`, `audit`, `repayments`)
- `GET /project-files`, `GET /project-files/download/:bundleId` (`complete`, `frontend`, `backend`, `ai-engine`, `blockchain`, `supabase`, `docs`)
