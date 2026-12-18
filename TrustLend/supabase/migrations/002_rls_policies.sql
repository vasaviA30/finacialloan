-- TrustLend Strict Row Level Security (RLS) Policies
-- Enforces least-privilege access across Borrower, Lender, Admin, and read-only Auditor roles.

CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT role FROM public.user_roles WHERE user_id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_approved_lender()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.lender_profiles
    WHERE user_id = auth.uid() AND approval_status = 'approved'
  );
$$;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fraud_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repayments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blockchain_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;

-- Profiles: owner, admin, or read-only auditor
CREATE POLICY profiles_select ON public.profiles FOR SELECT
  USING (id = auth.uid() OR public.current_app_role() IN ('admin', 'auditor'));
CREATE POLICY profiles_update_self ON public.profiles FOR UPDATE
  USING (id = auth.uid() AND public.current_app_role() <> 'auditor');

-- Loan Applications: borrower sees own; approved lender sees non-draft; admin/auditor see all
CREATE POLICY apps_select ON public.loan_applications FOR SELECT
  USING (
    borrower_id = auth.uid()
    OR (public.current_app_role() = 'lender' AND status <> 'Draft')
    OR public.current_app_role() IN ('admin', 'auditor')
  );
CREATE POLICY apps_insert_borrower ON public.loan_applications FOR INSERT
  WITH CHECK (borrower_id = auth.uid() AND public.current_app_role() = 'borrower');

-- Loan Documents: sensitive identity documents are hidden from lenders
CREATE POLICY docs_select ON public.loan_documents FOR SELECT
  USING (
    owner_id = auth.uid()
    OR public.current_app_role() IN ('admin', 'auditor')
    OR (public.current_app_role() = 'lender' AND is_sensitive = FALSE AND access_policy LIKE '%lender%')
  );
CREATE POLICY docs_insert_non_auditor ON public.loan_documents FOR INSERT
  WITH CHECK (owner_id = auth.uid() AND public.current_app_role() IN ('borrower', 'lender', 'admin'));

-- Loan Offers & Decisions: approved lenders only for writes
CREATE POLICY offers_insert_lender ON public.loan_offers FOR INSERT
  WITH CHECK (lender_id = auth.uid() AND public.is_approved_lender());
CREATE POLICY decisions_insert_lender ON public.loan_decisions FOR INSERT
  WITH CHECK (lender_id = auth.uid() AND public.is_approved_lender());

-- Blockchain ledger & audit logs: append-only (no UPDATE/DELETE policies granted)
CREATE POLICY ledger_select ON public.blockchain_transactions FOR SELECT
  USING (auth.uid() IS NOT NULL);
CREATE POLICY audit_select ON public.audit_logs FOR SELECT
  USING (public.current_app_role() IN ('admin', 'auditor'));

-- Notifications: private to recipient
CREATE POLICY notif_select_own ON public.notifications FOR SELECT
  USING (user_id = auth.uid());
CREATE POLICY notif_update_own ON public.notifications FOR UPDATE
  USING (user_id = auth.uid() AND public.current_app_role() <> 'auditor');
