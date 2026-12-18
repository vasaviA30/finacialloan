import { useNavigate } from 'react-router-dom';
import { PublicLayout } from '../layouts/PublicLayout';
import { LbrceEmblem } from '../components/TrustLendLogo';
import { Button, Card, InlineAlert } from '../components/ui/primitives';

export function AboutPage() {
  const navigate = useNavigate();

  return (
    <PublicLayout>
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#0F766E]">About TrustLend</p>
          <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight text-[#0B1D39] sm:text-5xl text-balance">
            Academic excellence applied to accountable digital finance.
          </h1>
          <p className="mt-5 text-lg leading-relaxed text-slate-600">
            TrustLend is an AI-powered, blockchain-backed smart lending and financial trust platform developed within
            the <strong>Department of Computer Science and Engineering</strong> at{' '}
            <strong>Lakireddy Bali Reddy College of Engineering (LBRCE)</strong>.
          </p>
          <div className="mt-8">
            <LbrceEmblem variant="dark" />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8 space-y-10">
        <div className="grid gap-6 md:grid-cols-2">
          <Card className="p-7">
            <h2 className="font-display text-2xl font-bold text-[#0B1D39]">Our Mission</h2>
            <p className="mt-3 text-base leading-relaxed text-slate-600">
              Conventional lending pipelines often obscure why an applicant received a score or decision, while leaving
              borrowers without guidance in their preferred language. TrustLend combines interpretable machine learning,
              bilingual financial education (English &amp; Telugu), encrypted document handling, and tamper-evident
              cryptographic logs so every participant can audit the process clearly.
            </p>
          </Card>

          <Card className="p-7">
            <h2 className="font-display text-2xl font-bold text-[#0B1D39]">Architecture Summary</h2>
            <ul className="mt-3 space-y-2.5 text-base text-slate-600">
              <li>• React 19, TypeScript, Vite, Tailwind CSS, React Three Fiber &amp; Recharts</li>
              <li>• Express &amp; Drizzle ORM backed by 25 core PostgreSQL tables (plus standalone FastAPI &amp; Supabase SQL bundles)</li>
              <li>• L2-regularized Logistic Regression model with exact linear SHAP attributions</li>
              <li>• AES-256-GCM vault with magic-byte checks and optional Pinata / IPFS pinning</li>
              <li>• EVM-compatible <span className="font-mono text-sm">keccak256</span> hash-chained ledger and <span className="font-mono text-sm">TrustLendLedger.sol</span></li>
            </ul>
          </Card>
        </div>

        <InlineAlert tone="info" title="Synthetic Academic Demonstration Notice">
          TrustLend is an academic and hackathon prototype. All monetary balances, simulated disbursements, EMI
          repayments, and pre-seeded borrower or lender records are synthetic. No real currency is transferred, and no
          real government identity numbers (such as Aadhaar, PAN, or passport numbers) should be uploaded.
        </InlineAlert>

        <div className="flex flex-wrap items-center gap-4">
          <Button variant="teal" onClick={() => navigate('/home')}>
            Enter TrustLend Portals
          </Button>
          <Button variant="outline" onClick={() => navigate('/how-it-works')}>
            Read Workflow Guide
          </Button>
        </div>
      </section>
    </PublicLayout>
  );
}
