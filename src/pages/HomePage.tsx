import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Check,
  GraduationCap,
  Lock,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import { PublicLayout } from '../layouts/PublicLayout';
import { Button, Card } from '../components/ui/primitives';

const ROLES = [
  {
    key: 'borrower',
    title: 'BORROWER',
    subtitle: 'Students, individuals & small enterprises',
    icon: GraduationCap,
    description:
      'Apply across 7 structured loan categories with clear document checklists, live status tracking, bilingual English & Telugu SHAP explanations, an AI financial literacy tutor, and simulated EMI schedules.',
    points: [
      'Apply for Education, Business, Personal, Home, Medical, Agriculture & Vehicle loans',
      'Encrypted document vault with PDF/image preview & missing-file alerts',
      'Explainable AI credit score + bilingual financial tutor',
    ],
    allowSignup: true,
    note: '',
  },
  {
    key: 'lender',
    title: 'LENDER',
    subtitle: 'Individual P2P & Bank / Institutional lenders',
    icon: Building2,
    description:
      'Review administrator-screened loan requests alongside advisory AI risk scores and non-sensitive documents. Issue structured offers, accept or reject with clear reasons, and trigger simulated disbursements.',
    points: [
      'Supports Individual P2P and Bank / NBFC institutional registration',
      'Admin approval gate before lending or offer actions unlock',
      'Structured offer builder, active portfolio & repayment tracking',
    ],
    allowSignup: true,
    note: '',
  },
  {
    key: 'admin',
    title: 'ADMINISTRATOR',
    subtitle: 'Platform governance & compliance officers',
    icon: ShieldCheck,
    description:
      'Oversee lender onboarding approvals, dual-sided background verifications, duplicate and fraud review queues, document audits, borrower appeals, CSV exports, and secret-stripped source archives.',
    points: [
      'Approve, reject, or request details from new lenders',
      'Manual review queue for duplicates, fraud signals & disputes',
      'Export CSV reports and downloadable project ZIP bundles',
    ],
    allowSignup: false,
    note: 'Restricted to authorized institutional accounts. Public sign-up is disabled.',
  },
  {
    key: 'auditor',
    title: 'AUDITOR',
    subtitle: 'Independent read-only verification & integrity',
    icon: Scale,
    description:
      'Inspect applications, AI assessments, verification records, IPFS metadata, audit logs, and the hash-chained blockchain explorer. Run full-chain verification and non-destructive tamper checks.',
    points: [
      'Strictly read-only access — every write request returns HTTP 403',
      'Live keccak256 blockchain explorer & tamper simulation tool',
      'Every audit inspection is automatically recorded in audit logs',
    ],
    allowSignup: false,
    note: 'Authorized read-only compliance accounts provisioned by administrators.',
  },
] as const;

const METRICS = [
  { value: '84.4%', label: 'Held-out ML accuracy', sub: 'ROC-AUC 0.9275 on 2,400 synthetic records' },
  { value: '27', label: 'Normalized tables', sub: '25 core domain + auth & config tables' },
  { value: 'AES-256-GCM', label: 'Encrypted vault', sub: 'Magic-byte checks + honest IPFS pinning' },
  { value: 'keccak256', label: 'Ledger proofs', sub: 'Genesis-chained hashes & tamper checks' },
];

const SAFEGUARDS = [
  {
    title: 'Explainable & Fair Credit Scoring',
    detail:
      'Credit risk is modeled with L2-regularized Logistic Regression using strictly financial features—never gender, age, caste, or religion. Exact linear SHAP attributions are translated into plain English and Telugu.',
  },
  {
    title: 'Credit Risk Separated from Fraud Checks',
    detail:
      'Duplicate identity references, repeated applications, and identical file hashes are routed to a separate human review queue. Shared campus or household IP addresses and devices never auto-flag fraud.',
  },
  {
    title: 'Honest Infrastructure Modes',
    detail:
      'IPFS CIDs are never fabricated—files pin to Pinata or an IPFS node when configured, and otherwise display awaiting configuration inside the encrypted vault. Unconfigured OTPs clearly display Development Mode.',
  },
  {
    title: 'Simulated Academic Sandbox',
    detail:
      'All demo balances, disbursements, and EMI repayments are simulated for academic evaluation with transactional duplicate and overpayment protection. No real funds or government IDs are stored.',
  },
];

export function HomePage() {
  const navigate = useNavigate();

  return (
    <PublicLayout>
      {/* Editorial Intro */}
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#0F766E]">
              AI • Blockchain • Financial Trust
            </p>
            <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight text-[#0B1D39] sm:text-5xl text-balance">
              Smart lending governed by explainable AI and verifiable records.
            </h1>
            <p className="mt-5 text-lg leading-relaxed text-slate-600">
              Select your role portal below to apply for financing, evaluate requests, manage governance workflows, or
              independently verify the cryptographic ledger. Every AI score supports—never replaces—human judgment.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Button variant="teal" size="lg" onClick={() => navigate('/how-it-works')}>
                Explore How It Works
                <ArrowRight className="h-4 w-4" />
              </Button>
              <Link
                to="/"
                className="text-sm font-semibold text-[#0B1D39] underline decoration-slate-300 underline-offset-4 hover:decoration-[#0F766E]"
              >
                Return to 3D Welcome View
              </Link>
            </div>
          </div>

          {/* Typographic proof strip (no heavy boxes) */}
          <div className="mt-14 grid grid-cols-2 gap-8 border-t border-slate-200 pt-8 lg:grid-cols-4">
            {METRICS.map((m) => (
              <div key={m.label}>
                <p className="font-display text-3xl font-extrabold tracking-tight text-[#0B1D39] tabular-nums">
                  {m.value}
                </p>
                <p className="mt-1 text-sm font-semibold text-[#0F766E]">{m.label}</p>
                <p className="mt-0.5 text-xs text-slate-500">{m.sub}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Four Separate Role Sections */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-2xl">
          <h2 className="font-display text-3xl font-bold tracking-tight text-[#0B1D39]">
            Choose Your TrustLend Portal
          </h2>
          <p className="mt-2 text-base text-slate-600">
            Strict role-based access control separates borrower, lender, administrator, and read-only auditor views.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {ROLES.map((role) => {
            const Icon = role.icon;
            return (
              <Card key={role.key} className="flex flex-col p-7">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="font-display text-2xl font-extrabold tracking-tight text-[#0B1D39]">
                      {role.title}
                    </h3>
                    <p className="mt-0.5 text-sm font-medium text-[#0F766E]">{role.subtitle}</p>
                  </div>
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#0B1D39] text-[#FAF3E3]">
                    <Icon className="h-6 w-6" />
                  </div>
                </div>

                <p className="mt-4 text-base leading-relaxed text-slate-600">{role.description}</p>

                <ul className="mt-5 space-y-2.5 border-t border-slate-100 pt-5 text-sm text-slate-700 flex-1">
                  {role.points.map((pt) => (
                    <li key={pt} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-7 border-t border-slate-100 pt-5">
                  {role.allowSignup ? (
                    <div className="flex flex-wrap items-center gap-3">
                      <Button variant="teal" onClick={() => navigate(`/register?role=${role.key}`)}>
                        Sign Up
                      </Button>
                      <Button variant="outline" onClick={() => navigate(`/login?role=${role.key}`)}>
                        Login
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-col items-start gap-2.5 sm:flex-row sm:items-center sm:gap-3">
                      <Button variant="primary" className="shrink-0" onClick={() => navigate(`/login?role=${role.key}`)}>
                        Login
                      </Button>
                      <span className="inline-flex items-start gap-1.5 text-xs leading-snug font-medium text-slate-500">
                        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{role.note}</span>
                      </span>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Architectural Safeguards */}
      <section className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <h2 className="font-display text-3xl font-bold tracking-tight text-[#0B1D39]">
            Built-In Trust &amp; Transparency Safeguards
          </h2>
          <div className="mt-8 divide-y divide-slate-200 border-y border-slate-200">
            {SAFEGUARDS.map((item, idx) => (
              <div key={item.title} className="grid gap-3 py-6 md:grid-cols-12 md:gap-8">
                <p className="font-mono text-sm font-semibold text-[#C8962E] md:col-span-1">0{idx + 1}</p>
                <h3 className="font-display text-lg font-bold text-[#0B1D39] md:col-span-4">{item.title}</h3>
                <p className="text-base leading-relaxed text-slate-600 md:col-span-7">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
