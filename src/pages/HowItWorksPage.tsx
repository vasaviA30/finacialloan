import { useNavigate } from 'react-router-dom';
import { PublicLayout } from '../layouts/PublicLayout';
import { Button } from '../components/ui/primitives';

const STEPS = [
  {
    num: '01',
    title: 'Registration & Contact Verification',
    actor: 'Borrower or Lender',
    detail:
      'Borrowers and Lenders (Individual P2P or Bank/Institution) sign up with email/password or Google Sign-In. Email and mobile OTP verification record expiry and attempt limits. Administrator and Auditor accounts cannot self-register.',
  },
  {
    num: '02',
    title: 'Loan Selection & Structured Application',
    actor: 'Borrower',
    detail:
      'Choose from 7 loan products (Education, Business, Personal, Home, Medical, Agriculture, Vehicle). Dynamic validation enforces amount and tenure ranges, checks for duplicate open applications, captures explicit consent, and assigns a unique TL-YYYY-XXXXXX ID.',
  },
  {
    num: '03',
    title: 'Encrypted Vault & Honest IPFS Pinning',
    actor: 'Document Center',
    detail:
      'Uploaded PDF/JPG/PNG files undergo magic-byte inspection, SHA-256 hashing, and AES-256-GCM encryption. When PINATA_JWT or IPFS_API_URL is configured, ciphertext pins to IPFS; otherwise it stays encrypted locally with an honest awaiting-configuration status. Missing required categories flag immediately and clear automatically on upload.',
  },
  {
    num: '04',
    title: 'Trained ML Scoring & Bilingual SHAP',
    actor: 'AI Engine',
    detail:
      'Our saved L2-regularized Logistic Regression model (accuracy 84.41%, ROC-AUC 0.9275) calculates default probability, a 300–900 indicative score, max safe EMI, and exact linear SHAP attributions—translated into simple English and Telugu. Protected attributes are excluded, and fraud/duplicate checks run separately.',
  },
  {
    num: '05',
    title: 'Dual-Sided Verification & Governance',
    actor: 'Administrator',
    detail:
      'Administrators approve or reject new lenders, verify documents, review duplicate/fraud manual-review queues (never auto-flagging from shared IP alone), and adjudicate borrower rejection appeals.',
  },
  {
    num: '06',
    title: 'Lender Offer, Decision & Ledger Anchor',
    actor: 'Approved Lender',
    detail:
      'Once approved by an admin, lenders inspect non-sensitive documents and advisory AI reports, then request more documents, send a structured offer, accept, or reject with a mandatory reason. Canonical keccak256 hashes anchor to the genesis-chained ledger (and optionally to TrustLendLedger.sol via JSON-RPC).',
  },
  {
    num: '07',
    title: 'Simulated Disbursement, EMI & Audit',
    actor: 'Lender, Borrower & Auditor',
    detail:
      'Triggering simulated disbursement generates a reducing-balance EMI schedule and PDF agreement (blocking duplicates). Borrowers pay simulated EMIs with duplicate and overpayment protection and download PDF receipts. Read-only Auditors verify the entire chain and test non-destructive tamper detection.',
  },
];

export function HowItWorksPage() {
  const navigate = useNavigate();

  return (
    <PublicLayout>
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#0F766E]">End-to-End Lifecycle</p>
          <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight text-[#0B1D39] sm:text-5xl text-balance">
            How TrustLend Works
          </h1>
          <p className="mt-4 max-w-3xl text-lg text-slate-600">
            Seven transparent stages connecting borrowers, verified lenders, governance administrators, and independent
            read-only auditors.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="divide-y divide-slate-200 border-y border-slate-200 bg-white rounded-xl border px-6 sm:px-8">
          {STEPS.map((step) => (
            <div key={step.num} className="grid gap-3 py-7 md:grid-cols-12 md:gap-6">
              <div className="md:col-span-2">
                <p className="font-mono text-2xl font-bold text-[#C8962E]">{step.num}</p>
                <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-[#0F766E]">{step.actor}</p>
              </div>
              <div className="md:col-span-10">
                <h2 className="font-display text-xl font-bold text-[#0B1D39]">{step.title}</h2>
                <p className="mt-2 text-base leading-relaxed text-slate-600">{step.detail}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-10 flex flex-wrap gap-4">
          <Button variant="teal" onClick={() => navigate('/register?role=borrower')}>
            Register as Borrower
          </Button>
          <Button variant="outline" onClick={() => navigate('/register?role=lender')}>
            Register as Lender
          </Button>
        </div>
      </section>
    </PublicLayout>
  );
}
