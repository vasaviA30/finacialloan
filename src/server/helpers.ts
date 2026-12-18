import { eq, inArray, ne, and } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  duplicateDetectionRecords,
  fraudAssessments,
  loanApplications,
  loanDocuments,
  notifications,
  profiles,
  repaymentSchedules,
  userRoles,
} from '../db/schema.ts';
import { maskEmail, maskPhone } from './crypto.ts';

export async function logAudit(params: {
  actorId?: string | null;
  actorEmail: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    await db.insert(auditLogs).values({
      actorId: params.actorId ?? null,
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId,
      metadata: params.metadata ?? {},
    });
  } catch (err) {
    console.error('Failed to persist audit log:', err);
  }
}

export async function sendNotification(params: {
  userId: string;
  targetRole: string;
  category: string;
  title: string;
  message: string;
  linkPath?: string;
}) {
  try {
    await db.insert(notifications).values({
      userId: params.userId,
      targetRole: params.targetRole,
      category: params.category,
      title: params.title,
      message: params.message,
      linkPath: params.linkPath ?? null,
    });
  } catch (err) {
    console.error('Failed to persist notification:', err);
  }
}

export async function notifyRole(params: {
  role: 'admin' | 'auditor' | 'lender';
  category: string;
  title: string;
  message: string;
  linkPath?: string;
}) {
  try {
    const recipients = await db
      .select({ userId: userRoles.userId })
      .from(userRoles)
      .where(eq(userRoles.role, params.role));
    if (recipients.length === 0) return;
    await db.insert(notifications).values(
      recipients.map((r) => ({
        userId: r.userId,
        targetRole: params.role,
        category: params.category,
        title: params.title,
        message: params.message,
        linkPath: params.linkPath ?? null,
      })),
    );
  } catch (err) {
    console.error('Failed to notify role:', err);
  }
}

export function computeProfileCompletion(p: {
  fullName?: string;
  username?: string;
  email?: string;
  phone?: string;
  address?: string;
  occupation?: string;
  emailVerifiedStatus?: string;
  phoneVerifiedStatus?: string;
  identityVerifiedStatus?: string;
}): number {
  let score = 0;
  if (p.fullName?.trim()) score += 12;
  if (p.username?.trim()) score += 8;
  if (p.email?.trim()) score += 10;
  if (p.phone?.trim()) score += 12;
  if (p.address?.trim()) score += 14;
  if (p.occupation?.trim()) score += 12;
  if (p.emailVerifiedStatus && p.emailVerifiedStatus !== 'unverified') score += 12;
  if (p.phoneVerifiedStatus && p.phoneVerifiedStatus !== 'unverified') score += 10;
  if (p.identityVerifiedStatus === 'verified') score += 10;
  return Math.min(100, score);
}

export function buildInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function buildAmortizationSchedule(params: {
  applicationId: string;
  principal: number;
  annualRatePct: number;
  tenureMonths: number;
  startDate?: Date;
}) {
  const { applicationId, principal, annualRatePct, tenureMonths } = params;
  const start = params.startDate ? new Date(params.startDate) : new Date();
  const monthlyRate = annualRatePct / 12 / 100;
  const factor = Math.pow(1 + monthlyRate, tenureMonths);
  const rawEmi =
    monthlyRate === 0 ? principal / tenureMonths : (principal * monthlyRate * factor) / (factor - 1);
  const emi = Math.round(rawEmi * 100) / 100;

  let remaining = Math.round(principal * 100) / 100;
  let totalPayable = 0;
  const rows: Array<typeof repaymentSchedules.$inferInsert> = [];

  for (let i = 1; i <= tenureMonths; i++) {
    const due = new Date(start);
    due.setMonth(due.getMonth() + i);
    const interest = Math.round(remaining * monthlyRate * 100) / 100;
    let principalPart = Math.round((emi - interest) * 100) / 100;
    let totalInstallment = emi;
    if (i === tenureMonths || principalPart > remaining) {
      principalPart = remaining;
      totalInstallment = Math.round((principalPart + interest) * 100) / 100;
    }
    remaining = Math.max(0, Math.round((remaining - principalPart) * 100) / 100);
    totalPayable = Math.round((totalPayable + totalInstallment) * 100) / 100;

    rows.push({
      applicationId,
      installmentNumber: i,
      dueDate: due.toISOString().slice(0, 10),
      principalComponent: principalPart.toFixed(2),
      interestComponent: interest.toFixed(2),
      totalEmi: totalInstallment.toFixed(2),
      remainingBalance: remaining.toFixed(2),
      status: 'upcoming',
    });
  }

  return { rows, monthlyEmi: emi, totalPayable };
}

export async function runFraudAndDuplicateChecks(params: {
  userId: string;
  applicationId: string;
  applicationCode: string;
  phone: string;
  email: string;
  loanType: string;
  requestedAmount: number;
  monthlyIncome: number;
}) {
  const signals: Array<{ code: string; severity: string; detail: string }> = [];
  let score = 0;

  // 1. Check shared phone number across distinct accounts (flagged for manual review — not automatic fraud)
  if (params.phone.trim()) {
    const phoneMatches = await db
      .select({ id: profiles.id, email: profiles.email })
      .from(profiles)
      .where(and(eq(profiles.phone, params.phone.trim()), ne(profiles.id, params.userId)));

    for (const m of phoneMatches) {
      score += 32;
      signals.push({
        code: 'DUPLICATE_PHONE_SIGNAL',
        severity: 'medium',
        detail: `Phone number matches another registered profile (${maskEmail(m.email)}). Routed for manual review.`,
      });
      await db.insert(duplicateDetectionRecords).values({
        primaryUserId: params.userId,
        matchedUserId: m.id,
        primaryApplicationId: params.applicationId,
        signalType: 'email_phone',
        matchedValueMasked: maskPhone(params.phone),
        confidence: '0.84',
        status: 'manual_review',
        reviewerNotes: 'Automated phone overlap signal. Confirm with applicant whether phone is shared within family.',
      });
    }
  }

  // 2. Check duplicate uploaded document hashes belonging to another user
  const userDocs = await db
    .select({ id: loanDocuments.id, sha256Hash: loanDocuments.sha256Hash, label: loanDocuments.documentLabel })
    .from(loanDocuments)
    .where(eq(loanDocuments.ownerId, params.userId));

  if (userDocs.length > 0) {
    const hashes = userDocs.map((d) => d.sha256Hash);
    const otherDocs = await db
      .select({
        id: loanDocuments.id,
        ownerId: loanDocuments.ownerId,
        sha256Hash: loanDocuments.sha256Hash,
      })
      .from(loanDocuments)
      .where(and(inArray(loanDocuments.sha256Hash, hashes), ne(loanDocuments.ownerId, params.userId)));

    for (const od of otherDocs) {
      score += 45;
      signals.push({
        code: 'DUPLICATE_DOCUMENT_HASH',
        severity: 'high',
        detail: `Uploaded document SHA-256 hash matches a file owned by another account (${od.sha256Hash.slice(0, 12)}…). Manual verification required.`,
      });
      await db.insert(duplicateDetectionRecords).values({
        primaryUserId: params.userId,
        matchedUserId: od.ownerId,
        primaryApplicationId: params.applicationId,
        signalType: 'document_hash',
        matchedValueMasked: `sha256:${od.sha256Hash.slice(0, 10)}…${od.sha256Hash.slice(-6)}`,
        confidence: '0.96',
        status: 'manual_review',
        reviewerNotes: 'Identical document hash detected across accounts. Review before approving loan.',
      });
    }
  }

  // 3. Check repeated active/submitted application for same loan type by same borrower
  const priorApps = await db
    .select({ id: loanApplications.id, applicationCode: loanApplications.applicationCode, status: loanApplications.status })
    .from(loanApplications)
    .where(
      and(
        eq(loanApplications.borrowerId, params.userId),
        eq(loanApplications.loanType, params.loanType),
        ne(loanApplications.id, params.applicationId),
      ),
    );
  const openPrior = priorApps.filter(
    (a) => !['Rejected', 'Completed', 'Draft'].includes(a.status),
  );
  if (openPrior.length > 0) {
    score += 24;
    signals.push({
      code: 'REPEATED_LOAN_TYPE_APPLICATION',
      severity: 'medium',
      detail: `Applicant already has an open ${params.loanType} application (${openPrior[0].applicationCode}).`,
    });
    await db.insert(duplicateDetectionRecords).values({
      primaryUserId: params.userId,
      matchedUserId: params.userId,
      primaryApplicationId: params.applicationId,
      matchedApplicationId: openPrior[0].id,
      signalType: 'repeated_application',
      matchedValueMasked: `${params.loanType} (${openPrior[0].applicationCode})`,
      confidence: '0.78',
      status: 'manual_review',
      reviewerNotes: 'Concurrent open application in the same loan category.',
    });
  }

  // 4. Extreme income-to-loan anomaly sanity check
  if (params.monthlyIncome > 0 && params.requestedAmount > params.monthlyIncome * 48) {
    score += 18;
    signals.push({
      code: 'HIGH_AMOUNT_TO_INCOME_RATIO',
      severity: 'low',
      detail: 'Requested amount exceeds 4× annual stated income; verify supporting income documents.',
    });
  }

  score = Math.min(100, score);
  const fraudStatus = score >= 50 ? 'flagged' : score >= 20 ? 'manual_review' : 'clear';

  const [record] = await db
    .insert(fraudAssessments)
    .values({
      applicationId: params.applicationId,
      userId: params.userId,
      fraudRiskScore: score,
      fraudStatus,
      signals,
      sharedDeviceNote:
        'Policy: No applicant is automatically classified as fraudulent from IP address or shared campus/household devices alone. All flagged cases go to manual review with an appeal option.',
    })
    .returning();

  if (fraudStatus !== 'clear') {
    await notifyRole({
      role: 'admin',
      category: 'fraud_alert',
      title: `Verification Review Needed: ${params.applicationCode}`,
      message: `${signals.length} signal(s) detected on ${params.applicationCode}. Assigned to manual review.`,
      linkPath: '/admin/fraud-alerts',
    });
  }

  return record;
}

export function getInitialAdminEmail(): string {
  return (process.env['INITIAL_ADMIN_EMAIL']?.trim() || 'vasavikumari30@gmail.com').toLowerCase();
}
