import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, EyeOff, Orbit } from 'lucide-react';
import { TrustLendLogo } from '../components/TrustLendLogo';
import { WelcomeScene3D } from '../components/WelcomeScene3D';

export function WelcomePage() {
  const navigate = useNavigate();
  const [skip3D, setSkip3D] = useState(false);

  return (
    <div className="relative flex min-h-screen w-full flex-col overflow-hidden bg-[#061224] text-white">
      {/* Interactive 3D Financial Trust Network (zero backdrop-blur overlays above canvas) */}
      <WelcomeScene3D skip3D={skip3D} />

      {/* Directional contrast scrim on left; pointer-events-none preserves drag-orbit on 3D canvas */}
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#061224]/92 via-[#061224]/58 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#061224]/95 to-transparent"
        aria-hidden="true"
      />

      {/* Top row: Brand mark + subtle Skip 3D toggle */}
      <header className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between px-6 py-6 sm:px-10">
        <TrustLendLogo variant="light" size="md" />
        <button
          type="button"
          onClick={() => setSkip3D((v) => !v)}
          className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-[#0B1D39]/90 px-3.5 py-2 text-sm font-medium text-slate-200 hover:border-[#C8962E]/70 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
        >
          {skip3D ? <Orbit className="h-4 w-4 text-[#14B8A6]" /> : <EyeOff className="h-4 w-4 text-slate-300" />}
          <span>{skip3D ? 'Enable 3D' : 'Skip 3D'}</span>
        </button>
      </header>

      {/* Main focal statement — strictly two main action buttons */}
      <main className="pointer-events-none relative z-10 mx-auto flex w-full max-w-7xl flex-1 items-center px-6 py-12 sm:px-10">
        <div className="pointer-events-auto max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#C8962E]">
            AI • Blockchain • Financial Trust
          </p>
          <h1 className="mt-4 font-display text-5xl font-extrabold leading-[1.05] tracking-tight text-white sm:text-6xl text-balance">
            WELCOME TO TRUSTLEND
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-200 sm:text-xl">
            Building a Smarter and More Secure Financial Future Through AI, Blockchain and Digital Trust.
          </p>

          <div className="mt-10 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('/home')}
              className="inline-flex h-13 items-center justify-center gap-2.5 rounded-lg bg-[#0F766E] px-7 text-base font-bold tracking-wide text-white hover:bg-[#0D9488] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14B8A6]"
            >
              <span>ENTER TRUSTLEND</span>
              <ArrowRight className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/about')}
              className="inline-flex h-13 items-center justify-center rounded-lg border border-white/30 bg-[#0B1D39]/90 px-7 text-base font-bold tracking-wide text-white hover:border-[#C8962E] hover:bg-[#132C52] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C8962E]"
            >
              ABOUT US
            </button>
          </div>
        </div>
      </main>

      {/* Quiet bottom institutional line */}
      <footer className="pointer-events-none relative z-10 mx-auto flex w-full max-w-7xl flex-col gap-1 px-6 pb-6 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-10">
        <p>Lakireddy Bali Reddy College of Engineering · Department of Computer Science and Engineering</p>
        <p>{skip3D ? '2D architectural fallback active' : 'Drag scene to inspect borrower, lender, AI, and ledger nodes'}</p>
      </footer>
    </div>
  );
}
