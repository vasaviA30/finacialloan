import React, { useEffect, useState } from 'react';
import { CheckCircle2, Mail, Phone, Save } from 'lucide-react';
import {
  Button,
  Card,
  InlineAlert,
  Input,
  Label,
  PageHeader,
  ProgressBar,
  Select,
  StatusText,
} from '../ui/primitives';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../lib/api';
import { formatDate, formatINR } from '../../lib/utils';
import type { AuthUser } from '../../types/trustlend';

export function ProfileAndVerification({ editable = false }: { editable?: boolean }) {
  const { user, setUserDirect, initialVerificationNotice, clearVerificationNotice } = useAuth();
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    address: '',
    occupation: '',
    employmentType: 'Student',
    employerName: '',
    employmentDurationMonths: 0,
    annualIncome: 0,
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // OTP state
  const [otpChannel, setOtpChannel] = useState<'email' | 'phone' | null>(null);
  const [otpBanner, setOtpBanner] = useState<{ message: string; devCode?: string; devMode?: boolean } | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    setForm({
      fullName: user.fullName,
      phone: user.phone,
      address: user.address,
      occupation: user.occupation,
      employmentType: user.borrowerProfile?.employmentType ?? 'Student',
      employerName: user.borrowerProfile?.employerName ?? '',
      employmentDurationMonths: user.borrowerProfile?.employmentDurationMonths ?? 0,
      annualIncome: Number(user.borrowerProfile?.annualIncome ?? 0),
    });
  }, [user]);

  useEffect(() => {
    if (initialVerificationNotice) {
      setOtpChannel(initialVerificationNotice.channel);
      setOtpBanner(initialVerificationNotice);
    }
  }, [initialVerificationNotice]);

  if (!user) return null;

  const isEmailVerified = user.emailVerifiedStatus.startsWith('verified');
  const isPhoneVerified = user.phoneVerifiedStatus.startsWith('verified');

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/profile', {
        method: 'PUT',
        body: form,
      });
      setUserDirect(res.user);
      setMessage('Profile updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const sendOtp = async (channel: 'email' | 'phone') => {
    setOtpBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await apiFetch<{ message: string; devCode?: string; devMode: boolean }>(
        '/api/auth/verification/send',
        { method: 'POST', body: { channel } },
      );
      setOtpChannel(channel);
      setOtpBanner(res);
      setOtpCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : `Unable to send ${channel} verification code.`);
    } finally {
      setOtpBusy(false);
    }
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpChannel) return;
    setOtpBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ user: AuthUser; status: string }>('/api/auth/verification/verify', {
        method: 'POST',
        body: { channel: otpChannel, code: otpCode.trim() },
      });
      setUserDirect(res.user);
      setMessage(`${otpChannel === 'phone' ? 'Mobile number' : 'Email'} verified (${res.status.replace('_', ' ')}).`);
      setOtpChannel(null);
      setOtpBanner(null);
      setOtpCode('');
      clearVerificationNotice();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setOtpBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={editable ? 'Update Profile & Verification' : 'My Profile'}
        description="Manage your contact details, synthetic profile metadata, and email/mobile OTP verification."
      />

      {message && <InlineAlert tone="success">{message}</InlineAlert>}
      {error && <InlineAlert tone="error">{error}</InlineAlert>}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-5">
          <Card className="p-6 space-y-5">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#0B1D39] font-display text-xl font-bold text-[#FAF3E3]">
                {user.avatarInitials}
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-xl font-bold text-[#0B1D39] truncate">{user.fullName}</h2>
                <p className="text-sm text-slate-600 truncate">@{user.username} · {user.role.toUpperCase()}</p>
                <p className="text-xs text-slate-500">Joined {formatDate(user.createdAt)}</p>
              </div>
            </div>

            <div className="space-y-1.5 border-t border-slate-200 pt-4">
              <div className="flex justify-between text-sm font-semibold">
                <span>Profile Completion</span>
                <span className="font-mono text-[#0F766E] tabular-nums">{user.profileCompletion}%</span>
              </div>
              <ProgressBar value={user.profileCompletion} label="Profile completion" />
            </div>

            <dl className="divide-y divide-slate-200 border-t border-slate-200 text-sm">
              <div className="flex items-center justify-between py-3 gap-2">
                <dt className="text-slate-600">Account Status</dt>
                <dd><StatusText status={user.accountStatus} /></dd>
              </div>
              <div className="flex items-center justify-between py-3 gap-2">
                <dt className="text-slate-600">Email Verification</dt>
                <dd><StatusText status={user.emailVerifiedStatus} /></dd>
              </div>
              <div className="flex items-center justify-between py-3 gap-2">
                <dt className="text-slate-600">Mobile Verification</dt>
                <dd><StatusText status={user.phoneVerifiedStatus} /></dd>
              </div>
              <div className="flex items-center justify-between py-3 gap-2">
                <dt className="text-slate-600">Identity Review</dt>
                <dd><StatusText status={user.identityVerifiedStatus} /></dd>
              </div>
              {user.borrowerProfile && (
                <div className="flex items-center justify-between py-3 gap-2">
                  <dt className="text-slate-600">Synthetic ID Ref</dt>
                  <dd className="font-mono text-xs font-semibold text-[#0B1D39]">{user.borrowerProfile.syntheticIdRef}</dd>
                </div>
              )}
              {user.lenderProfile && (
                <>
                  <div className="flex items-center justify-between py-3 gap-2">
                    <dt className="text-slate-600">Admin Approval</dt>
                    <dd><StatusText status={user.lenderProfile.approvalStatus} /></dd>
                  </div>
                  <div className="flex items-center justify-between py-3 gap-2">
                    <dt className="text-slate-600">Available Demo Balance</dt>
                    <dd className="font-mono font-bold text-[#0B1D39] tabular-nums">
                      {formatINR(user.lenderProfile.availableDemoBalance)}
                    </dd>
                  </div>
                </>
              )}
            </dl>
          </Card>

          {/* Email & Phone OTP Verification Card */}
          <Card className="p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-[#0B1D39]">Contact Verification (OTP)</h3>
            <p className="text-sm text-slate-600">
              Codes expire after 10 minutes with a maximum of 5 attempts. When SMS/SMTP providers are unconfigured, codes
              are displayed honestly in Development Mode.
            </p>
            <div className="flex flex-wrap gap-2.5">
              <Button variant="outline" size="sm" disabled={otpBusy || isEmailVerified} onClick={() => void sendOtp('email')}>
                <Mail className="h-4 w-4 text-[#0F766E]" />
                {isEmailVerified ? 'Email Verified' : 'Send Email Code'}
              </Button>
              <Button variant="outline" size="sm" disabled={otpBusy || isPhoneVerified} onClick={() => void sendOtp('phone')}>
                <Phone className="h-4 w-4 text-[#0F766E]" />
                {isPhoneVerified ? 'Mobile Verified' : 'Send Mobile OTP'}
              </Button>
            </div>

            {otpChannel && otpBanner && (
              <form onSubmit={verifyOtp} className="space-y-3 border-t border-slate-200 pt-4">
                <InlineAlert tone="warning" title={otpBanner.devMode ? 'Development Mode Code' : 'Verification Sent'}>
                  {otpBanner.message}
                  {otpBanner.devCode && (
                    <p className="mt-1.5 font-mono text-lg font-bold tracking-widest text-[#0B1D39]">
                      {otpBanner.devCode}
                    </p>
                  )}
                </InlineAlert>
                <div className="flex gap-2">
                  <Input
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder={`Enter 6-digit ${otpChannel} code`}
                    maxLength={6}
                    required
                  />
                  <Button type="submit" variant="teal" disabled={otpBusy}>
                    <CheckCircle2 className="h-4 w-4" />
                    Verify
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>

        <div className="lg:col-span-7">
          <Card className="p-6">
            <h2 className="font-display text-xl font-bold text-[#0B1D39] mb-4">
              {editable ? 'Edit Personal & Financial Details' : 'Account Details'}
            </h2>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="pf-name">Full Name</Label>
                  <Input
                    id="pf-name"
                    disabled={!editable}
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="pf-email">Email (Read-Only)</Label>
                  <Input id="pf-email" disabled value={user.email} />
                </div>
                <div>
                  <Label htmlFor="pf-phone">Mobile Number</Label>
                  <Input
                    id="pf-phone"
                    disabled={!editable}
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="pf-occ">Occupation</Label>
                  <Input
                    id="pf-occ"
                    disabled={!editable}
                    value={form.occupation}
                    onChange={(e) => setForm({ ...form, occupation: e.target.value })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="pf-addr">Address</Label>
                  <Input
                    id="pf-addr"
                    disabled={!editable}
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                  />
                </div>
              </div>

              {user.role === 'borrower' && (
                <div className="grid gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="pf-emp-type">Employment Type</Label>
                    <Select
                      id="pf-emp-type"
                      disabled={!editable}
                      value={form.employmentType}
                      onChange={(e) => setForm({ ...form, employmentType: e.target.value })}
                    >
                      <option>Student</option>
                      <option>Salaried</option>
                      <option>Self-Employed</option>
                      <option>Business Owner</option>
                      <option>Agriculture</option>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="pf-employer">Employer / Institution</Label>
                    <Input
                      id="pf-employer"
                      disabled={!editable}
                      value={form.employerName}
                      onChange={(e) => setForm({ ...form, employerName: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label htmlFor="pf-emp-dur">Duration (Months)</Label>
                    <Input
                      id="pf-emp-dur"
                      type="number"
                      min={0}
                      disabled={!editable}
                      value={form.employmentDurationMonths}
                      onChange={(e) => setForm({ ...form, employmentDurationMonths: Number(e.target.value) })}
                    />
                  </div>
                  <div>
                    <Label htmlFor="pf-income">Annual Income (₹)</Label>
                    <Input
                      id="pf-income"
                      type="number"
                      min={0}
                      disabled={!editable}
                      value={form.annualIncome}
                      onChange={(e) => setForm({ ...form, annualIncome: Number(e.target.value) })}
                    />
                  </div>
                </div>
              )}

              {user.organization && (
                <div className="border-t border-slate-200 pt-4 text-sm space-y-1.5">
                  <p className="font-display text-base font-bold text-[#0B1D39]">Registered Organization</p>
                  <p className="text-slate-700">{user.organization.name} ({user.organization.institutionType})</p>
                  <p className="font-mono text-xs text-slate-600">Reg #: {user.organization.registrationNumber}</p>
                  <p className="text-slate-600">Representative: {user.organization.representativeName}</p>
                </div>
              )}

              {editable && (
                <div className="flex justify-end pt-2">
                  <Button type="submit" variant="teal" disabled={saving}>
                    <Save className="h-4 w-4" />
                    {saving ? 'Saving…' : 'Save Changes'}
                  </Button>
                </div>
              )}
            </form>
          </Card>
        </div>
      </div>
    </div>
  );
}
