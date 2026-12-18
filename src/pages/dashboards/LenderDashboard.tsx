import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Bell,
  Brain,
  Briefcase,
  CreditCard,
  Download,
  Eye,
  FileText,
  Inbox,
  LayoutDashboard,
  Send,
  ShieldCheck,
  Sparkles,
  User,
  UserCog,
  Users,
} from 'lucide-react';
import { DashboardLayout, type SidebarGroup } from '../../layouts/DashboardLayout';
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  Input,
  KpiMetric,
  PageHeader,
  SkeletonRows,
  StatusText,
} from '../../components/ui/primitives';
import { DocumentCenter } from '../../components/shared/DocumentCenter';
import { CreditRiskAndXai } from '../../components/shared/CreditRiskAndXai';
import { ProfileAndVerification } from '../../components/shared/ProfileAndVerification';
import { NotificationsView } from '../../components/shared/NotificationsAndHelp';
import { ApplicationDetailModal } from '../../components/shared/ApplicationDetailModal';
import { useAuth } from '../../context/AuthContext';
import { apiFetch, triggerAuthenticatedDownload } from '../../lib/api';
import { formatDate, formatINR } from '../../lib/utils';
import type { LoanApplication, LoanOffer, RepaymentRecord } from '../../types/trustlend';

const SIDEBAR_GROUPS: SidebarGroup[] = [
  { heading: 'Overview', items: [{ to: '/lender/dashboard', label: 'Dashboard', icon: LayoutDashboard }] },
  {
    heading: 'Account',
    items: [
      { to: '/lender/profile', label: 'Profile', icon: User },
      { to: '/lender/update-profile', label: 'Update Profile', icon: UserCog },
    ],
  },
  {
    heading: 'Lending Desk',
    items: [
      { to: '/lender/requests', label: 'Request Box', icon: Inbox },
      { to: '/lender/borrowers', label: 'Borrower Details', icon: Users },
      { to: '/lender/ai-risk', label: 'AI Risk Analysis', icon: Brain },
      { to: '/lender/explainable-ai', label: 'Explainable AI', icon: Sparkles },
      { to: '/lender/offers', label: 'Loan Offers', icon: Send },
      { to: '/lender/active-loans', label: 'Active Loans', icon: Briefcase },
      { to: '/lender/repayments', label: 'Repayment Tracking', icon: CreditCard },
    ],
  },
  {
    heading: 'Records',
    items: [
      { to: '/lender/documents', label: 'Document Center', icon: FileText },
      { to: '/lender/notifications', label: 'Notifications', icon: Bell },
    ],
  },
];

function LenderOverview({ onInspect, refreshKey }: { onInspect: (id: string) => void; refreshKey: number }) {
  const { user } = useAuth();
  const [data, setData] = useState<{
    stats: {
      totalRequests: number;
      pendingRequests: number;
      acceptedRequests: number;
      rejectedRequests: number;
      activeLoans: number;
      openOffers: number;
      availableDemoBalance: number;
      deployedDemoBalance: number;
      approvalStatus: string;
    };
    portfolioByType: Array<{ name: string; value: number }>;
    recentRequests: LoanApplication[];
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<typeof data>('/api/dashboard/lender')
      .then(setData)
      .finally(() => setLoading(false));
  }, [refreshKey]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Lender Desk — ${user?.organization?.name ?? user?.fullName}`}
        description="Evaluate screened requests, inspect advisory AI risk and SHAP insights, and manage simulated portfolios."
      />
      {loading || !data ? (
        <Card className="p-6"><SkeletonRows rows={5} /></Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiMetric label="Pending Requests" value={data.stats.pendingRequests} hint={`${data.stats.totalRequests} total visible`} tone="teal" />
            <KpiMetric label="Active Loans" value={data.stats.activeLoans} hint={`${data.stats.openOffers} open offer(s)`} tone="emerald" />
            <KpiMetric label="Available Demo Balance" value={formatINR(data.stats.availableDemoBalance)} hint="Simulated sandbox funds" />
            <KpiMetric label="Deployed Balance" value={formatINR(data.stats.deployedDemoBalance)} hint={`${data.stats.acceptedRequests} accepted · ${data.stats.rejectedRequests} rejected`} />
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="p-6 lg:col-span-6">
              <h2 className="font-display text-lg font-bold text-[#0B1D39] mb-4">Portfolio Volume by Loan Type</h2>
              {data.portfolioByType.length === 0 ? (
                <EmptyState icon={Briefcase} title="No portfolio data yet" description="Approved or active loans will be plotted here." />
              ) : (
                <div className="h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.portfolioByType}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                      <Tooltip formatter={(v: unknown) => [formatINR(Number(v ?? 0)), 'Volume']} />
                      <Bar dataKey="value" fill="#0F766E" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card className="overflow-hidden lg:col-span-6">
              <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
                <h2 className="font-display text-lg font-bold text-[#0B1D39]">Incoming Request Queue</h2>
                <Link to="/lender/requests" className="text-sm font-semibold text-[#0F766E] hover:underline">Open Box →</Link>
              </div>
              {data.recentRequests.length === 0 ? (
                <EmptyState icon={Inbox} title="No pending requests" description="New submitted applications appear here automatically." />
              ) : (
                <div className="divide-y divide-slate-200">
                  {data.recentRequests.map((a) => (
                    <div key={a.id} className="flex items-center justify-between gap-3 px-6 py-3.5">
                      <div>
                        <p className="font-mono text-xs font-bold text-[#0F766E]">{a.applicationCode}</p>
                        <p className="text-sm font-semibold text-[#0B1D39]">{a.loanType} · {formatINR(a.requestedAmount)}</p>
                      </div>
                      <Button variant="outline" size="sm" onClick={() => onInspect(a.id)}>Review</Button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function LenderRequestBox({
  mode,
  onInspect,
  refreshKey,
}: {
  mode: 'requests' | 'borrowers' | 'active';
  onInspect: (id: string) => void;
  refreshKey: number;
}) {
  const { user } = useAuth();
  const [apps, setApps] = useState<LoanApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ applications: LoanApplication[] }>('/api/applications');
      setApps(res.applications);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load applications.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const disburse = async (id: string) => {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/applications/${id}/disburse`, { method: 'POST' });
      setNotice('Simulated disbursement completed. EMI schedule and PDF agreement generated.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Disbursement failed.');
    } finally {
      setBusyId(null);
    }
  };

  const approved = user?.lenderProfile?.approvalStatus === 'approved';
  const rows = apps.filter((a) => {
    if (mode === 'active') {
      return a.assignedLenderId === user?.id && ['Accepted', 'Disbursement Pending', 'Active', 'Overdue', 'Completed'].includes(a.status);
    }
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      a.applicationCode.toLowerCase().includes(q) ||
      a.loanType.toLowerCase().includes(q) ||
      (a.borrowerReference ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'active' ? 'Active & Sanctioned Loans' : mode === 'borrowers' ? 'Borrower Directory (Privacy-Scoped)' : 'Loan Request Box'}
        description={
          mode === 'active'
            ? 'Trigger simulated disbursement for accepted loans and download loan agreements.'
            : 'Borrower identities are referenced by anonymized codes; sensitive identity files are never exposed.'
        }
      />
      {error && <InlineAlert tone="error">{error}</InlineAlert>}
      {notice && <InlineAlert tone="success">{notice}</InlineAlert>}

      {mode !== 'active' && (
        <div className="max-w-md">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by ID, loan type, or BRW reference…" />
        </div>
      )}

      <Card className="overflow-hidden">
        {loading ? (
          <div className="p-6"><SkeletonRows rows={5} /></div>
        ) : rows.length === 0 ? (
          <EmptyState icon={Inbox} title="No matching records" description="No loan requests match your current view." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-5 py-3.5">Application / Ref</th>
                  <th className="px-4 py-3.5">Amount / Income</th>
                  <th className="px-4 py-3.5">AI Credit Risk</th>
                  <th className="px-4 py-3.5">Fraud Check</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <p className="font-mono text-xs font-bold text-[#0F766E]">{a.applicationCode} · {a.borrowerReference}</p>
                      <p className="font-semibold text-[#0B1D39]">{a.loanType}</p>
                      <p className="text-xs text-slate-500">{a.employmentType} · {a.requestedTenureMonths} mo</p>
                    </td>
                    <td className="px-4 py-4 font-mono tabular-nums">
                      <p className="font-semibold">{formatINR(a.approvedAmount ?? a.requestedAmount)}</p>
                      <p className="text-xs text-slate-500">Inc: {formatINR(a.monthlyIncome)}/mo</p>
                    </td>
                    <td className="px-4 py-4">
                      {a.latestCreditAssessment ? (
                        <div>
                          <p className="font-mono font-bold">{a.latestCreditAssessment.creditScore}/900</p>
                          <StatusText status={a.latestCreditAssessment.riskCategory} className="text-xs" />
                        </div>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-4">
                      <StatusText status={a.latestFraudAssessment?.fraudStatus ?? 'clear'} className="text-xs" />
                    </td>
                    <td className="px-4 py-4"><StatusText status={a.status} /></td>
                    <td className="px-4 py-4 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        {mode === 'active' && approved && (a.status === 'Accepted' || a.status === 'Disbursement Pending') && (
                          <Button variant="teal" size="sm" disabled={busyId === a.id} onClick={() => void disburse(a.id)}>
                            <ShieldCheck className="h-4 w-4" />
                            {busyId === a.id ? 'Disbursing…' : 'Simulate Disbursement'}
                          </Button>
                        )}
                        {mode === 'active' && ['Accepted', 'Active', 'Completed'].includes(a.status) && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void triggerAuthenticatedDownload(`/api/applications/${a.id}/agreement.pdf`, `${a.applicationCode}_agreement.pdf`)}
                          >
                            <Download className="h-4 w-4" />
                          </Button>
                        )}
                        <Button variant="outline" size="sm" onClick={() => onInspect(a.id)}>
                          <Eye className="h-4 w-4" /> Inspect
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function LenderOffersView({ onInspect }: { onInspect: (id: string) => void }) {
  const [offers, setOffers] = useState<LoanOffer[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ offers: LoanOffer[] }>('/api/offers')
      .then((r) => setOffers(r.offers))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader title="Sent Loan Offers" description="Structured offers sent to borrowers from the Request Box." />
      <Card className="overflow-hidden">
        {loading ? <div className="p-6"><SkeletonRows rows={4} /></div> : offers.length === 0 ? (
          <EmptyState icon={Send} title="No loan offers sent" description="Open an application in Request Box to send a structured offer." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-5 py-3">Application</th>
                  <th className="px-4 py-3">Offered Terms</th>
                  <th className="px-4 py-3">Monthly EMI</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">View</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {offers.map((o) => (
                  <tr key={o.id}>
                    <td className="px-5 py-3.5">
                      <p className="font-mono text-xs font-bold text-[#0F766E]">{o.applicationCode}</p>
                      <p className="text-xs text-slate-600">{o.loanType}</p>
                    </td>
                    <td className="px-4 py-3.5 font-mono tabular-nums">{formatINR(o.offeredAmount)} @ {o.interestRate}% · {o.tenureMonths} mo</td>
                    <td className="px-4 py-3.5 font-mono font-bold tabular-nums">{formatINR(o.monthlyEmi)}</td>
                    <td className="px-4 py-3.5"><StatusText status={o.status} /></td>
                    <td className="px-4 py-3.5 text-right">
                      <Button variant="ghost" size="sm" onClick={() => onInspect(o.applicationId)}>Open</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function LenderRepaymentsView() {
  const [rows, setRows] = useState<Array<{ repayment: RepaymentRecord; applicationCode: string; loanType: string; borrowerName: string }>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ repayments: typeof rows }>('/api/admin/repayments')
      .then((r) => setRows(r.repayments))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader title="Repayment Tracking" description="Simulated EMI repayments received on loans assigned to your account." />
      <Card className="overflow-hidden">
        {loading ? <div className="p-6"><SkeletonRows rows={4} /></div> : rows.length === 0 ? (
          <EmptyState icon={CreditCard} title="No repayments tracked yet" description="Installments paid by borrowers on your active loans appear here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-5 py-3">Receipt</th>
                  <th className="px-4 py-3">Application</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Paid Date</th>
                  <th className="px-4 py-3 text-right">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((r) => (
                  <tr key={r.repayment.id}>
                    <td className="px-5 py-3 font-mono text-xs font-bold text-[#0F766E]">{r.repayment.receiptNumber}</td>
                    <td className="px-4 py-3">{r.applicationCode} · {r.loanType}</td>
                    <td className="px-4 py-3 font-mono font-bold">{formatINR(r.repayment.amount)}</td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(r.repayment.paidAt)}</td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="outline" size="sm" onClick={() => void triggerAuthenticatedDownload(`/api/repayments/${r.repayment.id}/receipt.pdf`, `${r.repayment.receiptNumber}.pdf`)}>
                        <Download className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

export function LenderDashboard() {
  const { user } = useAuth();
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [unread, setUnread] = useState(0);

  if (!user) return null;
  const approved = user.lenderProfile?.approvalStatus === 'approved';

  return (
    <DashboardLayout groups={SIDEBAR_GROUPS} roleLabel="Lender Portal" unreadCount={unread}>
      <Routes>
        <Route path="dashboard" element={<LenderOverview onInspect={setInspectId} refreshKey={refreshKey} />} />
        <Route path="profile" element={<ProfileAndVerification editable={false} />} />
        <Route path="update-profile" element={<ProfileAndVerification editable />} />
        <Route path="requests" element={<LenderRequestBox mode="requests" onInspect={setInspectId} refreshKey={refreshKey} />} />
        <Route path="borrowers" element={<LenderRequestBox mode="borrowers" onInspect={setInspectId} refreshKey={refreshKey} />} />
        <Route path="ai-risk" element={<CreditRiskAndXai mode="risk" />} />
        <Route path="explainable-ai" element={<CreditRiskAndXai mode="xai" />} />
        <Route path="offers" element={<LenderOffersView onInspect={setInspectId} />} />
        <Route path="active-loans" element={<LenderRequestBox mode="active" onInspect={setInspectId} refreshKey={refreshKey} />} />
        <Route path="repayments" element={<LenderRepaymentsView />} />
        <Route path="documents" element={<DocumentCenter role="lender" currentUserId={user.id} />} />
        <Route path="notifications" element={<NotificationsView onUnreadChange={setUnread} />} />
        <Route path="*" element={<Navigate to="/lender/dashboard" replace />} />
      </Routes>

      <ApplicationDetailModal
        applicationId={inspectId}
        role="lender"
        lenderApproved={approved}
        onClose={() => setInspectId(null)}
        onChanged={() => setRefreshKey((k) => k + 1)}
      />
    </DashboardLayout>
  );
}
