import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Bell,
  Eye,
  FileText,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldAlert,
  User,
  X,
} from 'lucide-react';
import { TrustLendLogo } from '../components/TrustLendLogo';
import { useAuth } from '../context/AuthContext';
import { cn } from '../lib/utils';

export interface SidebarItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export interface SidebarGroup {
  heading: string;
  items: SidebarItem[];
}

export function DashboardLayout({
  groups,
  roleLabel,
  unreadCount = 0,
  children,
}: {
  groups: SidebarGroup[];
  roleLabel: string;
  unreadCount?: number;
  children: React.ReactNode;
}) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (!user) return null;

  const base = `/${user.role}`;
  const isAuditor = user.role === 'auditor';
  const isPendingLender = user.role === 'lender' && user.lenderProfile?.approvalStatus !== 'approved';

  const handleSignOut = async () => {
    await logout();
    navigate('/home');
  };

  const navContent = (
    <div className="flex h-full flex-col bg-[#0B1D39] text-slate-200">
      <div className="flex h-[72px] items-center justify-between border-b border-white/10 px-5 shrink-0">
        <Link to={`${base}/dashboard`} onClick={() => setSidebarOpen(false)}>
          <TrustLendLogo variant="light" size="sm" />
        </Link>
        <button
          type="button"
          className="lg:hidden rounded-lg p-1.5 text-slate-300 hover:bg-white/10"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="border-b border-white/10 px-5 py-3.5 shrink-0">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#C8962E]">{roleLabel}</p>
        <p className="mt-0.5 truncate text-sm font-semibold text-white">{user.fullName}</p>
        <p className="truncate text-xs text-slate-400">{user.email}</p>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6" aria-label={`${roleLabel} navigation`}>
        {groups.map((group) => (
          <div key={group.heading}>
            <p className="px-3 mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {group.heading}
            </p>
            <ul className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      onClick={() => setSidebarOpen(false)}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                          isActive
                            ? 'bg-[#0F766E] text-white font-semibold'
                            : 'text-slate-300 hover:bg-white/10 hover:text-white',
                        )
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-3 shrink-0">
        <button
          type="button"
          onClick={handleSignOut}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F6F8FB] text-[#0B1D39]">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 sticky top-0 h-screen">{navContent}</aside>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden bg-[#061224]/70"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSidebarOpen(false);
          }}
        >
          <aside className="w-[272px] h-full">{navContent}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Authenticated Top Bar */}
        <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-[#0B1D39]"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="font-display text-base font-bold text-[#0B1D39] truncate">{roleLabel}</span>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 overflow-x-auto">
            <Link
              to={`${base}/dashboard`}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              <LayoutDashboard className="h-4 w-4" />
              <span>Dashboard</span>
            </Link>
            {(user.role === 'borrower' || user.role === 'lender') && (
              <Link
                to={`${base}/profile`}
                className="hidden md:inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                <User className="h-4 w-4" />
                <span>Profile</span>
              </Link>
            )}
            <Link
              to={`${base}/documents`}
              className="hidden md:inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              <FileText className="h-4 w-4" />
              <span>Documents</span>
            </Link>
            {(user.role === 'borrower' || user.role === 'lender') && (
              <Link
                to={`${base}/notifications`}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                <Bell className="h-4 w-4" />
                <span className="hidden sm:inline">Notifications</span>
                {unreadCount > 0 && (
                  <span className="font-mono text-xs font-bold text-[#0F766E] tabular-nums">({unreadCount})</span>
                )}
              </Link>
            )}
            {user.role === 'borrower' && (
              <Link
                to="/borrower/help"
                className="hidden xl:inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                <HelpCircle className="h-4 w-4" />
                <span>Help</span>
              </Link>
            )}
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-[#0B1D39] hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        {isAuditor && (
          <div className="border-b border-teal-200 bg-teal-50 px-4 py-2.5 text-sm font-medium text-[#0B1D39] sm:px-6 lg:px-8 flex items-center gap-2">
            <Eye className="h-4 w-4 text-[#0F766E] shrink-0" />
            <span>
              Strictly Read-Only Compliance Mode — all modification actions are disabled and every inspection is logged to the audit trail.
            </span>
          </div>
        )}

        {isPendingLender && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-medium text-amber-950 sm:px-6 lg:px-8 flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0" />
            <span>
              Account Approval Status: <strong>{user.lenderProfile?.approvalStatus?.replace('_', ' ')}</strong>. You may browse applications, but sending offers, approving loans, and simulated disbursement unlock only after Administrator approval.
            </span>
          </div>
        )}

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1360px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
