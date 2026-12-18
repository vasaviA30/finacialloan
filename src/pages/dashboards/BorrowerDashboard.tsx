import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  Bell,
  BookOpen,
  Brain,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  FileCheck2,
  FilePlus2,
  FileText,
  HelpCircle,
  LayoutDashboard,
  Layers,
  ListChecks,
  MessageSquareText,
  Send,
  Sparkles,
  Upload,
  User,
  UserCog,
} from 'lucide-react';
import { DashboardLayout, type SidebarGroup } from '../../layouts/DashboardLayout';
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  Input,
  KpiMetric,
  Label,
  PageHeader,
  ProgressBar,
  SegmentedTabs,
  Select,
  SkeletonRows,
  StatusText,
  Textarea,
} from '../../components/ui/primitives';
import { DocumentCenter } from '../../components/shared/DocumentCenter';
import { CreditRiskAndXai } from '../../components/shared/CreditRiskAndXai';
import { ProfileAndVerification } from '../../components/shared/ProfileAndVerification';
import { HelpView, NotificationsView } from '../../components/shared/NotificationsAndHelp';
import { ApplicationDetailModal } from '../../components/shared/ApplicationDetailModal';
import { useAuth } from '../../context/AuthContext';
import { ApiError, apiFetch, apiUploadWithProgress, triggerAuthenticatedDownload } from '../../lib/api';
import { calculateEMI, formatDate, formatINR } from '../../lib/utils';
import type {
  CreditAssessment,
  LoanApplication,
  LoanDocumentItem,
  LoanProduct,
  MissingDocument,
  RepaymentRecord,
  RepaymentScheduleRow,
} from '../../types/trustlend';

const SIDEBAR_GROUPS: SidebarGroup[] = [
  {
    heading: 'Overview',
    items: [{ to: '/borrower/dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    heading: 'Account',
    items: [
      { to: '/borrower/profile', label: 'My Profile', icon: User },
      { to: '/borrower/update-profile', label: 'Update Profile', icon: UserCog },
    ],
  },
  {
    heading: 'Loans',
    items: [
      { to: '/borrower/apply', label: 'Apply for Loan', icon: FilePlus2 },
      { to: '/borrower/loan-types', label: 'Loan Types', icon: Layers },
      { to: '/borrower/applications', label: 'My Applications', icon: ListChecks },
      { to: '/borrower/status', label: 'Application Status', icon: Activity },
    ],
  },
  {
    heading: 'AI & Literacy',
    items: [
      { to: '/borrower/ai-risk', label: 'AI Risk Analysis', icon: Brain },
      { to: '/borrower/explainable-ai', label: 'Explainable AI', icon: Sparkles },
      { to: '/borrower/ai-tutor', label: 'AI Tutor', icon: MessageSquareText },
    ],
  },
  {
    heading: 'Records',
    items: [
      { to: '/borrower/documents', label: 'Document Center', icon: FileText },
      { to: '/borrower/agreements', label: 'Loan Agreements', icon: FileCheck2 },
      { to: '/borrower/repayments', label: 'Repayment History', icon: CreditCard },
      { to: '/borrower/notifications', label: 'Notifications', icon: Bell },
      { to: '/borrower/help', label: 'Help', icon: HelpCircle },
    ],
  },
];

function BorrowerOverview({
  onInspect,
  onUnread,
}: {
  onInspect: (id: string) => void;
  onUnread: (n: number) => void;
}) {
  const { user, initialVerificationNotice } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<{
    stats: {
      totalApplications: number;
      pendingApplications: number;
      acceptedApplications: number;
      rejectedApplications: number;
      activeLoans: number;
      missingDocuments: number;
      upcomingEmiAmount: number;
      upcomingEmiDate: string | null;
      unreadNotifications: number;
    };
    recentApplications: LoanApplication[];
    missingDocuments: MissingDocument[];
    upcomingSchedules: RepaymentScheduleRow[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<typeof data>('/api/dashboard/borrower')
      .then((res) => {
        setData(res);
        if (res) onUnread(res.stats.unreadNotifications);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load dashboard.'))
      .finally(() => setLoading(false));
  }, [onUnread]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${user?.fullName.split(' ')[0] ?? 'Borrower'}`}
        description="Track loan applications, missing documents, AI credit explanations, and simulated EMI repayments."
        actions={
          <Button variant="teal" onClick={() => navigate('/borrower/apply')}>
            <FilePlus2 className="h-4 w-4" />
            Apply for Loan
          </Button>
        }
      />

      {initialVerificationNotice && (
        <InlineAlert tone="warning" title="Verify Your Email (Development Mode)">
          {initialVerificationNotice.message}{' '}
          {initialVerificationNotice.devCode && (
            <strong className="font-mono tracking-wider">{initialVerificationNotice.devCode}</strong>
          )}{' '}
          —{' '}
          <Link to="/borrower/profile" className="font-semibold underline">
            Open Profile to verify
          </Link>
          .
        </InlineAlert>
      )}

      {error && <InlineAlert tone="error">{error}</InlineAlert>}

      {loading || !data ? (
        <Card className="p-6"><SkeletonRows rows={5} /></Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiMetric label="Total Applications" value={data.stats.totalApplications} hint={`${data.stats.pendingApplications} in progress`} />
            <KpiMetric label="Active Loans" value={data.stats.activeLoans} hint={`${data.stats.acceptedApplications} accepted overall`} tone="emerald" />
            <KpiMetric
              label="Missing Documents"
              value={data.stats.missingDocuments}
              hint={data.stats.missingDocuments > 0 ? 'Action required' : 'All submitted'}
              tone={data.stats.missingDocuments > 0 ? 'amber' : 'teal'}
            />
            <KpiMetric
              label="Next Scheduled EMI"
              value={data.stats.upcomingEmiAmount > 0 ? formatINR(data.stats.upcomingEmiAmount) : 'None'}
              hint={data.stats.upcomingEmiDate ? `Due ${formatDate(data.stats.upcomingEmiDate)}` : 'No upcoming due date'}
              tone="teal"
            />
          </div>

          {data.missingDocuments.length > 0 && (
            <InlineAlert tone="warning" title={`${data.missingDocuments.length} Missing Document(s) Need Upload`}>
              <ul className="mt-1 space-y-1.5">
                {data.missingDocuments.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <strong>{m.documentLabel}</strong> ({m.documentCategory}) — {m.reason}
                    </span>
                    <Link
                      to={`/borrower/documents?appId=${m.applicationId}&category=${encodeURIComponent(m.documentCategory)}`}
                      className="font-semibold underline text-amber-950"
                    >
                      Upload Now →
                    </Link>
                  </li>
                ))}
              </ul>
            </InlineAlert>
          )}

          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="overflow-hidden lg:col-span-8">
              <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
                <h2 className="font-display text-lg font-bold text-[#0B1D39]">Recent Applications</h2>
                <Link to="/borrower/applications" className="text-sm font-semibold text-[#0F766E] hover:underline">
                  View all →
                </Link>
              </div>
              {data.recentApplications.length === 0 ? (
                <EmptyState
                  icon={FilePlus2}
                  title="No loan applications yet"
                  description="Compare our 7 loan categories and submit your first simulated application."
                  action={<Button variant="teal" size="sm" onClick={() => navigate('/borrower/apply')}>Start Application</Button>}
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">
                      <tr>
                        <th className="px-5 py-3">ID / Type</th>
                        <th className="px-4 py-3">Amount</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {data.recentApplications.map((a) => (
                        <tr key={a.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3.5">
                            <p className="font-mono text-xs font-bold text-[#0F766E]">{a.applicationCode}</p>
                            <p className="font-semibold text-[#0B1D39]">{a.loanType}</p>
                          </td>
                          <td className="px-4 py-3.5 font-mono font-semibold tabular-nums">{formatINR(a.requestedAmount)}</td>
                          <td className="px-4 py-3.5"><StatusText status={a.status} /></td>
                          <td className="px-4 py-3.5 text-right">
                            <Button variant="ghost" size="sm" onClick={() => onInspect(a.id)}>
                              <Eye className="h-4 w-4" /> Inspect
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card className="p-6 lg:col-span-4 space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0B1D39]">Profile Readiness</h2>
                <div className="mt-3 flex justify-between text-sm font-semibold">
                  <span>Completion</span>
                  <span className="font-mono text-[#0F766E] tabular-nums">{user?.profileCompletion ?? 0}%</span>
                </div>
                <div className="mt-1.5"><ProgressBar value={user?.profileCompletion ?? 0} /></div>
                <div className="mt-4 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Email</span>
                    <StatusText status={user?.emailVerifiedStatus ?? 'unverified'} />
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Mobile</span>
                    <StatusText status={user?.phoneVerifiedStatus ?? 'unverified'} />
                  </div>
                </div>
              </div>
              <div className="border-t border-slate-200 pt-4 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Quick Tools</p>
                <Button variant="outline" className="w-full justify-start" onClick={() => navigate('/borrower/ai-tutor')}>
                  <MessageSquareText className="h-4 w-4 text-[#0F766E]" /> Ask Bilingual AI Tutor
                </Button>
                <Button variant="outline" className="w-full justify-start" onClick={() => navigate('/borrower/explainable-ai')}>
                  <Sparkles className="h-4 w-4 text-[#B4831D]" /> View SHAP Explanations
                </Button>
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function LoanTypesCatalog() {
  const [products, setProducts] = useState<LoanProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    apiFetch<{ products: LoanProduct[] }>('/api/products')
      .then((r) => setProducts(r.products))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Loan Types & Product Catalog"
        description="Compare amounts, tenure limits, indicative interest bands, and required document checklists across all 7 loan categories."
      />
      {loading ? (
        <Card className="p-6"><SkeletonRows rows={6} /></Card>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {products.map((p) => (
            <Card key={p.id} className="flex flex-col p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-xs font-bold uppercase tracking-wider text-[#0F766E]">{p.code}</p>
                  <h2 className="mt-0.5 font-display text-xl font-bold text-[#0B1D39]">{p.name}</h2>
                </div>
                <p className="font-mono text-sm font-bold text-[#B4831D] whitespace-nowrap">
                  {p.baseInterestRate}% – {p.maxInterestRate}% p.a.
                </p>
              </div>
              <p className="mt-2 text-sm text-slate-600">{p.description}</p>
              <dl className="mt-4 grid grid-cols-2 gap-3 border-y border-slate-200 py-3 text-xs">
                <div>
                  <dt className="text-slate-500 font-semibold">Amount Range</dt>
                  <dd className="mt-0.5 font-mono font-bold text-[#0B1D39] tabular-nums">
                    {formatINR(p.minAmount)} – {formatINR(p.maxAmount)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 font-semibold">Tenure Range</dt>
                  <dd className="mt-0.5 font-mono font-bold text-[#0B1D39] tabular-nums">
                    {p.minTenureMonths} – {p.maxTenureMonths} months
                  </dd>
                </div>
              </dl>
              <div className="mt-4 flex-1 text-xs">
                <p className="font-bold uppercase tracking-wider text-slate-500">Required Documents</p>
                <ul className="mt-1.5 space-y-1 text-slate-700">
                  {p.requiredDocuments.map((d) => (
                    <li key={d.label}>• {d.label} ({d.category})</li>
                  ))}
                </ul>
              </div>
              <div className="mt-5">
                <Button variant="teal" size="sm" onClick={() => navigate(`/borrower/apply?productId=${p.id}`)}>
                  Apply for {p.name}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function ApplyLoanWizard() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();

  const [products, setProducts] = useState<LoanProduct[]>([]);
  const [vaultDocs, setVaultDocs] = useState<LoanDocumentItem[]>([]);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [productId, setProductId] = useState<number>(Number(params.get('productId')) || 0);

  const [form, setForm] = useState({
    fullName: user?.fullName ?? '',
    requestedAmount: 150000,
    requestedTenureMonths: 36,
    loanPurpose: '',
    monthlyIncome: 45000,
    monthlyExpenses: 18000,
    employmentType: user?.borrowerProfile?.employmentType ?? 'Student',
    occupation: user?.occupation ?? 'Student',
    employmentDurationMonths: user?.borrowerProfile?.employmentDurationMonths ?? 12,
    existingLoans: 0,
    consentAccepted: false,
  });
  const [attachedIds, setAttachedIds] = useState<string[]>([]);
  const [uploadingCat, setUploadingCat] = useState<string | null>(null);
  const [duplicateCode, setDuplicateCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<{
    application: LoanApplication;
    missingDocuments: Array<{ label: string; category: string }>;
    creditAssessment: CreditAssessment | null;
  } | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<{ products: LoanProduct[] }>('/api/products'),
      apiFetch<{ documents: LoanDocumentItem[] }>('/api/documents'),
    ]).then(([pRes, dRes]) => {
      setProducts(pRes.products);
      setVaultDocs(dRes.documents);
      if (!productId && pRes.products[0]) {
        setProductId(pRes.products[0].id);
        setForm((prev) => ({
          ...prev,
          requestedAmount: Math.max(Number(pRes.products[0].minAmount), 150000),
          requestedTenureMonths: Math.max(pRes.products[0].minTenureMonths, 24),
        }));
      }
    });
  }, [productId]);

  const product = products.find((p) => p.id === productId) ?? products[0] ?? null;
  const liveEmi = product
    ? calculateEMI(form.requestedAmount, Number(product.baseInterestRate), form.requestedTenureMonths)
    : 0;

  const attachedCats = useMemo(() => {
    const s = new Set<string>();
    for (const d of vaultDocs) {
      if (attachedIds.includes(d.id) || d.category === 'Identity Documents') s.add(d.category);
    }
    return s;
  }, [vaultDocs, attachedIds]);

  const handleInlineUpload = async (file: File, category: string, label: string) => {
    setUploadingCat(label);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('category', category);
      fd.append('documentLabel', label);
      const res = await apiUploadWithProgress<{ document: LoanDocumentItem }>('/api/documents/upload', fd);
      setVaultDocs((prev) => [res.document, ...prev]);
      setAttachedIds((prev) => [...prev, res.document.id]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Inline upload failed.');
    } finally {
      setUploadingCat(null);
    }
  };

  const handleSubmit = async (allowDuplicateOverride = false) => {
    if (!product) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<typeof submitted>('/api/applications', {
        method: 'POST',
        body: {
          ...form,
          productId: product.id,
          attachedDocumentIds: attachedIds,
          submitNow: true,
          allowDuplicateOverride,
        },
      });
      setSubmitted(res);
      setDuplicateCode(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.data.code === 'DUPLICATE_APPLICATION') {
        setDuplicateCode(String(err.data.existingCode ?? 'existing'));
      } else {
        setError(err instanceof Error ? err.message : 'Unable to submit application.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="space-y-6">
        <PageHeader title="Application Submitted" description="Your application has been recorded and anchored to the ledger." />
        <Card className="p-8 space-y-5 max-w-2xl">
          <div className="flex items-center gap-3 text-emerald-800">
            <CheckCircle2 className="h-8 w-8 shrink-0" />
            <div>
              <p className="text-xs font-bold uppercase tracking-wider">Unique Application ID</p>
              <h2 className="font-mono text-2xl font-extrabold text-[#0B1D39]">{submitted.application.applicationCode}</h2>
            </div>
          </div>
          <p className="text-sm text-slate-700">
            <strong>{submitted.application.loanType}</strong> for{' '}
            <strong className="font-mono">{formatINR(submitted.application.requestedAmount)}</strong> · Current status:{' '}
            <StatusText status={submitted.application.status} />
          </p>
          {submitted.creditAssessment && (
            <InlineAlert tone="info" title={`Initial AI Credit Score: ${submitted.creditAssessment.creditScore}/900 (${submitted.creditAssessment.riskCategory})`}>
              {submitted.creditAssessment.explanationEn}
            </InlineAlert>
          )}
          {submitted.missingDocuments.length > 0 && (
            <InlineAlert tone="warning" title="Missing Required Documents Detected">
              Please upload: {submitted.missingDocuments.map((m) => `${m.label} (${m.category})`).join(', ')}. Once
              uploaded, your application automatically moves to Under Review.
            </InlineAlert>
          )}
          <div className="flex flex-wrap gap-3 pt-2">
            <Button variant="teal" onClick={() => navigate('/borrower/applications')}>View My Applications</Button>
            {submitted.missingDocuments.length > 0 && (
              <Button variant="outline" onClick={() => navigate(`/borrower/documents?appId=${submitted.application.id}`)}>
                Upload Missing Documents
              </Button>
            )}
            <Button variant="outline" onClick={() => navigate('/borrower/explainable-ai')}>Inspect SHAP Report</Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Apply for a Loan"
        description="Complete the 4-step structured application. AI scoring runs immediately on submission as advisory support."
      />

      <SegmentedTabs
        value={String(step) as '1' | '2' | '3' | '4'}
        onChange={(v) => setStep(Number(v) as 1 | 2 | 3 | 4)}
        options={[
          { value: '1', label: '1. Loan Product' },
          { value: '2', label: '2. Financial Details' },
          { value: '3', label: '3. Documents' },
          { value: '4', label: '4. Review & Submit' },
        ]}
      />

      {error && <InlineAlert tone="error">{error}</InlineAlert>}

      {duplicateCode && (
        <InlineAlert tone="warning" title={`Open Duplicate Application Detected (${duplicateCode})`}>
          You already have an open {product?.name}. You may still proceed to route this request for manual administrator review.
          <div className="mt-3 flex gap-2">
            <Button variant="primary" size="sm" onClick={() => void handleSubmit(true)} disabled={submitting}>
              Confirm &amp; Submit Anyway
            </Button>
            <Button variant="outline" size="sm" onClick={() => setDuplicateCode(null)}>Cancel</Button>
          </div>
        </InlineAlert>
      )}

      <Card className="p-6 sm:p-8">
        {step === 1 && (
          <div className="space-y-5">
            <h2 className="font-display text-xl font-bold text-[#0B1D39]">Select Loan Category</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {products.map((p) => {
                const active = product?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setProductId(p.id);
                      setForm((prev) => ({
                        ...prev,
                        requestedAmount: Math.min(Math.max(prev.requestedAmount, Number(p.minAmount)), Number(p.maxAmount)),
                        requestedTenureMonths: Math.min(Math.max(prev.requestedTenureMonths, p.minTenureMonths), p.maxTenureMonths),
                      }));
                    }}
                    className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                      active ? 'border-[#0F766E] bg-teal-50/50' : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex justify-between gap-2">
                      <span className="font-display font-bold text-[#0B1D39]">{p.name}</span>
                      <span className="font-mono text-xs font-bold text-[#0F766E]">{p.baseInterestRate}%+</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{p.description}</p>
                    <p className="mt-2 font-mono text-xs text-slate-500">
                      {formatINR(p.minAmount)} – {formatINR(p.maxAmount)} · {p.minTenureMonths}–{p.maxTenureMonths} mo
                    </p>
                  </button>
                );
              })}
            </div>
            <div className="flex justify-end">
              <Button variant="teal" onClick={() => setStep(2)}>Next: Financial Details →</Button>
            </div>
          </div>
        )}

        {step === 2 && product && (
          <div className="space-y-5">
            <h2 className="font-display text-xl font-bold text-[#0B1D39]">Financial &amp; Employment Details ({product.name})</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="ap-name">Applicant Full Name</Label>
                <Input id="ap-name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="ap-amt">
                  Requested Amount ({formatINR(product.minAmount)} – {formatINR(product.maxAmount)})
                </Label>
                <Input id="ap-amt" type="number" value={form.requestedAmount} onChange={(e) => setForm({ ...form, requestedAmount: Number(e.target.value) })} />
              </div>
              <div>
                <Label htmlFor="ap-ten">
                  Tenure ({product.minTenureMonths} – {product.maxTenureMonths} months)
                </Label>
                <Input id="ap-ten" type="number" value={form.requestedTenureMonths} onChange={(e) => setForm({ ...form, requestedTenureMonths: Number(e.target.value) })} />
              </div>
              <div className="flex flex-col justify-end rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5">
                <p className="text-xs font-semibold text-slate-500">Indicative EMI (@ {product.baseInterestRate}% p.a.)</p>
                <p className="font-mono text-xl font-bold text-[#0F766E] tabular-nums">{formatINR(Math.round(liveEmi))}/month</p>
              </div>
              <div>
                <Label htmlFor="ap-inc">Monthly Income / Co-Applicant Income (₹)</Label>
                <Input id="ap-inc" type="number" min={1000} value={form.monthlyIncome} onChange={(e) => setForm({ ...form, monthlyIncome: Number(e.target.value) })} />
              </div>
              <div>
                <Label htmlFor="ap-exp">Monthly Expenses (₹)</Label>
                <Input id="ap-exp" type="number" min={0} value={form.monthlyExpenses} onChange={(e) => setForm({ ...form, monthlyExpenses: Number(e.target.value) })} />
              </div>
              <div>
                <Label htmlFor="ap-debt">Existing Total Debt / Loans (₹)</Label>
                <Input id="ap-debt" type="number" min={0} value={form.existingLoans} onChange={(e) => setForm({ ...form, existingLoans: Number(e.target.value) })} />
              </div>
              <div>
                <Label htmlFor="ap-emp">Employment Type</Label>
                <Select id="ap-emp" value={form.employmentType} onChange={(e) => setForm({ ...form, employmentType: e.target.value })}>
                  <option>Student</option>
                  <option>Salaried</option>
                  <option>Self-Employed</option>
                  <option>Business Owner</option>
                  <option>Agriculture</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="ap-occ">Occupation / Course</Label>
                <Input id="ap-occ" value={form.occupation} onChange={(e) => setForm({ ...form, occupation: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="ap-dur">Employment / Study Duration (Months)</Label>
                <Input id="ap-dur" type="number" min={0} value={form.employmentDurationMonths} onChange={(e) => setForm({ ...form, employmentDurationMonths: Number(e.target.value) })} />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="ap-purp">Loan Purpose (min 10 characters)</Label>
                <Textarea id="ap-purp" rows={3} value={form.loanPurpose} onChange={(e) => setForm({ ...form, loanPurpose: e.target.value })} placeholder="Describe how the requested funds will be used…" />
              </div>
            </div>
            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(1)}>← Back</Button>
              <Button variant="teal" onClick={() => setStep(3)}>Next: Document Checklist →</Button>
            </div>
          </div>
        )}

        {step === 3 && product && (
          <div className="space-y-5">
            <h2 className="font-display text-xl font-bold text-[#0B1D39]">Required Documents Checklist</h2>
            <p className="text-sm text-slate-600">
              Upload synthetic PDF/JPG/PNG files inline or attach existing files from your vault. If a required category
              is omitted now, you may still submit and upload it later under &ldquo;Documents Missing&rdquo;.
            </p>
            <div className="divide-y divide-slate-200 border-y border-slate-200">
              {product.requiredDocuments.map((req) => {
                const satisfied = attachedCats.has(req.category);
                return (
                  <div key={req.label} className="flex flex-wrap items-center justify-between gap-3 py-4">
                    <div>
                      <p className="font-semibold text-[#0B1D39]">{req.label}</p>
                      <p className="text-xs text-slate-500">{req.category} · Required</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusText status={satisfied ? 'Uploaded' : 'Missing'} />
                      <label className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0B1D39] hover:bg-slate-50 cursor-pointer">
                        <Upload className="h-3.5 w-3.5" />
                        <span>{uploadingCat === req.label ? 'Uploading…' : 'Upload File'}</span>
                        <input
                          type="file"
                          className="hidden"
                          accept=".pdf,.jpg,.jpeg,.png"
                          disabled={uploadingCat !== null}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleInlineUpload(f, req.category, req.label);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>

            {vaultDocs.length > 0 && (
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Attach From Existing Vault</p>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {vaultDocs.map((d) => (
                    <label key={d.id} className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={attachedIds.includes(d.id)}
                        onChange={(e) =>
                          setAttachedIds((prev) =>
                            e.target.checked ? [...prev, d.id] : prev.filter((x) => x !== d.id),
                          )
                        }
                      />
                      <span className="font-medium">{d.documentLabel}</span>
                      <span className="text-xs text-slate-500">({d.category})</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(2)}>← Back</Button>
              <Button variant="teal" onClick={() => setStep(4)}>Next: Review &amp; Submit →</Button>
            </div>
          </div>
        )}

        {step === 4 && product && (
          <div className="space-y-5">
            <h2 className="font-display text-xl font-bold text-[#0B1D39]">Final Review &amp; Consent</h2>
            <dl className="grid gap-4 border-y border-slate-200 py-4 text-sm sm:grid-cols-2">
              <div><dt className="text-slate-500">Loan Product</dt><dd className="font-semibold">{product.name}</dd></div>
              <div><dt className="text-slate-500">Requested Amount</dt><dd className="font-mono font-bold">{formatINR(form.requestedAmount)}</dd></div>
              <div><dt className="text-slate-500">Tenure</dt><dd className="font-mono">{form.requestedTenureMonths} months</dd></div>
              <div><dt className="text-slate-500">Monthly Income / Expenses</dt><dd className="font-mono">{formatINR(form.monthlyIncome)} / {formatINR(form.monthlyExpenses)}</dd></div>
              <div><dt className="text-slate-500">Attached Documents</dt><dd>{attachedIds.length} selected</dd></div>
              <div><dt className="text-slate-500">Employment</dt><dd>{form.employmentType} · {form.occupation}</dd></div>
              <div className="sm:col-span-2"><dt className="text-slate-500">Purpose</dt><dd>{form.loanPurpose || '—'}</dd></div>
            </dl>
            <label className="flex items-start gap-3 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.consentAccepted}
                onChange={(e) => setForm({ ...form, consentAccepted: e.target.checked })}
                className="mt-1 h-4 w-4"
              />
              <span>
                I confirm that these details are synthetic demonstration inputs, consent to advisory AI credit scoring and
                cryptographic hashing of this record, and understand that no real funds are disbursed.
              </span>
            </label>
            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(3)}>← Back</Button>
              <Button variant="teal" disabled={submitting} onClick={() => void handleSubmit(false)}>
                {submitting ? 'Submitting & Scoring…' : 'Submit Loan Application'}
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

function BorrowerApplications({
  statusView = false,
  onInspect,
  refreshKey,
}: {
  statusView?: boolean;
  onInspect: (id: string) => void;
  refreshKey: number;
}) {
  const [apps, setApps] = useState<LoanApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('All');

  useEffect(() => {
    apiFetch<{ applications: LoanApplication[] }>('/api/applications')
      .then((r) => setApps(r.applications))
      .finally(() => setLoading(false));
  }, [refreshKey]);

  const filtered = filter === 'All' ? apps : apps.filter((a) => a.status === filter);

  return (
    <div className="space-y-6">
      <PageHeader
        title={statusView ? 'Application Status Tracker' : 'My Applications'}
        description="Inspect full lifecycle timelines, AI scores, offers, rejection reasons, and agreement downloads."
      />
      <div className="max-w-xs">
        <Select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter by status">
          <option value="All">All Statuses ({apps.length})</option>
          {[
            'Draft', 'Submitted', 'Documents Missing', 'Verification Pending', 'Under Review',
            'AI Assessment Completed', 'Accepted', 'Rejected', 'Disbursement Pending', 'Active', 'Completed', 'Overdue',
          ].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </Select>
      </div>
      {loading ? (
        <Card className="p-6"><SkeletonRows rows={5} /></Card>
      ) : filtered.length === 0 ? (
        <Card><EmptyState icon={ListChecks} title="No applications found" description="Try clearing the status filter or submit a new application." /></Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-5 py-3.5">Application</th>
                  <th className="px-4 py-3.5">Amount / Tenure</th>
                  <th className="px-4 py-3.5">AI Score</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">Offers</th>
                  <th className="px-4 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <p className="font-mono text-xs font-bold text-[#0F766E]">{a.applicationCode}</p>
                      <p className="font-semibold text-[#0B1D39]">{a.loanType}</p>
                      <p className="text-xs text-slate-500">{formatDate(a.createdAt)}</p>
                    </td>
                    <td className="px-4 py-4 font-mono tabular-nums">
                      <p className="font-semibold">{formatINR(a.requestedAmount)}</p>
                      <p className="text-xs text-slate-500">{a.requestedTenureMonths} months</p>
                    </td>
                    <td className="px-4 py-4">
                      {a.latestCreditAssessment ? (
                        <div>
                          <p className="font-mono font-bold text-[#0B1D39]">{a.latestCreditAssessment.creditScore}/900</p>
                          <StatusText status={a.latestCreditAssessment.riskCategory} className="text-xs" />
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-4"><StatusText status={a.status} /></td>
                    <td className="px-4 py-4 font-mono text-xs">{a.offers?.length ?? 0} offer(s)</td>
                    <td className="px-4 py-4 text-right">
                      <Button variant="outline" size="sm" onClick={() => onInspect(a.id)}>
                        <Eye className="h-4 w-4" /> Open
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

function renderFormattedText(text: string) {
  return text.split('\n').map((line, i) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <p key={i} className={line.trim() === '' ? 'h-2' : 'leading-relaxed'}>
        {parts.map((part, j) =>
          part.startsWith('**') && part.endsWith('**') ? (
            <strong key={j} className="font-semibold text-[#0B1D39]">{part.slice(2, -2)}</strong>
          ) : (
            <React.Fragment key={j}>{part}</React.Fragment>
          ),
        )}
      </p>
    );
  });
}

function AiTutorView() {
  const [language, setLanguage] = useState<'bilingual' | 'en' | 'te'>('bilingual');
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'assistant'; text: string; sourceLabel?: string }>>([
    {
      role: 'assistant',
      text: 'Welcome to the TrustLend Financial Literacy Tutor! Ask about EMIs, loan types, interest rates, DTI, SHAP explanations, or required documents in English or Telugu.',
      sourceLabel: 'TrustLend Tutor',
    },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);

  // Quick EMI calculator
  const [calcP, setCalcP] = useState(200000);
  const [calcR, setCalcR] = useState(10);
  const [calcN, setCalcN] = useState(24);
  const calcEmi = calculateEMI(calcP, calcR, calcN);
  const calcTotal = calcEmi * calcN;

  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || busy) return;
    const nextHistory = [...messages, { role: 'user' as const, text: q }];
    setMessages(nextHistory);
    setInput('');
    setBusy(true);
    try {
      const res = await apiFetch<{ answer: string; sourceLabel: string }>('/api/ai/tutor', {
        method: 'POST',
        body: {
          question: q,
          language,
          history: nextHistory.slice(-6).map(({ role, text }) => ({ role, text })),
        },
      });
      setMessages((prev) => [...prev, { role: 'assistant', text: res.answer, sourceLabel: res.sourceLabel }]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: err instanceof Error ? err.message : 'Unable to reach AI Tutor.' },
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bilingual AI Financial Tutor"
        description="Learn loan concepts, EMI math, eligibility, and document checklists in English, Telugu, or both."
        actions={
          <SegmentedTabs
            value={language}
            onChange={setLanguage}
            options={[
              { value: 'bilingual', label: 'Bilingual' },
              { value: 'en', label: 'English' },
              { value: 'te', label: 'తెలుగు' },
            ]}
          />
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="flex h-[580px] flex-col lg:col-span-8">
          <div className="flex flex-wrap gap-2 border-b border-slate-200 px-5 py-3">
            {[
              'Calculate EMI for ₹3,00,000 at 9.5% for 36 months',
              'Explain all 7 loan types',
              'What is DTI and credit risk?',
              'What documents are required?',
            ].map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => void ask(prompt)}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-[#0F766E] hover:text-[#0B1D39] cursor-pointer"
              >
                {prompt}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {messages.map((m, idx) => (
              <div key={idx} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-3 text-sm ${
                    m.role === 'user'
                      ? 'bg-[#0B1D39] text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-800'
                  }`}
                >
                  {m.role === 'user' ? m.text : renderFormattedText(m.text)}
                </div>
                {m.sourceLabel && (
                  <span className="mt-1 text-[11px] font-medium text-slate-500">Source: {m.sourceLabel}</span>
                )}
              </div>
            ))}
            {busy && <p className="text-xs font-medium text-[#0F766E]">Preparing explanation…</p>}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ask(input);
            }}
            className="flex gap-2 border-t border-slate-200 p-4"
          >
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about EMI, interest, SHAP, credit risk, or documents…"
              disabled={busy}
            />
            <Button type="submit" variant="teal" disabled={busy || !input.trim()}>
              <Send className="h-4 w-4" /> Ask
            </Button>
          </form>
        </Card>

        <Card className="p-6 lg:col-span-4 space-y-4 h-fit">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-[#0F766E]" />
            <h2 className="font-display text-lg font-bold text-[#0B1D39]">Quick EMI Calculator</h2>
          </div>
          <div>
            <Label htmlFor="em-p">Principal (₹)</Label>
            <Input id="em-p" type="number" min={5000} value={calcP} onChange={(e) => setCalcP(Number(e.target.value))} />
          </div>
          <div>
            <Label htmlFor="em-r">Annual Interest Rate (%)</Label>
            <Input id="em-r" type="number" step="0.25" min={1} max={36} value={calcR} onChange={(e) => setCalcR(Number(e.target.value))} />
          </div>
          <div>
            <Label htmlFor="em-n">Tenure (Months)</Label>
            <Input id="em-n" type="number" min={3} max={360} value={calcN} onChange={(e) => setCalcN(Number(e.target.value))} />
          </div>
          <dl className="divide-y divide-slate-200 border-t border-slate-200 pt-2 text-sm">
            <div className="flex justify-between py-2.5">
              <dt className="text-slate-600">Monthly EMI</dt>
              <dd className="font-mono font-bold text-[#0F766E] tabular-nums">{formatINR(Math.round(calcEmi))}</dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-slate-600">Total Interest</dt>
              <dd className="font-mono font-semibold tabular-nums">{formatINR(Math.round(Math.max(0, calcTotal - calcP)))}</dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-slate-600">Total Payable</dt>
              <dd className="font-mono font-bold text-[#0B1D39] tabular-nums">{formatINR(Math.round(calcTotal))}</dd>
            </div>
          </dl>
        </Card>
      </div>
    </div>
  );
}

function BorrowerRepayments() {
  const [data, setData] = useState<{
    applications: LoanApplication[];
    schedules: RepaymentScheduleRow[];
    repayments: RepaymentRecord[];
  } | null>(null);
  const [selectedLoanId, setSelectedLoanId] = useState('');
  const [loading, setLoading] = useState(true);
  const [payingId, setPayingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<NonNullable<typeof data>>('/api/repayments/mine');
      setData(res);
      const activeLoans = res.applications.filter((a) => ['Active', 'Overdue', 'Completed'].includes(a.status));
      if (activeLoans[0] && !selectedLoanId) setSelectedLoanId(activeLoans[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load repayment history.');
    } finally {
      setLoading(false);
    }
  }, [selectedLoanId]);

  useEffect(() => {
    void load();
  }, [load]);

  const payInstallment = async (row: RepaymentScheduleRow) => {
    setPayingId(row.id);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ repayment: RepaymentRecord }>(`/api/applications/${row.applicationId}/repay`, {
        method: 'POST',
        body: { scheduleId: row.id, amount: Number(row.totalEmi) },
      });
      setNotice(`Simulated EMI paid! Receipt ${res.repayment.receiptNumber} recorded and anchored on the ledger.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed.');
    } finally {
      setPayingId(null);
    }
  };

  const loans = (data?.applications ?? []).filter((a) => ['Active', 'Overdue', 'Completed'].includes(a.status));
  const selectedLoan = loans.find((l) => l.id === selectedLoanId) ?? loans[0] ?? null;
  const loanSchedules = (data?.schedules ?? []).filter((s) => s.applicationId === selectedLoan?.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Repayment Schedule & History"
        description="Pay simulated EMI installments (no real money moved) with duplicate and overpayment protection, and download PDF receipts."
      />
      {error && <InlineAlert tone="error">{error}</InlineAlert>}
      {notice && <InlineAlert tone="success">{notice}</InlineAlert>}

      {loading ? (
        <Card className="p-6"><SkeletonRows rows={5} /></Card>
      ) : loans.length === 0 ? (
        <Card><EmptyState icon={CreditCard} title="No active or completed loans" description="Once a lender completes simulated disbursement on an accepted loan, your EMI schedule appears here." /></Card>
      ) : (
        <>
          <Card className="p-5 flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-md flex-1">
              <Label htmlFor="rep-loan">Select Loan</Label>
              <Select id="rep-loan" value={selectedLoan?.id ?? ''} onChange={(e) => setSelectedLoanId(e.target.value)}>
                {loans.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.applicationCode} — {l.loanType} ({l.status})
                  </option>
                ))}
              </Select>
            </div>
            {selectedLoan && (
              <div className="flex flex-wrap gap-6 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Total Repaid</p>
                  <p className="font-mono font-bold text-emerald-700">{formatINR(selectedLoan.totalRepaid)}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Outstanding Balance</p>
                  <p className="font-mono font-bold text-[#0B1D39]">{formatINR(selectedLoan.outstandingBalance)}</p>
                </div>
              </div>
            )}
          </Card>

          <Card className="overflow-hidden">
            <div className="border-b border-slate-200 px-6 py-4">
              <h2 className="font-display text-lg font-bold text-[#0B1D39]">Installment Schedule</h2>
            </div>
            <div className="overflow-x-auto max-h-[380px]">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">
                  <tr>
                    <th className="px-4 py-3">#</th>
                    <th className="px-4 py-3">Due Date</th>
                    <th className="px-4 py-3">Principal</th>
                    <th className="px-4 py-3">Interest</th>
                    <th className="px-4 py-3">Total EMI</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                  {loanSchedules.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3">{s.installmentNumber}</td>
                      <td className="px-4 py-3 font-sans">{formatDate(s.dueDate)}</td>
                      <td className="px-4 py-3">{formatINR(s.principalComponent)}</td>
                      <td className="px-4 py-3">{formatINR(s.interestComponent)}</td>
                      <td className="px-4 py-3 font-bold text-[#0B1D39]">{formatINR(s.totalEmi)}</td>
                      <td className="px-4 py-3 font-sans"><StatusText status={s.status} /></td>
                      <td className="px-4 py-3 text-right font-sans">
                        {s.status !== 'paid' && selectedLoan?.status !== 'Completed' ? (
                          <Button variant="teal" size="sm" disabled={payingId !== null} onClick={() => void payInstallment(s)}>
                            {payingId === s.id ? 'Processing…' : 'Pay EMI (Simulated)'}
                          </Button>
                        ) : (
                          <span className="text-xs text-slate-400">Paid {formatDate(s.paidAt)}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="border-b border-slate-200 px-6 py-4">
              <h2 className="font-display text-lg font-bold text-[#0B1D39]">Payment Receipts</h2>
            </div>
            {(data?.repayments ?? []).length === 0 ? (
              <EmptyState icon={CreditCard} title="No payments recorded yet" description="Receipts for simulated installments will appear here." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">
                    <tr>
                      <th className="px-5 py-3">Receipt #</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Method</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3 text-right">PDF</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {(data?.repayments ?? []).map((r) => (
                      <tr key={r.id}>
                        <td className="px-5 py-3 font-mono text-xs font-bold text-[#0F766E]">{r.receiptNumber}</td>
                        <td className="px-4 py-3 font-mono font-bold tabular-nums">{formatINR(r.amount)}</td>
                        <td className="px-4 py-3 text-slate-600">{r.paymentMethod}</td>
                        <td className="px-4 py-3 text-slate-600">{formatDate(r.paidAt)}</td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void triggerAuthenticatedDownload(`/api/repayments/${r.id}/receipt.pdf`, `${r.receiptNumber}.pdf`)}
                          >
                            <Download className="h-4 w-4" /> Receipt PDF
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

function BorrowerDocumentsRoute() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const appId = params.get('appId') || undefined;
  const category = params.get('category') || undefined;
  return (
    <DocumentCenter
      key={`${appId ?? ''}-${category ?? ''}`}
      role="borrower"
      currentUserId={user?.id ?? ''}
      initialApplicationId={appId}
      initialCategory={category}
    />
  );
}

export function BorrowerDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [unread, setUnread] = useState(0);

  if (!user) return null;

  return (
    <DashboardLayout groups={SIDEBAR_GROUPS} roleLabel="Borrower Portal" unreadCount={unread}>
      <Routes>
        <Route path="dashboard" element={<BorrowerOverview onInspect={setInspectId} onUnread={setUnread} />} />
        <Route path="profile" element={<ProfileAndVerification editable={false} />} />
        <Route path="update-profile" element={<ProfileAndVerification editable />} />
        <Route path="apply" element={<ApplyLoanWizard />} />
        <Route path="loan-types" element={<LoanTypesCatalog />} />
        <Route path="applications" element={<BorrowerApplications onInspect={setInspectId} refreshKey={refreshKey} />} />
        <Route path="status" element={<BorrowerApplications statusView onInspect={setInspectId} refreshKey={refreshKey} />} />
        <Route path="ai-risk" element={<CreditRiskAndXai mode="risk" />} />
        <Route path="explainable-ai" element={<CreditRiskAndXai mode="xai" />} />
        <Route path="ai-tutor" element={<AiTutorView />} />
        <Route path="documents" element={<BorrowerDocumentsRoute />} />
        <Route
          path="agreements"
          element={
            <DocumentCenter
              role="borrower"
              currentUserId={user.id}
              onlyAgreements
              title="Loan Agreements"
              description="Simulated loan agreements generated upon disbursement."
            />
          }
        />
        <Route path="repayments" element={<BorrowerRepayments />} />
        <Route path="notifications" element={<NotificationsView onUnreadChange={setUnread} />} />
        <Route path="help" element={<HelpView />} />
        <Route path="*" element={<Navigate to="/borrower/dashboard" replace />} />
      </Routes>

      <ApplicationDetailModal
        applicationId={inspectId}
        role="borrower"
        onClose={() => setInspectId(null)}
        onChanged={() => setRefreshKey((k) => k + 1)}
        onUploadMissing={(appId, category) =>
          navigate(`/borrower/documents?appId=${appId}&category=${encodeURIComponent(category)}`)
        }
      />
    </DashboardLayout>
  );
}
