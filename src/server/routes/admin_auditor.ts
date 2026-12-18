import fs from 'node:fs';
import path from 'node:path';
import { ZipArchive, type Archiver } from 'archiver';
import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  auditLogs,
  backgroundVerifications,
  blockchainTransactions,
  borrowerProfiles,
  creditAssessments,
  disputes,
  duplicateDetectionRecords,
  fileAccessLogs,
  fraudAssessments,
  ipfsDocuments,
  lenderProfiles,
  loanApplications,
  loanDecisions,
  loanDocuments,
  missingDocuments,
  organizations,
  profiles,
  repayments,
  userRoles,
} from '../../db/schema.ts';
import { requireAuth, requireRoles, type AuthRequest } from '../../middleware/auth.ts';
import { hashPassword, hasPersistentEncryptionKey } from '../crypto.ts';
import { buildInitials, logAudit, sendNotification } from '../helpers.ts';
import { getIpfsConfigurationStatus } from '../ipfs.ts';
import {
  computeRecordHash,
  getBlockchainNetworkInfo,
  runFullIntegrityVerification,
} from '../ledger.ts';
import { ensureSeeded } from '../seed.ts';

const router = Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Admin & Auditor overview KPIs
router.get('/overview', requireAuth, requireRoles('admin', 'auditor'), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const roles = await db.select().from(userRoles);
    const lenders = await db.select().from(lenderProfiles);
    const apps = await db.select().from(loanApplications);
    const missing = await db.select().from(missingDocuments).where(eq(missingDocuments.status, 'missing'));
    const frauds = await db.select().from(fraudAssessments);
    const dupes = await db.select().from(duplicateDetectionRecords);
    const txs = await db.select().from(blockchainTransactions);
    const allDisputes = await db.select().from(disputes);
    const ipfsRows = await db.select().from(ipfsDocuments);

    if (req.authUser!.role === 'auditor') {
      await logAudit({
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: 'auditor',
        action: 'AUDITOR_VIEW_OVERVIEW',
        resourceType: 'dashboard',
        resourceId: 'auditor_overview',
      });
    }

    res.json({
      stats: {
        totalBorrowers: roles.filter((r) => r.role === 'borrower').length,
        totalLenders: lenders.length,
        individualLenders: lenders.filter((l) => l.lenderCategory === 'individual').length,
        institutionalLenders: lenders.filter((l) => l.lenderCategory === 'institution').length,
        pendingLenderRequests: lenders.filter((l) => l.approvalStatus === 'pending' || l.approvalStatus === 'info_requested').length,
        approvedLenders: lenders.filter((l) => l.approvalStatus === 'approved').length,
        rejectedLenders: lenders.filter((l) => l.approvalStatus === 'rejected').length,
        totalApplications: apps.length,
        acceptedApplications: apps.filter((a) => ['Accepted', 'Disbursement Pending', 'Active', 'Completed'].includes(a.status)).length,
        rejectedApplications: apps.filter((a) => a.status === 'Rejected').length,
        activeLoans: apps.filter((a) => a.status === 'Active').length,
        missingDocuments: missing.length,
        fraudAlerts: frauds.filter((f) => f.fraudStatus === 'flagged' || f.fraudStatus === 'manual_review').length,
        duplicateAlerts: dupes.filter((d) => d.status === 'open' || d.status === 'manual_review').length,
        openDisputes: allDisputes.filter((d) => d.status === 'open' || d.status === 'under_review').length,
        blockchainBlocks: txs.length,
        ipfsPinnedCount: ipfsRows.filter((i) => Boolean(i.cid)).length,
        ipfsAwaitingCount: ipfsRows.filter((i) => !i.cid).length,
      },
      integrations: {
        blockchain: getBlockchainNetworkInfo(),
        ipfs: getIpfsConfigurationStatus(),
        smsConfigured: Boolean(process.env['TWILIO_ACCOUNT_SID']?.trim()),
        geminiConfigured: Boolean(process.env['GEMINI_API_KEY']?.trim() && process.env['GEMINI_API_KEY'] !== 'MY_GEMINI_API_KEY'),
        persistentEncryptionKey: hasPersistentEncryptionKey,
      },
    });
  } catch (err) {
    console.error('GET /admin/overview failed:', err);
    res.status(500).json({ error: 'Unable to load governance overview.' });
  }
});

// Borrowers & Lenders lists (Admin & Auditor)
router.get('/users', requireAuth, requireRoles('admin', 'auditor'), async (req: AuthRequest, res) => {
  try {
    const roleFilter = String(req.query.role ?? '');
    const allProfiles = await db
      .select({
        profile: profiles,
        role: userRoles.role,
      })
      .from(profiles)
      .innerJoin(userRoles, eq(userRoles.userId, profiles.id))
      .orderBy(desc(profiles.createdAt));

    const bProfs = await db.select().from(borrowerProfiles);
    const lProfs = await db.select().from(lenderProfiles);
    const orgs = await db.select().from(organizations);

    const bMap = new Map(bProfs.map((b) => [b.userId, b]));
    const lMap = new Map(lProfs.map((l) => [l.userId, l]));
    const oMap = new Map(orgs.map((o) => [o.id, o]));

    const filtered = roleFilter ? allProfiles.filter((x) => x.role === roleFilter) : allProfiles;

    if (req.authUser!.role === 'auditor') {
      await logAudit({
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: 'auditor',
        action: 'AUDITOR_VIEW_USERS',
        resourceType: 'profiles',
        resourceId: roleFilter || 'all',
        metadata: { count: filtered.length },
      });
    }

    res.json({
      users: filtered.map(({ profile, role }) => {
        const lp = lMap.get(profile.id) ?? null;
        return {
          id: profile.id,
          fullName: profile.fullName,
          username: profile.username,
          email: profile.email,
          phone: profile.phone,
          address: profile.address,
          occupation: profile.occupation,
          role,
          accountStatus: profile.accountStatus,
          emailVerifiedStatus: profile.emailVerifiedStatus,
          phoneVerifiedStatus: profile.phoneVerifiedStatus,
          identityVerifiedStatus: profile.identityVerifiedStatus,
          profileCompletion: profile.profileCompletion,
          createdAt: profile.createdAt,
          borrowerProfile: bMap.get(profile.id) ?? null,
          lenderProfile: lp,
          organization: lp?.organizationId ? oMap.get(lp.organizationId) ?? null : null,
        };
      }),
    });
  } catch (err) {
    console.error('GET /admin/users failed:', err);
    res.status(500).json({ error: 'Unable to load users.' });
  }
});

// Admin approves / rejects / requests info for a lender
router.patch('/lenders/:userId/approval', requireAuth, requireRoles('admin'), async (req: AuthRequest, res) => {
  try {
    const userId = String(req.params.userId ?? '');
    if (!UUID_RE.test(userId)) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    const status = String(req.body?.approvalStatus ?? '');
    if (!['approved', 'rejected', 'info_requested', 'pending'].includes(status)) {
      res.status(400).json({ error: 'Invalid approval status.' });
      return;
    }
    const notes = String(req.body?.approvalNotes ?? '').trim().slice(0, 500);
    const [lp] = await db
      .update(lenderProfiles)
      .set({
        approvalStatus: status,
        approvalNotes: notes,
        approvedBy: status === 'approved' ? req.authUser!.id : null,
        approvedAt: status === 'approved' ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(lenderProfiles.userId, userId))
      .returning();

    if (!lp) {
      res.status(404).json({ error: 'Lender profile not found.' });
      return;
    }
    if (lp.organizationId) {
      await db
        .update(organizations)
        .set({ verificationStatus: status, updatedAt: new Date() })
        .where(eq(organizations.id, lp.organizationId));
    }
    if (status === 'approved') {
      await db
        .update(profiles)
        .set({ identityVerifiedStatus: 'verified', updatedAt: new Date() })
        .where(eq(profiles.id, userId));
      await db
        .update(backgroundVerifications)
        .set({ overallStatus: 'cleared', institutionCheck: lp.organizationId ? 'passed' : 'not_applicable', reviewerId: req.authUser!.id, updatedAt: new Date() })
        .where(eq(backgroundVerifications.userId, userId));
    }

    await sendNotification({
      userId,
      targetRole: 'lender',
      category: 'admin_approval',
      title: `Lender Account Status: ${status.replace('_', ' ')}`,
      message: notes || `Your lender registration status was updated to ${status}.`,
      linkPath: '/lender/dashboard',
    });

    await logAudit({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: 'admin',
      action: `LENDER_APPROVAL_${status.toUpperCase()}`,
      resourceType: 'lender_profile',
      resourceId: userId,
      metadata: { notes },
    });

    res.json({ lenderProfile: lp });
  } catch (err) {
    console.error('PATCH lender approval failed:', err);
    res.status(500).json({ error: 'Unable to update lender approval.' });
  }
});

// Admin updates account status (active / suspended / pending_review) or identity verification
router.patch('/users/:userId/state', requireAuth, requireRoles('admin'), async (req: AuthRequest, res) => {
  try {
    const userId = String(req.params.userId ?? '');
    if (!UUID_RE.test(userId)) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    const schema = z.object({
      accountStatus: z.enum(['active', 'suspended', 'pending_review']).optional(),
      identityVerifiedStatus: z.enum(['unverified', 'pending', 'verified', 'rejected']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid account state update.' });
      return;
    }
    if (userId === req.authUser!.id && parsed.data.accountStatus === 'suspended') {
      res.status(400).json({ error: 'You cannot suspend your own administrator account.' });
      return;
    }
    const [updated] = await db
      .update(profiles)
      .set({
        accountStatus: parsed.data.accountStatus ?? undefined,
        identityVerifiedStatus: parsed.data.identityVerifiedStatus ?? undefined,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, userId))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    await logAudit({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: 'admin',
      action: 'USER_ACCOUNT_STATE_UPDATED',
      resourceType: 'profile',
      resourceId: userId,
      metadata: parsed.data,
    });
    res.json({ user: updated });
  } catch (err) {
    console.error('PATCH user state failed:', err);
    res.status(500).json({ error: 'Unable to update user state.' });
  }
});

// Admin provisions an authorized Auditor account
router.post('/auditors', requireAuth, requireRoles('admin'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      fullName: z.string().trim().min(2).max(120),
      email: z.string().trim().email(),
      password: z.string().min(10, 'Auditor password must be at least 10 characters').max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid auditor payload.' });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const username = email.split('@')[0].replace(/[^a-z0-9_]/g, '_') + '_aud';
    const created = await db.transaction(async (tx) => {
      const [p] = await tx
        .insert(profiles)
        .values({
          fullName: parsed.data.fullName,
          username,
          email,
          avatarInitials: buildInitials(parsed.data.fullName),
          passwordHash: hashPassword(parsed.data.password),
          occupation: 'Compliance Auditor',
          emailVerifiedStatus: 'verified_dev',
          identityVerifiedStatus: 'verified',
          profileCompletion: 90,
        })
        .returning();
      await tx.insert(userRoles).values({ userId: p.id, role: 'auditor', grantedBy: req.authUser!.id });
      return p;
    });
    await logAudit({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: 'admin',
      action: 'AUDITOR_ACCOUNT_CREATED',
      resourceType: 'profile',
      resourceId: created.id,
      metadata: { email },
    });
    res.status(201).json({ auditor: { id: created.id, fullName: created.fullName, email: created.email } });
  } catch (err) {
    console.error('POST auditor failed:', err);
    res.status(409).json({ error: 'Unable to create auditor account (email or username may already exist).' });
  }
});

// Dual-sided background verifications
router.get('/verifications', requireAuth, requireRoles('admin', 'auditor'), async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        verification: backgroundVerifications,
        fullName: profiles.fullName,
        email: profiles.email,
      })
      .from(backgroundVerifications)
      .innerJoin(profiles, eq(profiles.id, backgroundVerifications.userId))
      .orderBy(desc(backgroundVerifications.updatedAt));
    if (req.authUser!.role === 'auditor') {
      await logAudit({
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: 'auditor',
        action: 'AUDITOR_VIEW_VERIFICATIONS',
        resourceType: 'background_verifications',
        resourceId: 'list',
      });
    }
    res.json({ verifications: rows });
  } catch (err) {
    console.error('GET verifications failed:', err);
    res.status(500).json({ error: 'Unable to load verifications.' });
  }
});

router.patch('/verifications/:id', requireAuth, requireRoles('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid verification ID.' });
      return;
    }
    const overallStatus = String(req.body?.overallStatus ?? '');
    if (!['pending', 'cleared', 'manual_review', 'flagged', 'rejected'].includes(overallStatus)) {
      res.status(400).json({ error: 'Invalid overall status.' });
      return;
    }
    const reviewerNotes = String(req.body?.reviewerNotes ?? '').trim().slice(0, 500);
    const [updated] = await db
      .update(backgroundVerifications)
      .set({
        overallStatus,
        reviewerNotes,
        identityDocCheck: overallStatus === 'cleared' ? 'passed' : undefined,
        docConsistencyCheck: overallStatus === 'cleared' ? 'passed' : undefined,
        reviewerId: req.authUser!.id,
        updatedAt: new Date(),
      })
      .where(eq(backgroundVerifications.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Verification record not found.' });
      return;
    }
    if (overallStatus === 'cleared') {
      await db.update(profiles).set({ identityVerifiedStatus: 'verified' }).where(eq(profiles.id, updated.userId));
    }
    res.json({ verification: updated });
  } catch (err) {
    console.error('PATCH verification failed:', err);
    res.status(500).json({ error: 'Unable to update verification.' });
  }
});

// Fraud & Duplicate alerts
router.get('/duplicates', requireAuth, requireRoles('admin', 'auditor'), async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(duplicateDetectionRecords)
      .orderBy(desc(duplicateDetectionRecords.createdAt));
    const profs = await db.select({ id: profiles.id, fullName: profiles.fullName, email: profiles.email }).from(profiles);
    const pMap = new Map(profs.map((p) => [p.id, p]));
    res.json({
      duplicates: rows.map((r) => ({
        ...r,
        primaryUser: pMap.get(r.primaryUserId) ?? null,
        matchedUser: r.matchedUserId ? pMap.get(r.matchedUserId) ?? null : null,
      })),
    });
  } catch (err) {
    console.error('GET duplicates failed:', err);
    res.status(500).json({ error: 'Unable to load duplicate detection records.' });
  }
});

router.patch('/duplicates/:id', requireAuth, requireRoles('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const status = String(req.body?.status ?? '');
    if (!['open', 'manual_review', 'confirmed_duplicate', 'dismissed'].includes(status)) {
      res.status(400).json({ error: 'Invalid duplicate record status.' });
      return;
    }
    const reviewerNotes = String(req.body?.reviewerNotes ?? '').trim().slice(0, 500);
    const [updated] = await db
      .update(duplicateDetectionRecords)
      .set({ status, reviewerNotes, updatedAt: new Date() })
      .where(eq(duplicateDetectionRecords.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Record not found.' });
      return;
    }
    res.json({ duplicate: updated });
  } catch (err) {
    console.error('PATCH duplicate failed:', err);
    res.status(500).json({ error: 'Unable to update duplicate record.' });
  }
});

router.get('/fraud-alerts', requireAuth, requireRoles('admin', 'auditor'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        fraud: fraudAssessments,
        applicationCode: loanApplications.applicationCode,
        loanType: loanApplications.loanType,
        fullName: profiles.fullName,
      })
      .from(fraudAssessments)
      .innerJoin(loanApplications, eq(loanApplications.id, fraudAssessments.applicationId))
      .innerJoin(profiles, eq(profiles.id, fraudAssessments.userId))
      .orderBy(desc(fraudAssessments.assessedAt));
    res.json({ alerts: rows });
  } catch (err) {
    console.error('GET fraud-alerts failed:', err);
    res.status(500).json({ error: 'Unable to load fraud alerts.' });
  }
});

router.patch('/fraud-alerts/:id', requireAuth, requireRoles('admin'), async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id ?? '');
    if (!UUID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid fraud assessment ID.' });
      return;
    }
    const fraudStatus = String(req.body?.fraudStatus ?? '');
    if (!['clear', 'manual_review', 'flagged', 'cleared_after_review'].includes(fraudStatus)) {
      res.status(400).json({ error: 'Invalid fraud review status.' });
      return;
    }
    const reviewerNotes = String(req.body?.reviewerNotes ?? '').trim().slice(0, 500);
    const [updated] = await db
      .update(fraudAssessments)
      .set({ fraudStatus, reviewerNotes, reviewerId: req.authUser!.id, updatedAt: new Date() })
      .where(eq(fraudAssessments.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }
    res.json({ alert: updated });
  } catch (err) {
    console.error('PATCH fraud-alert failed:', err);
    res.status(500).json({ error: 'Unable to update fraud alert.' });
  }
});

// Disputes & Appeals
router.get('/disputes', requireAuth, requireRoles('admin', 'auditor'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        dispute: disputes,
        applicationCode: loanApplications.applicationCode,
        raisedByName: profiles.fullName,
      })
      .from(disputes)
      .innerJoin(loanApplications, eq(loanApplications.id, disputes.applicationId))
      .innerJoin(profiles, eq(profiles.id, disputes.raisedBy))
      .orderBy(desc(disputes.createdAt));
    res.json({ disputes: rows });
  } catch (err) {
    console.error('GET disputes failed:', err);
    res.status(500).json({ error: 'Unable to load disputes.' });
  }
});

router.patch('/disputes/:id', requireAuth, requireRoles('admin'), async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id ?? '');
    if (!UUID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid dispute ID.' });
      return;
    }
    const status = String(req.body?.status ?? '');
    if (!['open', 'under_review', 'resolved_upheld', 'resolved_overturned'].includes(status)) {
      res.status(400).json({ error: 'Invalid dispute status.' });
      return;
    }
    const adminResponse = String(req.body?.adminResponse ?? '').trim().slice(0, 800);
    const [updated] = await db
      .update(disputes)
      .set({ status, adminResponse, resolvedBy: req.authUser!.id, updatedAt: new Date() })
      .where(eq(disputes.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Dispute not found.' });
      return;
    }
    await sendNotification({
      userId: updated.raisedBy,
      targetRole: 'borrower',
      category: 'dispute_update',
      title: `Appeal ${updated.disputeCode} Updated`,
      message: adminResponse || `Status updated to ${status.replace('_', ' ')}.`,
      linkPath: '/borrower/applications',
    });
    res.json({ dispute: updated });
  } catch (err) {
    console.error('PATCH dispute failed:', err);
    res.status(500).json({ error: 'Unable to update dispute.' });
  }
});

// Decisions, AI Assessments, Repayments, Audit Logs, File Access Logs
router.get('/decisions', requireAuth, requireRoles('admin', 'auditor'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        decision: loanDecisions,
        applicationCode: loanApplications.applicationCode,
        loanType: loanApplications.loanType,
        lenderName: profiles.fullName,
      })
      .from(loanDecisions)
      .innerJoin(loanApplications, eq(loanApplications.id, loanDecisions.applicationId))
      .innerJoin(profiles, eq(profiles.id, loanDecisions.lenderId))
      .orderBy(desc(loanDecisions.createdAt));
    res.json({ decisions: rows });
  } catch (err) {
    console.error('GET decisions failed:', err);
    res.status(500).json({ error: 'Unable to load loan decisions.' });
  }
});

router.get('/assessments', requireAuth, requireRoles('admin', 'auditor'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        assessment: creditAssessments,
        applicationCode: loanApplications.applicationCode,
        loanType: loanApplications.loanType,
      })
      .from(creditAssessments)
      .innerJoin(loanApplications, eq(loanApplications.id, creditAssessments.applicationId))
      .orderBy(desc(creditAssessments.assessedAt));
    res.json({ assessments: rows });
  } catch (err) {
    console.error('GET assessments failed:', err);
    res.status(500).json({ error: 'Unable to load AI credit assessments.' });
  }
});

router.get('/repayments', requireAuth, requireRoles('admin', 'auditor', 'lender'), async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        repayment: repayments,
        applicationCode: loanApplications.applicationCode,
        loanType: loanApplications.loanType,
        assignedLenderId: loanApplications.assignedLenderId,
        borrowerName: profiles.fullName,
      })
      .from(repayments)
      .innerJoin(loanApplications, eq(loanApplications.id, repayments.applicationId))
      .innerJoin(profiles, eq(profiles.id, repayments.borrowerId))
      .orderBy(desc(repayments.paidAt));
    const filtered =
      req.authUser!.role === 'lender' ? rows.filter((r) => r.assignedLenderId === req.authUser!.id) : rows;
    res.json({ repayments: filtered });
  } catch (err) {
    console.error('GET repayments failed:', err);
    res.status(500).json({ error: 'Unable to load repayment records.' });
  }
});

router.get('/audit-logs', requireAuth, requireRoles('admin', 'auditor'), async (req: AuthRequest, res) => {
  try {
    const logs = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(200);
    const fileLogs = await db.select().from(fileAccessLogs).orderBy(desc(fileAccessLogs.createdAt)).limit(100);
    if (req.authUser!.role === 'auditor') {
      await logAudit({
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: 'auditor',
        action: 'AUDITOR_VIEW_AUDIT_LOGS',
        resourceType: 'audit_logs',
        resourceId: 'list',
      });
    }
    res.json({ auditLogs: logs, fileAccessLogs: fileLogs });
  } catch (err) {
    console.error('GET audit-logs failed:', err);
    res.status(500).json({ error: 'Unable to load audit logs.' });
  }
});

// Blockchain Explorer (available to Admin, Auditor, and read-only view for Lender/Borrower)
router.get('/blockchain', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const txs = await db
      .select()
      .from(blockchainTransactions)
      .orderBy(desc(blockchainTransactions.blockNumber))
      .limit(200);
    if (req.authUser!.role === 'auditor') {
      await logAudit({
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: 'auditor',
        action: 'AUDITOR_VIEW_BLOCKCHAIN_EXPLORER',
        resourceType: 'blockchain_transactions',
        resourceId: 'list',
      });
    }
    res.json({
      network: getBlockchainNetworkInfo(),
      transactions: txs,
    });
  } catch (err) {
    console.error('GET blockchain failed:', err);
    res.status(500).json({ error: 'Unable to load blockchain transactions.' });
  }
});

// Full-chain integrity & tamper verification
router.get('/blockchain/verify', requireAuth, requireRoles('admin', 'auditor'), async (req: AuthRequest, res) => {
  try {
    const report = await runFullIntegrityVerification();
    await logAudit({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'BLOCKCHAIN_INTEGRITY_VERIFICATION_RUN',
      resourceType: 'blockchain_transactions',
      resourceId: 'full_chain',
      metadata: {
        totalBlocks: report.totalBlocks,
        violationCount: report.violationCount,
        overallStatus: report.overallStatus,
      },
    });
    res.json(report);
  } catch (err) {
    console.error('GET blockchain/verify failed:', err);
    res.status(500).json({ error: 'Unable to run tamper verification.' });
  }
});

// Non-destructive read-only Tamper Verification Simulator (recomputes keccak256 against stored proof without mutating DB)
router.post('/blockchain/verify-payload', requireAuth, requireRoles('admin', 'auditor'), async (req: AuthRequest, res) => {
  try {
    const blockNumber = Number(req.body?.blockNumber);
    const candidatePayload = req.body?.candidatePayload;
    if (!Number.isInteger(blockNumber) || !candidatePayload || typeof candidatePayload !== 'object' || Array.isArray(candidatePayload)) {
      res.status(400).json({ error: 'Provide a valid blockNumber and JSON object candidatePayload.' });
      return;
    }
    const [tx] = await db
      .select()
      .from(blockchainTransactions)
      .where(eq(blockchainTransactions.blockNumber, blockNumber))
      .limit(1);
    if (!tx) {
      res.status(404).json({ error: 'Block not found.' });
      return;
    }
    const candidateHash = computeRecordHash(candidatePayload as Record<string, unknown>);
    const matches = candidateHash === tx.recordHash;
    res.json({
      blockNumber: tx.blockNumber,
      loanReference: tx.loanReference,
      eventType: tx.eventType,
      recordedHash: tx.recordHash,
      candidateHash,
      matches,
      status: matches ? 'VERIFIED_INTACT' : 'POSSIBLE_INTEGRITY_VIOLATION',
      message: matches
        ? 'Recomputed keccak256 matches the immutable recorded proof exactly.'
        : 'POSSIBLE INTEGRITY VIOLATION: Modified payload produces a completely different keccak256 digest from the recorded proof.',
    });
  } catch (err) {
    console.error('verify-payload failed:', err);
    res.status(500).json({ error: 'Unable to verify payload hash.' });
  }
});

// CSV Reports Export (Admin & Auditor)
function csvEscape(v: unknown): string {
  const s = String(v ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

router.get('/reports/:kind', requireAuth, requireRoles('admin', 'auditor'), async (req: AuthRequest, res) => {
  try {
    const kind = String(req.params.kind ?? '');
    let csv = '';
    let filename = `trustlend_${kind}.csv`;

    if (kind === 'applications') {
      const rows = await db.select().from(loanApplications).orderBy(desc(loanApplications.createdAt));
      csv = [
        'Application ID,Loan Type,Borrower,Requested INR,Approved INR,Interest Rate,Tenure Months,Status,Verification,AI Status,Lender Decision,Disbursement,Created At',
        ...rows.map((r) =>
          [
            r.applicationCode,
            r.loanType,
            r.fullName,
            r.requestedAmount,
            r.approvedAmount ?? '',
            r.interestRate ?? '',
            r.requestedTenureMonths,
            r.status,
            r.verificationStatus,
            r.aiAssessmentStatus,
            r.lenderDecisionStatus,
            r.disbursementStatus,
            r.createdAt.toISOString(),
          ]
            .map(csvEscape)
            .join(','),
        ),
      ].join('\n');
    } else if (kind === 'blockchain') {
      const rows = await db.select().from(blockchainTransactions).orderBy(blockchainTransactions.blockNumber);
      csv = [
        'Block,Tx Hash,Prev Block Hash,Network Mode,Event Type,Loan Reference,Actor Role,Record Hash,Status,Timestamp',
        ...rows.map((r) =>
          [
            r.blockNumber,
            r.txHash,
            r.prevBlockHash,
            r.networkMode,
            r.eventType,
            r.loanReference,
            r.actorRole,
            r.recordHash,
            r.txStatus,
            r.createdAt.toISOString(),
          ]
            .map(csvEscape)
            .join(','),
        ),
      ].join('\n');
    } else if (kind === 'audit') {
      const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(500);
      csv = [
        'ID,Actor Email,Role,Action,Resource Type,Resource ID,Timestamp',
        ...rows.map((r) =>
          [r.id, r.actorEmail, r.actorRole, r.action, r.resourceType, r.resourceId, r.createdAt.toISOString()]
            .map(csvEscape)
            .join(','),
        ),
      ].join('\n');
    } else if (kind === 'repayments') {
      const rows = await db
        .select({
          r: repayments,
          code: loanApplications.applicationCode,
        })
        .from(repayments)
        .innerJoin(loanApplications, eq(loanApplications.id, repayments.applicationId))
        .orderBy(desc(repayments.paidAt));
      csv = [
        'Receipt Number,Application ID,Amount INR,Payment Method,Status,Record Hash,Paid At',
        ...rows.map(({ r, code }) =>
          [r.receiptNumber, code, r.amount, r.paymentMethod, r.status, r.recordHash, r.paidAt.toISOString()]
            .map(csvEscape)
            .join(','),
        ),
      ].join('\n');
    } else {
      res.status(400).json({ error: 'Unknown report type. Use applications, blockchain, audit, or repayments.' });
      return;
    }

    await logAudit({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'REPORT_EXPORTED',
      resourceType: 'report',
      resourceId: kind,
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    console.error('GET report failed:', err);
    res.status(500).json({ error: 'Unable to export report.' });
  }
});

// =========================================================================
// Project Files & Real Streaming ZIP Archives (Admin only; strictly strips secrets!)
// =========================================================================
const PROJECT_BUNDLES: Array<{
  id: string;
  title: string;
  description: string;
  filename: string;
  type: 'zip' | 'file';
}> = [
  {
    id: 'complete',
    title: 'Complete TrustLend Project ZIP',
    description:
      'Full structured TrustLend archive: React/Vite/TypeScript frontend, Express + FastAPI backends, trained AI engine & synthetic dataset, Solidity/Hardhat contracts, Supabase SQL migrations & RLS, IPFS service modules, and documentation. Excludes .env files, secrets, Firebase config, and user uploads.',
    filename: 'TrustLend-complete-source.zip',
    type: 'zip',
  },
  {
    id: 'frontend',
    title: 'Frontend Source ZIP',
    description: 'React, TypeScript, Vite, Tailwind CSS, React Three Fiber 3D scene, Recharts, forms, layouts, and all four role dashboards.',
    filename: 'TrustLend-frontend.zip',
    type: 'zip',
  },
  {
    id: 'backend',
    title: 'Backend Source ZIP',
    description: 'Live Node/Express + Drizzle PostgreSQL API server and standalone Python FastAPI reference service.',
    filename: 'TrustLend-backend.zip',
    type: 'zip',
  },
  {
    id: 'ai-engine',
    title: 'AI Model & Training Files ZIP',
    description: 'Python training script, Scikit-learn/SHAP reference trainer, 2,400-row synthetic credit dataset, trained credit_risk_model.json artifact, evaluation metrics, and explainability module.',
    filename: 'TrustLend-ai-engine.zip',
    type: 'zip',
  },
  {
    id: 'blockchain',
    title: 'Blockchain Contracts & Tests ZIP',
    description: 'TrustLendLedger.sol Solidity smart contract, Hardhat config, deployment script, and automated Hardhat unit tests.',
    filename: 'TrustLend-blockchain.zip',
    type: 'zip',
  },
  {
    id: 'supabase',
    title: 'Database Migrations & RLS SQL ZIP',
    description: 'Normalized 25-table PostgreSQL schema migration, Row Level Security (RLS) policies, seed.sql, and Supabase config.toml.',
    filename: 'TrustLend-database-migrations.zip',
    type: 'zip',
  },
  {
    id: 'docs',
    title: 'API & Architecture Documentation ZIP',
    description: 'README, architecture overview, database schema docs, API documentation, blockchain & IPFS guides, testing guide, deployment guide, and user manual.',
    filename: 'TrustLend-documentation.zip',
    type: 'zip',
  },
];

function isExcludedPath(relPath: string): boolean {
  const norm = relPath.replace(/\\/g, '/');
  const blockedSegments = [
    'node_modules',
    '.git',
    'dist',
    'dist-ssr',
    'data/vault',
    '__pycache__',
    '.venv',
    'cache',
    'artifacts',
  ];
  if (blockedSegments.some((seg) => norm === seg || norm.startsWith(seg + '/') || norm.includes('/' + seg + '/'))) {
    return true;
  }
  const base = path.basename(norm);
  if (base === 'firebase-applet-config.json') return true;
  if (base === 'bun.lock' || base === 'package-lock.json') return true;
  if (base.startsWith('.env') && base !== '.env.example') return true;
  if (/\.(pem|key|p12|pfx|enc|sqlite|db)$/i.test(base)) return true;
  if (norm.includes('public/assets/aistudio/Paste_')) return true;
  return false;
}

function appendFilteredDir(archive: Archiver, absDir: string, zipPrefix: string, rootDir: string) {
  if (!fs.existsSync(absDir)) return;
  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  for (const entry of entries) {
    const absPath = path.join(absDir, entry.name);
    const relFromRoot = path.relative(rootDir, absPath);
    if (isExcludedPath(relFromRoot)) continue;
    const targetName = path.posix.join(zipPrefix, entry.name);
    if (entry.isDirectory()) {
      appendFilteredDir(archive, absPath, targetName, rootDir);
    } else if (entry.isFile()) {
      archive.file(absPath, { name: targetName });
    }
  }
}

router.get('/project-files', requireAuth, requireRoles('admin'), (_req, res) => {
  res.json({
    bundles: PROJECT_BUNDLES.map((b) => ({
      ...b,
      downloadUrl: `/api/admin/project-files/download/${b.id}`,
      available: true,
    })),
    excludedNote:
      'For security, .env files, private keys, API tokens, firebase-applet-config.json, node_modules, and encrypted user documents are automatically excluded from every archive.',
  });
});

router.get('/project-files/download/:bundleId', requireAuth, requireRoles('admin'), async (req: AuthRequest, res) => {
  const bundleId = String(req.params.bundleId ?? '');
  const bundle = PROJECT_BUNDLES.find((b) => b.id === bundleId);
  if (!bundle) {
    res.status(404).json({ error: 'Unknown project bundle.' });
    return;
  }

  const rootDir = process.cwd();
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${bundle.filename}"`);

  const archive = new ZipArchive({ zlib: { level: 6 } });
  archive.on('error', (err: Error) => {
    console.error('Archive error:', err);
    if (!res.headersSent) res.status(500).json({ error: 'Failed to generate ZIP archive.' });
  });
  archive.pipe(res);

  const addFileIfExists = (rel: string, target: string) => {
    const abs = path.resolve(rootDir, rel);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile() && !isExcludedPath(rel)) {
      archive.file(abs, { name: target });
    }
  };

  if (bundleId === 'frontend' || bundleId === 'complete') {
    const prefix = 'TrustLend/frontend';
    appendFilteredDir(archive, path.join(rootDir, 'src'), `${prefix}/src`, rootDir);
    appendFilteredDir(archive, path.join(rootDir, 'public'), `${prefix}/public`, rootDir);
    addFileIfExists('index.html', `${prefix}/index.html`);
    addFileIfExists('package.json', `${prefix}/package.json`);
    addFileIfExists('vite.config.ts', `${prefix}/vite.config.ts`);
    addFileIfExists('tsconfig.json', `${prefix}/tsconfig.json`);
  }
  if (bundleId === 'backend' || bundleId === 'complete') {
    appendFilteredDir(archive, path.join(rootDir, 'TrustLend/backend'), 'TrustLend/backend', rootDir);
    addFileIfExists('server.ts', 'TrustLend/backend/express-runtime/server.ts');
    appendFilteredDir(archive, path.join(rootDir, 'src/server'), 'TrustLend/backend/express-runtime/server', rootDir);
    appendFilteredDir(archive, path.join(rootDir, 'src/db'), 'TrustLend/backend/express-runtime/db', rootDir);
  }
  if (bundleId === 'ai-engine' || bundleId === 'complete') {
    appendFilteredDir(archive, path.join(rootDir, 'TrustLend/ai-engine'), 'TrustLend/ai-engine', rootDir);
  }
  if (bundleId === 'blockchain' || bundleId === 'complete') {
    appendFilteredDir(archive, path.join(rootDir, 'TrustLend/blockchain'), 'TrustLend/blockchain', rootDir);
  }
  if (bundleId === 'supabase' || bundleId === 'complete') {
    appendFilteredDir(archive, path.join(rootDir, 'TrustLend/supabase'), 'TrustLend/supabase', rootDir);
  }
  if (bundleId === 'complete') {
    appendFilteredDir(archive, path.join(rootDir, 'TrustLend/ipfs'), 'TrustLend/ipfs', rootDir);
    addFileIfExists('.env.example', 'TrustLend/.env.example');
    addFileIfExists('.gitignore', 'TrustLend/.gitignore');
    addFileIfExists('metadata.json', 'TrustLend/metadata.json');
  }
  if (bundleId === 'docs' || bundleId === 'complete') {
    appendFilteredDir(archive, path.join(rootDir, 'TrustLend/docs'), 'TrustLend/docs', rootDir);
  }

  await logAudit({
    actorId: req.authUser!.id,
    actorEmail: req.authUser!.email,
    actorRole: 'admin',
    action: 'PROJECT_ARCHIVE_DOWNLOADED',
    resourceType: 'project_files',
    resourceId: bundleId,
  });

  try {
    await archive.finalize();
  } catch (err) {
    console.error('Archive finalize error:', err);
    if (!res.headersSent) res.status(500).json({ error: 'Failed to finalize ZIP archive.' });
  }
});

export default router;
