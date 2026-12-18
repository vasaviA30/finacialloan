-- TrustLend Initial PostgreSQL Schema (25 Core Normalized Tables)
-- Institution: Lakireddy Bali Reddy College of Engineering — Dept. of CSE
-- Generated for Supabase / PostgreSQL 15+

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  firebase_uid TEXT UNIQUE,
  full_name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  occupation TEXT NOT NULL DEFAULT '',
  avatar_initials TEXT NOT NULL DEFAULT 'TL',
  password_hash TEXT,
  email_verified_status TEXT NOT NULL DEFAULT 'unverified',
  phone_verified_status TEXT NOT NULL DEFAULT 'unverified',
  identity_verified_status TEXT NOT NULL DEFAULT 'unverified',
  account_status TEXT NOT NULL DEFAULT 'active',
  profile_completion INTEGER NOT NULL DEFAULT 40,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);

-- 2. user_roles
CREATE TABLE IF NOT EXISTS public.user_roles (
  id SERIAL PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('borrower', 'lender', 'admin', 'auditor')),
  granted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_roles_role ON public.user_roles(role);

-- 3. borrower_profiles
CREATE TABLE IF NOT EXISTS public.borrower_profiles (
  id SERIAL PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  employment_type TEXT NOT NULL DEFAULT 'Student',
  employer_name TEXT NOT NULL DEFAULT '',
  employment_duration_months INTEGER NOT NULL DEFAULT 0,
  annual_income NUMERIC(14,2) NOT NULL DEFAULT 0,
  synthetic_id_ref TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. organizations
CREATE TABLE IF NOT EXISTS public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  registration_number TEXT NOT NULL UNIQUE,
  institution_type TEXT NOT NULL DEFAULT 'Bank',
  representative_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. lender_profiles
CREATE TABLE IF NOT EXISTS public.lender_profiles (
  id SERIAL PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  lender_category TEXT NOT NULL DEFAULT 'individual' CHECK (lender_category IN ('individual', 'institution')),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected', 'info_requested')),
  approval_notes TEXT NOT NULL DEFAULT '',
  approved_by UUID,
  approved_at TIMESTAMPTZ,
  available_demo_balance NUMERIC(14,2) NOT NULL DEFAULT 2500000.00,
  deployed_demo_balance NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lender_profiles_status ON public.lender_profiles(approval_status);

-- 6. identity_verifications
CREATE TABLE IF NOT EXISTS public.identity_verifications (
  id SERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  target_value TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  code_hash TEXT,
  expires_at TIMESTAMPTZ,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  provider TEXT NOT NULL DEFAULT 'dev_mode',
  notes TEXT NOT NULL DEFAULT '',
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_identity_verifications_user_channel ON public.identity_verifications(user_id, channel);

-- 7. background_verifications
CREATE TABLE IF NOT EXISTS public.background_verifications (
  id SERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_role TEXT NOT NULL,
  email_check TEXT NOT NULL DEFAULT 'pending',
  phone_check TEXT NOT NULL DEFAULT 'pending',
  identity_doc_check TEXT NOT NULL DEFAULT 'pending',
  doc_consistency_check TEXT NOT NULL DEFAULT 'pending',
  duplicate_signal_check TEXT NOT NULL DEFAULT 'clear',
  suspicious_hash_check TEXT NOT NULL DEFAULT 'clear',
  institution_check TEXT NOT NULL DEFAULT 'not_applicable',
  overall_status TEXT NOT NULL DEFAULT 'pending',
  reviewer_id UUID,
  reviewer_notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. loan_products
CREATE TABLE IF NOT EXISTS public.loan_products (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  min_amount NUMERIC(14,2) NOT NULL,
  max_amount NUMERIC(14,2) NOT NULL,
  min_tenure_months INTEGER NOT NULL,
  max_tenure_months INTEGER NOT NULL,
  base_interest_rate NUMERIC(5,2) NOT NULL,
  max_interest_rate NUMERIC(5,2) NOT NULL,
  required_documents JSONB NOT NULL DEFAULT '[]'::jsonb,
  optional_documents JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. loan_applications
CREATE TABLE IF NOT EXISTS public.loan_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_code TEXT NOT NULL UNIQUE,
  borrower_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES public.loan_products(id),
  loan_type TEXT NOT NULL,
  full_name TEXT NOT NULL,
  requested_amount NUMERIC(14,2) NOT NULL,
  approved_amount NUMERIC(14,2),
  interest_rate NUMERIC(5,2),
  loan_purpose TEXT NOT NULL,
  monthly_income NUMERIC(14,2) NOT NULL,
  monthly_expenses NUMERIC(14,2) NOT NULL,
  employment_type TEXT NOT NULL,
  occupation TEXT NOT NULL,
  employment_duration_months INTEGER NOT NULL,
  existing_loans NUMERIC(14,2) NOT NULL DEFAULT 0,
  requested_tenure_months INTEGER NOT NULL,
  consent_accepted BOOLEAN NOT NULL DEFAULT FALSE,
  consent_timestamp TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'Draft',
  verification_status TEXT NOT NULL DEFAULT 'Pending',
  ai_assessment_status TEXT NOT NULL DEFAULT 'Not Run',
  lender_decision_status TEXT NOT NULL DEFAULT 'Pending',
  disbursement_status TEXT NOT NULL DEFAULT 'Not Disbursed',
  disbursed_at TIMESTAMPTZ,
  assigned_lender_id UUID,
  rejection_reason TEXT,
  decision_date TIMESTAMPTZ,
  outstanding_balance NUMERIC(14,2),
  total_repaid NUMERIC(14,2) NOT NULL DEFAULT 0,
  canonical_payload_hash TEXT NOT NULL DEFAULT '',
  timeline JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_loan_apps_borrower ON public.loan_applications(borrower_id);
CREATE INDEX IF NOT EXISTS idx_loan_apps_status ON public.loan_applications(status);

-- 10. loan_documents
CREATE TABLE IF NOT EXISTS public.loan_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  application_id UUID REFERENCES public.loan_applications(id) ON DELETE SET NULL,
  category TEXT NOT NULL,
  document_label TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  stored_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL,
  sha256_hash TEXT NOT NULL,
  is_encrypted BOOLEAN NOT NULL DEFAULT TRUE,
  encryption_iv TEXT,
  encryption_auth_tag TEXT,
  verification_status TEXT NOT NULL DEFAULT 'Uploaded',
  reviewer_notes TEXT NOT NULL DEFAULT '',
  is_sensitive BOOLEAN NOT NULL DEFAULT FALSE,
  ipfs_status TEXT NOT NULL DEFAULT 'awaiting_ipfs_config',
  ipfs_cid TEXT,
  access_policy TEXT NOT NULL DEFAULT 'owner_admin_auditor',
  is_seeded_sample BOOLEAN NOT NULL DEFAULT FALSE,
  sample_kind TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_loan_docs_owner ON public.loan_documents(owner_id);
CREATE INDEX IF NOT EXISTS idx_loan_docs_hash ON public.loan_documents(sha256_hash);

-- 11. missing_documents
CREATE TABLE IF NOT EXISTS public.missing_documents (
  id SERIAL PRIMARY KEY,
  application_id UUID NOT NULL REFERENCES public.loan_applications(id) ON DELETE CASCADE,
  borrower_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  document_category TEXT NOT NULL,
  document_label TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'missing',
  requested_by UUID,
  resolved_document_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. loan_offers
CREATE TABLE IF NOT EXISTS public.loan_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES public.loan_applications(id) ON DELETE CASCADE,
  lender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  offered_amount NUMERIC(14,2) NOT NULL,
  interest_rate NUMERIC(5,2) NOT NULL,
  tenure_months INTEGER NOT NULL,
  monthly_emi NUMERIC(14,2) NOT NULL,
  terms_summary TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. loan_decisions
CREATE TABLE IF NOT EXISTS public.loan_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES public.loan_applications(id) ON DELETE CASCADE,
  lender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  decision TEXT NOT NULL,
  approved_amount NUMERIC(14,2),
  interest_rate NUMERIC(5,2),
  tenure_months INTEGER,
  reason TEXT NOT NULL,
  ai_reviewed BOOLEAN NOT NULL DEFAULT TRUE,
  record_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. borrower_financial_profiles
CREATE TABLE IF NOT EXISTS public.borrower_financial_profiles (
  id SERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  application_id UUID,
  monthly_income NUMERIC(14,2) NOT NULL,
  monthly_expenses NUMERIC(14,2) NOT NULL,
  existing_debt NUMERIC(14,2) NOT NULL DEFAULT 0,
  debt_to_income_ratio NUMERIC(6,4) NOT NULL,
  employment_duration_months INTEGER NOT NULL,
  repayment_history_score NUMERIC(5,2) NOT NULL DEFAULT 78,
  missed_payments INTEGER NOT NULL DEFAULT 0,
  net_disposable_income NUMERIC(14,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. credit_assessments
CREATE TABLE IF NOT EXISTS public.credit_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES public.loan_applications(id) ON DELETE CASCADE,
  model_name TEXT NOT NULL,
  model_version TEXT NOT NULL,
  default_probability NUMERIC(6,5) NOT NULL,
  credit_score INTEGER NOT NULL,
  risk_category TEXT NOT NULL,
  recommended_rate_band TEXT NOT NULL,
  max_safe_emi NUMERIC(14,2) NOT NULL,
  estimated_emi NUMERIC(14,2) NOT NULL,
  feature_inputs JSONB NOT NULL,
  shap_contributions JSONB NOT NULL,
  positive_factors JSONB NOT NULL,
  negative_factors JSONB NOT NULL,
  explanation_en TEXT NOT NULL,
  explanation_te TEXT NOT NULL,
  model_metrics JSONB NOT NULL,
  record_hash TEXT NOT NULL,
  assessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. fraud_assessments
CREATE TABLE IF NOT EXISTS public.fraud_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES public.loan_applications(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  fraud_risk_score INTEGER NOT NULL DEFAULT 0,
  fraud_status TEXT NOT NULL DEFAULT 'clear',
  signals JSONB NOT NULL DEFAULT '[]'::jsonb,
  shared_device_note TEXT NOT NULL DEFAULT '',
  reviewer_id UUID,
  reviewer_notes TEXT NOT NULL DEFAULT '',
  assessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 17. duplicate_detection_records
CREATE TABLE IF NOT EXISTS public.duplicate_detection_records (
  id SERIAL PRIMARY KEY,
  primary_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  matched_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  primary_application_id UUID,
  matched_application_id UUID,
  signal_type TEXT NOT NULL,
  matched_value_masked TEXT NOT NULL,
  confidence NUMERIC(4,2) NOT NULL,
  status TEXT NOT NULL DEFAULT 'manual_review',
  reviewer_notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 18. repayment_schedules
CREATE TABLE IF NOT EXISTS public.repayment_schedules (
  id SERIAL PRIMARY KEY,
  application_id UUID NOT NULL REFERENCES public.loan_applications(id) ON DELETE CASCADE,
  installment_number INTEGER NOT NULL,
  due_date TEXT NOT NULL,
  principal_component NUMERIC(14,2) NOT NULL,
  interest_component NUMERIC(14,2) NOT NULL,
  total_emi NUMERIC(14,2) NOT NULL,
  remaining_balance NUMERIC(14,2) NOT NULL,
  status TEXT NOT NULL DEFAULT 'upcoming',
  paid_at TIMESTAMPTZ
);

-- 19. repayments
CREATE TABLE IF NOT EXISTS public.repayments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number TEXT NOT NULL UNIQUE,
  application_id UUID NOT NULL REFERENCES public.loan_applications(id) ON DELETE CASCADE,
  schedule_id INTEGER UNIQUE REFERENCES public.repayment_schedules(id) ON DELETE SET NULL,
  borrower_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount NUMERIC(14,2) NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'Simulated UPI/NEFT Sandbox',
  status TEXT NOT NULL DEFAULT 'completed',
  record_hash TEXT NOT NULL,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 20. blockchain_transactions
CREATE TABLE IF NOT EXISTS public.blockchain_transactions (
  id SERIAL PRIMARY KEY,
  block_number INTEGER NOT NULL UNIQUE,
  tx_hash TEXT NOT NULL UNIQUE,
  prev_block_hash TEXT NOT NULL,
  network_mode TEXT NOT NULL DEFAULT 'local_signed_ledger',
  contract_address TEXT NOT NULL,
  event_type TEXT NOT NULL,
  loan_reference TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  record_hash TEXT NOT NULL,
  payload_snapshot JSONB NOT NULL,
  signer_signature TEXT NOT NULL,
  tx_status TEXT NOT NULL DEFAULT 'confirmed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 21. ipfs_documents
CREATE TABLE IF NOT EXISTS public.ipfs_documents (
  id SERIAL PRIMARY KEY,
  document_id UUID NOT NULL UNIQUE REFERENCES public.loan_documents(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'none_configured',
  cid TEXT,
  encrypted_sha256 TEXT NOT NULL,
  encryption_algorithm TEXT NOT NULL DEFAULT 'AES-256-GCM',
  pin_status TEXT NOT NULL DEFAULT 'awaiting_ipfs_config',
  pinned_at TIMESTAMPTZ,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 22. notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id SERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_role TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  link_path TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 23. disputes
CREATE TABLE IF NOT EXISTS public.disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_code TEXT NOT NULL UNIQUE,
  application_id UUID NOT NULL REFERENCES public.loan_applications(id) ON DELETE CASCADE,
  raised_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  admin_response TEXT,
  resolved_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 24. audit_logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id SERIAL PRIMARY KEY,
  actor_id UUID,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 25. file_access_logs
CREATE TABLE IF NOT EXISTS public.file_access_logs (
  id SERIAL PRIMARY KEY,
  document_id UUID NOT NULL REFERENCES public.loan_documents(id) ON DELETE CASCADE,
  actor_id UUID NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'allowed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
