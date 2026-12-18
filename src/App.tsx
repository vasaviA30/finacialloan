import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WelcomePage } from './pages/WelcomePage';
import { HomePage } from './pages/HomePage';
import { AboutPage } from './pages/AboutPage';
import { HowItWorksPage } from './pages/HowItWorksPage';
import { ContactPage } from './pages/ContactPage';
import { ForgotPasswordPage, LoginPage, RegisterPage } from './pages/AuthPages';
import { BorrowerDashboard } from './pages/dashboards/BorrowerDashboard';
import { LenderDashboard } from './pages/dashboards/LenderDashboard';
import { AdminDashboard } from './pages/dashboards/AdminDashboard';
import { AuditorDashboard } from './pages/dashboards/AuditorDashboard';
import type { UserRole } from './types/trustlend';

function ProtectedRoute({ allowedRole, children }: { allowedRole: UserRole; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F8FB] text-[#0B1D39]">
        <p className="font-display text-base font-semibold">Loading TrustLend portal…</p>
      </div>
    );
  }
  if (!user) {
    return <Navigate to={`/login?role=${allowedRole}`} replace />;
  }
  if (user.role !== allowedRole) {
    return <Navigate to={`/${user.role}/dashboard`} replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<WelcomePage />} />
          <Route path="/home" element={<HomePage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/how-it-works" element={<HowItWorksPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />

          <Route
            path="/borrower/*"
            element={
              <ProtectedRoute allowedRole="borrower">
                <BorrowerDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/lender/*"
            element={
              <ProtectedRoute allowedRole="lender">
                <LenderDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/*"
            element={
              <ProtectedRoute allowedRole="admin">
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/auditor/*"
            element={
              <ProtectedRoute allowedRole="auditor">
                <AuditorDashboard />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
