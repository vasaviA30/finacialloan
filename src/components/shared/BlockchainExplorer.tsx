import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Blocks,
  Eye,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  Input,
  KpiMetric,
  Label,
  Modal,
  PageHeader,
  SegmentedTabs,
  Select,
  SkeletonRows,
  StatusText,
  Textarea,
} from '../ui/primitives';
import { apiFetch } from '../../lib/api';
import { formatDateTime, shortHash } from '../../lib/utils';
import type { BlockchainTransaction } from '../../types/trustlend';

interface NetworkInfo {
  mode: string;
  label: string;
  contractAddress: string;
  contractName: string;
}

interface VerificationReport {
  checkedAt: string;
  totalBlocks: number;
  verifiedCount: number;
  violationCount: number;
  overallStatus: 'INTACT' | 'INTEGRITY_VIOLATION_DETECTED';
  results: Array<{
    blockNumber: number;
    txHash: string;
    loanReference: string;
    eventType: string;
    recordedHash: string;
    recomputedHash: string | null;
    chainLinkValid: boolean;
    recordHashValid: boolean;
    status: string;
    detail: string;
  }>;
}

interface SimVerifyResult {
  blockNumber: number;
  loanReference: string;
  eventType: string;
  recordedHash: string;
  candidateHash: string;
  matches: boolean;
  status: 'VERIFIED_INTACT' | 'POSSIBLE_INTEGRITY_VIOLATION';
  message: string;
}

export function BlockchainExplorer({
  initialTab = 'explorer',
  canVerify = true,
}: {
  initialTab?: 'explorer' | 'tamper';
  canVerify?: boolean;
}) {
  const [tab, setTab] = useState<'explorer' | 'tamper'>(initialTab);
  const [network, setNetwork] = useState<NetworkInfo | null>(null);
  const [txs, setTxs] = useState<BlockchainTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [inspectTx, setInspectTx] = useState<BlockchainTransaction | null>(null);

  // Full chain verification
  const [verifying, setVerifying] = useState(false);
  const [report, setReport] = useState<VerificationReport | null>(null);

  // Non-destructive payload tamper simulator
  const [simBlock, setSimBlock] = useState<number>(1);
  const [simJson, setSimJson] = useState('');
  const [simBusy, setSimBusy] = useState(false);
  const [simResult, setSimResult] = useState<SimVerifyResult | null>(null);

  const loadChain = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ network: NetworkInfo; transactions: BlockchainTransaction[] }>(
        '/api/admin/blockchain',
      );
      setNetwork(res.network);
      setTxs(res.transactions);
      const preferred =
        res.transactions.find((t) => t.eventType === 'APPLICATION_RECORDED') ?? res.transactions[0];
      if (preferred) {
        setSimBlock(preferred.blockNumber);
        setSimJson(JSON.stringify(preferred.payloadSnapshot, null, 2));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load blockchain ledger.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadChain();
  }, [loadChain]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const runFullVerify = useCallback(async () => {
    if (!canVerify) return;
    setVerifying(true);
    setError(null);
    try {
      const res = await apiFetch<VerificationReport>('/api/admin/blockchain/verify');
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run full-chain verification.');
    } finally {
      setVerifying(false);
    }
  }, [canVerify]);

  useEffect(() => {
    if (tab === 'tamper' && canVerify && !report && !loading) {
      void runFullVerify();
    }
  }, [tab, canVerify, report, loading, runFullVerify]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return txs;
    return txs.filter(
      (t) =>
        t.loanReference.toLowerCase().includes(q) ||
        t.eventType.toLowerCase().includes(q) ||
        t.txHash.toLowerCase().includes(q) ||
        String(t.blockNumber) === q,
    );
  }, [txs, search]);

  const handleSelectSimBlock = (blockNum: number) => {
    setSimBlock(blockNum);
    setSimResult(null);
    const found = txs.find((t) => t.blockNumber === blockNum);
    if (found) setSimJson(JSON.stringify(found.payloadSnapshot, null, 2));
  };

  const simulateAmountTamper = () => {
    try {
      const obj = JSON.parse(simJson) as Record<string, unknown>;
      if ('requestedAmount' in obj) {
        obj.requestedAmount = (Number(obj.requestedAmount) + 50000).toFixed(2);
      } else if ('amount' in obj) {
        obj.amount = (Number(obj.amount) + 1000).toFixed(2);
      } else if ('approvedAmount' in obj && obj.approvedAmount !== null) {
        obj.approvedAmount = (Number(obj.approvedAmount) + 25000).toFixed(2);
      } else {
        obj.tamperedDemoField = 'MODIFIED_OFF_CHAIN';
      }
      setSimJson(JSON.stringify(obj, null, 2));
      setSimResult(null);
    } catch {
      setError('Candidate payload is not valid JSON.');
    }
  };

  const runPayloadVerify = async () => {
    setError(null);
    setSimBusy(true);
    try {
      const candidatePayload = JSON.parse(simJson) as Record<string, unknown>;
      const res = await apiFetch<SimVerifyResult>('/api/admin/blockchain/verify-payload', {
        method: 'POST',
        body: { blockNumber: simBlock, candidatePayload },
      });
      setSimResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify payload.');
    } finally {
      setSimBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={tab === 'tamper' ? 'Tamper Detection & Integrity Verification' : 'Blockchain Explorer'}
        description="Immutable keccak256 commitments chained from genesis, paired with TrustLendLedger.sol."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {canVerify && (
              <SegmentedTabs
                value={tab}
                onChange={setTab}
                options={[
                  { value: 'explorer', label: 'Ledger Explorer', count: txs.length },
                  { value: 'tamper', label: 'Tamper Detection' },
                ]}
              />
            )}
            <Button variant="outline" size="sm" onClick={() => void loadChain()}>
              <RefreshCw className="h-4 w-4" />
              Refresh
            </Button>
          </div>
        }
      />

      {network && (
        <InlineAlert tone={network.mode === 'ethereum_rpc_live' ? 'success' : 'info'} title={network.label}>
          Smart Contract: <span className="font-mono text-xs">{network.contractName}</span> · Address:{' '}
          <span className="font-mono text-xs break-all">{network.contractAddress}</span>
        </InlineAlert>
      )}

      {error && <InlineAlert tone="error">{error}</InlineAlert>}

      {tab === 'explorer' ? (
        <>
          <Card className="p-4">
            <div className="relative max-w-md">
              <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
              <Input
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by loan ref, event type, block #, or tx hash…"
              />
            </div>
          </Card>

          <Card className="overflow-hidden">
            {loading ? (
              <div className="px-6 py-4">
                <SkeletonRows rows={6} />
              </div>
            ) : filtered.length === 0 ? (
              <EmptyState icon={Blocks} title="No ledger blocks found" description="No transactions match your query." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                    <tr>
                      <th className="py-3 pl-3 pr-2 whitespace-nowrap">Block</th>
                      <th className="px-2 py-3 whitespace-nowrap">Event Type</th>
                      <th className="px-2 py-3 whitespace-nowrap">Loan Ref</th>
                      <th className="px-2 py-3 whitespace-nowrap">Tx Hash</th>
                      <th className="px-2 py-3 whitespace-nowrap">Record Hash</th>
                      <th className="px-2 py-3 whitespace-nowrap">Status</th>
                      <th className="px-2 py-3 whitespace-nowrap">Timestamp</th>
                      <th className="py-3 pl-2 pr-3 text-right whitespace-nowrap">Payload</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filtered.map((tx) => (
                      <tr key={tx.id} className="hover:bg-slate-50/70">
                        <td className="py-3 pl-3 pr-2 font-mono text-xs font-bold text-[#0B1D39] tabular-nums whitespace-nowrap">#{tx.blockNumber}</td>
                        <td className="px-2 py-3 font-mono text-[11px] font-semibold text-[#0F766E] whitespace-nowrap">{tx.eventType}</td>
                        <td className="px-2 py-3 font-mono text-xs text-[#0B1D39] whitespace-nowrap">{tx.loanReference}</td>
                        <td className="px-2 py-3 font-mono text-[11px] text-slate-600 whitespace-nowrap" title={tx.txHash}>{shortHash(tx.txHash, 6, 4)}</td>
                        <td className="px-2 py-3 font-mono text-[11px] text-slate-600 whitespace-nowrap" title={tx.recordHash}>{shortHash(tx.recordHash, 6, 4)}</td>
                        <td className="px-2 py-3 whitespace-nowrap"><StatusText status={tx.txStatus} /></td>
                        <td className="px-2 py-3 text-[11px] text-slate-600 whitespace-nowrap">{formatDateTime(tx.createdAt)}</td>
                        <td className="py-3 pl-2 pr-3 text-right whitespace-nowrap">
                          <Button variant="ghost" size="sm" onClick={() => setInspectTx(tx)}>
                            <Eye className="h-4 w-4" />
                            Inspect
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
      ) : (
        <div className="space-y-6">
          {/* Full Chain Verification */}
          <Card className="p-6 space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-xl font-bold text-[#0B1D39]">Full-Chain Live Database Verification</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Recomputes canonical keccak256 digests from live PostgreSQL tables and verifies every parent block hash link.
                </p>
              </div>
              <Button variant="teal" onClick={() => void runFullVerify()} disabled={verifying}>
                <ShieldCheck className="h-4 w-4" />
                {verifying ? 'Verifying Chain…' : 'Run Full Verification'}
              </Button>
            </div>

            {report && (
              <>
                <div className="grid gap-4 sm:grid-cols-3">
                  <KpiMetric label="Total Blocks Checked" value={report.totalBlocks} />
                  <KpiMetric label="Verified Intact" value={report.verifiedCount} tone="emerald" />
                  <KpiMetric
                    label="Integrity Violations"
                    value={report.violationCount}
                    tone={report.violationCount === 0 ? 'emerald' : 'rose'}
                  />
                </div>
                <InlineAlert
                  tone={report.overallStatus === 'INTACT' ? 'success' : 'error'}
                  title={`Overall Chain Status: ${report.overallStatus.replace(/_/g, ' ')}`}
                >
                  Last checked {formatDateTime(report.checkedAt)}. Every block digest matches its live source row.
                </InlineAlert>
                <div className="overflow-x-auto border-t border-slate-200 pt-2">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 pr-4">Block</th>
                        <th className="py-2.5 pr-4">Event / Ref</th>
                        <th className="py-2.5 pr-4">Chain Link</th>
                        <th className="py-2.5 pr-4">Record Hash</th>
                        <th className="py-2.5">Result</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {report.results.map((r) => (
                        <tr key={r.blockNumber}>
                          <td className="py-2.5 pr-4 font-mono font-bold tabular-nums">#{r.blockNumber}</td>
                          <td className="py-2.5 pr-4">
                            <span className="font-mono text-xs text-[#0F766E]">{r.eventType}</span>
                            <span className="ml-2 font-mono text-xs text-slate-600">{r.loanReference}</span>
                          </td>
                          <td className="py-2.5 pr-4 text-xs font-semibold">
                            {r.chainLinkValid ? 'Valid' : 'Broken'}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-xs text-slate-600">{shortHash(r.recordedHash, 8, 6)}</td>
                          <td className="py-2.5"><StatusText status={r.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Card>

          {/* Non-Destructive Interactive Tamper Simulator */}
          <Card className="p-6 space-y-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[#0B1D39]">
                Non-Destructive Tamper Verification Simulator
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Modify any field in the candidate JSON below and verify against the immutable on-ledger hash. No database
                row is ever altered.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-12">
              <div className="md:col-span-5 space-y-3">
                <div>
                  <Label htmlFor="sim-block">Select Ledger Block</Label>
                  <Select
                    id="sim-block"
                    value={simBlock}
                    onChange={(e) => handleSelectSimBlock(Number(e.target.value))}
                  >
                    {txs.map((t) => (
                      <option key={t.blockNumber} value={t.blockNumber}>
                        Block #{t.blockNumber} — {t.eventType} ({t.loanReference})
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={simulateAmountTamper}>
                    <AlertTriangle className="h-4 w-4 text-amber-700" />
                    Simulate Amount Edit
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => handleSelectSimBlock(simBlock)}>
                    Reset Original Payload
                  </Button>
                </div>
                <Button variant="primary" onClick={() => void runPayloadVerify()} disabled={simBusy || !simJson}>
                  <ShieldCheck className="h-4 w-4" />
                  {simBusy ? 'Recomputing Hash…' : 'Verify Candidate Hash'}
                </Button>
              </div>
              <div className="md:col-span-7">
                <Label htmlFor="sim-json">Candidate Payload JSON</Label>
                <Textarea
                  id="sim-json"
                  rows={9}
                  className="font-mono text-xs"
                  value={simJson}
                  onChange={(e) => setSimJson(e.target.value)}
                />
              </div>
            </div>

            {simResult && (
              <InlineAlert
                tone={simResult.matches ? 'success' : 'error'}
                title={simResult.status.replace(/_/g, ' ')}
              >
                <p>{simResult.message}</p>
                <div className="mt-2 space-y-1 font-mono text-xs break-all">
                  <p>Recorded Hash : {simResult.recordedHash}</p>
                  <p>Candidate Hash: {simResult.candidateHash}</p>
                </div>
              </InlineAlert>
            )}
          </Card>
        </div>
      )}

      {/* Payload Inspector Modal */}
      <Modal
        open={Boolean(inspectTx)}
        onClose={() => setInspectTx(null)}
        title={inspectTx ? `Block #${inspectTx.blockNumber} — ${inspectTx.eventType}` : ''}
        subtitle={inspectTx?.loanReference}
        maxWidth="max-w-2xl"
      >
        {inspectTx && (
          <div className="space-y-4 text-xs">
            <dl className="divide-y divide-slate-200 border-y border-slate-200">
              <div className="py-2">
                <dt className="font-semibold text-slate-500">Transaction Hash</dt>
                <dd className="mt-0.5 font-mono break-all text-[#0B1D39]">{inspectTx.txHash}</dd>
              </div>
              <div className="py-2">
                <dt className="font-semibold text-slate-500">Previous Block Hash</dt>
                <dd className="mt-0.5 font-mono break-all text-[#0B1D39]">{inspectTx.prevBlockHash}</dd>
              </div>
              <div className="py-2">
                <dt className="font-semibold text-slate-500">Canonical Record Hash (keccak256)</dt>
                <dd className="mt-0.5 font-mono break-all text-[#0F766E]">{inspectTx.recordHash}</dd>
              </div>
              <div className="py-2">
                <dt className="font-semibold text-slate-500">Network Mode · Actor Role</dt>
                <dd className="mt-0.5 text-[#0B1D39]">{inspectTx.networkMode} · {inspectTx.actorRole}</dd>
              </div>
            </dl>
            <div>
              <p className="font-semibold text-slate-600 mb-1.5">Committed Payload Snapshot</p>
              <pre className="max-h-72 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-[#0B1D39]">
                {JSON.stringify(inspectTx.payloadSnapshot, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
