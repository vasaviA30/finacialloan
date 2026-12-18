import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { LbrceEmblem, TrustLendLogo } from '../components/TrustLendLogo';
import { Button } from '../components/ui/primitives';
import { useAuth } from '../context/AuthContext';
import { cn } from '../lib/utils';

const NAV_LINKS = [
  { to: '/home', label: 'Home' },
  { to: '/about', label: 'About Us' },
  { to: '/how-it-works', label: 'How It Works' },
  { to: '/contact', label: 'Contact' },
];

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F8FB] text-[#0B1D39]">
      {/* Strict 3-zone top bar: Logo | Nav Links | Primary Action */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
          <Link to="/home" aria-label="TrustLend Home" className="shrink-0">
            <TrustLendLogo variant="dark" size="md" />
          </Link>

          <nav className="hidden md:flex items-center gap-7" aria-label="Primary navigation">
            {NAV_LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'text-[15px] font-semibold transition-colors whitespace-nowrap shrink-0',
                    isActive ? 'text-[#0F766E]' : 'text-slate-700 hover:text-[#0B1D39]',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden md:flex items-center shrink-0">
            {user ? (
              <Button variant="teal" size="md" onClick={() => navigate(`/${user.role}/dashboard`)}>
                Dashboard
              </Button>
            ) : (
              <Button variant="primary" size="md" onClick={() => navigate('/login')}>
                Login
              </Button>
            )}
          </div>

          <button
            type="button"
            className="md:hidden inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-[#0B1D39]"
            aria-label="Toggle menu"
            onClick={() => setMobileOpen((v) => !v)}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-4 md:hidden">
            <nav className="flex flex-col gap-2">
              {NAV_LINKS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'rounded-lg px-3 py-2.5 text-base font-semibold',
                      isActive ? 'bg-slate-100 text-[#0F766E]' : 'text-slate-700 hover:bg-slate-50',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              <div className="pt-2">
                {user ? (
                  <Button
                    variant="teal"
                    className="w-full"
                    onClick={() => {
                      setMobileOpen(false);
                      navigate(`/${user.role}/dashboard`);
                    }}
                  >
                    Open Dashboard
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    className="w-full"
                    onClick={() => {
                      setMobileOpen(false);
                      navigate('/login');
                    }}
                  >
                    Login
                  </Button>
                )}
              </div>
            </nav>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-slate-200 bg-[#0B1D39] text-slate-200">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid gap-10 md:grid-cols-3">
            <div className="space-y-4">
              <TrustLendLogo variant="light" size="md" />
              <p className="text-xs font-semibold tracking-[0.18em] text-[#C8962E] uppercase">
                AI • Blockchain • Financial Trust
              </p>
              <p className="text-sm text-slate-300 leading-relaxed max-w-sm">
                Transparent, explainable, and audit-ready smart lending architecture built for academic demonstration.
                All balances, disbursements, and seeded identities are synthetic.
              </p>
            </div>

            <div>
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-white mb-4">Navigation</h2>
              <ul className="space-y-2.5 text-sm">
                <li><Link to="/" className="text-slate-300 hover:text-white">3D Welcome View</Link></li>
                {NAV_LINKS.map((item) => (
                  <li key={item.to}>
                    <Link to={item.to} className="text-slate-300 hover:text-white">
                      {item.label}
                    </Link>
                  </li>
                ))}
                <li><Link to="/login" className="text-slate-300 hover:text-white">Portal Login</Link></li>
              </ul>
            </div>

            <div className="space-y-4">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-white">Institution</h2>
              <LbrceEmblem variant="light" />
              <p className="text-xs text-slate-400">
                Mylavaram, NTR District, Andhra Pradesh · Academic Prototype (No Real Funds Transferred)
              </p>
            </div>
          </div>

          <div className="mt-10 border-t border-white/10 pt-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-400">
            <p>© {new Date().getFullYear()} TrustLend · Lakireddy Bali Reddy College of Engineering (CSE)</p>
            <p>AI scores assist human reviewers and never act as automated final lending decisions.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
