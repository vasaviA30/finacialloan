import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Brain, Calculator, CheckCircle2, XCircle } from 'lucide-react';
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
} from '../ui/primitives';
import { apiFetch } from '../../lib/api';
import { formatINR } from '../../lib/utils';
import type { CreditAssessment, LoanApplication } from '../../types/trustlend';

interface ModelInfo {
  modelName: string;
  modelVersion: string;
  trainingRuntime: string;
  explainabilityMethod: string;
  metrics: {
    test_samples: number;
    accuracy: number;
    precision: number;
    recall: number;
    f1_score: number;
    roc_auc: number;
    confusion_matrix: {
      true_negative: number;
      false_positive: number;
      false_negative: number;
      true_positive: number;
    };
  };
}

export function CreditRiskAndXai({ mode }: { mode: 'risk' | 'xai' }) {
  const [apps, setApps] = useState<LoanApplication[]>([]);
  const [selectedAppId, setSelectedAppId] = useState('');
  const [modelInfo, setModelInfo] = useState<ModelInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lang, setLang] = useState<'bilingual' | 'en' | 'te'>('bilingual');

  // Interactive what-if simulator
  const [sim, setSim] = useState({
    monthlyIncome: 55000,
    monthlyExpenses: 22000,
    existingDebt: 40000,
    employmentDurationMonths: 24,
    repaymentHistoryScore: 82,
    missedPayments: 0,
    requestedLoanAmount: 250000,
    loanTenureMonths: 36,
  });
  const [simResult, setSimResult] = useState<CreditAssessment | null>(null);
  const [simulating, setSimulating] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<{ applications: LoanApplication[] }>('/api/applications'),
      apiFetch<{ model: ModelInfo }>('/api/ai/model-info'),
    ])
      .then(([appRes, mRes]) => {
        if (!active) return;
        const withAssess = appRes.applications.filter((a) => Boolean(a.latestCreditAssessment));
        setApps(withAssess);
        if (withAssess[0]) setSelectedAppId(withAssess[0].id);
        setModelInfo(mRes.model);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load AI credit assessments.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedApp = apps.find((a) => a.id === selectedAppId) ?? null;
  const activeAssessment: CreditAssessment | null = simResult ?? selectedApp?.latestCreditAssessment ?? null;

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSimulating(true);
    setError(null);
    try {
      const res = await apiFetch<{ prediction: CreditAssessment }>('/api/ai/simulate', {
        method: 'POST',
        body: sim,
      });
      setSimResult(res.prediction);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation failed.');
    } finally {
      setSimulating(false);
    }
  };

  const shapChartData = (activeAssessment?.shapContributions ?? [])
    .slice()
    .sort((a, b) => Math.abs(b.shapValue) - Math.abs(a.shapValue))
    .map((s) => ({
      label: s.label,
      shapValue: s.shapValue,
      impact: s.impact,
    }));

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'xai' ? 'Explainable AI (SHAP)' : 'AI Credit Risk Analysis'}
        description={
          mode === 'xai'
            ? 'Inspect exact linear SHAP log-odds contributions translated into plain English and Telugu.'
            : 'Real trained L2-regularized Logistic Regression predictions, model metrics, and interactive what-if simulation.'
        }
        actions={
          mode === 'xai' ? (
            <SegmentedTabs
              value={lang}
              onChange={setLang}
              options={[
                { value: 'bilingual', label: 'EN + తెలుగు' },
                { value: 'en', label: 'English' },
                { value: 'te', label: 'తెలుగు' },
              ]}
            />
          ) : undefined
        }
      />

      <InlineAlert tone="info" title="Fairness & Separation Notice">
        Credit risk scoring uses <strong>only</strong> quantitative financial and repayment features—no gender, age,
        caste, religion, or protected attributes. Fraud and duplicate checks run separately, and AI scores serve strictly
        as advisory support for human lenders.
      </InlineAlert>

      {error && <InlineAlert tone="error">{error}</InlineAlert>}

      {loading ? (
        <Card className="p-6">
          <SkeletonRows rows={5} />
        </Card>
      ) : (
        <>
          {/* Source Selector */}
          <Card className="p-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex-1 max-w-xl">
              <Label htmlFor="ai-app-select">Inspect Assessed Loan Application</Label>
              <Select
                id="ai-app-select"
                value={selectedAppId}
                onChange={(e) => {
                  setSelectedAppId(e.target.value);
                  setSimResult(null);
                }}
              >
                {apps.length === 0 && <option value="">No scored applications yet — run the simulator below</option>}
                {apps.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.applicationCode} — {a.loanType} ({formatINR(a.requestedAmount)}) · Score{' '}
                    {a.latestCreditAssessment?.creditScore}/900
                  </option>
                ))}
              </Select>
            </div>
            {simResult && (
              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold text-[#0F766E]">Showing unsaved What-If Simulation</span>
                <Button variant="outline" size="sm" onClick={() => setSimResult(null)}>
                  Revert to Application
                </Button>
              </div>
            )}
          </Card>

          {activeAssessment ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <KpiMetric
                  label="Indicative Credit Score"
                  value={`${activeAssessment.creditScore} / 900`}
                  hint={`${activeAssessment.modelName} v${activeAssessment.modelVersion}`}
                  tone={
                    activeAssessment.riskCategory === 'Low Risk'
                      ? 'emerald'
                      : activeAssessment.riskCategory === 'High Risk'
                        ? 'rose'
                        : 'amber'
                  }
                />
                <KpiMetric
                  label="Default Probability"
                  value={`${(Number(activeAssessment.defaultProbability) * 100).toFixed(1)}%`}
                  hint={activeAssessment.riskCategory}
                />
                <KpiMetric
                  label="Estimated Monthly EMI"
                  value={formatINR(activeAssessment.estimatedEmi)}
                  hint={`Max Safe EMI: ${formatINR(activeAssessment.maxSafeEmi)}`}
                  tone={Number(activeAssessment.estimatedEmi) <= Number(activeAssessment.maxSafeEmi) ? 'teal' : 'amber'}
                />
                <Card className="p-5">
                  <p className="text-sm font-medium text-slate-600">Risk Tier &amp; Rate Band</p>
                  <div className="mt-2">
                    <StatusText status={activeAssessment.riskCategory} className="text-lg" />
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600">{activeAssessment.recommendedRateBand}</p>
                </Card>
              </div>

              {/* Bilingual Narrative & SHAP Chart */}
              <div className="grid gap-6 lg:grid-cols-12">
                <Card className="p-6 lg:col-span-7">
                  <h2 className="font-display text-xl font-bold text-[#0B1D39]">
                    Feature Attribution (Exact Linear SHAP)
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Negative values (emerald) reduce default probability and improve your score; positive values (rose)
                    increase modeled risk in log-odds space.
                  </p>
                  <div className="mt-5 h-[320px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={shapChartData} layout="vertical" margin={{ top: 8, right: 24, left: 10, bottom: 8 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis type="number" tick={{ fontSize: 12, fill: '#475569' }} />
                        <YAxis type="category" dataKey="label" width={155} tick={{ fontSize: 12, fill: '#0B1D39' }} />
                        <ReferenceLine x={0} stroke="#0B1D39" strokeWidth={1.5} />
                        <Tooltip
                          formatter={(val: unknown) => [Number(val ?? 0).toFixed(4), 'SHAP log-odds']}
                          contentStyle={{ borderRadius: '8px', borderColor: '#CBD5E1', fontSize: '13px' }}
                        />
                        <Bar dataKey="shapValue" radius={[4, 4, 4, 4]}>
                          {shapChartData.map((entry) => (
                            <Cell key={entry.label} fill={entry.impact === 'positive' ? '#059669' : '#BE123C'} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Card>

                <Card className="p-6 lg:col-span-5 space-y-5">
                  <h2 className="font-display text-xl font-bold text-[#0B1D39]">Plain-Language Explanation</h2>
                  {(lang === 'bilingual' || lang === 'en') && (
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-[#0F766E]">English Summary</p>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{activeAssessment.explanationEn}</p>
                    </div>
                  )}
                  {(lang === 'bilingual' || lang === 'te') && (
                    <div className={lang === 'bilingual' ? 'border-t border-slate-200 pt-4' : ''}>
                      <p className="text-xs font-bold uppercase tracking-wider text-[#B4831D]">తెలుగు వివరణ (Telugu)</p>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{activeAssessment.explanationTe}</p>
                    </div>
                  )}

                  <div className="border-t border-slate-200 pt-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">Supporting Factors</p>
                    <ul className="space-y-2 text-sm text-slate-700">
                      {activeAssessment.positiveFactors.map((f, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                          <span>{lang === 'te' ? f.te : f.en}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {activeAssessment.negativeFactors.length > 0 && (
                    <div className="border-t border-slate-200 pt-4 space-y-3">
                      <p className="text-xs font-bold uppercase tracking-wider text-rose-800">Risk-Raising Factors</p>
                      <ul className="space-y-2 text-sm text-slate-700">
                        {activeAssessment.negativeFactors.map((f, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
                            <span>{lang === 'te' ? f.te : f.en}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </Card>
              </div>
            </>
          ) : (
            <Card>
              <EmptyState
                icon={Brain}
                title="No credit assessment selected"
                description="Submit a loan application or use the interactive what-if simulator below to test the trained model."
              />
            </Card>
          )}

          {/* What-If Simulator */}
          <Card className="p-6">
            <div className="mb-5">
              <h2 className="font-display text-xl font-bold text-[#0B1D39]">Interactive What-If Risk Simulator</h2>
              <p className="mt-1 text-sm text-slate-600">
                Adjust income, expenses, debt, or tenure to see live predictions from our persisted trained model artifact
                without altering any saved loan application.
              </p>
            </div>
            <form onSubmit={handleSimulate} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <Label htmlFor="sim-inc">Monthly Income (₹)</Label>
                <Input id="sim-inc" type="number" min={1000} value={sim.monthlyIncome} onChange={(e) => setSim({ ...sim, monthlyIncome: Number(e.target.value) })} />
              </div>
              <div>
                <Label htmlFor="sim-exp">Monthly Expenses (₹)</Label>
                <Input id="sim-exp" type="number" min={0} value={sim.monthlyExpenses} onChange={(e) => setSim({ ...sim, monthlyExpenses: Number(e.target.value) })} />
              </div>
              <div>
                <Label htmlFor="sim-debt">Existing Debt (₹)</Label>
                <Input id="sim-debt" type="number" min={0} value={sim.existingDebt} onChange={(e) => setSim({ ...sim, existingDebt: Number(e.target.value) })} />
              </div>
              <div>
                <Label htmlFor="sim-emp">Employment (Months)</Label>
                <Input id="sim-emp" type="number" min={0} value={sim.employmentDurationMonths} onChange={(e) => setSim({ ...sim, employmentDurationMonths: Number(e.target.value) })} />
              </div>
              <div>
                <Label htmlFor="sim-hist">Repayment Score (0–100)</Label>
                <Input id="sim-hist" type="number" min={0} max={100} value={sim.repaymentHistoryScore} onChange={(e) => setSim({ ...sim, repaymentHistoryScore: Number(e.target.value) })} />
              </div>
              <div>
                <Label htmlFor="sim-miss">Missed Payments</Label>
                <Input id="sim-miss" type="number" min={0} max={30} value={sim.missedPayments} onChange={(e) => setSim({ ...sim, missedPayments: Number(e.target.value) })} />
              </div>
              <div>
                <Label htmlFor="sim-amt">Requested Amount (₹)</Label>
                <Input id="sim-amt" type="number" min={5000} value={sim.requestedLoanAmount} onChange={(e) => setSim({ ...sim, requestedLoanAmount: Number(e.target.value) })} />
              </div>
              <div>
                <Label htmlFor="sim-ten">Tenure (Months)</Label>
                <Input id="sim-ten" type="number" min={3} max={360} value={sim.loanTenureMonths} onChange={(e) => setSim({ ...sim, loanTenureMonths: Number(e.target.value) })} />
              </div>
              <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
                <Button type="submit" variant="teal" disabled={simulating}>
                  <Calculator className="h-4 w-4" />
                  {simulating ? 'Scoring…' : 'Run Trained Model Simulation'}
                </Button>
              </div>
            </form>
          </Card>

          {/* Held-Out Model Evaluation & Confusion Matrix */}
          {modelInfo && (
            <Card className="p-6">
              <h2 className="font-display text-xl font-bold text-[#0B1D39]">
                Model Validation Metrics ({modelInfo.metrics.test_samples} Held-Out Test Samples)
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {modelInfo.modelName} v{modelInfo.modelVersion} · {modelInfo.explainabilityMethod}
              </p>
              <div className="mt-5 grid gap-6 lg:grid-cols-12">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 lg:col-span-7">
                  {[
                    ['Accuracy', `${(modelInfo.metrics.accuracy * 100).toFixed(2)}%`],
                    ['Precision', `${(modelInfo.metrics.precision * 100).toFixed(2)}%`],
                    ['Recall', `${(modelInfo.metrics.recall * 100).toFixed(2)}%`],
                    ['F1 Score', `${(modelInfo.metrics.f1_score * 100).toFixed(2)}%`],
                    ['ROC-AUC', modelInfo.metrics.roc_auc.toFixed(4)],
                  ].map(([k, v]) => (
                    <div key={k} className="border-t border-slate-200 pt-3">
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{k}</p>
                      <p className="mt-1 font-mono text-2xl font-bold text-[#0B1D39] tabular-nums">{v}</p>
                    </div>
                  ))}
                </div>
                <div className="lg:col-span-5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Confusion Matrix</p>
                  <table className="w-full border border-slate-200 text-center text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="border border-slate-200 px-3 py-2" />
                        <th className="border border-slate-200 px-3 py-2">Pred. Repaid</th>
                        <th className="border border-slate-200 px-3 py-2">Pred. Default</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono tabular-nums">
                      <tr>
                        <th className="border border-slate-200 bg-slate-50 px-3 py-2 font-sans text-xs font-semibold text-slate-600">
                          Actual Repaid
                        </th>
                        <td className="border border-slate-200 px-3 py-2 text-emerald-800 font-bold">
                          TN: {modelInfo.metrics.confusion_matrix.true_negative}
                        </td>
                        <td className="border border-slate-200 px-3 py-2 text-amber-800">
                          FP: {modelInfo.metrics.confusion_matrix.false_positive}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-slate-200 bg-slate-50 px-3 py-2 font-sans text-xs font-semibold text-slate-600">
                          Actual Default
                        </th>
                        <td className="border border-slate-200 px-3 py-2 text-rose-700">
                          FN: {modelInfo.metrics.confusion_matrix.false_negative}
                        </td>
                        <td className="border border-slate-200 px-3 py-2 text-emerald-800 font-bold">
                          TP: {modelInfo.metrics.confusion_matrix.true_positive}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
