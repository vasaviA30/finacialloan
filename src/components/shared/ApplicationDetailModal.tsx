import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Download, FileWarning, Send, ShieldCheck, XCircle } from 'lucide-react';
import {
  Button,
  InlineAlert,
  Input,
  Label,
  Modal,
  Select,
  SkeletonRows,
  StatusText,
  Textarea,
} from '../ui/primitives';
import { apiFetch, triggerAuthenticatedDownload } from '../../lib/api';
import { formatDate, formatDateTime, formatINR } from '../../lib/utils';
import type {
  CreditAssessment,
  DisputeRecord,
  FraudAssessment,
  LoanApplication,
  LoanDecision,
  LoanDocumentItem,
  LoanOffer,
  MissingDocument,
  RepaymentScheduleRow,
  UserRole,
} from '../../types/trustlend';

interface AppDetailPayload {
  application: LoanApplication;
  creditAssessments: CreditAssessment[];
  fraudAssessments: FraudAssessment[];
  missingDocuments: MissingDocument[];
  offers: LoanOffer[];
  decisions: LoanDecision[];
  schedules: RepaymentScheduleRow[];
  disputes: DisputeRecord[];
  documents: LoanDocumentItem[];
}

export function ApplicationDetailModal({
  applicationId,
  role,
  lenderApproved = false,
  onClose,
  onChanged,
  onUploadMissing,
}: {
  applicationId: string | null;
  role: UserRole;
  lenderApproved?: boolean;
  onClose: () => void;
  onChanged?: () => void;
  onUploadMissing?: (appId: string, category: string) => void;
}) {
  const [data, setData] = useState<AppDetailPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Lender action tab
  const [lenderAction, setLenderAction] = useState<'none' | 'accept' | 'reject' | 'offer' | 'docs'>('none');
  const [approvedAmount, setApprovedAmount] = useState('');
  const [interestRate, setInterestRate] = useState('10.25');
  const [tenureMonths, setTenureMonths] = useState('36');
  const [reason, setReason] = useState('');
  const [reqDocCat, setReqDocCat] = useState('Supporting Documents');
  const [reqDocLabel, setReqDocLabel] = useState('');

  // Borrower appeal
  const [appealOpen, setAppealOpen] = useState(false);
  const [appealSubject, setAppealSubject] = useState('');
  const [appealDesc, setAppealDesc] = useState('');

  const load = useCallback(async () => {
    if (!applicationId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AppDetailPayload>(`/api/applications/${applicationId}`);
      setData(res);
      setApprovedAmount(String(Number(res.application.requestedAmount)));
      setTenureMonths(String(res.application.requestedTenureMonths));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load application details.');
    } finally {
      setLoading(false);
    }
  }, [applicationId]);

  useEffect(() => {
    setLenderAction('none');
    setNotice(null);
    setError(null);
    setAppealOpen(false);
    if (applicationId) void load();
    else setData(null);
  }, [applicationId, load]);

  const submitLenderDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applicationId || lenderAction === 'none') return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (lenderAction === 'offer') {
        await apiFetch(`/api/applications/${applicationId}/offers`, {
          method: 'POST',
          body: {
            offeredAmount: Number(approvedAmount),
            interestRate: Number(interestRate),
            tenureMonths: Number(tenureMonths),
            termsSummary: reason,
          },
        });
        setNotice('Structured loan offer sent to borrower.');
      } else {
        await apiFetch(`/api/applications/${applicationId}/decision`, {
          method: 'POST',
          body: {
            decision:
              lenderAction === 'accept'
                ? 'accepted'
                : lenderAction === 'reject'
                  ? 'rejected'
                  : 'more_docs_requested',
            approvedAmount: lenderAction === 'accept' ? Number(approvedAmount) : undefined,
            interestRate: lenderAction === 'accept' ? Number(interestRate) : undefined,
            tenureMonths: lenderAction === 'accept' ? Number(tenureMonths) : undefined,
            reason,
            requestedDocumentCategory: lenderAction === 'docs' ? reqDocCat : undefined,
            requestedDocumentLabel: lenderAction === 'docs' ? reqDocLabel : undefined,
          },
        });
        setNotice('Decision recorded and anchored to the ledger.');
      }
      setLenderAction('none');
      setReason('');
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisburse = async () => {
    if (!applicationId) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/applications/${applicationId}/disburse`, { method: 'POST' });
      setNotice('Simulated disbursement completed (no real money moved). EMI schedule & PDF agreement created.');
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Disbursement failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptOffer = async (offerId: string) => {
    if (!applicationId) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/applications/${applicationId}/offers/${offerId}/accept`, { method: 'POST' });
      setNotice('Offer accepted! Application is now awaiting simulated disbursement by the lender.');
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to accept offer.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitAppeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applicationId) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/disputes', {
        method: 'POST',
        body: {
          applicationId,
          category: 'Rejection Appeal',
          subject: appealSubject,
          description: appealDesc,
        },
      });
      setNotice('Appeal submitted for Administrator review.');
      setAppealOpen(false);
      setAppealSubject('');
      setAppealDesc('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit appeal.');
    } finally {
      setBusy(false);
    }
  };

  const app = data?.application;
  const latestAi = data?.creditAssessments[0] ?? null;
  const latestFraud = data?.fraudAssessments[0] ?? null;
  const canLenderDecide =
    role === 'lender' &&
    lenderApproved &&
    app &&
    !['Accepted', 'Disbursement Pending', 'Active', 'Completed', 'Draft'].includes(app.status);
  const canDisburse =
    role === 'lender' &&
    lenderApproved &&
    app &&
    (app.status === 'Accepted' || app.status === 'Disbursement Pending');

  return (
    <Modal
      open={Boolean(applicationId)}
      onClose={onClose}
      title={app ? `${app.applicationCode} — ${app.loanType}` : 'Application Details'}
      subtitle={
        app
          ? `${role === 'lender' ? app.borrowerReference : app.fullName} · Requested ${formatINR(app.requestedAmount)} for ${app.requestedTenureMonths} months`
          : undefined
      }
      maxWidth="max-w-4xl"
    >
      {loading && <SkeletonRows rows={6} />}
      {error && <InlineAlert tone="error" className="mb-4">{error}</InlineAlert>}
      {notice && <InlineAlert tone="success" className="mb-4">{notice}</InlineAlert>}

      {app && data && (
        <div className="space-y-6 text-sm">
          {/* Summary Grid */}
          <div className="grid gap-4 border-b border-slate-200 pb-5 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Current Status</p>
              <div className="mt-1"><StatusText status={app.status} /></div>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Requested / Approved</p>
              <p className="mt-1 font-mono font-bold text-[#0B1D39] tabular-nums">
                {formatINR(app.requestedAmount)}
                {app.approvedAmount ? ` / ${formatINR(app.approvedAmount)}` : ''}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Monthly Income / Exp</p>
              <p className="mt-1 font-mono text-[#0B1D39] tabular-nums">
                {formatINR(app.monthlyIncome)} / {formatINR(app.monthlyExpenses)}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Interest / Tenure</p>
              <p className="mt-1 font-mono text-[#0B1D39] tabular-nums">
                {app.interestRate ? `${app.interestRate}% p.a.` : 'Pending'} · {app.requestedTenureMonths} mo
              </p>
            </div>
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Loan Purpose &amp; Profile</p>
            <p className="mt-1 text-slate-700">{app.loanPurpose}</p>
            <p className="mt-1 text-xs text-slate-500">
              {app.employmentType} · {app.occupation} · {app.employmentDurationMonths} months tenure · Existing debt{' '}
              {formatINR(app.existingLoans)}
            </p>
          </div>

          {/* Rejection reason + Borrower appeal */}
          {app.rejectionReason && (
            <InlineAlert tone="error" title="Lender Rejection Reason">
              <p>{app.rejectionReason}</p>
              {role === 'borrower' && !appealOpen && (
                <Button variant="outline" size="sm" className="mt-2.5" onClick={() => setAppealOpen(true)}>
                  Submit Clarification / Appeal
                </Button>
              )}
            </InlineAlert>
          )}

          {appealOpen && role === 'borrower' && (
            <form onSubmit={handleSubmitAppeal} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="font-semibold text-[#0B1D39]">Submit Rejection Appeal</p>
              <div>
                <Label htmlFor="ap-subj">Subject</Label>
                <Input id="ap-subj" value={appealSubject} onChange={(e) => setAppealSubject(e.target.value)} required />
              </div>
              <div>
                <Label htmlFor="ap-desc">Explanation / Additional Context</Label>
                <Textarea id="ap-desc" rows={3} value={appealDesc} onChange={(e) => setAppealDesc(e.target.value)} required />
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" onClick={() => setAppealOpen(false)}>Cancel</Button>
                <Button type="submit" variant="teal" size="sm" disabled={busy}>Submit Appeal</Button>
              </div>
            </form>
          )}

          {/* Missing documents */}
          {data.missingDocuments.filter((m) => m.status === 'missing').length > 0 && (
            <InlineAlert tone="warning" title="Missing Required Documents">
              <ul className="mt-1 space-y-2">
                {data.missingDocuments
                  .filter((m) => m.status === 'missing')
                  .map((m) => (
                    <li key={m.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        <strong>{m.documentLabel}</strong> ({m.documentCategory}) — {m.reason}
                      </span>
                      {role === 'borrower' && onUploadMissing && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            onClose();
                            onUploadMissing(app.id, m.documentCategory);
                          }}
                        >
                          Upload Now
                        </Button>
                      )}
                    </li>
                  ))}
              </ul>
            </InlineAlert>
          )}

          {/* Separated AI Credit Risk vs Fraud Review */}
          <div className="grid gap-4 border-y border-slate-200 py-4 md:grid-cols-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#0F766E]">
                AI Credit Risk (Advisory Only)
              </p>
              {latestAi ? (
                <div className="mt-1.5 space-y-1">
                  <p className="font-semibold text-[#0B1D39]">
                    Score: <span className="font-mono">{latestAi.creditScore}/900</span> ·{' '}
                    <StatusText status={latestAi.riskCategory} />
                  </p>
                  <p className="text-xs text-slate-600">
                    Default probability {(Number(latestAi.defaultProbability) * 100).toFixed(1)}% · Est. EMI{' '}
                    {formatINR(latestAi.estimatedEmi)} (Safe EMI {formatINR(latestAi.maxSafeEmi)})
                  </p>
                </div>
              ) : (
                <p className="mt-1 text-slate-500">Not assessed yet.</p>
              )}
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#B4831D]">
                Fraud &amp; Duplicate Screening (Separate)
              </p>
              {latestFraud ? (
                <div className="mt-1.5 space-y-1">
                  <p className="font-semibold text-[#0B1D39]">
                    Signal Score: <span className="font-mono">{latestFraud.fraudRiskScore}</span> ·{' '}
                    <StatusText status={latestFraud.fraudStatus} />
                  </p>
                  <p className="text-xs text-slate-600">{latestFraud.sharedDeviceNote}</p>
                </div>
              ) : (
                <p className="mt-1 text-slate-500">No screening alerts recorded.</p>
              )}
            </div>
          </div>

          {/* Lender Decision Actions */}
          {role === 'lender' && !lenderApproved && (
            <InlineAlert tone="warning">
              Lending actions are locked until an Administrator approves your lender account.
            </InlineAlert>
          )}

          {(canLenderDecide || canDisburse) && (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap gap-2">
                {canLenderDecide && (
                  <>
                    <Button variant={lenderAction === 'accept' ? 'teal' : 'outline'} size="sm" onClick={() => setLenderAction('accept')}>
                      <CheckCircle2 className="h-4 w-4" /> Accept Loan
                    </Button>
                    <Button variant={lenderAction === 'offer' ? 'teal' : 'outline'} size="sm" onClick={() => setLenderAction('offer')}>
                      <Send className="h-4 w-4" /> Send Offer
                    </Button>
                    <Button variant={lenderAction === 'docs' ? 'teal' : 'outline'} size="sm" onClick={() => setLenderAction('docs')}>
                      <FileWarning className="h-4 w-4" /> Request More Docs
                    </Button>
                    <Button variant={lenderAction === 'reject' ? 'danger' : 'outline'} size="sm" onClick={() => setLenderAction('reject')}>
                      <XCircle className="h-4 w-4" /> Reject
                    </Button>
                  </>
                )}
                {canDisburse && (
                  <Button variant="teal" size="sm" disabled={busy} onClick={() => void handleDisburse()}>
                    <ShieldCheck className="h-4 w-4" /> Simulate Disbursement (No Real Money)
                  </Button>
                )}
              </div>

              {lenderAction !== 'none' && (
                <form onSubmit={submitLenderDecision} className="space-y-3 border-t border-slate-200 pt-3">
                  {(lenderAction === 'accept' || lenderAction === 'offer') && (
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <Label htmlFor="ld-amt">Amount (₹)</Label>
                        <Input id="ld-amt" type="number" min={1000} value={approvedAmount} onChange={(e) => setApprovedAmount(e.target.value)} required />
                      </div>
                      <div>
                        <Label htmlFor="ld-rate">Interest Rate (% p.a.)</Label>
                        <Input id="ld-rate" type="number" step="0.05" min={2} max={36} value={interestRate} onChange={(e) => setInterestRate(e.target.value)} required />
                      </div>
                      <div>
                        <Label htmlFor="ld-ten">Tenure (Months)</Label>
                        <Input id="ld-ten" type="number" min={3} max={360} value={tenureMonths} onChange={(e) => setTenureMonths(e.target.value)} required />
                      </div>
                    </div>
                  )}
                  {lenderAction === 'docs' && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <Label htmlFor="ld-dcat">Document Category</Label>
                        <Select id="ld-dcat" value={reqDocCat} onChange={(e) => setReqDocCat(e.target.value)}>
                          <option>Income Documents</option>
                          <option>Employment Documents</option>
                          <option>Supporting Documents</option>
                          <option>Consent Letters</option>
                        </Select>
                      </div>
                      <div>
                        <Label htmlFor="ld-dlab">Document Label</Label>
                        <Input id="ld-dlab" value={reqDocLabel} onChange={(e) => setReqDocLabel(e.target.value)} placeholder="e.g. Latest 3-Month Statement" required />
                      </div>
                    </div>
                  )}
                  <div>
                    <Label htmlFor="ld-reason">
                      {lenderAction === 'offer' ? 'Terms Summary' : 'Mandatory Reason / Note'}
                    </Label>
                    <Textarea id="ld-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} required minLength={5} />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setLenderAction('none')}>Cancel</Button>
                    <Button type="submit" variant={lenderAction === 'reject' ? 'danger' : 'primary'} size="sm" disabled={busy}>
                      {busy ? 'Submitting…' : 'Confirm Action'}
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Loan Offers */}
          {data.offers.length > 0 && (
            <div>
              <h3 className="font-display text-base font-bold text-[#0B1D39] mb-2">Loan Offers</h3>
              <div className="divide-y divide-slate-200 border-y border-slate-200">
                {data.offers.map((o) => (
                  <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-semibold text-[#0B1D39] font-mono tabular-nums">
                        {formatINR(o.offeredAmount)} @ {o.interestRate}% · {o.tenureMonths} mo (EMI {formatINR(o.monthlyEmi)})
                      </p>
                      <p className="text-xs text-slate-600">{o.termsSummary}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusText status={o.status} />
                      {role === 'borrower' && o.status === 'pending' && !['Accepted', 'Active', 'Completed'].includes(app.status) && (
                        <Button variant="teal" size="sm" disabled={busy} onClick={() => void handleAcceptOffer(o.id)}>
                          Accept Offer
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Agreement Download & Schedule Preview */}
          {['Accepted', 'Disbursement Pending', 'Active', 'Completed'].includes(app.status) && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-[#0B1D39]">Agreement &amp; EMI Schedule</h3>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    void triggerAuthenticatedDownload(
                      `/api/applications/${app.id}/agreement.pdf`,
                      `${app.applicationCode}_agreement.pdf`,
                    )
                  }
                >
                  <Download className="h-4 w-4" /> Download Agreement PDF
                </Button>
              </div>
              {data.schedules.length > 0 && (
                <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                      <tr>
                        <th className="px-3 py-2">#</th>
                        <th className="px-3 py-2">Due Date</th>
                        <th className="px-3 py-2">Principal</th>
                        <th className="px-3 py-2">Interest</th>
                        <th className="px-3 py-2">Total EMI</th>
                        <th className="px-3 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                      {data.schedules.slice(0, 12).map((s) => (
                        <tr key={s.id}>
                          <td className="px-3 py-2">{s.installmentNumber}</td>
                          <td className="px-3 py-2 font-sans">{formatDate(s.dueDate)}</td>
                          <td className="px-3 py-2">{formatINR(s.principalComponent)}</td>
                          <td className="px-3 py-2">{formatINR(s.interestComponent)}</td>
                          <td className="px-3 py-2 font-bold">{formatINR(s.totalEmi)}</td>
                          <td className="px-3 py-2 font-sans"><StatusText status={s.status} className="text-xs" /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Lifecycle Timeline */}
          <div>
            <h3 className="font-display text-base font-bold text-[#0B1D39] mb-2">Lifecycle Timeline</h3>
            <ol className="space-y-2.5 border-l-2 border-slate-200 pl-4">
              {(app.timeline ?? []).map((t, i) => (
                <li key={i}>
                  <p className="font-semibold text-[#0B1D39]">
                    {t.stage} <span className="font-normal text-xs text-slate-500">· {t.actor} · {formatDateTime(t.at)}</span>
                  </p>
                  <p className="text-xs text-slate-600">{t.detail}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </Modal>
  );
}
