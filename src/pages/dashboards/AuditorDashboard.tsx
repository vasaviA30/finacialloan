import { useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import {
  BarChart3,
  Blocks,
  Brain,
  Building2,
  CreditCard,
  Download,
  Eye,
  FileText,
  HardDrive,
  History,
  LayoutDashboard,
  ListChecks,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { DashboardLayout, type SidebarGroup } from '../../layouts/DashboardLayout';
import {
  Button,
  Card,
  EmptyState,
  KpiMetric,
  PageHeader,
  SkeletonRows,
  StatusText,
} from '../../components/ui/primitives';
import { DocumentCenter } from '../../components/shared/DocumentCenter';
import { BlockchainExplorer } from '../../components/shared/BlockchainExplorer';
import { ApplicationDetailModal } from '../../components/shared/ApplicationDetailModal';
import { AuditLogsView, CsvReportsView } from './AdminDashboard';
import { useAuth } from '../../context/AuthContext';
import { apiFetch, triggerAuthenticatedDownload } from '../../lib/api';
import { formatDate, formatDateTime, formatINR, shortHash } from '../../lib/utils';
import type { AuthUser, CreditAssessment, LoanApplication, LoanDocumentItem, RepaymentRecord } from '../../types/trustlend';

const SIDEBAR_GROUPS: SidebarGroup[] = [
  { heading: 'Overview', items: [{ to: '/auditor/dashboard', label: 'Dashboard', icon: LayoutDashboard }] },
  {
    heading: 'Records (Read-Only)',
    items: [
      { to: '/auditor/applications', label: 'All Applications', icon: ListChecks },
      { to: '/auditor/borrowers', label: 'Borrower Records', icon: Users },
      { to: '/auditor/lenders', label: 'Lender Records', icon: Building2 },
      { to: '/auditor/history', label: 'Application History', icon: History },
    ],
  },
  {
    heading: 'Assessments',
    items: [
      { to: '/auditor/ai-assessments', label: 'AI Assessment Records', icon: Brain },
      { to: '/auditor/verifications', label: 'Verification History', icon: ShieldCheck },
      { to: '/auditor/repayments', label: 'Repayment History', icon: CreditCard },
    ],
  },
  {
    heading: 'Integrity & Audit',
    items: [
      { to: '/auditor/blockchain', label: 'Blockchain Explorer', icon: Blocks },
      { to: '/auditor/ipfs', label: 'IPFS References', icon: HardDrive },
      { to: '/auditor/tamper-detection', label: 'Tamper Detection', icon: ShieldAlert },
      { to: '/auditor/audit-timeline', label: 'Audit Timeline', icon: ScrollText },
      { to: '/auditor/documents', label: 'Document Center', icon: FileText },
      { to: '/auditor/reports', label: 'CSV Reports', icon: BarChart3 },
    ],
  },
];

function AuditorOverview() {
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    apiFetch<{ stats: Record<string, number> }>('/api/admin/overview').then((r) => setStats(r.stats));
  }, []);
  if (!stats) return <Card className="p-6"><SkeletonRows rows={4} /></Card>;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Compliance Auditor Overview"
        description="Strictly read-only inspection portal. Every view and export is logged to the immutable audit trail."
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetric label="Total Applications" value={stats.totalApplications} />
        <KpiMetric label="Borrowers / Lenders" value={`${stats.totalBorrowers} / ${stats.totalLenders}`} />
        <KpiMetric label="Blockchain Blocks" value={stats.blockchainBlocks} tone="teal" />
        <KpiMetric label="IPFS Pinned / Awaiting" value={`${stats.ipfsPinnedCount} / ${stats.ipfsAwaitingCount}`} />
        <KpiMetric label="Active Loans" value={stats.activeLoans} tone="emerald" />
        <KpiMetric label="Fraud Alerts" value={stats.fraudAlerts} tone={stats.fraudAlerts > 0 ? 'amber' : 'emerald'} />
        <KpiMetric label="Duplicate Alerts" value={stats.duplicateAlerts} />
        <KpiMetric label="Open Disputes" value={stats.openDisputes} />
      </div>
    </div>
  );
}

function AuditorAppsTable({ onInspect, historyMode = false }: { onInspect: (id: string) => void; historyMode?: boolean }) {
  const [apps, setApps] = useState<LoanApplication[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    apiFetch<{ applications: LoanApplication[] }>('/api/applications').then((r) => setApps(r.applications)).finally(() => setLoading(false));
  }, []);
  return (
    <div className="space-y-6">
      <PageHeader title={historyMode ? 'Application Lifecycle History' : 'All Applications (Read-Only)'} />
      <Card className="overflow-hidden">
        {loading ? <div className="p-6"><SkeletonRows rows={5} /></div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-5 py-3">Application</th>
                  <th className="px-4 py-3">Borrower</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Canonical Hash</th>
                  <th className="px-4 py-3 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {apps.map((a) => (
                  <tr key={a.id}>
                    <td className="px-5 py-3.5"><p className="font-mono text-xs font-bold text-[#0F766E]">{a.applicationCode}</p><p className="font-semibold">{a.loanType}</p></td>
                    <td className="px-4 py-3.5">{a.fullName}</td>
                    <td className="px-4 py-3.5 font-mono">{formatINR(a.requestedAmount)}</td>
                    <td className="px-4 py-3.5"><StatusText status={a.status} /></td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-500">{shortHash(a.canonicalPayloadHash, 8, 6)}</td>
                    <td className="px-4 py-3.5 text-right"><Button variant="ghost" size="sm" onClick={() => onInspect(a.id)}><Eye className="h-4 w-4" /> View</Button></td>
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

function AuditorUsersTable({ roleFilter }: { roleFilter: 'borrower' | 'lender' }) {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    apiFetch<{ users: AuthUser[] }>(`/api/admin/users?role=${roleFilter}`).then((r) => setUsers(r.users)).finally(() => setLoading(false));
  }, [roleFilter]);
  return (
    <div className="space-y-6">
      <PageHeader title={roleFilter === 'borrower' ? 'Borrower Records (Read-Only)' : 'Lender Records (Read-Only)'} />
      <Card className="overflow-hidden">
        {loading ? <div className="p-6"><SkeletonRows rows={4} /></div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-5 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Email / Phone Status</th>
                  <th className="px-4 py-3">Identity / Approval</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-5 py-3.5 font-semibold">{u.fullName}{u.organization ? ` (${u.organization.name})` : ''}</td>
                    <td className="px-4 py-3.5 text-slate-600">{u.email}</td>
                    <td className="px-4 py-3.5 text-xs"><StatusText status={u.emailVerifiedStatus} className="mr-3" /><StatusText status={u.phoneVerifiedStatus} /></td>
                    <td className="px-4 py-3.5"><StatusText status={roleFilter === 'lender' ? (u.lenderProfile?.approvalStatus ?? 'pending') : u.identityVerifiedStatus} /></td>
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

function AuditorAssessmentsTable() {
  const [rows, setRows] = useState<Array<{ assessment: CreditAssessment; applicationCode: string; loanType: string }>>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    apiFetch<{ assessments: typeof rows }>('/api/admin/assessments').then((r) => setRows(r.assessments)).finally(() => setLoading(false));
  }, []);
  return (
    <div className="space-y-6">
      <PageHeader title="AI Assessment Records (Read-Only)" description="Historical trained ML model outputs and cryptographic commitment hashes." />
      <Card className="overflow-hidden">
        {loading ? <div className="p-6"><SkeletonRows rows={4} /></div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-5 py-3">Application</th>
                  <th className="px-4 py-3">Model</th>
                  <th className="px-4 py-3">Score / Prob</th>
                  <th className="px-4 py-3">Risk Tier</th>
                  <th className="px-4 py-3">Record Hash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((r, i) => (
                  <tr key={r.assessment.id ?? i}>
                    <td className="px-5 py-3 font-mono text-xs font-bold text-[#0F766E]">{r.applicationCode} · <span className="font-sans text-[#0B1D39]">{r.loanType}</span></td>
                    <td className="px-4 py-3 text-xs">{r.assessment.modelName} v{r.assessment.modelVersion}</td>
                    <td className="px-4 py-3 font-mono font-bold">{r.assessment.creditScore}/900 ({(Number(r.assessment.defaultProbability) * 100).toFixed(1)}%)</td>
                    <td className="px-4 py-3"><StatusText status={r.assessment.riskCategory} /></td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{shortHash(r.assessment.recordHash, 8, 6)}</td>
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

function AuditorVerificationsTable() {
  const [rows, setRows] = useState<Array<{ verification: { id: number; subjectRole: string; emailCheck: string; phoneCheck: string; overallStatus: string; updatedAt: string }; fullName: string; email: string }>>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    apiFetch<{ verifications: typeof rows }>('/api/admin/verifications').then((r) => setRows(r.verifications)).finally(() => setLoading(false));
  }, []);
  return (
    <div className="space-y-6">
      <PageHeader title="Verification History (Read-Only)" />
      <Card className="overflow-hidden">
        {loading ? <div className="p-6"><SkeletonRows rows={4} /></div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-5 py-3">Subject</th>
                  <th className="px-4 py-3">Email / Phone</th>
                  <th className="px-4 py-3">Overall Status</th>
                  <th className="px-4 py-3">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((r) => (
                  <tr key={r.verification.id}>
                    <td className="px-5 py-3 font-semibold">{r.fullName} <span className="text-xs font-normal text-slate-500">({r.verification.subjectRole})</span></td>
                    <td className="px-4 py-3 text-xs">{r.verification.emailCheck} / {r.verification.phoneCheck}</td>
                    <td className="px-4 py-3"><StatusText status={r.verification.overallStatus} /></td>
                    <td className="px-4 py-3 text-xs text-slate-500">{formatDateTime(r.verification.updatedAt)}</td>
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

function AuditorRepaymentsTable() {
  const [rows, setRows] = useState<Array<{ repayment: RepaymentRecord; applicationCode: string; loanType: string; borrowerName: string }>>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    apiFetch<{ repayments: typeof rows }>('/api/admin/repayments').then((r) => setRows(r.repayments)).finally(() => setLoading(false));
  }, []);
  return (
    <div className="space-y-6">
      <PageHeader title="Repayment History (Read-Only)" />
      <Card className="overflow-hidden">
        {loading ? <div className="p-6"><SkeletonRows rows={4} /></div> : rows.length === 0 ? (
          <EmptyState icon={CreditCard} title="No repayments recorded" description="Simulated EMI receipts appear here once paid." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-5 py-3">Receipt #</th>
                  <th className="px-4 py-3">Application / Borrower</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Paid</th>
                  <th className="px-4 py-3 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((r) => (
                  <tr key={r.repayment.id}>
                    <td className="px-5 py-3 font-mono text-xs font-bold text-[#0F766E]">{r.repayment.receiptNumber}</td>
                    <td className="px-4 py-3">{r.applicationCode} · {r.borrowerName}</td>
                    <td className="px-4 py-3 font-mono font-bold">{formatINR(r.repayment.amount)}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{formatDate(r.repayment.paidAt)}</td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="ghost" size="sm" onClick={() => void triggerAuthenticatedDownload(`/api/repayments/${r.repayment.id}/receipt.pdf`, `${r.repayment.receiptNumber}.pdf`)}>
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

function AuditorIpfsTable() {
  const [docs, setDocs] = useState<LoanDocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    apiFetch<{ documents: LoanDocumentItem[] }>('/api/documents').then((r) => setDocs(r.documents)).finally(() => setLoading(false));
  }, []);
  return (
    <div className="space-y-6">
      <PageHeader title="IPFS Document References (Read-Only)" description="Honest IPFS CID status and SHA-256 digests for all stored encrypted documents." />
      <Card className="overflow-hidden">
        {loading ? <div className="p-6"><SkeletonRows rows={4} /></div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-4 py-3">Document</th>
                  <th className="px-4 py-3">SHA-256</th>
                  <th className="px-4 py-3">IPFS Status</th>
                  <th className="px-4 py-3">CID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {docs.map((d) => (
                  <tr key={d.id}>
                    <td className="px-4 py-3 font-semibold text-sm text-[#0B1D39]">{d.documentLabel}</td>
                    <td className="px-4 py-3 font-mono text-slate-600">{shortHash(d.sha256Hash, 10, 6)}</td>
                    <td className="px-4 py-3"><StatusText status={d.ipfsStatus} className="text-xs" /></td>
                    <td className="px-4 py-3 font-mono text-slate-600">{d.ipfsCid ?? 'Not pinned (no fabricated CID)'}</td>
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

export function AuditorDashboard() {
  const { user } = useAuth();
  const [inspectId, setInspectId] = useState<string | null>(null);

  if (!user) return null;

  return (
    <DashboardLayout groups={SIDEBAR_GROUPS} roleLabel="Auditor Portal (Read-Only)">
      <Routes>
        <Route path="dashboard" element={<AuditorOverview />} />
        <Route path="applications" element={<AuditorAppsTable onInspect={setInspectId} />} />
        <Route path="borrowers" element={<AuditorUsersTable roleFilter="borrower" />} />
        <Route path="lenders" element={<AuditorUsersTable roleFilter="lender" />} />
        <Route path="history" element={<AuditorAppsTable onInspect={setInspectId} historyMode />} />
        <Route path="ai-assessments" element={<AuditorAssessmentsTable />} />
        <Route path="verifications" element={<AuditorVerificationsTable />} />
        <Route path="repayments" element={<AuditorRepaymentsTable />} />
        <Route path="blockchain" element={<BlockchainExplorer initialTab="explorer" canVerify />} />
        <Route path="ipfs" element={<AuditorIpfsTable />} />
        <Route path="tamper-detection" element={<BlockchainExplorer initialTab="tamper" canVerify />} />
        <Route path="audit-timeline" element={<AuditLogsView />} />
        <Route
          path="documents"
          element={
            <DocumentCenter
              role="auditor"
              currentUserId={user.id}
              title="Document Center (Read-Only)"
              description="Preview and download authorized files. Upload, replace, and delete actions are permanently disabled for Auditors."
            />
          }
        />
        <Route path="reports" element={<CsvReportsView />} />
        <Route path="*" element={<Navigate to="/auditor/dashboard" replace />} />
      </Routes>

      <ApplicationDetailModal applicationId={inspectId} role="auditor" onClose={() => setInspectId(null)} />
    </DashboardLayout>
  );
}
