import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Info,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  Input,
  Label,
  Modal,
  PageHeader,
  ProgressBar,
  Select,
  SkeletonRows,
  StatusText,
  Textarea,
} from '../ui/primitives';
import {
  apiFetch,
  apiFetchBlob,
  apiUploadWithProgress,
  triggerAuthenticatedDownload,
} from '../../lib/api';
import { formatBytes, formatDateTime, shortHash } from '../../lib/utils';
import type { LoanApplication, LoanDocumentItem, UserRole } from '../../types/trustlend';

export const DOCUMENT_CATEGORIES = [
  'Identity Documents',
  'Income Documents',
  'Employment Documents',
  'Consent Letters',
  'Loan Agreements',
  'Supporting Documents',
  'Repayment Receipts',
  'Other Documents',
] as const;

interface IpfsStatusInfo {
  configured: boolean;
  provider: string;
  label: string;
}

export function DocumentCenter({
  role,
  currentUserId,
  initialCategory,
  initialApplicationId,
  title = 'Document Center',
  description = 'Encrypted file vault (AES-256-GCM + SHA-256) with magic-byte validation and honest IPFS pinning status.',
  defaultFilterMode = 'all',
  onlyAgreements = false,
}: {
  role: UserRole;
  currentUserId: string;
  initialCategory?: string;
  initialApplicationId?: string;
  title?: string;
  description?: string;
  defaultFilterMode?: 'all' | 'pending_review' | 'ipfs';
  onlyAgreements?: boolean;
}) {
  const isAuditor = role === 'auditor';
  const isAdmin = role === 'admin';

  const [docs, setDocs] = useState<LoanDocumentItem[]>([]);
  const [apps, setApps] = useState<LoanApplication[]>([]);
  const [ipfsInfo, setIpfsInfo] = useState<IpfsStatusInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState(onlyAgreements ? 'Loan Agreements' : 'All');
  const [reviewOnly, setReviewOnly] = useState(defaultFilterMode === 'pending_review');

  // Upload form
  const [uploadOpen, setUploadOpen] = useState(Boolean(initialCategory || initialApplicationId));
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadCategory, setUploadCategory] = useState(initialCategory || 'Supporting Documents');
  const [uploadLabel, setUploadLabel] = useState('');
  const [uploadAppId, setUploadAppId] = useState(initialApplicationId || '');
  const [uploadPct, setUploadPct] = useState(0);
  const [uploading, setUploading] = useState(false);

  // Replace file
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const [replaceDocId, setReplaceDocId] = useState<string | null>(null);

  // Preview modal (authenticated blob URL)
  const [previewDoc, setPreviewDoc] = useState<LoanDocumentItem | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);

  // Metadata modal
  const [metaDoc, setMetaDoc] = useState<LoanDocumentItem | null>(null);

  // Admin review modal
  const [reviewDoc, setReviewDoc] = useState<LoanDocumentItem | null>(null);
  const [reviewStatus, setReviewStatus] = useState('Verified');
  const [reviewNotes, setReviewNotes] = useState('');
  const [savingReview, setSavingReview] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [docRes, appRes] = await Promise.all([
        apiFetch<{ documents: LoanDocumentItem[]; ipfsStatus: IpfsStatusInfo }>('/api/documents'),
        apiFetch<{ applications: LoanApplication[] }>('/api/applications').catch(() => ({ applications: [] })),
      ]);
      setDocs(docRes.documents);
      setIpfsInfo(docRes.ipfsStatus);
      setApps(appRes.applications);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load documents.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return docs.filter((d) => {
      if (onlyAgreements && d.category !== 'Loan Agreements') return false;
      if (categoryFilter !== 'All' && d.category !== categoryFilter) return false;
      if (reviewOnly && !['Uploaded', 'Pending Verification', 'Re-upload Required'].includes(d.verificationStatus)) {
        return false;
      }
      if (!q) return true;
      return (
        d.documentLabel.toLowerCase().includes(q) ||
        d.originalFilename.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        (d.applicationCode ?? '').toLowerCase().includes(q) ||
        d.ownerLabel.toLowerCase().includes(q)
      );
    });
  }, [docs, search, categoryFilter, reviewOnly, onlyAgreements]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile || isAuditor) return;
    setError(null);
    setNotice(null);
    setUploading(true);
    setUploadPct(0);
    try {
      const fd = new FormData();
      fd.append('file', uploadFile);
      fd.append('category', uploadCategory);
      fd.append('documentLabel', uploadLabel.trim() || uploadFile.name);
      if (uploadAppId) fd.append('applicationId', uploadAppId);

      const res = await apiUploadWithProgress<{
        document: LoanDocumentItem;
        duplicateHashDetected?: boolean;
      }>('/api/documents/upload', fd, { method: 'POST', onProgress: setUploadPct });

      setNotice(
        res.duplicateHashDetected
          ? `"${uploadFile.name}" uploaded and encrypted. Note: an identical file hash was routed for manual review.`
          : `"${uploadFile.name}" uploaded, encrypted with AES-256-GCM, and saved (IPFS: ${res.document.ipfsStatus}).`,
      );
      setUploadFile(null);
      setUploadLabel('');
      setUploadOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      setUploadPct(0);
    }
  };

  const handleReplaceSelected = async (file: File) => {
    if (!replaceDocId || isAuditor) return;
    setError(null);
    setNotice(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await apiUploadWithProgress(`/api/documents/${replaceDocId}/replace`, fd, { method: 'PUT' });
      setNotice(`Document replaced and re-encrypted as "${file.name}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to replace document.');
    } finally {
      setReplaceDocId(null);
    }
  };

  const openPreview = async (doc: LoanDocumentItem) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setPreviewDoc(doc);
    setPreviewLoading(true);
    setError(null);
    try {
      const { blob, contentType } = await apiFetchBlob(`/api/documents/${doc.id}/content`);
      setPreviewMime(contentType);
      setPreviewUrl(URL.createObjectURL(blob));
    } catch (err) {
      setPreviewDoc(null);
      setError(err instanceof Error ? err.message : 'Unable to load document preview.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const closePreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setPreviewDoc(null);
  };

  const handleDownload = async (doc: LoanDocumentItem) => {
    setError(null);
    try {
      await triggerAuthenticatedDownload(`/api/documents/${doc.id}/content?download=1`, doc.originalFilename);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const handleDelete = async (doc: LoanDocumentItem) => {
    if (isAuditor) return;
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/documents/${doc.id}`, { method: 'DELETE' });
      setNotice(`Removed "${doc.documentLabel}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete document.');
    }
  };

  const handleRetryIpfs = async (doc: LoanDocumentItem) => {
    if (isAuditor) return;
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ ipfs: { pinStatus: string; cid: string | null; errorMessage: string | null } }>(
        `/api/documents/${doc.id}/retry-ipfs`,
        { method: 'POST' },
      );
      setNotice(
        res.ipfs.cid
          ? `Pinned encrypted file to IPFS (CID: ${res.ipfs.cid}).`
          : `IPFS status: ${res.ipfs.pinStatus}. ${res.ipfs.errorMessage ?? ''}`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'IPFS retry failed.');
    }
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewDoc || !isAdmin) return;
    setSavingReview(true);
    setError(null);
    try {
      await apiFetch(`/api/documents/${reviewDoc.id}/status`, {
        method: 'PATCH',
        body: { verificationStatus: reviewStatus, reviewerNotes: reviewNotes },
      });
      setReviewDoc(null);
      setReviewNotes('');
      setNotice(`Updated "${reviewDoc.documentLabel}" to ${reviewStatus}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update verification status.');
    } finally {
      setSavingReview(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description={description}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void loadData()}>
              <RefreshCw className="h-4 w-4" />
              Refresh
            </Button>
            {!isAuditor && !onlyAgreements && (
              <Button variant="teal" size="sm" onClick={() => setUploadOpen(true)}>
                <Upload className="h-4 w-4" />
                Upload Document
              </Button>
            )}
          </>
        }
      />

      {ipfsInfo && (
        <InlineAlert tone={ipfsInfo.configured ? 'success' : 'info'} title={`Storage & IPFS Mode: ${ipfsInfo.label}`}>
          {ipfsInfo.configured
            ? 'Encrypted ciphertext is automatically pinned to your configured IPFS provider alongside the local vault.'
            : 'Files are encrypted with AES-256-GCM and stored in the local vault with SHA-256 digests. No IPFS CIDs are fabricated until PINATA_JWT or IPFS_API_URL is configured.'}
          {role === 'lender' && ' Sensitive borrower Identity Documents are strictly masked from lender access.'}
        </InlineAlert>
      )}

      {notice && <InlineAlert tone="success">{notice}</InlineAlert>}
      {error && <InlineAlert tone="error">{error}</InlineAlert>}

      <input
        ref={replaceInputRef}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleReplaceSelected(f);
          e.target.value = '';
        }}
      />

      {/* Filter & Search Bar */}
      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-12 md:items-center">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
            <Input
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by label, filename, application ID, or owner…"
            />
          </div>
          {!onlyAgreements && (
            <div className="md:col-span-4">
              <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Filter by category">
                <option value="All">All Categories ({docs.length})</option>
                {DOCUMENT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {isAdmin && (
            <div className="md:col-span-3 flex items-center gap-2">
              <input
                id="doc-review-only"
                type="checkbox"
                checked={reviewOnly}
                onChange={(e) => setReviewOnly(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#0F766E]"
              />
              <label htmlFor="doc-review-only" className="text-sm font-medium text-slate-700 cursor-pointer">
                Pending review only
              </label>
            </div>
          )}
        </div>
      </Card>

      {/* Document Table */}
      <Card className="overflow-hidden">
        {loading ? (
          <div className="px-6 py-4">
            <SkeletonRows rows={5} />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No documents match your filter"
            description={
              onlyAgreements
                ? 'Signed/simulated loan agreements appear here automatically after disbursement.'
                : 'Upload a PDF, JPG, or PNG file or clear your search filter.'
            }
            action={
              !isAuditor && !onlyAgreements ? (
                <Button variant="teal" size="sm" onClick={() => setUploadOpen(true)}>
                  Upload First Document
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-5 py-3.5">Document</th>
                  <th className="px-4 py-3.5">Category</th>
                  <th className="px-4 py-3.5">Owner / App</th>
                  <th className="px-4 py-3.5">Verification</th>
                  <th className="px-4 py-3.5">IPFS / Size</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((doc) => {
                  const isOwner = doc.ownerId === currentUserId;
                  const canMutate = !isAuditor && (isAdmin || (isOwner && doc.verificationStatus !== 'Verified'));
                  return (
                    <tr key={doc.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-4">
                        <p className="font-semibold text-[#0B1D39]">{doc.documentLabel}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {doc.originalFilename} · {formatDateTime(doc.createdAt)}
                        </p>
                      </td>
                      <td className="px-4 py-4 text-slate-700 whitespace-nowrap">
                        {doc.category}
                        {doc.isSensitive && (
                          <span className="mt-0.5 block text-xs font-semibold text-amber-800">Sensitive · Restricted</span>
                        )}
                      </td>
                      <td className="px-4 py-4 text-slate-700">
                        <p className="font-medium">{doc.ownerLabel}</p>
                        <p className="font-mono text-xs text-slate-500">{doc.applicationCode ?? 'Vault Library'}</p>
                      </td>
                      <td className="px-4 py-4">
                        <StatusText status={doc.verificationStatus} />
                        {doc.reviewerNotes && (
                          <p className="mt-0.5 max-w-[200px] truncate text-xs text-slate-500" title={doc.reviewerNotes}>
                            {doc.reviewerNotes}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <StatusText status={doc.ipfsStatus} />
                        <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                          {doc.ipfsCid ? shortHash(doc.ipfsCid, 8, 6) : 'No CID'} · {formatBytes(doc.fileSizeBytes)}
                        </p>
                      </td>
                      <td className="px-4 py-4 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <Button variant="ghost" size="sm" onClick={() => void openPreview(doc)} title="Preview">
                            <Eye className="h-4 w-4" />
                            <span className="sr-only sm:not-sr-only">Preview</span>
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => void handleDownload(doc)} title="Download">
                            <Download className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => setMetaDoc(doc)} title="Metadata & SHA-256">
                            <Info className="h-4 w-4" />
                          </Button>
                          {isAdmin && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setReviewDoc(doc);
                                setReviewStatus(doc.verificationStatus);
                                setReviewNotes(doc.reviewerNotes || '');
                              }}
                            >
                              <CheckCircle2 className="h-4 w-4 text-[#0F766E]" />
                              Review
                            </Button>
                          )}
                          {canMutate && (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                title="Replace file"
                                onClick={() => {
                                  setReplaceDocId(doc.id);
                                  replaceInputRef.current?.click();
                                }}
                              >
                                <Upload className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                title="Delete file"
                                onClick={() => void handleDelete(doc)}
                              >
                                <Trash2 className="h-4 w-4 text-rose-700" />
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Upload Modal */}
      <Modal
        open={uploadOpen && !isAuditor}
        onClose={() => !uploading && setUploadOpen(false)}
        title="Upload & Encrypt Document"
        subtitle="Accepted formats: PDF, JPG, JPEG, PNG (max 10 MB). Use synthetic demo files only."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleUpload} className="space-y-4">
          <div>
            <Label htmlFor="up-cat">Document Category</Label>
            <Select id="up-cat" value={uploadCategory} onChange={(e) => setUploadCategory(e.target.value)}>
              {DOCUMENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="up-label">Document Label</Label>
            <Input
              id="up-label"
              value={uploadLabel}
              onChange={(e) => setUploadLabel(e.target.value)}
              placeholder="e.g. Admission Letter 2026"
            />
          </div>
          {apps.length > 0 && (
            <div>
              <Label htmlFor="up-app">Link to Loan Application (Optional)</Label>
              <Select id="up-app" value={uploadAppId} onChange={(e) => setUploadAppId(e.target.value)}>
                <option value="">Keep in personal Document Vault</option>
                {apps.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.applicationCode} — {a.loanType} ({a.status})
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div>
            <Label htmlFor="up-file">Select File</Label>
            <input
              id="up-file"
              type="file"
              required
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
              className="block w-full rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-sm text-slate-700 file:mr-4 file:rounded-md file:border-0 file:bg-[#0B1D39] file:px-3.5 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-[#132C52] cursor-pointer"
            />
          </div>
          {uploading && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold text-slate-600">
                <span>Uploading &amp; encrypting…</span>
                <span className="font-mono tabular-nums">{uploadPct}%</span>
              </div>
              <ProgressBar value={uploadPct} label="Upload progress" />
            </div>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setUploadOpen(false)} disabled={uploading}>
              Cancel
            </Button>
            <Button type="submit" variant="teal" disabled={uploading || !uploadFile}>
              <Shield className="h-4 w-4" />
              {uploading ? 'Encrypting…' : 'Upload Encrypted'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Preview Modal */}
      <Modal
        open={Boolean(previewDoc)}
        onClose={closePreview}
        title={previewDoc?.documentLabel ?? 'Preview'}
        subtitle={previewDoc ? `${previewDoc.originalFilename} · ${formatBytes(previewDoc.fileSizeBytes)}` : undefined}
        maxWidth="max-w-4xl"
      >
        {previewLoading ? (
          <SkeletonRows rows={6} />
        ) : previewUrl ? (
          previewMime.startsWith('image/') ? (
            <img src={previewUrl} alt={previewDoc?.documentLabel ?? 'Document'} className="mx-auto max-h-[70vh] rounded-lg border border-slate-200 object-contain" />
          ) : (
            <iframe
              src={previewUrl}
              title={previewDoc?.documentLabel ?? 'PDF Preview'}
              className="h-[70vh] w-full rounded-lg border border-slate-200"
            />
          )
        ) : null}
      </Modal>

      {/* Metadata Modal */}
      <Modal
        open={Boolean(metaDoc)}
        onClose={() => setMetaDoc(null)}
        title="Cryptographic & IPFS Metadata"
        subtitle={metaDoc?.documentLabel}
        maxWidth="max-w-xl"
      >
        {metaDoc && (
          <div className="space-y-4 text-sm">
            <dl className="divide-y divide-slate-200 border-y border-slate-200">
              <div className="grid grid-cols-3 py-2.5 gap-2">
                <dt className="font-semibold text-slate-600">Encryption</dt>
                <dd className="col-span-2 text-[#0B1D39]">{metaDoc.isEncrypted ? 'AES-256-GCM (Authenticated)' : 'Unencrypted'}</dd>
              </div>
              <div className="grid grid-cols-3 py-2.5 gap-2">
                <dt className="font-semibold text-slate-600">SHA-256 Digest</dt>
                <dd className="col-span-2 font-mono text-xs break-all text-[#0B1D39]">{metaDoc.sha256Hash}</dd>
              </div>
              <div className="grid grid-cols-3 py-2.5 gap-2">
                <dt className="font-semibold text-slate-600">Access Policy</dt>
                <dd className="col-span-2 font-mono text-xs text-[#0B1D39]">{metaDoc.accessPolicy}</dd>
              </div>
              <div className="grid grid-cols-3 py-2.5 gap-2">
                <dt className="font-semibold text-slate-600">IPFS Status</dt>
                <dd className="col-span-2"><StatusText status={metaDoc.ipfsStatus} /></dd>
              </div>
              <div className="grid grid-cols-3 py-2.5 gap-2">
                <dt className="font-semibold text-slate-600">IPFS CID</dt>
                <dd className="col-span-2 font-mono text-xs break-all text-[#0B1D39]">
                  {metaDoc.ipfsCid ?? 'None (awaiting IPFS provider configuration)'}
                </dd>
              </div>
              {metaDoc.ipfsError && (
                <div className="grid grid-cols-3 py-2.5 gap-2">
                  <dt className="font-semibold text-slate-600">IPFS Note</dt>
                  <dd className="col-span-2 text-xs text-slate-600">{metaDoc.ipfsError}</dd>
                </div>
              )}
            </dl>
            {!isAuditor && !metaDoc.ipfsCid && (isAdmin || metaDoc.ownerId === currentUserId) && (
              <div className="flex justify-end">
                <Button variant="outline" size="sm" onClick={() => void handleRetryIpfs(metaDoc)}>
                  <RefreshCw className="h-4 w-4" />
                  Retry IPFS Pin
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Admin Verification Modal */}
      <Modal
        open={Boolean(reviewDoc && isAdmin)}
        onClose={() => setReviewDoc(null)}
        title="Update Document Verification Status"
        subtitle={reviewDoc?.documentLabel}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveReview} className="space-y-4">
          <div>
            <Label htmlFor="rev-status">Status</Label>
            <Select id="rev-status" value={reviewStatus} onChange={(e) => setReviewStatus(e.target.value)}>
              <option>Pending Verification</option>
              <option>Verified</option>
              <option>Re-upload Required</option>
              <option>Rejected</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="rev-notes">Reviewer Notes</Label>
            <Textarea
              id="rev-notes"
              rows={3}
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              placeholder="Explain what was verified or why a re-upload is requested…"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReviewDoc(null)}>Cancel</Button>
            <Button type="submit" variant="teal" disabled={savingReview}>
              {savingReview ? 'Saving…' : 'Save Status'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
