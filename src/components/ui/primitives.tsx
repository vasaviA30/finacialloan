import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { cn } from '../../lib/utils';

type ButtonVariant = 'primary' | 'secondary' | 'teal' | 'outline' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-[#0B1D39] text-white hover:bg-[#132C52] border border-[#0B1D39]',
  secondary: 'bg-[#FAF3E3] text-[#0B1D39] hover:bg-[#f2e5c7] border border-[#C8962E]/40',
  teal: 'bg-[#0F766E] text-white hover:bg-[#0D9488] border border-[#0F766E]',
  outline: 'bg-white text-[#0B1D39] hover:bg-slate-50 border border-slate-300',
  ghost: 'bg-transparent text-slate-700 hover:bg-slate-100 border border-transparent',
  danger: 'bg-rose-700 text-white hover:bg-rose-800 border border-rose-700',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-sm',
  md: 'h-11 px-5 text-base',
  lg: 'h-12 px-6 text-base',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E]',
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        className,
      )}
      {...props}
    />
  ),
);
Button.displayName = 'Button';

export const Label = ({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) => (
  <label className={cn('block text-[15px] font-semibold text-[#0B1D39] mb-1.5', className)} {...props} />
);

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'w-full h-11 rounded-lg border border-slate-300 bg-white px-3.5 text-base text-[#0B1D39] placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 disabled:bg-slate-100 disabled:text-slate-500',
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        'w-full h-11 rounded-lg border border-slate-300 bg-white px-3.5 text-base text-[#0B1D39] focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 disabled:bg-slate-100 disabled:text-slate-500',
        className,
      )}
      {...props}
    />
  ),
);
Select.displayName = 'Select';

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        'w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-base text-[#0B1D39] placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 disabled:bg-slate-100 disabled:text-slate-500',
        className,
      )}
      {...props}
    />
  ),
);
Textarea.displayName = 'Textarea';

/** Single-elevation flat card — never nest Card inside Card; use hairline dividers instead. */
export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-xl border border-slate-200 bg-white', className)} {...props} />;
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#0B1D39] text-balance">{title}</h1>
        {description && <p className="mt-1.5 text-base text-slate-600 max-w-3xl">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
    </div>
  );
}

/**
 * Unboxed typographic status indicator (icon + label + semantic text color).
 * Avoids pill-box clutter while never relying on color alone.
 */
export function StatusText({ status, className }: { status: string; className?: string }) {
  const norm = status.toLowerCase();
  let tone = 'text-slate-700';
  let Icon = Info;

  if (
    ['active', 'accepted', 'approved', 'verified', 'verified_sms', 'verified_provider', 'verified_dev', 'cleared', 'cleared_after_review', 'clear', 'paid', 'completed', 'confirmed', 'intact', 'verified_intact', 'passed', 'low risk', 'pinned_pinata', 'pinned_node', 'resolved', 'resolved_overturned'].includes(norm)
  ) {
    tone = 'text-emerald-800';
    Icon = CheckCircle2;
  } else if (
    ['rejected', 'flagged', 'suspended', 'overdue', 'failed', 'expired', 'high risk', 'integrity_violation', 'possible_integrity_violation', 'integrity_violation_detected', 'confirmed_duplicate', 'denied', 'missing_source'].includes(norm)
  ) {
    tone = 'text-rose-700';
    Icon = XCircle;
  } else if (
    ['documents missing', 'missing', 're-upload required', 'manual_review', 'info_requested', 'moderate risk', 'open', 'disbursement pending', 'awaiting_ipfs_config', 'pending_review'].includes(norm)
  ) {
    tone = 'text-amber-800';
    Icon = AlertTriangle;
  } else if (
    ['submitted', 'pending', 'pending verification', 'under review', 'verification pending', 'ai assessment completed', 'uploaded', 'upcoming', 'draft', 'unverified'].includes(norm)
  ) {
    tone = 'text-[#0F766E]';
    Icon = Clock;
  }

  const label = status
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\bIpfs\b/g, 'IPFS')
    .replace(/\bSms\b/g, 'SMS')
    .replace(/\bDev\b/g, 'Dev Mode')
    .replace(/\bAi\b/g, 'AI');

  return (
    <span className={cn('inline-flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap', tone, className)}>
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: Array<{ value: T; label: string; count?: number }>;
  value: T;
  onChange: (val: T) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={cn('inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100/80 p-1', className)}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0',
              active ? 'bg-[#0B1D39] text-white' : 'text-slate-700 hover:bg-white hover:text-[#0B1D39]',
            )}
          >
            <span>{opt.label}</span>
            {opt.count !== undefined && (
              <span className={cn('font-mono text-xs tabular-nums', active ? 'text-teal-200' : 'text-slate-500')}>
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function InlineAlert({
  tone = 'info',
  title,
  children,
  className,
}: {
  tone?: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const styles = {
    info: 'border-teal-200 bg-teal-50/70 text-[#0B1D39]',
    success: 'border-emerald-200 bg-emerald-50/70 text-emerald-950',
    warning: 'border-amber-200 bg-amber-50/80 text-amber-950',
    error: 'border-rose-200 bg-rose-50/80 text-rose-950',
  };
  const Icon =
    tone === 'success' ? ShieldCheck : tone === 'warning' ? AlertTriangle : tone === 'error' ? AlertCircle : Info;
  const iconTone =
    tone === 'success' ? 'text-emerald-700' : tone === 'warning' ? 'text-amber-700' : tone === 'error' ? 'text-rose-700' : 'text-[#0F766E]';

  return (
    <div className={cn('flex items-start gap-3 rounded-xl border px-4 py-3.5 text-sm leading-relaxed', styles[tone], className)}>
      <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', iconTone)} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold mb-0.5">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-3xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#061224]/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={cn('flex max-h-[90vh] w-full flex-col rounded-xl border border-slate-200 bg-white', maxWidth)}>
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-bold text-[#0B1D39]">{title}</h2>
            {subtitle && <p className="mt-0.5 text-sm text-slate-600">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#0B1D39] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
        <Icon className="h-6 w-6" />
      </div>
      <h3 className="mt-4 font-display text-lg font-bold text-[#0B1D39]">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-slate-600">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3 py-4" aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-11 w-full animate-pulse rounded-lg bg-slate-100" />
      ))}
    </div>
  );
}

/** SVG horizontal progress bar — avoids HTML inline styles for dynamic widths. */
export function ProgressBar({
  value,
  max = 100,
  color = '#0F766E',
  label,
}: {
  value: number;
  max?: number;
  color?: string;
  label?: string;
}) {
  const pct = Math.max(0, Math.min(100, max > 0 ? (value / max) * 100 : 0));
  return (
    <svg
      viewBox="0 0 100 8"
      preserveAspectRatio="none"
      className="h-2 w-full rounded-full overflow-hidden"
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? 'Progress'}
    >
      <rect x="0" y="0" width="100" height="8" rx="4" fill="#E2E8F0" />
      <rect x="0" y="0" width={pct} height="8" rx="4" fill={color} />
    </svg>
  );
}

export function KpiMetric({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'navy',
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: React.ComponentType<{ className?: string }>;
  tone?: 'navy' | 'teal' | 'emerald' | 'amber' | 'rose';
}) {
  const toneCls = {
    navy: 'text-[#0B1D39]',
    teal: 'text-[#0F766E]',
    emerald: 'text-emerald-700',
    amber: 'text-amber-700',
    rose: 'text-rose-700',
  }[tone];

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-slate-600">{label}</p>
        {Icon && <Icon className="h-5 w-5 text-slate-400 shrink-0" />}
      </div>
      <p className={cn('mt-2 font-display text-3xl font-bold tracking-tight tabular-nums', toneCls)}>{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </Card>
  );
}
