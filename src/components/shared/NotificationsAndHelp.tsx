import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, RefreshCw } from 'lucide-react';
import { Button, Card, EmptyState, InlineAlert, PageHeader, SkeletonRows } from '../ui/primitives';
import { apiFetch } from '../../lib/api';
import { formatDateTime } from '../../lib/utils';
import type { NotificationItem } from '../../types/trustlend';

export function NotificationsView({
  readOnly = false,
  onUnreadChange,
}: {
  readOnly?: boolean;
  onUnreadChange?: (count: number) => void;
}) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setItems(res.notifications);
      onUnreadChange?.(res.notifications.filter((n) => !n.isRead).length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [onUnreadChange]);

  useEffect(() => {
    void load();
  }, [load]);

  const markAllRead = async () => {
    if (readOnly) return;
    try {
      await apiFetch('/api/notifications/read-all', { method: 'PATCH' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update notifications.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="Status updates, missing document requests, lender offers, and repayment confirmations."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void load()}>
              <RefreshCw className="h-4 w-4" />
              Refresh
            </Button>
            {!readOnly && items.some((i) => !i.isRead) && (
              <Button variant="teal" size="sm" onClick={() => void markAllRead()}>
                <CheckCheck className="h-4 w-4" />
                Mark All Read
              </Button>
            )}
          </>
        }
      />

      {error && <InlineAlert tone="error">{error}</InlineAlert>}

      <Card className="divide-y divide-slate-200">
        {loading ? (
          <div className="p-6"><SkeletonRows rows={4} /></div>
        ) : items.length === 0 ? (
          <EmptyState icon={Bell} title="No notifications yet" description="Activity updates for your account will appear here." />
        ) : (
          items.map((n) => (
            <div key={n.id} className={`flex flex-col gap-1.5 px-6 py-4 sm:flex-row sm:items-start sm:justify-between ${n.isRead ? 'bg-white' : 'bg-teal-50/40'}`}>
              <div className="min-w-0">
                <p className="font-semibold text-[#0B1D39]">
                  {n.title}
                  {!n.isRead && <span className="ml-2 text-xs font-bold uppercase tracking-wider text-[#0F766E]">Unread</span>}
                </p>
                <p className="mt-0.5 text-sm text-slate-600">{n.message}</p>
                <p className="mt-1 text-xs text-slate-400">{formatDateTime(n.createdAt)}</p>
              </div>
              {n.linkPath && (
                <Link to={n.linkPath} className="text-sm font-semibold text-[#0F766E] hover:underline whitespace-nowrap shrink-0">
                  Open →
                </Link>
              )}
            </div>
          ))
        )}
      </Card>
    </div>
  );
}

const FAQS = [
  {
    q: 'Are any real funds transferred when disbursing or paying an EMI?',
    a: 'No. TrustLend is an academic demonstration platform developed at LBRCE (Dept. of CSE). All balances, simulated disbursements, and EMI payments operate strictly in a sandbox with transactional duplicate and overpayment protections.',
  },
  {
    q: 'Does the AI model automatically approve or reject my loan?',
    a: 'Never. The trained L2-regularized Logistic Regression model produces an advisory credit score, default probability, and exact linear SHAP explanation in English and Telugu. Only an administrator-approved lender records the final decision.',
  },
  {
    q: 'Why does my uploaded document say "Awaiting IPFS Config"?',
    a: 'TrustLend never fabricates IPFS CIDs. Your file is validated by magic bytes, hashed with SHA-256, and encrypted with AES-256-GCM inside the local vault. When PINATA_JWT or IPFS_API_URL is configured on the server, you can click Retry IPFS Pin to obtain a genuine CID.',
  },
  {
    q: 'What if I missed a required document while applying?',
    a: 'Your application is saved under "Documents Missing" with the exact missing categories listed. Upload those files in Document Center (linking the application) or from the application detail modal, and once all required categories are present the status automatically moves to Under Review.',
  },
  {
    q: 'How do I appeal a rejected application?',
    a: 'Open the rejected application from My Applications or Application Status, review the lender’s mandatory rejection reason, and submit a structured appeal. An Administrator will review and resolve it.',
  },
];

export function HelpView() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Help & Synthetic Demo Guide"
        description="Frequently asked questions, fairness commitments, and testing guidance."
      />
      <InlineAlert tone="warning" title="Do Not Upload Real Government IDs">
        Please upload only synthetic sample PDF, JPG, or PNG files during evaluation. Never upload real Aadhaar, PAN,
        passport, or live banking documents.
      </InlineAlert>
      <Card className="divide-y divide-slate-200 px-6">
        {FAQS.map((item) => (
          <div key={item.q} className="py-5">
            <h2 className="font-display text-lg font-bold text-[#0B1D39]">{item.q}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.a}</p>
          </div>
        ))}
      </Card>
    </div>
  );
}
