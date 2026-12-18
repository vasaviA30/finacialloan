import React, { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  BarChart3,
  Blocks,
  Building2,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileCheck2,
  FileText,
  Gavel,
  LayoutDashboard,
  ListChecks,
  Scale,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserPlus,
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
  Label,
  PageHeader,
  SegmentedTabs,
  Select,
  SkeletonRows,
  StatusText,
} from '../../components/ui/primitives';
import { DocumentCenter } from '../../components/shared/DocumentCenter';
import { BlockchainExplorer } from '../../components/shared/BlockchainExplorer';
import { ApplicationDetailModal } from '../../components/shared/ApplicationDetailModal';
import { useAuth } from '../../context/AuthContext';
import { apiFetch, triggerAuthenticatedDownload } from '../../lib/api';
import { formatDateTime, formatINR } from '../../lib/utils';
import type { AuthUser, LoanApplication } from '../../types/trustlend';

const SIDEBAR_GROUPS: SidebarGroup[] = [
  { heading: 'Overview', items: [{ to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard }] },
  {
    heading: 'Users & Verification',
    items: [
      { to: '/admin/borrowers', label: 'Borrowers', icon: Users },
      { to: '/admin/lenders', label: 'Lenders', icon: Building2 },
      { to: '/admin/lender-requests', label: 'Lender Requests', icon: UserCheck },
      { to: '/admin/verifications', label: 'Verifications', icon: ShieldCheck },
    ],
  },
  {
    heading: 'Lending & Risk',
    items: [
      { to: '/admin/applications', label: 'Applications', icon: ListChecks },
      { to: '/admin/duplicates', label: 'Duplicate Detection', icon: Copy },
      { to: '/admin/fraud-alerts', label: 'Fraud Alerts', icon: ShieldAlert },
      { to: '/admin/document-review', label: 'Document Review', icon: FileCheck2 },
      { to: '/admin/decisions', label: 'Loan Decisions', icon: Gavel },
      { to: '/admin/disputes', label: 'Disputes & Appeals', icon: Scale },
    ],
  },
  {
    heading: 'Governance & Files',
    items: [
      { to: '/admin/blockchain', label: 'Blockchain Explorer', icon: Blocks },
      { to: '/admin/reports', label: 'CSV Reports', icon: BarChart3 },
      { to: '/admin/audit-logs', label: 'Audit Logs', icon: ScrollText },
      { to: '/admin/documents', label: 'Document Center', icon: FileText },
      { to: '/admin/project-files', label: 'Project Files (ZIP)', icon: Archive },
      { to: '/admin/settings', label: 'Settings', icon: Settings },
    ],
  },
];

interface AdminOverviewData {
  stats: Record<string, number>;
  integrations: {
    blockchain: { mode: string; label: string };
    ipfs: { configured: boolean; label: string };
    smsConfigured: boolean;
    geminiConfigured: boolean;
    persistentEncryptionKey: boolean;
  };
}

function AdminOverview() {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<AdminOverviewData>('/api/admin/overview')
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) return <Card className="p-6"><SkeletonRows rows={6} /></Card>;
  const s = data.stats;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Administrator Governance Overview"
        description="Platform-wide user counts, lender approvals, risk queues, ledger status, and integration readiness."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetric label="Total Borrowers" value={s.totalBorrowers} />
        <KpiMetric label="Total Lenders" value={s.totalLenders} hint={`${s.individualLenders} P2P · ${s.institutionalLenders} Institutional`} />
        <KpiMetric label="Pending Lender Requests" value={s.pendingLenderRequests} tone={s.pendingLenderRequests > 0 ? 'amber' : 'emerald'} />
        <KpiMetric label="Approved / Rejected Lenders" value={`${s.approvedLenders} / ${s.rejectedLenders}`} tone="teal" />
        <KpiMetric label="Total Applications" value={s.totalApplications} hint={`${s.acceptedApplications} accepted · ${s.rejectedApplications} rejected`} />
        <KpiMetric label="Active Loans" value={s.activeLoans} tone="emerald" />
        <KpiMetric label="Missing Documents" value={s.missingDocuments} tone={s.missingDocuments > 0 ? 'amber' : 'teal'} />
        <KpiMetric label="Fraud / Duplicate Alerts" value={`${s.fraudAlerts} / ${s.duplicateAlerts}`} tone={s.fraudAlerts + s.duplicateAlerts > 0 ? 'rose' : 'emerald'} />
        <KpiMetric label="Open Disputes" value={s.openDisputes} />
        <KpiMetric label="Blockchain Blocks" value={s.blockchainBlocks} tone="teal" />
        <KpiMetric label="IPFS Pinned Files" value={s.ipfsPinnedCount} hint={`${s.ipfsAwaitingCount} awaiting config`} />
        <KpiMetric label="Encrypted Vault Files" value={s.ipfsPinnedCount + s.ipfsAwaitingCount} hint="AES-256-GCM indexed" tone="teal" />
      </div>

      <Card className="p-6">
        <h2 className="font-display text-lg font-bold text-[#0B1D39] mb-4">Integration Readiness Summary</h2>
        <p className="text-xs text-slate-500 mb-4">
          Credentials are managed strictly through server environment secrets — never stored in or entered through the browser UI.
        </p>
        <dl className="divide-y divide-slate-200 border-y border-slate-200 text-sm">
          <div className="flex flex-wrap justify-between gap-2 py-3">
            <dt className="font-medium text-slate-700">Blockchain Ledger</dt>
            <dd className="text-[#0B1D39] font-semibold">{data.integrations.blockchain.label}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2 py-3">
            <dt className="font-medium text-slate-700">IPFS Pinning</dt>
            <dd><StatusText status={data.integrations.ipfs.configured ? 'confirmed' : 'awaiting_ipfs_config'} /></dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2 py-3">
            <dt className="font-medium text-slate-700">Twilio SMS OTP</dt>
            <dd className="text-slate-700">{data.integrations.smsConfigured ? 'Configured (Live SMS)' : 'Development Mode (No real SMS sent)'}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2 py-3">
            <dt className="font-medium text-slate-700">AI Tutor Provider</dt>
            <dd className="text-slate-700">{data.integrations.geminiConfigured ? 'Configured (with KB fallback)' : 'Local Educational Knowledge Base'}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2 py-3">
            <dt className="font-medium text-slate-700">Vault Encryption Key</dt>
            <dd className="text-slate-700">{data.integrations.persistentEncryptionKey ? 'Persistent DOCUMENT_ENCRYPTION_KEY' : 'Ephemeral session key (set env var for persistence across restarts)'}</dd>
          </div>
        </dl>
      </Card>
    </div>
  );
}

function AdminUsersView({ roleFilter, pendingOnly = false }: { roleFilter: 'borrower' | 'lender'; pendingOnly?: boolean }) {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ users: AuthUser[] }>(`/api/admin/users?role=${roleFilter}`);
      setUsers(
        pendingOnly
          ? res.users.filter((u) => ['pending', 'info_requested'].includes(u.lenderProfile?.approvalStatus ?? ''))
          : res.users,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, [roleFilter, pendingOnly]);

  useEffect(() => {
    void load();
  }, [load]);

  const setLenderApproval = async (userId: string, approvalStatus: string, approvalNotes: string) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/lenders/${userId}/approval`, {
        method: 'PATCH',
        body: { approvalStatus, approvalNotes },
      });
      setNotice(`Lender status updated to ${approvalStatus}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const toggleSuspend = async (u: AuthUser) => {
    const next = u.accountStatus === 'suspended' ? 'active' : 'suspended';
    await apiFetch(`/api/admin/users/${u.id}/state`, { method: 'PATCH', body: { accountStatus: next } });
    setNotice(`${u.fullName} is now ${next}.`);
    await load();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={pendingOnly ? 'Pending Lender Approval Requests' : roleFilter === 'borrower' ? 'Borrower Management' : 'Lender Management'}
        description={pendingOnly ? 'Approve, reject, or request additional info before lenders can issue offers or accept loans.' : 'Review accounts, verification statuses, and suspend/reactivate access.'}
      />
      {error && <InlineAlert tone="error">{error}</InlineAlert>}
      {notice && <InlineAlert tone="success">{notice}</InlineAlert>}
      <Card className="overflow-hidden">
        {loading ? <div className="p-6"><SkeletonRows rows={4} /></div> : users.length === 0 ? (
          <EmptyState icon={Users} title="No accounts in this queue" description="All matching accounts have been processed." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-5 py-3.5">User / Organization</th>
                  <th className="px-4 py-3.5">Contact</th>
                  <th className="px-4 py-3.5">Verification</th>
                  <th className="px-4 py-3.5">{roleFilter === 'lender' ? 'Approval' : 'Account'}</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-5 py-4">
                      <p className="font-semibold text-[#0B1D39]">{u.fullName}</p>
                      <p className="text-xs text-slate-500">
                        @{u.username}
                        {u.organization ? ` · ${u.organization.name} (${u.organization.registrationNumber})` : ''}
                        {u.borrowerProfile ? ` · ${u.borrowerProfile.syntheticIdRef}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-4 text-xs text-slate-600">
                      <p>{u.email}</p>
                      <p>{u.phone || '—'}</p>
                    </td>
                    <td className="px-4 py-4">
                      <StatusText status={u.identityVerifiedStatus} className="text-xs" />
                    </td>
                    <td className="px-4 py-4">
                      <StatusText status={roleFilter === 'lender' ? (u.lenderProfile?.approvalStatus ?? 'pending') : u.accountStatus} />
                    </td>
                    <td className="px-4 py-4 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        {roleFilter === 'lender' && u.lenderProfile?.approvalStatus !== 'approved' && (
                          <>
                            <Button variant="teal" size="sm" onClick={() => void setLenderApproval(u.id, 'approved', 'Approved after governance review.')}>
                              Approve
                            </Button>
                            <Button variant="outline" size="sm" onClick={() => void setLenderApproval(u.id, 'info_requested', 'Please upload supporting institutional registration.')}>
                              Request Info
                            </Button>
                            <Button variant="danger" size="sm" onClick={() => void setLenderApproval(u.id, 'rejected', 'Registration did not meet onboarding requirements.')}>
                              Reject
                            </Button>
                          </>
                        )}
                        {!pendingOnly && (
                          <Button variant="outline" size="sm" onClick={() => void toggleSuspend(u)}>
                            {u.accountStatus === 'suspended' ? 'Reactivate' : 'Suspend'}
                          </Button>
                        )}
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

function AdminApplicationsView({ onInspect }: { onInspect: (id: string) => void }) {
  const [apps, setApps] = useState<LoanApplication[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    apiFetch<{ applications: LoanApplication[] }>('/api/applications').then((r) => setApps(r.applications)).finally(() => setLoading(false));
  }, []);
  return (
    <div className="space-y-6">
      <PageHeader title="All Loan Applications" description="Inspect every borrower submission across all 12 lifecycle states." />
      <Card className="overflow-hidden">
        {loading ? <div className="p-6"><SkeletonRows rows={5} /></div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-5 py-3">ID / Type</th>
                  <th className="px-4 py-3">Borrower</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {apps.map((a) => (
                  <tr key={a.id}>
                    <td className="px-5 py-3.5"><span className="font-mono text-xs font-bold text-[#0F766E]">{a.applicationCode}</span><p className="font-semibold">{a.loanType}</p></td>
                    <td className="px-4 py-3.5">{a.fullName}</td>
                    <td className="px-4 py-3.5 font-mono font-bold">{formatINR(a.requestedAmount)}</td>
                    <td className="px-4 py-3.5"><StatusText status={a.status} /></td>
                    <td className="px-4 py-3.5 text-right"><Button variant="outline" size="sm" onClick={() => onInspect(a.id)}><Eye className="h-4 w-4" /></Button></td>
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

function AdminQueuesView({ kind }: { kind: 'verifications' | 'duplicates' | 'fraud' | 'disputes' | 'decisions' }) {
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const endpoint = {
    verifications: '/api/admin/verifications',
    duplicates: '/api/admin/duplicates',
    fraud: '/api/admin/fraud-alerts',
    disputes: '/api/admin/disputes',
    decisions: '/api/admin/decisions',
  }[kind];

  const load = useCallback(async () => {
    const res = await apiFetch<Record<string, Array<Record<string, unknown>>>>(endpoint);
    const list = Object.values(res)[0] ?? [];
    setRows(list);
    setLoading(false);
  }, [endpoint]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const patch = async (url: string, body: Record<string, unknown>, msg: string) => {
    await apiFetch(url, { method: 'PATCH', body });
    setNotice(msg);
    await load();
  };

  const titles = {
    verifications: 'Dual-Sided Background Verifications',
    duplicates: 'Duplicate Detection Queue',
    fraud: 'Fraud & Anomaly Alerts',
    disputes: 'Disputes & Rejection Appeals',
    decisions: 'Lender Decisions Ledger',
  };

  return (
    <div className="space-y-6">
      <PageHeader title={titles[kind]} description="Human-in-the-loop governance and compliance review queue." />
      {kind === 'fraud' && (
        <InlineAlert tone="info" title="Shared IP / Device Safeguard">
          Credit risk scoring is strictly separate from fraud screening. Shared campus or household IP addresses and
          devices alone never auto-flag an applicant as fraudulent.
        </InlineAlert>
      )}
      {notice && <InlineAlert tone="success">{notice}</InlineAlert>}
      <Card className="divide-y divide-slate-200">
        {loading ? <div className="p-6"><SkeletonRows rows={4} /></div> : rows.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="Queue is empty" description="No records currently require attention." />
        ) : rows.map((row, idx) => {
          if (kind === 'verifications') {
            const v = row.verification as { id: number; subjectRole: string; overallStatus: string; emailCheck: string; phoneCheck: string };
            return (
              <div key={v.id} className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 text-sm">
                <div>
                  <p className="font-semibold text-[#0B1D39]">{String(row.fullName)} ({v.subjectRole})</p>
                  <p className="text-xs text-slate-500">{String(row.email)} · Email: {v.emailCheck} · Phone: {v.phoneCheck}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusText status={v.overallStatus} />
                  <Button variant="teal" size="sm" onClick={() => void patch(`/api/admin/verifications/${v.id}`, { overallStatus: 'cleared', reviewerNotes: 'Cleared by admin.' }, 'Verification cleared.')}>Clear</Button>
                  <Button variant="outline" size="sm" onClick={() => void patch(`/api/admin/verifications/${v.id}`, { overallStatus: 'manual_review', reviewerNotes: 'Escalated for manual review.' }, 'Marked for manual review.')}>Review</Button>
                </div>
              </div>
            );
          }
          if (kind === 'duplicates') {
            const d = row as { id: number; signalType: string; matchedValueMasked: string; status: string; confidence: string; primaryUser?: { fullName: string } | null };
            return (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 text-sm">
                <div>
                  <p className="font-semibold text-[#0B1D39]">{d.signalType.replace(/_/g, ' ')} · {d.matchedValueMasked}</p>
                  <p className="text-xs text-slate-500">Primary: {d.primaryUser?.fullName ?? '—'} · Confidence: {d.confidence}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusText status={d.status} />
                  <Button variant="outline" size="sm" onClick={() => void patch(`/api/admin/duplicates/${d.id}`, { status: 'dismissed', reviewerNotes: 'Dismissed after review.' }, 'Duplicate signal dismissed.')}>Dismiss</Button>
                  <Button variant="danger" size="sm" onClick={() => void patch(`/api/admin/duplicates/${d.id}`, { status: 'confirmed_duplicate', reviewerNotes: 'Confirmed duplicate.' }, 'Confirmed duplicate.')}>Confirm</Button>
                </div>
              </div>
            );
          }
          if (kind === 'fraud') {
            const f = row.fraud as { id: string; fraudRiskScore: number; fraudStatus: string; sharedDeviceNote: string };
            return (
              <div key={f.id} className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 text-sm">
                <div>
                  <p className="font-semibold text-[#0B1D39]">{String(row.applicationCode)} · {String(row.fullName)} (Score {f.fraudRiskScore})</p>
                  <p className="text-xs text-slate-500">{f.sharedDeviceNote}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusText status={f.fraudStatus} />
                  <Button variant="teal" size="sm" onClick={() => void patch(`/api/admin/fraud-alerts/${f.id}`, { fraudStatus: 'cleared_after_review', reviewerNotes: 'Cleared by compliance officer.' }, 'Alert cleared.')}>Clear</Button>
                  <Button variant="danger" size="sm" onClick={() => void patch(`/api/admin/fraud-alerts/${f.id}`, { fraudStatus: 'flagged', reviewerNotes: 'Flagged for further review.' }, 'Alert flagged.')}>Flag</Button>
                </div>
              </div>
            );
          }
          if (kind === 'disputes') {
            const d = row.dispute as { id: string; disputeCode: string; subject: string; description: string; status: string };
            return (
              <div key={d.id} className="flex flex-wrap items-start justify-between gap-4 px-6 py-4 text-sm">
                <div className="max-w-2xl">
                  <p className="font-mono text-xs font-bold text-[#0F766E]">{d.disputeCode} · {String(row.applicationCode)}</p>
                  <p className="font-semibold text-[#0B1D39]">{d.subject}</p>
                  <p className="mt-0.5 text-xs text-slate-600">{d.description}</p>
                  <p className="mt-1 text-xs text-slate-500">Raised by {String(row.raisedByName)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusText status={d.status} />
                  <Button variant="outline" size="sm" onClick={() => void patch(`/api/admin/disputes/${d.id}`, { status: 'resolved_upheld', adminResponse: 'Original decision upheld after review.' }, 'Appeal upheld.')}>Uphold</Button>
                  <Button variant="teal" size="sm" onClick={() => void patch(`/api/admin/disputes/${d.id}`, { status: 'resolved_overturned', adminResponse: 'Appeal upheld for applicant; returned for fresh consideration.' }, 'Appeal overturned.')}>Overturn</Button>
                </div>
              </div>
            );
          }
          const dec = row.decision as { id: string; decision: string; approvedAmount: string | null; interestRate: string | null; reason: string; createdAt: string };
          return (
            <div key={dec.id ?? idx} className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 text-sm">
              <div>
                <p className="font-semibold text-[#0B1D39]">{String(row.applicationCode)} · {String(row.loanType)} — {String(row.lenderName)}</p>
                <p className="text-xs text-slate-600">{dec.reason}</p>
                <p className="text-xs text-slate-400">{formatDateTime(dec.createdAt)}</p>
              </div>
              <div className="text-right">
                <StatusText status={dec.decision} />
                {dec.approvedAmount && <p className="font-mono text-xs mt-0.5">{formatINR(dec.approvedAmount)} @ {dec.interestRate}%</p>}
              </div>
            </div>
          );
        })}
      </Card>
    </div>
  );
}

export function CsvReportsView() {
  const [busy, setBusy] = useState<string | null>(null);
  const exports = [
    { id: 'applications', title: 'Loan Applications CSV', desc: 'All applications, requested/approved amounts, rates, and statuses.' },
    { id: 'blockchain', title: 'Blockchain Ledger CSV', desc: 'Every genesis-chained block, transaction hash, event type, and record hash.' },
    { id: 'audit', title: 'System Audit Logs CSV', desc: 'Recent 500 actor actions including all read-only auditor inspections.' },
    { id: 'repayments', title: 'Repayment Receipts CSV', desc: 'All simulated EMI receipts, payment methods, amounts, and hashes.' },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="CSV Compliance Reports" description="Export authenticated CSV datasets directly from PostgreSQL." />
      <div className="grid gap-4 md:grid-cols-2">
        {exports.map((ex) => (
          <Card key={ex.id} className="flex items-start justify-between gap-4 p-6">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0B1D39]">{ex.title}</h2>
              <p className="mt-1 text-sm text-slate-600">{ex.desc}</p>
            </div>
            <Button
              variant="teal"
              size="sm"
              disabled={busy !== null}
              onClick={async () => {
                setBusy(ex.id);
                try {
                  await triggerAuthenticatedDownload(`/api/admin/reports/${ex.id}`, `trustlend_${ex.id}.csv`);
                } finally {
                  setBusy(null);
                }
              }}
            >
              <Download className="h-4 w-4" />
              {busy === ex.id ? 'Exporting…' : 'CSV'}
            </Button>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function AuditLogsView() {
  const [tab, setTab] = useState<'system' | 'files'>('system');
  const [auditLogs, setAuditLogs] = useState<Array<{ id: number; actorEmail: string; actorRole: string; action: string; resourceType: string; resourceId: string; createdAt: string }>>([]);
  const [fileLogs, setFileLogs] = useState<Array<{ id: number; documentId: string; actorRole: string; action: string; status: string; createdAt: string }>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ auditLogs: typeof auditLogs; fileAccessLogs: typeof fileLogs }>('/api/admin/audit-logs')
      .then((r) => {
        setAuditLogs(r.auditLogs);
        setFileLogs(r.fileAccessLogs);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Trail & File Access Logs"
        description="Append-only accountability log of platform events, auditor reads, and document previews/downloads."
        actions={
          <SegmentedTabs
            value={tab}
            onChange={setTab}
            options={[
              { value: 'system', label: 'System Audit Logs', count: auditLogs.length },
              { value: 'files', label: 'File Access Logs', count: fileLogs.length },
            ]}
          />
        }
      />
      <Card className="overflow-hidden">
        {loading ? <div className="p-6"><SkeletonRows rows={6} /></div> : (
          <div className="overflow-x-auto max-h-[560px]">
            {tab === 'system' ? (
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 font-bold uppercase tracking-wider text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Actor / Role</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Resource</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {auditLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2.5 whitespace-nowrap text-slate-500">{formatDateTime(l.createdAt)}</td>
                      <td className="px-4 py-2.5">{l.actorEmail} <span className="font-mono text-[#0F766E]">({l.actorRole})</span></td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-[#0B1D39]">{l.action}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-600">{l.resourceType}:{l.resourceId}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 font-bold uppercase tracking-wider text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Document ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {fileLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2.5 whitespace-nowrap text-slate-500">{formatDateTime(l.createdAt)}</td>
                      <td className="px-4 py-2.5 font-mono">{l.actorRole}</td>
                      <td className="px-4 py-2.5 font-semibold">{l.action}</td>
                      <td className="px-4 py-2.5"><StatusText status={l.status} className="text-xs" /></td>
                      <td className="px-4 py-2.5 font-mono text-slate-600">{l.documentId}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}

function ProjectFilesView() {
  const [bundles, setBundles] = useState<Array<{ id: string; title: string; description: string; filename: string; downloadUrl: string }>>([]);
  const [excludedNote, setExcludedNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ bundles: typeof bundles; excludedNote: string }>('/api/admin/project-files')
      .then((r) => {
        setBundles(r.bundles);
        setExcludedNote(r.excludedNote);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load project bundles.'));
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Downloadable Project Source Archives"
        description="Real streaming ZIP bundles built on demand from the repository (frontend, Express + FastAPI backends, trained AI engine, Solidity/Hardhat, Supabase SQL, and docs)."
      />
      {excludedNote && (
        <InlineAlert tone="info" title="Automatic Secrets Exclusion">
          {excludedNote}
        </InlineAlert>
      )}
      {error && <InlineAlert tone="error">{error}</InlineAlert>}
      <div className="grid gap-4 md:grid-cols-2">
        {bundles.map((b) => (
          <Card key={b.id} className="flex flex-col justify-between gap-4 p-6">
            <div>
              <p className="font-mono text-xs font-bold text-[#0F766E]">{b.filename}</p>
              <h2 className="mt-1 font-display text-lg font-bold text-[#0B1D39]">{b.title}</h2>
              <p className="mt-1.5 text-sm text-slate-600">{b.description}</p>
            </div>
            <div>
              <Button
                variant={b.id === 'complete' ? 'teal' : 'outline'}
                size="sm"
                disabled={busyId !== null}
                onClick={async () => {
                  setBusyId(b.id);
                  setError(null);
                  try {
                    await triggerAuthenticatedDownload(b.downloadUrl, b.filename);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Download failed.');
                  } finally {
                    setBusyId(null);
                  }
                }}
              >
                <Download className="h-4 w-4" />
                {busyId === b.id ? 'Generating ZIP…' : 'Download ZIP'}
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

function AdminSettingsView() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleCreateAuditor = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ auditor: { email: string } }>('/api/admin/auditors', {
        method: 'POST',
        body: { fullName, email, password },
      });
      setNotice(`Read-only Auditor account provisioned for ${res.auditor.email}.`);
      setFullName('');
      setEmail('');
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create auditor.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Governance Settings"
        description="Provision authorized read-only Auditor accounts. API keys and secrets are configured exclusively via server environment variables."
      />
      {error && <InlineAlert tone="error">{error}</InlineAlert>}
      {notice && <InlineAlert tone="success">{notice}</InlineAlert>}
      <Card className="p-6 max-w-xl">
        <h2 className="font-display text-xl font-bold text-[#0B1D39]">Provision New Read-Only Auditor</h2>
        <p className="mt-1 text-sm text-slate-600">
          Public registration for Auditors is disabled. Create authorized compliance reviewer accounts below.
        </p>
        <form onSubmit={handleCreateAuditor} className="mt-5 space-y-4">
          <div>
            <Label htmlFor="aud-name">Full Name</Label>
            <Input id="aud-name" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          </div>
          <div>
            <Label htmlFor="aud-email">Official Email</Label>
            <Input id="aud-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div>
            <Label htmlFor="aud-pass">Initial Strong Password (min 10 chars)</Label>
            <Input id="aud-pass" type="password" minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          <Button type="submit" variant="primary" disabled={busy}>
            <UserPlus className="h-4 w-4" />
            {busy ? 'Provisioning…' : 'Create Auditor Account'}
          </Button>
        </form>
      </Card>
    </div>
  );
}

export function AdminDashboard() {
  const { user } = useAuth();
  const [inspectId, setInspectId] = useState<string | null>(null);

  if (!user) return null;

  return (
    <DashboardLayout groups={SIDEBAR_GROUPS} roleLabel="Administrator Portal">
      <Routes>
        <Route path="dashboard" element={<AdminOverview />} />
        <Route path="borrowers" element={<AdminUsersView roleFilter="borrower" />} />
        <Route path="lenders" element={<AdminUsersView roleFilter="lender" />} />
        <Route path="lender-requests" element={<AdminUsersView roleFilter="lender" pendingOnly />} />
        <Route path="verifications" element={<AdminQueuesView kind="verifications" />} />
        <Route path="applications" element={<AdminApplicationsView onInspect={setInspectId} />} />
        <Route path="duplicates" element={<AdminQueuesView kind="duplicates" />} />
        <Route path="fraud-alerts" element={<AdminQueuesView kind="fraud" />} />
        <Route
          path="document-review"
          element={
            <DocumentCenter
              role="admin"
              currentUserId={user.id}
              defaultFilterMode="pending_review"
              title="Document Review Queue"
              description="Verify, reject, or request re-uploads on submitted borrower and lender files."
            />
          }
        />
        <Route path="decisions" element={<AdminQueuesView kind="decisions" />} />
        <Route path="disputes" element={<AdminQueuesView kind="disputes" />} />
        <Route path="blockchain" element={<BlockchainExplorer initialTab="explorer" canVerify />} />
        <Route path="reports" element={<CsvReportsView />} />
        <Route path="audit-logs" element={<AuditLogsView />} />
        <Route path="documents" element={<DocumentCenter role="admin" currentUserId={user.id} />} />
        <Route path="project-files" element={<ProjectFilesView />} />
        <Route path="settings" element={<AdminSettingsView />} />
        <Route path="*" element={<Navigate to="/admin/dashboard" replace />} />
      </Routes>

      <ApplicationDetailModal applicationId={inspectId} role="admin" onClose={() => setInspectId(null)} />
    </DashboardLayout>
  );
}
