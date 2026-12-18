import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { KeyRound, Lock, ShieldCheck, Sparkles } from 'lucide-react';
import { PublicLayout } from '../layouts/PublicLayout';
import {
  Button,
  Card,
  InlineAlert,
  Input,
  Label,
  Modal,
  SegmentedTabs,
  Select,
} from '../components/ui/primitives';
import { useAuth } from '../context/AuthContext';
import { ApiError, apiFetch } from '../lib/api';
import type { UserRole } from '../types/trustlend';

interface BootstrapStatus {
  adminEmailHint: string;
  auditorEmailHint: string;
  adminNeedsClaim: boolean;
  auditorNeedsClaim: boolean;
  adminEnvConfigured: boolean;
  auditorEnvConfigured: boolean;
}

const VALID_ROLES: UserRole[] = ['borrower', 'lender', 'admin', 'auditor'];

function GoogleOnboardingModal() {
  const { pendingGoogle, completeGoogleOnboarding, cancelGoogleOnboarding } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState<'borrower' | 'lender'>('borrower');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [occupation, setOccupation] = useState('');
  const [lenderCategory, setLenderCategory] = useState<'individual' | 'institution'>('individual');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (pendingGoogle) setFullName(pendingGoogle.fullName);
  }, [pendingGoogle]);

  if (!pendingGoogle) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const user = await completeGoogleOnboarding({
        role,
        fullName: fullName.trim() || pendingGoogle.fullName,
        phone: phone.trim(),
        address: address.trim(),
        occupation: occupation.trim(),
        lenderCategory: role === 'lender' ? lenderCategory : undefined,
      });
      navigate(`/${user.role}/dashboard`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to finish Google account setup.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => void cancelGoogleOnboarding()}
      title="Complete Your TrustLend Profile"
      subtitle={`Signed in with Google as ${pendingGoogle.email}. Select a public role to continue.`}
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <InlineAlert tone="error">{error}</InlineAlert>}
        <div>
          <Label>Account Role (Borrower or Lender only)</Label>
          <SegmentedTabs
            value={role}
            onChange={setRole}
            options={[
              { value: 'borrower', label: 'Borrower' },
              { value: 'lender', label: 'Lender' },
            ]}
          />
          <p className="mt-1 text-xs text-slate-500">
            Administrator and Auditor accounts cannot be self-assigned during onboarding.
          </p>
        </div>
        {role === 'lender' && (
          <div>
            <Label htmlFor="go-lcat">Lender Category</Label>
            <Select
              id="go-lcat"
              value={lenderCategory}
              onChange={(e) => setLenderCategory(e.target.value as 'individual' | 'institution')}
            >
              <option value="individual">Individual (Peer-to-Peer)</option>
              <option value="institution">Bank / Financial Institution</option>
            </Select>
          </div>
        )}
        <div>
          <Label htmlFor="go-name">Full Name</Label>
          <Input id="go-name" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="go-phone">Mobile Number</Label>
            <Input id="go-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 9876543210" />
          </div>
          <div>
            <Label htmlFor="go-occ">Occupation</Label>
            <Input id="go-occ" value={occupation} onChange={(e) => setOccupation(e.target.value)} placeholder="Student / Engineer" />
          </div>
        </div>
        <div>
          <Label htmlFor="go-addr">Address</Label>
          <Input id="go-addr" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="City, State" />
        </div>
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline" onClick={() => void cancelGoogleOnboarding()} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" variant="teal" disabled={submitting}>
            {submitting ? 'Creating Account…' : 'Continue to Dashboard'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function LoginPage() {
  const [params, setParams] = useSearchParams();
  const initialRole = VALID_ROLES.includes(params.get('role') as UserRole)
    ? (params.get('role') as UserRole)
    : 'borrower';

  const { user, login, claimPrivileged, loginWithGoogle } = useAuth();
  const navigate = useNavigate();

  const [role, setRole] = useState<UserRole>(initialRole);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [bootstrap, setBootstrap] = useState<BootstrapStatus | null>(null);
  const [claimEmail, setClaimEmail] = useState('');
  const [claimPass, setClaimPass] = useState('');
  const [claimConfirm, setClaimConfirm] = useState('');

  useEffect(() => {
    if (user) {
      navigate(`/${user.role}/dashboard`, { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    let active = true;
    apiFetch<BootstrapStatus>('/api/auth/bootstrap-status', { tokenOverride: null })
      .then((data) => {
        if (active) setBootstrap(data);
      })
      .catch(() => {
        // non-blocking
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (role === 'admin' && bootstrap?.adminEmailHint) setClaimEmail(bootstrap.adminEmailHint);
    if (role === 'auditor' && bootstrap?.auditorEmailHint) setClaimEmail(bootstrap.auditorEmailHint);
  }, [role, bootstrap]);

  const handleRoleChange = (next: UserRole) => {
    setRole(next);
    setError(null);
    setParams({ role: next });
  };

  const needsClaim =
    (role === 'admin' && bootstrap?.adminNeedsClaim) || (role === 'auditor' && bootstrap?.auditorNeedsClaim);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const signedIn = await login(identifier, password, role);
      navigate(`/${signedIn.role}/dashboard`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  };

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (role !== 'admin' && role !== 'auditor') return;
    setError(null);
    setBusy(true);
    try {
      const signedIn = await claimPrivileged(role, claimEmail, claimPass, claimConfirm);
      navigate(`/${signedIn.role}/dashboard`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to claim privileged account.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await loginWithGoogle();
      if (res.status === 'authenticated') {
        navigate(`/${res.user.role}/dashboard`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <GoogleOnboardingModal />
      <section className="mx-auto max-w-xl px-4 py-14 sm:px-6">
        <div className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#0F766E]">Secure Portal Access</p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-[#0B1D39]">
            Sign in to TrustLend
          </h1>
          <p className="mt-2 text-base text-slate-600">
            Select your role portal and authenticate with your credentials or Google Sign-In.
          </p>
        </div>

        <Card className="p-7">
          <div className="mb-6">
            <Label>Portal Role</Label>
            <SegmentedTabs
              value={role}
              onChange={handleRoleChange}
              className="w-full justify-between"
              options={[
                { value: 'borrower', label: 'Borrower' },
                { value: 'lender', label: 'Lender' },
                { value: 'admin', label: 'Administrator' },
                { value: 'auditor', label: 'Auditor' },
              ]}
            />
          </div>

          {error && (
            <InlineAlert tone="error" className="mb-5">
              {error}
            </InlineAlert>
          )}

          {role === 'admin' && (
            <InlineAlert tone="info" title="Authorized Administrator Portal" className="mb-5">
              Public sign-up is disabled. Sign in with Google using the configured administrator email
              {bootstrap?.adminEmailHint ? ` (${bootstrap.adminEmailHint})` : ''}, or use your password below.
            </InlineAlert>
          )}

          {role === 'auditor' && (
            <InlineAlert tone="info" title="Read-Only Compliance Auditor Portal" className="mb-5">
              Auditor accounts are strictly read-only and provisioned by administrators
              {bootstrap?.auditorEmailHint ? ` (default email: ${bootstrap.auditorEmailHint})` : ''}.
            </InlineAlert>
          )}

          {needsClaim && (role === 'admin' || role === 'auditor') ? (
            <form onSubmit={handleClaim} className="space-y-4">
              <InlineAlert tone="warning" title={`First-Run ${role === 'admin' ? 'Administrator' : 'Auditor'} Setup`}>
                No password is set yet for this privileged account. Choose a strong password (10+ characters) below.
                This one-time setup form locks immediately after completion.
              </InlineAlert>
              <div>
                <Label htmlFor="claim-email">Authorized Email</Label>
                <Input
                  id="claim-email"
                  type="email"
                  value={claimEmail}
                  onChange={(e) => setClaimEmail(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label htmlFor="claim-pass">Set Strong Password</Label>
                <Input
                  id="claim-pass"
                  type="password"
                  minLength={10}
                  value={claimPass}
                  onChange={(e) => setClaimPass(e.target.value)}
                  placeholder="Minimum 10 characters"
                  required
                />
              </div>
              <div>
                <Label htmlFor="claim-confirm">Confirm Password</Label>
                <Input
                  id="claim-confirm"
                  type="password"
                  minLength={10}
                  value={claimConfirm}
                  onChange={(e) => setClaimConfirm(e.target.value)}
                  required
                />
              </div>
              <Button type="submit" variant="primary" className="w-full" disabled={busy}>
                <KeyRound className="h-4 w-4" />
                {busy ? 'Activating Account…' : `Claim ${role === 'admin' ? 'Administrator' : 'Auditor'} Account`}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <Label htmlFor="login-ident">Email or Username</Label>
                <Input
                  id="login-ident"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={
                    role === 'admin' && bootstrap?.adminEmailHint
                      ? bootstrap.adminEmailHint
                      : role === 'auditor' && bootstrap?.auditorEmailHint
                        ? bootstrap.auditorEmailHint
                        : 'you@example.com or username'
                  }
                  autoComplete="username"
                  required
                />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="login-pass">Password</Label>
                  {(role === 'borrower' || role === 'lender') && (
                    <Link to="/forgot-password" className="text-sm font-medium text-[#0F766E] hover:underline mb-1.5">
                      Forgot password?
                    </Link>
                  )}
                </div>
                <Input
                  id="login-pass"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </div>
              <Button type="submit" variant="teal" className="w-full" disabled={busy}>
                <Lock className="h-4 w-4" />
                {busy ? 'Signing in…' : `Sign In as ${role.charAt(0).toUpperCase() + role.slice(1)}`}
              </Button>
            </form>
          )}

          {role !== 'auditor' && (
            <>
              <div className="my-6 flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <div className="h-px flex-1 bg-slate-200" />
                <span>Or continue with</span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>
              <Button variant="outline" className="w-full" onClick={() => void handleGoogle()} disabled={busy}>
                <ShieldCheck className="h-4 w-4 text-[#0F766E]" />
                Sign in with Google
              </Button>
            </>
          )}

          <div className="mt-6 border-t border-slate-100 pt-5 text-center text-sm text-slate-600">
            {role === 'borrower' || role === 'lender' ? (
              <>
                New to TrustLend?{' '}
                <Link to={`/register?role=${role}`} className="font-semibold text-[#0F766E] hover:underline">
                  Create a {role} account
                </Link>
              </>
            ) : (
              <span className="text-slate-500">
                Password session tokens are kept strictly in browser memory (never saved in localStorage).
              </span>
            )}
          </div>
        </Card>
      </section>
    </PublicLayout>
  );
}

const registerFormSchema = z
  .object({
    role: z.enum(['borrower', 'lender']),
    fullName: z.string().trim().min(2, 'Full name is required'),
    username: z
      .string()
      .trim()
      .min(3, 'Username must be at least 3 characters')
      .regex(/^[a-zA-Z0-9_.-]+$/, 'Letters, numbers, dots, underscores, or hyphens only'),
    email: z.string().trim().email('Valid email address required'),
    phone: z.string().trim().min(8, 'Valid mobile number required'),
    address: z.string().trim().min(4, 'Address is required'),
    occupation: z.string().trim().min(2, 'Occupation is required'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    confirmPassword: z.string(),
    lenderCategory: z.enum(['individual', 'institution']).optional(),
    institutionName: z.string().optional(),
    registrationNumber: z.string().optional(),
    representativeName: z.string().optional(),
    institutionType: z.string().optional(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

export function RegisterPage() {
  const [params, setParams] = useSearchParams();
  const requestedRole = params.get('role');
  const blockedPrivileged = requestedRole === 'admin' || requestedRole === 'auditor';
  const [role, setRole] = useState<'borrower' | 'lender'>(requestedRole === 'lender' ? 'lender' : 'borrower');
  const [lenderCategory, setLenderCategory] = useState<'individual' | 'institution'>('individual');

  const [form, setForm] = useState({
    fullName: '',
    username: '',
    email: '',
    phone: '',
    address: '',
    occupation: '',
    password: '',
    confirmPassword: '',
    institutionName: '',
    registrationNumber: '',
    representativeName: '',
    institutionType: 'Bank / NBFC',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { user, register, loginWithGoogle } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (user) navigate(`/${user.role}/dashboard`, { replace: true });
  }, [user, navigate]);

  const fillSyntheticSample = () => {
    const suffix = Math.floor(1000 + Math.random() * 9000);
    if (role === 'borrower') {
      setForm({
        ...form,
        fullName: `Ananya Rao ${suffix}`,
        username: `ananya_${suffix}`,
        email: `ananya.${suffix}@example.edu.in`,
        phone: `+91 98480${suffix}1`,
        address: 'LBRCE Hostel Block B, Mylavaram, AP',
        occupation: 'B.Tech CSE Student',
        password: '',
        confirmPassword: '',
      });
    } else {
      setForm({
        ...form,
        fullName: `Karthik Varma ${suffix}`,
        username: `karthik_lnd_${suffix}`,
        email: `karthik.lender.${suffix}@example.com`,
        phone: `+91 97010${suffix}2`,
        address: 'MG Road, Vijayawada, AP',
        occupation: 'Credit Officer',
        institutionName: lenderCategory === 'institution' ? `Krishna Valley Credit Co-op ${suffix}` : '',
        registrationNumber: lenderCategory === 'institution' ? `SYN-REG-${suffix}` : '',
        representativeName: lenderCategory === 'institution' ? `Karthik Varma ${suffix}` : '',
        password: '',
        confirmPassword: '',
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const payload = {
      ...form,
      role,
      lenderCategory: role === 'lender' ? lenderCategory : undefined,
    };
    const parsed = registerFormSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please review the highlighted fields.');
      return;
    }
    setBusy(true);
    try {
      const created = await register(payload);
      navigate(`/${created.role}/dashboard`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <GoogleOnboardingModal />
      <section className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#0F766E]">Public Registration</p>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-[#0B1D39]">
              Create a TrustLend Account
            </h1>
            <p className="mt-1.5 text-base text-slate-600">
              Use synthetic demo details. Email and mobile OTP verification runs in Development Mode when SMS/SMTP is unconfigured.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={fillSyntheticSample}>
            <Sparkles className="h-4 w-4 text-[#B4831D]" />
            Fill Sample Details
          </Button>
        </div>

        {blockedPrivileged && (
          <InlineAlert tone="warning" title="Restricted Role" className="mb-6">
            Public registration is disabled for Administrator and Auditor accounts.{' '}
            <Link to={`/login?role=${requestedRole}`} className="font-semibold underline">
              Go to the authorized login page
            </Link>
            .
          </InlineAlert>
        )}

        <Card className="p-7">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <SegmentedTabs
              value={role}
              onChange={(next) => {
                setRole(next);
                setParams({ role: next });
                setError(null);
              }}
              options={[
                { value: 'borrower', label: 'Borrower Account' },
                { value: 'lender', label: 'Lender Account' },
              ]}
            />
            {role === 'lender' && (
              <span className="text-xs font-medium text-amber-800">Requires Administrator approval after sign-up</span>
            )}
          </div>

          {error && (
            <InlineAlert tone="error" className="mb-5">
              {error}
            </InlineAlert>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {role === 'lender' && (
              <div className="border-b border-slate-200 pb-4">
                <Label>Lender Type</Label>
                <SegmentedTabs
                  value={lenderCategory}
                  onChange={setLenderCategory}
                  options={[
                    { value: 'individual', label: 'Individual (P2P)' },
                    { value: 'institution', label: 'Bank / Financial Institution' },
                  ]}
                />
                {lenderCategory === 'institution' && (
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="inst-name">Institution Name</Label>
                      <Input
                        id="inst-name"
                        value={form.institutionName}
                        onChange={(e) => setForm({ ...form, institutionName: e.target.value })}
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="inst-reg">Registration Number (Synthetic)</Label>
                      <Input
                        id="inst-reg"
                        value={form.registrationNumber}
                        onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })}
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="inst-rep">Authorized Representative</Label>
                      <Input
                        id="inst-rep"
                        value={form.representativeName}
                        onChange={(e) => setForm({ ...form, representativeName: e.target.value })}
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="inst-type">Institution Type</Label>
                      <Select
                        id="inst-type"
                        value={form.institutionType}
                        onChange={(e) => setForm({ ...form, institutionType: e.target.value })}
                      >
                        <option>Bank / NBFC</option>
                        <option>Credit Cooperative</option>
                        <option>Microfinance Institution</option>
                        <option>Campus Education Fund</option>
                      </Select>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="reg-name">Full Name</Label>
                <Input id="reg-name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required />
              </div>
              <div>
                <Label htmlFor="reg-user">Username</Label>
                <Input id="reg-user" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required />
              </div>
              <div>
                <Label htmlFor="reg-email">Email Address</Label>
                <Input id="reg-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
              </div>
              <div>
                <Label htmlFor="reg-phone">Mobile Number</Label>
                <Input id="reg-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
              </div>
              <div>
                <Label htmlFor="reg-occ">Occupation</Label>
                <Input id="reg-occ" value={form.occupation} onChange={(e) => setForm({ ...form, occupation: e.target.value })} required />
              </div>
              <div>
                <Label htmlFor="reg-addr">Address</Label>
                <Input id="reg-addr" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} required />
              </div>
              <div>
                <Label htmlFor="reg-pass">Password (min 8 chars)</Label>
                <Input id="reg-pass" type="password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
              </div>
              <div>
                <Label htmlFor="reg-cpass">Confirm Password</Label>
                <Input id="reg-cpass" type="password" minLength={8} value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} required />
              </div>
            </div>

            <Button type="submit" variant="teal" className="w-full" disabled={busy}>
              {busy ? 'Creating Account…' : `Register as ${role === 'borrower' ? 'Borrower' : 'Lender'}`}
            </Button>
          </form>

          <div className="my-5 flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <div className="h-px flex-1 bg-slate-200" />
            <span>Or</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <Button
            variant="outline"
            className="w-full"
            disabled={busy}
            onClick={async () => {
              setError(null);
              try {
                const res = await loginWithGoogle();
                if (res.status === 'authenticated') navigate(`/${res.user.role}/dashboard`);
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
              }
            }}
          >
            <ShieldCheck className="h-4 w-4 text-[#0F766E]" />
            Continue with Google
          </Button>

          <p className="mt-5 text-center text-sm text-slate-600">
            Already registered?{' '}
            <Link to={`/login?role=${role}`} className="font-semibold text-[#0F766E] hover:underline">
              Sign in here
            </Link>
          </p>
        </Card>
      </section>
    </PublicLayout>
  );
}

export function ForgotPasswordPage() {
  const [step, setStep] = useState<'request' | 'reset' | 'done'>('request');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [devNotice, setDevNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string; devCode?: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: { email },
        tokenOverride: null,
      });
      setDevNotice(res.devCode ? `${res.message} Code: ${res.devCode}` : res.message);
      setStep('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to request reset code.');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: { email, code, newPassword },
        tokenOverride: null,
      });
      setStep('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <section className="mx-auto max-w-md px-4 py-16">
        <Card className="p-7">
          <h1 className="font-display text-2xl font-bold text-[#0B1D39]">Reset Password</h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Available for Borrower and Lender password accounts. Privileged Admin/Auditor resets are handled via server config.
          </p>

          {error && <InlineAlert tone="error" className="mt-4">{error}</InlineAlert>}
          {devNotice && step === 'reset' && (
            <InlineAlert tone="warning" title="Development Mode Reset Code" className="mt-4">
              {devNotice}
            </InlineAlert>
          )}

          {step === 'request' && (
            <form onSubmit={handleRequest} className="mt-5 space-y-4">
              <div>
                <Label htmlFor="fp-email">Registered Email</Label>
                <Input id="fp-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </div>
              <Button type="submit" variant="teal" className="w-full" disabled={busy}>
                {busy ? 'Preparing Code…' : 'Send Reset Code'}
              </Button>
            </form>
          )}

          {step === 'reset' && (
            <form onSubmit={handleReset} className="mt-5 space-y-4">
              <div>
                <Label htmlFor="fp-code">6-Digit Code</Label>
                <Input id="fp-code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={6} required />
              </div>
              <div>
                <Label htmlFor="fp-new">New Password</Label>
                <Input id="fp-new" type="password" minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
              </div>
              <Button type="submit" variant="teal" className="w-full" disabled={busy}>
                {busy ? 'Updating…' : 'Update Password'}
              </Button>
            </form>
          )}

          {step === 'done' && (
            <InlineAlert tone="success" title="Password Updated" className="mt-5">
              Your password has been updated and prior sessions revoked.{' '}
              <Link to="/login" className="font-semibold underline">
                Sign in now
              </Link>
              .
            </InlineAlert>
          )}
        </Card>
      </section>
    </PublicLayout>
  );
}
