import { Router } from 'express';
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  borrowerFinancialProfiles,
  creditAssessments,
  disputes,
  fraudAssessments,
  lenderProfiles,
  loanApplications,
  loanDecisions,
  loanDocuments,
  loanOffers,
  loanProducts,
  missingDocuments,
  notifications,
  organizations,
  profiles,
  repayments,
  repaymentSchedules,
} from '../../db/schema.ts';
import { requireAuth, requireRoles, type AuthRequest } from '../../middleware/auth.ts';
import { sha256Hex } from '../crypto.ts';
import {
  buildAmortizationSchedule,
  logAudit,
  notifyRole,
  runFraudAndDuplicateChecks,
  sendNotification,
} from '../helpers.ts';
import {
  buildApplicationCanonicalPayload,
  computeRecordHash,
  recordLedgerEvent,
} from '../ledger.ts';
import { getModelMetadata, runCreditRiskPrediction } from '../ml.ts';
import { generateSimplePdf } from '../pdf.ts';
import { ensureSeeded } from '../seed.ts';
import { askAiTutor } from '../tutor.ts';

const router = Router();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(v: string): boolean {
  return UUID_RE.test(v);
}

// Public / authenticated catalog of the 7 loan products
router.get('/products', async (_req, res) => {
  try {
    await ensureSeeded();
    const products = await db.select().from(loanProducts).where(eq(loanProducts.isActive, true)).orderBy(loanProducts.id);
    res.json({ products });
  } catch (err) {
    console.error('GET /products failed:', err);
    res.status(500).json({ error: 'Unable to load loan products.' });
  }
});

// Public / authenticated ML model metadata & evaluation metrics
router.get('/ai/model-info', async (_req, res) => {
  res.json({ model: getModelMetadata() });
});

// Interactive what-if credit risk simulator (real trained model weights, never stored without application)
router.post('/ai/simulate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      monthlyIncome: z.coerce.number().min(1000).max(50000000),
      monthlyExpenses: z.coerce.number().min(0).max(50000000),
      existingDebt: z.coerce.number().min(0).max(100000000),
      employmentDurationMonths: z.coerce.number().min(0).max(600),
      repaymentHistoryScore: z.coerce.number().min(0).max(100).default(78),
      missedPayments: z.coerce.number().int().min(0).max(30).default(0),
      requestedLoanAmount: z.coerce.number().min(5000).max(50000000),
      loanTenureMonths: z.coerce.number().int().min(3).max(360),
      benchmarkRatePct: z.coerce.number().min(2).max(36).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid simulation parameters.' });
      return;
    }
    const result = runCreditRiskPrediction(parsed.data);
    res.json({ prediction: result });
  } catch (err) {
    console.error('POST /ai/simulate failed:', err);
    res.status(500).json({ error: 'Unable to run credit risk simulation.' });
  }
});

// Bilingual AI Tutor
router.post('/ai/tutor', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      question: z.string().trim().min(2, 'Enter a question for the tutor').max(1000),
      language: z.enum(['en', 'te', 'bilingual']).default('bilingual'),
      history: z
        .array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(1500) }))
        .max(10)
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid tutor message.' });
      return;
    }
    const reply = await askAiTutor(parsed.data);
    res.json(reply);
  } catch (err) {
    console.error('POST /ai/tutor failed:', err);
    res.status(500).json({ error: 'AI Tutor could not answer right now.' });
  }
});

// Borrower dashboard summary
router.get('/dashboard/borrower', requireAuth, requireRoles('borrower'), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const uid = req.authUser!.id;
    const [prof] = await db.select().from(profiles).where(eq(profiles.id, uid)).limit(1);
    const apps = await db
      .select()
      .from(loanApplications)
      .where(eq(loanApplications.borrowerId, uid))
      .orderBy(desc(loanApplications.createdAt));

    const missing = await db
      .select()
      .from(missingDocuments)
      .where(and(eq(missingDocuments.borrowerId, uid), eq(missingDocuments.status, 'missing')));

    const appIds = apps.map((a) => a.id);
    const schedules =
      appIds.length > 0
        ? await db
            .select()
            .from(repaymentSchedules)
            .where(and(inArray(repaymentSchedules.applicationId, appIds), ne(repaymentSchedules.status, 'paid')))
            .orderBy(repaymentSchedules.dueDate)
            .limit(5)
        : [];

    const recentNotifications = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, uid))
      .orderBy(desc(notifications.createdAt))
      .limit(8);

    const pendingStatuses = new Set(['Draft', 'Submitted', 'Documents Missing', 'Verification Pending', 'Under Review', 'AI Assessment Completed']);

    res.json({
      profile: prof
        ? {
            fullName: prof.fullName,
            profileCompletion: prof.profileCompletion,
            emailVerifiedStatus: prof.emailVerifiedStatus,
            phoneVerifiedStatus: prof.phoneVerifiedStatus,
            identityVerifiedStatus: prof.identityVerifiedStatus,
          }
        : null,
      stats: {
        totalApplications: apps.length,
        pendingApplications: apps.filter((a) => pendingStatuses.has(a.status)).length,
        acceptedApplications: apps.filter((a) => ['Accepted', 'Disbursement Pending', 'Active', 'Completed'].includes(a.status)).length,
        rejectedApplications: apps.filter((a) => a.status === 'Rejected').length,
        activeLoans: apps.filter((a) => a.status === 'Active' || a.status === 'Overdue').length,
        completedLoans: apps.filter((a) => a.status === 'Completed').length,
        missingDocuments: missing.length,
        upcomingEmiAmount: schedules[0] ? Number(schedules[0].totalEmi) : 0,
        upcomingEmiDate: schedules[0]?.dueDate ?? null,
        unreadNotifications: recentNotifications.filter((n) => !n.isRead).length,
      },
      recentApplications: apps.slice(0, 6),
      missingDocuments: missing,
      upcomingSchedules: schedules,
      notifications: recentNotifications,
    });
  } catch (err) {
    console.error('borrower dashboard failed:', err);
    res.status(500).json({ error: 'Unable to load borrower dashboard.' });
  }
});

// Lender dashboard summary
router.get('/dashboard/lender', requireAuth, requireRoles('lender'), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const uid = req.authUser!.id;
    const [lp] = await db.select().from(lenderProfiles).where(eq(lenderProfiles.userId, uid)).limit(1);
    const [org] = lp?.organizationId
      ? await db.select().from(organizations).where(eq(organizations.id, lp.organizationId)).limit(1)
      : [null];

    const allApps = await db
      .select()
      .from(loanApplications)
      .where(ne(loanApplications.status, 'Draft'))
      .orderBy(desc(loanApplications.createdAt));

    const myDecisions = await db.select().from(loanDecisions).where(eq(loanDecisions.lenderId, uid));
    const myOffers = await db.select().from(loanOffers).where(eq(loanOffers.lenderId, uid));
    const myActive = allApps.filter((a) => a.assignedLenderId === uid && (a.status === 'Active' || a.status === 'Overdue'));
    const myNotes = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, uid))
      .orderBy(desc(notifications.createdAt))
      .limit(8);

    const eligiblePending = allApps.filter((a) =>
      ['Submitted', 'Verification Pending', 'Under Review', 'AI Assessment Completed'].includes(a.status),
    );

    const byLoanType = new Map<string, number>();
    for (const a of allApps.filter((x) => x.assignedLenderId === uid || x.status === 'Active')) {
      const amt = Number(a.approvedAmount ?? a.requestedAmount);
      byLoanType.set(a.loanType, (byLoanType.get(a.loanType) ?? 0) + amt);
    }

    res.json({
      lenderProfile: lp ?? null,
      organization: org ?? null,
      stats: {
        totalRequests: allApps.length,
        pendingRequests: eligiblePending.length,
        acceptedRequests: myDecisions.filter((d) => d.decision === 'accepted').length,
        rejectedRequests: myDecisions.filter((d) => d.decision === 'rejected').length,
        activeLoans: myActive.length,
        openOffers: myOffers.filter((o) => o.status === 'pending').length,
        availableDemoBalance: Number(lp?.availableDemoBalance ?? 0),
        deployedDemoBalance: Number(lp?.deployedDemoBalance ?? 0),
        approvalStatus: lp?.approvalStatus ?? 'pending',
      },
      portfolioByType: Array.from(byLoanType.entries()).map(([name, value]) => ({ name, value })),
      recentRequests: eligiblePending.slice(0, 6),
      notifications: myNotes,
    });
  } catch (err) {
    console.error('lender dashboard failed:', err);
    res.status(500).json({ error: 'Unable to load lender dashboard.' });
  }
});

// List applications scoped strictly to role
router.get('/applications', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const user = req.authUser!;
    let apps: Array<typeof loanApplications.$inferSelect> = [];

    if (user.role === 'borrower') {
      apps = await db
        .select()
        .from(loanApplications)
        .where(eq(loanApplications.borrowerId, user.id))
        .orderBy(desc(loanApplications.createdAt));
    } else if (user.role === 'lender') {
      apps = await db
        .select()
        .from(loanApplications)
        .where(ne(loanApplications.status, 'Draft'))
        .orderBy(desc(loanApplications.createdAt));
    } else {
      apps = await db.select().from(loanApplications).orderBy(desc(loanApplications.createdAt));
      if (user.role === 'auditor') {
        await logAudit({
          actorId: user.id,
          actorEmail: user.email,
          actorRole: 'auditor',
          action: 'AUDITOR_VIEW_ALL_APPLICATIONS',
          resourceType: 'loan_applications',
          resourceId: 'list',
          metadata: { count: apps.length },
        });
      }
    }

    const appIds = apps.map((a) => a.id);
    const assessments =
      appIds.length > 0
        ? await db.select().from(creditAssessments).where(inArray(creditAssessments.applicationId, appIds)).orderBy(desc(creditAssessments.assessedAt))
        : [];
    const frauds =
      appIds.length > 0
        ? await db.select().from(fraudAssessments).where(inArray(fraudAssessments.applicationId, appIds)).orderBy(desc(fraudAssessments.assessedAt))
        : [];
    const missing =
      appIds.length > 0
        ? await db.select().from(missingDocuments).where(and(inArray(missingDocuments.applicationId, appIds), eq(missingDocuments.status, 'missing')))
        : [];
    const offers =
      appIds.length > 0
        ? await db.select().from(loanOffers).where(inArray(loanOffers.applicationId, appIds)).orderBy(desc(loanOffers.createdAt))
        : [];

    const latestAssess = new Map<string, (typeof assessments)[number]>();
    for (const a of assessments) if (!latestAssess.has(a.applicationId)) latestAssess.set(a.applicationId, a);
    const latestFraud = new Map<string, (typeof frauds)[number]>();
    for (const f of frauds) if (!latestFraud.has(f.applicationId)) latestFraud.set(f.applicationId, f);

    const enriched = apps.map((a) => ({
      ...a,
      // Mask direct borrower full identity reference slightly for lenders where appropriate
      borrowerReference: `BRW-${a.borrowerId.slice(0, 6).toUpperCase()}`,
      latestCreditAssessment: latestAssess.get(a.id) ?? null,
      latestFraudAssessment: latestFraud.get(a.id) ?? null,
      missingDocuments: missing.filter((m) => m.applicationId === a.id),
      offers: offers.filter((o) => o.applicationId === a.id),
    }));

    res.json({ applications: enriched });
  } catch (err) {
    console.error('GET /applications failed:', err);
    res.status(500).json({ error: 'Unable to fetch loan applications.' });
  }
});

// Single application detail
router.get('/applications/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id ?? '');
    if (!isUuid(id)) {
      res.status(400).json({ error: 'Invalid application ID.' });
      return;
    }
    const [app] = await db.select().from(loanApplications).where(eq(loanApplications.id, id)).limit(1);
    if (!app) {
      res.status(404).json({ error: 'Loan application not found.' });
      return;
    }
    const user = req.authUser!;
    if (user.role === 'borrower' && app.borrowerId !== user.id) {
      res.status(403).json({ error: 'You may only view your own loan applications.' });
      return;
    }

    const [product] = await db.select().from(loanProducts).where(eq(loanProducts.id, app.productId)).limit(1);
    const assessments = await db
      .select()
      .from(creditAssessments)
      .where(eq(creditAssessments.applicationId, id))
      .orderBy(desc(creditAssessments.assessedAt));
    const frauds = await db
      .select()
      .from(fraudAssessments)
      .where(eq(fraudAssessments.applicationId, id))
      .orderBy(desc(fraudAssessments.assessedAt));
    const missing = await db.select().from(missingDocuments).where(eq(missingDocuments.applicationId, id));
    const offers = await db
      .select()
      .from(loanOffers)
      .where(eq(loanOffers.applicationId, id))
      .orderBy(desc(loanOffers.createdAt));
    const decisions = await db
      .select()
      .from(loanDecisions)
      .where(eq(loanDecisions.applicationId, id))
      .orderBy(desc(loanDecisions.createdAt));
    const schedules = await db
      .select()
      .from(repaymentSchedules)
      .where(eq(repaymentSchedules.applicationId, id))
      .orderBy(repaymentSchedules.installmentNumber);
    const reps = await db
      .select()
      .from(repayments)
      .where(eq(repayments.applicationId, id))
      .orderBy(desc(repayments.paidAt));
    const appDisputes = await db
      .select()
      .from(disputes)
      .where(eq(disputes.applicationId, id))
      .orderBy(desc(disputes.createdAt));
    let docs = await db
      .select()
      .from(loanDocuments)
      .where(eq(loanDocuments.applicationId, id))
      .orderBy(desc(loanDocuments.createdAt));

    // Do not expose sensitive identity documents unnecessarily to lenders
    if (user.role === 'lender') {
      docs = docs.filter((d) => !d.isSensitive);
    }

    if (user.role === 'auditor') {
      await logAudit({
        actorId: user.id,
        actorEmail: user.email,
        actorRole: 'auditor',
        action: 'AUDITOR_VIEW_APPLICATION_DETAIL',
        resourceType: 'loan_application',
        resourceId: app.applicationCode,
      });
    }

    res.json({
      application: {
        ...app,
        borrowerReference: `BRW-${app.borrowerId.slice(0, 6).toUpperCase()}`,
      },
      product: product ?? null,
      creditAssessments: assessments,
      fraudAssessments: frauds,
      missingDocuments: missing,
      offers,
      decisions,
      schedules,
      repayments: reps,
      disputes: appDisputes,
      documents: docs,
    });
  } catch (err) {
    console.error('GET /applications/:id failed:', err);
    res.status(500).json({ error: 'Unable to load application details.' });
  }
});

// Create & submit (or save draft) loan application (borrower only)
router.post('/applications', requireAuth, requireRoles('borrower'), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const schema = z.object({
      productId: z.coerce.number().int().positive(),
      fullName: z.string().trim().min(2).max(120),
      requestedAmount: z.coerce.number().positive(),
      loanPurpose: z.string().trim().min(10, 'Describe the loan purpose in at least 10 characters').max(800),
      monthlyIncome: z.coerce.number().positive('Monthly income must be greater than 0'),
      monthlyExpenses: z.coerce.number().min(0),
      employmentType: z.string().trim().min(2).max(60),
      occupation: z.string().trim().min(2).max(120),
      employmentDurationMonths: z.coerce.number().int().min(0).max(600),
      existingLoans: z.coerce.number().min(0).default(0),
      requestedTenureMonths: z.coerce.number().int().min(3).max(360),
      consentAccepted: z.boolean(),
      attachedDocumentIds: z.array(z.string()).default([]),
      submitNow: z.boolean().default(true),
      allowDuplicateOverride: z.boolean().default(false),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Please check your application fields.',
        fieldErrors: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const d = parsed.data;
    const [product] = await db.select().from(loanProducts).where(eq(loanProducts.id, d.productId)).limit(1);
    if (!product) {
      res.status(404).json({ error: 'Selected loan product was not found.' });
      return;
    }

    if (d.requestedAmount < Number(product.minAmount) || d.requestedAmount > Number(product.maxAmount)) {
      res.status(400).json({
        error: `${product.name} amount must be between ₹${Number(product.minAmount).toLocaleString('en-IN')} and ₹${Number(product.maxAmount).toLocaleString('en-IN')}.`,
      });
      return;
    }
    if (d.requestedTenureMonths < product.minTenureMonths || d.requestedTenureMonths > product.maxTenureMonths) {
      res.status(400).json({
        error: `${product.name} tenure must be between ${product.minTenureMonths} and ${product.maxTenureMonths} months.`,
      });
      return;
    }
    if (d.submitNow && !d.consentAccepted) {
      res.status(400).json({ error: 'You must accept the verification and consent declaration before submitting.' });
      return;
    }

    // Duplicate open application pre-check
    const openSameType = await db
      .select({ id: loanApplications.id, applicationCode: loanApplications.applicationCode, status: loanApplications.status })
      .from(loanApplications)
      .where(and(eq(loanApplications.borrowerId, req.authUser!.id), eq(loanApplications.productId, product.id)));

    const activeDuplicate = openSameType.find(
      (a) => !['Rejected', 'Completed', 'Draft'].includes(a.status),
    );
    if (d.submitNow && activeDuplicate && !d.allowDuplicateOverride) {
      res.status(409).json({
        code: 'DUPLICATE_APPLICATION',
        existingCode: activeDuplicate.applicationCode,
        error: `You already have an open ${product.name} (${activeDuplicate.applicationCode}). Confirm if you still wish to submit for manual review.`,
      });
      return;
    }

    // Generate unique application ID
    const year = new Date().getFullYear();
    const rand = Math.floor(1000 + Math.random() * 9000);
    const applicationCode = `TL-${year}-${rand}${String(Date.now()).slice(-2)}`;

    const validDocIds = d.attachedDocumentIds.filter(isUuid);
    const ownedDocs =
      validDocIds.length > 0
        ? await db
            .select()
            .from(loanDocuments)
            .where(and(inArray(loanDocuments.id, validDocIds), eq(loanDocuments.ownerId, req.authUser!.id)))
        : [];

    // Also include borrower's existing reusable verified/uploaded docs when checking categories
    const allBorrowerDocs = await db
      .select()
      .from(loanDocuments)
      .where(eq(loanDocuments.ownerId, req.authUser!.id));
    const attachedCategories = new Set([...ownedDocs.map((x) => x.category), ...allBorrowerDocs.filter((x) => x.category === 'Identity Documents').map((x) => x.category)]);

    const requiredList = Array.isArray(product.requiredDocuments) ? product.requiredDocuments : [];
    const missingItems = requiredList.filter((reqDoc) => !attachedCategories.has(reqDoc.category));

    const initialStatus = !d.submitNow
      ? 'Draft'
      : missingItems.length > 0
        ? 'Documents Missing'
        : 'AI Assessment Completed';

    const nowIso = new Date().toISOString();
    const timeline: Array<{ stage: string; detail: string; actor: string; at: string }> = [
      {
        stage: d.submitNow ? 'Submitted' : 'Draft',
        detail: `${product.name} request for ₹${d.requestedAmount.toLocaleString('en-IN')} created (${ownedDocs.length} attached document(s)).`,
        actor: d.fullName,
        at: nowIso,
      },
    ];
    if (d.submitNow && missingItems.length > 0) {
      timeline.push({
        stage: 'Documents Missing',
        detail: `Missing required categories: ${missingItems.map((m) => m.label).join(', ')}.`,
        actor: 'Verification Policy Engine',
        at: nowIso,
      });
    }

    const canonicalPayload = buildApplicationCanonicalPayload({
      applicationCode,
      borrowerId: req.authUser!.id,
      loanType: product.name,
      requestedAmount: d.requestedAmount,
      monthlyIncome: d.monthlyIncome,
      monthlyExpenses: d.monthlyExpenses,
      existingLoans: d.existingLoans,
      requestedTenureMonths: d.requestedTenureMonths,
      loanPurpose: d.loanPurpose,
    });
    const canonicalHash = computeRecordHash(canonicalPayload);

    const [created] = await db
      .insert(loanApplications)
      .values({
        applicationCode,
        borrowerId: req.authUser!.id,
        productId: product.id,
        loanType: product.name,
        fullName: d.fullName,
        requestedAmount: d.requestedAmount.toFixed(2),
        loanPurpose: d.loanPurpose,
        monthlyIncome: d.monthlyIncome.toFixed(2),
        monthlyExpenses: d.monthlyExpenses.toFixed(2),
        employmentType: d.employmentType,
        occupation: d.occupation,
        employmentDurationMonths: d.employmentDurationMonths,
        existingLoans: d.existingLoans.toFixed(2),
        requestedTenureMonths: d.requestedTenureMonths,
        consentAccepted: d.consentAccepted,
        consentTimestamp: d.consentAccepted ? new Date() : null,
        status: initialStatus,
        verificationStatus: missingItems.length > 0 ? 'Documents Pending' : 'Pending Verification',
        aiAssessmentStatus: d.submitNow ? 'Completed' : 'Not Run',
        canonicalPayloadHash: canonicalHash,
        timeline,
      })
      .returning();

    if (ownedDocs.length > 0) {
      await db
        .update(loanDocuments)
        .set({ applicationId: created.id, verificationStatus: 'Pending Verification', updatedAt: new Date() })
        .where(inArray(loanDocuments.id, ownedDocs.map((x) => x.id)));
    }

    if (missingItems.length > 0) {
      await db.insert(missingDocuments).values(
        missingItems.map((m) => ({
          applicationId: created.id,
          borrowerId: req.authUser!.id,
          documentCategory: m.category,
          documentLabel: m.label,
          reason: `Required under ${product.name} verification policy.`,
          status: 'missing',
        })),
      );
    }

    let creditAssessment = null;
    let fraudAssessment = null;

    if (d.submitNow) {
      // Run real trained ML credit risk model (strictly separate from fraud signals)
      const pred = runCreditRiskPrediction({
        monthlyIncome: d.monthlyIncome,
        monthlyExpenses: d.monthlyExpenses,
        existingDebt: d.existingLoans,
        employmentDurationMonths: d.employmentDurationMonths,
        repaymentHistoryScore: 78,
        missedPayments: 0,
        requestedLoanAmount: d.requestedAmount,
        loanTenureMonths: d.requestedTenureMonths,
        benchmarkRatePct: Number(product.baseInterestRate),
      });

      const aiPayload = {
        applicationId: created.id,
        modelName: pred.modelName,
        modelVersion: pred.modelVersion,
        defaultProbability: pred.defaultProbability.toFixed(5),
        creditScore: pred.creditScore,
        riskCategory: pred.riskCategory,
      };
      const [ca] = await db
        .insert(creditAssessments)
        .values({
          applicationId: created.id,
          modelName: pred.modelName,
          modelVersion: pred.modelVersion,
          defaultProbability: pred.defaultProbability.toFixed(5),
          creditScore: pred.creditScore,
          riskCategory: pred.riskCategory,
          recommendedRateBand: pred.recommendedRateBand,
          maxSafeEmi: pred.maxSafeEmi.toFixed(2),
          estimatedEmi: pred.estimatedEmi.toFixed(2),
          featureInputs: pred.featureInputs,
          shapContributions: pred.shapContributions,
          positiveFactors: pred.positiveFactors,
          negativeFactors: pred.negativeFactors,
          explanationEn: pred.explanationEn,
          explanationTe: pred.explanationTe,
          modelMetrics: pred.modelMetrics,
          recordHash: computeRecordHash(aiPayload),
        })
        .returning();
      creditAssessment = ca;

      await db.insert(borrowerFinancialProfiles).values({
        userId: req.authUser!.id,
        applicationId: created.id,
        monthlyIncome: d.monthlyIncome.toFixed(2),
        monthlyExpenses: d.monthlyExpenses.toFixed(2),
        existingDebt: d.existingLoans.toFixed(2),
        debtToIncomeRatio: pred.debtToIncomeRatio.toFixed(4),
        employmentDurationMonths: d.employmentDurationMonths,
        repaymentHistoryScore: '78.00',
        missedPayments: 0,
        netDisposableIncome: pred.netDisposableIncome.toFixed(2),
      });

      const updatedTimeline = [
        ...timeline,
        {
          stage: 'AI Assessment Completed',
          detail: `Trained ML model scored ${pred.creditScore}/900 (${pred.riskCategory}).`,
          actor: 'TrustLend AI Engine',
          at: new Date().toISOString(),
        },
      ];
      await db
        .update(loanApplications)
        .set({ timeline: updatedTimeline, updatedAt: new Date() })
        .where(eq(loanApplications.id, created.id));

      // Anchor application + AI assessment on cryptographic ledger
      await recordLedgerEvent({
        eventType: 'APPLICATION_RECORDED',
        loanReference: applicationCode,
        entityType: 'loan_application',
        entityId: created.id,
        actorRole: 'borrower',
        payload: canonicalPayload,
      });
      await recordLedgerEvent({
        eventType: 'AI_ASSESSMENT_RECORDED',
        loanReference: applicationCode,
        entityType: 'credit_assessment',
        entityId: ca.id,
        actorRole: 'system',
        payload: aiPayload,
      });

      const [prof] = await db.select().from(profiles).where(eq(profiles.id, req.authUser!.id)).limit(1);
      fraudAssessment = await runFraudAndDuplicateChecks({
        userId: req.authUser!.id,
        applicationId: created.id,
        applicationCode,
        phone: prof?.phone ?? '',
        email: req.authUser!.email,
        loanType: product.name,
        requestedAmount: d.requestedAmount,
        monthlyIncome: d.monthlyIncome,
      });

      await sendNotification({
        userId: req.authUser!.id,
        targetRole: 'borrower',
        category: missingItems.length > 0 ? 'missing_documents' : 'application_submitted',
        title:
          missingItems.length > 0
            ? `Application ${applicationCode} Submitted — ${missingItems.length} Document(s) Missing`
            : `Application ${applicationCode} Submitted & Scored`,
        message:
          missingItems.length > 0
            ? `Upload ${missingItems.map((m) => m.label).join(', ')} in Document Center or Application Status.`
            : `Your ${product.name} request is recorded and AI credit risk assessment is ready to inspect.`,
        linkPath: '/borrower/applications',
      });

      await notifyRole({
        role: 'lender',
        category: 'new_loan_request',
        title: `New ${product.name} Request (${applicationCode})`,
        message: `₹${d.requestedAmount.toLocaleString('en-IN')} requested for ${d.requestedTenureMonths} months · ${pred.riskCategory}.`,
        linkPath: '/lender/requests',
      });
    }

    await logAudit({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: 'borrower',
      action: d.submitNow ? 'APPLICATION_SUBMITTED' : 'APPLICATION_DRAFT_SAVED',
      resourceType: 'loan_application',
      resourceId: applicationCode,
    });

    res.status(201).json({
      application: created,
      missingDocuments: missingItems,
      creditAssessment,
      fraudAssessment,
    });
  } catch (err) {
    console.error('POST /applications failed:', err);
    res.status(500).json({ error: 'Unable to submit loan application.' });
  }
});

// Helper verifying approved lender before privileged lending actions
async function requireApprovedLender(userId: string) {
  const [lp] = await db.select().from(lenderProfiles).where(eq(lenderProfiles.userId, userId)).limit(1);
  if (!lp || lp.approvalStatus !== 'approved') return null;
  return lp;
}

// Lender sends a structured loan offer
router.post('/applications/:id/offers', requireAuth, requireRoles('lender'), async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id ?? '');
    if (!isUuid(id)) {
      res.status(400).json({ error: 'Invalid application ID.' });
      return;
    }
    const lp = await requireApprovedLender(req.authUser!.id);
    if (!lp) {
      res.status(403).json({
        error: 'Administrator approval is required before your lender account can issue loan offers.',
      });
      return;
    }
    const schema = z.object({
      offeredAmount: z.coerce.number().positive(),
      interestRate: z.coerce.number().min(2).max(36),
      tenureMonths: z.coerce.number().int().min(3).max(360),
      termsSummary: z.string().trim().min(5).max(600),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid offer details.' });
      return;
    }
    const [app] = await db.select().from(loanApplications).where(eq(loanApplications.id, id)).limit(1);
    if (!app) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    const d = parsed.data;
    const { monthlyEmi } = buildAmortizationSchedule({
      applicationId: id,
      principal: d.offeredAmount,
      annualRatePct: d.interestRate,
      tenureMonths: d.tenureMonths,
    });

    const [offer] = await db
      .insert(loanOffers)
      .values({
        applicationId: id,
        lenderId: req.authUser!.id,
        offeredAmount: d.offeredAmount.toFixed(2),
        interestRate: d.interestRate.toFixed(2),
        tenureMonths: d.tenureMonths,
        monthlyEmi: monthlyEmi.toFixed(2),
        termsSummary: d.termsSummary,
      })
      .returning();

    await sendNotification({
      userId: app.borrowerId,
      targetRole: 'borrower',
      category: 'loan_offer',
      title: `New Loan Offer for ${app.applicationCode}`,
      message: `₹${d.offeredAmount.toLocaleString('en-IN')} at ${d.interestRate}% p.a. for ${d.tenureMonths} months (EMI ₹${Math.round(monthlyEmi).toLocaleString('en-IN')}).`,
      linkPath: '/borrower/applications',
    });

    res.status(201).json({ offer });
  } catch (err) {
    console.error('POST offer failed:', err);
    res.status(500).json({ error: 'Unable to send loan offer.' });
  }
});

// Lender decision: accept, reject with reason, or request more documents
router.post('/applications/:id/decision', requireAuth, requireRoles('lender'), async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id ?? '');
    if (!isUuid(id)) {
      res.status(400).json({ error: 'Invalid application ID.' });
      return;
    }
    const lp = await requireApprovedLender(req.authUser!.id);
    if (!lp) {
      res.status(403).json({
        error: 'Administrator approval is required before your lender account can approve, reject, or request documents.',
      });
      return;
    }
    const schema = z.object({
      decision: z.enum(['accepted', 'rejected', 'more_docs_requested']),
      approvedAmount: z.coerce.number().positive().optional(),
      interestRate: z.coerce.number().min(2).max(36).optional(),
      tenureMonths: z.coerce.number().int().min(3).max(360).optional(),
      reason: z.string().trim().min(5, 'Provide a clear reason or note (at least 5 characters)').max(600),
      requestedDocumentCategory: z.string().trim().optional(),
      requestedDocumentLabel: z.string().trim().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid decision payload.' });
      return;
    }
    const d = parsed.data;
    const [app] = await db.select().from(loanApplications).where(eq(loanApplications.id, id)).limit(1);
    if (!app) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    if (['Active', 'Completed', 'Disbursement Pending'].includes(app.status)) {
      res.status(409).json({ error: `Cannot record a new decision when application status is "${app.status}".` });
      return;
    }

    const timeline = Array.isArray(app.timeline) ? [...app.timeline] : [];
    const nowIso = new Date().toISOString();

    if (d.decision === 'more_docs_requested') {
      const cat = d.requestedDocumentCategory || 'Supporting Documents';
      const label = d.requestedDocumentLabel || 'Additional Supporting Document';
      await db.insert(missingDocuments).values({
        applicationId: app.id,
        borrowerId: app.borrowerId,
        documentCategory: cat,
        documentLabel: label,
        reason: d.reason,
        status: 'missing',
        requestedBy: req.authUser!.id,
      });
      timeline.push({
        stage: 'Documents Missing',
        detail: `Lender requested "${label}": ${d.reason}`,
        actor: req.authUser!.fullName,
        at: nowIso,
      });
      await db
        .update(loanApplications)
        .set({ status: 'Documents Missing', timeline, updatedAt: new Date() })
        .where(eq(loanApplications.id, app.id));
      await sendNotification({
        userId: app.borrowerId,
        targetRole: 'borrower',
        category: 'missing_documents',
        title: `Additional Document Requested (${app.applicationCode})`,
        message: `Please upload ${label}. Note: ${d.reason}`,
        linkPath: '/borrower/applications',
      });
      res.json({ status: 'Documents Missing', message: 'Document request sent to borrower.' });
      return;
    }

    const approvedAmt = d.decision === 'accepted' ? (d.approvedAmount ?? Number(app.requestedAmount)) : null;
    const rate = d.decision === 'accepted' ? (d.interestRate ?? 10.5) : null;
    const tenure = d.decision === 'accepted' ? (d.tenureMonths ?? app.requestedTenureMonths) : null;

    const decisionPayload = {
      applicationId: app.id,
      lenderId: req.authUser!.id,
      decision: d.decision,
      approvedAmount: approvedAmt !== null ? approvedAmt.toFixed(2) : null,
      interestRate: rate !== null ? rate.toFixed(2) : null,
      tenureMonths: tenure,
      reason: d.reason,
    };

    const [decRecord] = await db
      .insert(loanDecisions)
      .values({
        applicationId: app.id,
        lenderId: req.authUser!.id,
        decision: d.decision,
        approvedAmount: decisionPayload.approvedAmount,
        interestRate: decisionPayload.interestRate,
        tenureMonths: tenure,
        reason: d.reason,
        aiReviewed: true,
        recordHash: computeRecordHash(decisionPayload),
      })
      .returning();

    const nextStatus = d.decision === 'accepted' ? 'Accepted' : 'Rejected';
    timeline.push({
      stage: nextStatus,
      detail:
        d.decision === 'accepted'
          ? `Approved ₹${approvedAmt!.toLocaleString('en-IN')} at ${rate}% p.a. for ${tenure} months. ${d.reason}`
          : `Application rejected: ${d.reason}`,
      actor: req.authUser!.fullName,
      at: nowIso,
    });

    await db
      .update(loanApplications)
      .set({
        status: nextStatus,
        lenderDecisionStatus: nextStatus,
        assignedLenderId: req.authUser!.id,
        approvedAmount: decisionPayload.approvedAmount,
        interestRate: decisionPayload.interestRate,
        requestedTenureMonths: tenure ?? app.requestedTenureMonths,
        disbursementStatus: d.decision === 'accepted' ? 'Disbursement Pending' : 'Not Disbursed',
        rejectionReason: d.decision === 'rejected' ? d.reason : null,
        decisionDate: new Date(),
        timeline,
        updatedAt: new Date(),
      })
      .where(eq(loanApplications.id, app.id));

    await recordLedgerEvent({
      eventType: 'LENDER_DECISION_RECORDED',
      loanReference: app.applicationCode,
      entityType: 'loan_decision',
      entityId: decRecord.id,
      actorRole: 'lender',
      payload: decisionPayload,
    });

    await sendNotification({
      userId: app.borrowerId,
      targetRole: 'borrower',
      category: 'lender_decision',
      title: `Application ${app.applicationCode} ${nextStatus}`,
      message:
        d.decision === 'accepted'
          ? `Congratulations! Approved for ₹${approvedAmt!.toLocaleString('en-IN')} at ${rate}% p.a. Awaiting simulated disbursement.`
          : `Reason: ${d.reason}. You may submit a clarification or appeal from Application Status.`,
      linkPath: '/borrower/applications',
    });

    await logAudit({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: 'lender',
      action: `LOAN_${d.decision.toUpperCase()}`,
      resourceType: 'loan_application',
      resourceId: app.applicationCode,
      metadata: { approvedAmount: approvedAmt, rate, tenure },
    });

    res.json({ decision: decRecord, status: nextStatus });
  } catch (err) {
    console.error('POST decision failed:', err);
    res.status(500).json({ error: 'Unable to record lender decision.' });
  }
});

// Simulated loan disbursement (prevents duplicate disbursement transactionally)
router.post('/applications/:id/disburse', requireAuth, requireRoles('lender'), async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id ?? '');
    if (!isUuid(id)) {
      res.status(400).json({ error: 'Invalid application ID.' });
      return;
    }
    const lp = await requireApprovedLender(req.authUser!.id);
    if (!lp) {
      res.status(403).json({ error: 'Only approved lenders can trigger simulated disbursement.' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const [app] = await tx.select().from(loanApplications).where(eq(loanApplications.id, id)).limit(1);
      if (!app) return { error: 'Application not found.', code: 404 as const };
      if (app.assignedLenderId && app.assignedLenderId !== req.authUser!.id) {
        return { error: 'Only the approving lender can disburse this loan.', code: 403 as const };
      }
      if (app.disbursedAt || app.status === 'Active' || app.status === 'Completed') {
        return { error: 'Duplicate disbursement prevented: this loan has already been disbursed.', code: 409 as const };
      }
      if (app.status !== 'Accepted' && app.status !== 'Disbursement Pending') {
        return { error: 'Loan must be accepted before simulated disbursement.', code: 400 as const };
      }
      const principal = Number(app.approvedAmount ?? app.requestedAmount);
      const rate = Number(app.interestRate ?? 10.5);
      const [freshLp] = await tx.select().from(lenderProfiles).where(eq(lenderProfiles.userId, req.authUser!.id)).limit(1);
      if (!freshLp || Number(freshLp.availableDemoBalance) < principal) {
        return { error: 'Insufficient available demo lending balance for this disbursement.', code: 400 as const };
      }

      const sched = buildAmortizationSchedule({
        applicationId: app.id,
        principal,
        annualRatePct: rate,
        tenureMonths: app.requestedTenureMonths,
      });

      await tx.insert(repaymentSchedules).values(sched.rows);

      const timeline = Array.isArray(app.timeline) ? [...app.timeline] : [];
      timeline.push({
        stage: 'Active',
        detail: `Simulated disbursement of ₹${principal.toLocaleString('en-IN')} completed (no real money moved). ${sched.rows.length}-installment EMI schedule generated.`,
        actor: req.authUser!.fullName,
        at: new Date().toISOString(),
      });

      const [updated] = await tx
        .update(loanApplications)
        .set({
          status: 'Active',
          disbursementStatus: 'Simulated Disbursement Completed',
          disbursedAt: new Date(),
          outstandingBalance: sched.totalPayable.toFixed(2),
          totalRepaid: '0.00',
          timeline,
          updatedAt: new Date(),
        })
        .where(eq(loanApplications.id, app.id))
        .returning();

      await tx
        .update(lenderProfiles)
        .set({
          availableDemoBalance: sql`${lenderProfiles.availableDemoBalance} - ${principal.toFixed(2)}::numeric`,
          deployedDemoBalance: sql`${lenderProfiles.deployedDemoBalance} + ${principal.toFixed(2)}::numeric`,
          updatedAt: new Date(),
        })
        .where(eq(lenderProfiles.userId, req.authUser!.id));

      // Create simulated loan agreement metadata row in Document Center
      const agreementHash = sha256Hex(`AGREEMENT:${app.applicationCode}:${principal}:${rate}:${app.requestedTenureMonths}`);
      await tx.insert(loanDocuments).values({
        ownerId: app.borrowerId,
        applicationId: app.id,
        category: 'Loan Agreements',
        documentLabel: `Loan Agreement — ${app.applicationCode}`,
        originalFilename: `${app.applicationCode}_agreement.pdf`,
        storedFilename: `agreement_${app.applicationCode}.pdf`,
        mimeType: 'application/pdf',
        fileSizeBytes: 3640,
        sha256Hash: agreementHash,
        isEncrypted: true,
        verificationStatus: 'Verified',
        isSensitive: false,
        ipfsStatus: 'awaiting_ipfs_config',
        ipfsCid: null,
        accessPolicy: 'owner_lender_admin_auditor',
        isSeededSample: true,
        sampleKind: 'agreement',
      });

      return { updated, principal, monthlyEmi: sched.monthlyEmi, totalPayable: sched.totalPayable, agreementHash };
    });

    if ('error' in result) {
      res.status(result.code ?? 400).json({ error: result.error });
      return;
    }

    await recordLedgerEvent({
      eventType: 'DISBURSEMENT_RECORDED',
      loanReference: result.updated.applicationCode,
      entityType: 'loan_application',
      entityId: result.updated.id,
      actorRole: 'lender',
      payload: {
        applicationCode: result.updated.applicationCode,
        disbursedAmount: result.principal.toFixed(2),
        mode: 'simulated_sandbox',
        lenderId: req.authUser!.id,
      },
    });
    await recordLedgerEvent({
      eventType: 'AGREEMENT_ANCHORED',
      loanReference: result.updated.applicationCode,
      entityType: 'loan_application',
      entityId: result.updated.id,
      actorRole: 'system',
      payload: {
        applicationCode: result.updated.applicationCode,
        agreementSha256: result.agreementHash,
      },
    });

    await sendNotification({
      userId: result.updated.borrowerId,
      targetRole: 'borrower',
      category: 'disbursement',
      title: `Simulated Disbursement Completed (${result.updated.applicationCode})`,
      message: `₹${result.principal.toLocaleString('en-IN')} simulated disbursement is active. Your EMI schedule and agreement PDF are ready.`,
      linkPath: '/borrower/repayments',
    });

    res.json({
      application: result.updated,
      monthlyEmi: result.monthlyEmi,
      totalPayable: result.totalPayable,
    });
  } catch (err) {
    console.error('POST disburse failed:', err);
    res.status(500).json({ error: 'Unable to complete simulated disbursement.' });
  }
});

// Simulated EMI repayment (prevents duplicate payment, invalid amounts, overpayment, and unauthorized callers)
router.post('/applications/:id/repay', requireAuth, requireRoles('borrower'), async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id ?? '');
    if (!isUuid(id)) {
      res.status(400).json({ error: 'Invalid application ID.' });
      return;
    }
    const schema = z.object({
      scheduleId: z.coerce.number().int().positive().optional(),
      amount: z.coerce.number().positive('Payment amount must be greater than 0'),
      paymentMethod: z.string().trim().max(80).default('Simulated UPI/NEFT Sandbox'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid payment request.' });
      return;
    }

    const txResult = await db.transaction(async (tx) => {
      const [app] = await tx.select().from(loanApplications).where(eq(loanApplications.id, id)).limit(1);
      if (!app) return { error: 'Loan not found.', code: 404 as const };
      if (app.borrowerId !== req.authUser!.id) {
        return { error: 'Unauthorized: you can only pay your own loan.', code: 403 as const };
      }
      if (app.status !== 'Active' && app.status !== 'Overdue') {
        return { error: `Repayments are only allowed for Active loans (current status: ${app.status}).`, code: 400 as const };
      }

      const outstanding = Number(app.outstandingBalance ?? 0);
      if (outstanding <= 0) {
        return { error: 'This loan already has a zero outstanding balance.', code: 409 as const };
      }

      let targetSchedule: (typeof repaymentSchedules.$inferSelect) | null = null;
      if (parsed.data.scheduleId) {
        const [s] = await tx
          .select()
          .from(repaymentSchedules)
          .where(and(eq(repaymentSchedules.id, parsed.data.scheduleId), eq(repaymentSchedules.applicationId, app.id)))
          .limit(1);
        if (!s) return { error: 'Installment not found for this loan.', code: 404 as const };
        if (s.status === 'paid') {
          return { error: `Duplicate payment prevented: installment #${s.installmentNumber} is already paid.`, code: 409 as const };
        }
        targetSchedule = s;
      }

      const amount = Math.round(parsed.data.amount * 100) / 100;
      if (amount > outstanding + 0.01) {
        return {
          error: `Overpayment prevented: ₹${amount.toLocaleString('en-IN')} exceeds the outstanding balance of ₹${outstanding.toLocaleString('en-IN')}.`,
          code: 400 as const,
        };
      }

      const receiptNumber = `RCPT-${app.applicationCode.replace('TL-', '')}-${Date.now().toString().slice(-5)}`;
      const repPayload = {
        receiptNumber,
        applicationId: app.id,
        borrowerId: req.authUser!.id,
        amount: amount.toFixed(2),
      };

      const [rep] = await tx
        .insert(repayments)
        .values({
          receiptNumber,
          applicationId: app.id,
          scheduleId: targetSchedule?.id ?? null,
          borrowerId: req.authUser!.id,
          amount: amount.toFixed(2),
          paymentMethod: parsed.data.paymentMethod,
          recordHash: computeRecordHash(repPayload),
        })
        .returning();

      if (targetSchedule && amount + 0.01 >= Number(targetSchedule.totalEmi)) {
        await tx
          .update(repaymentSchedules)
          .set({ status: 'paid', paidAt: new Date() })
          .where(eq(repaymentSchedules.id, targetSchedule.id));
      } else if (!targetSchedule) {
        // Apply to earliest unpaid installment if amount covers it
        const [nextUnpaid] = await tx
          .select()
          .from(repaymentSchedules)
          .where(and(eq(repaymentSchedules.applicationId, app.id), ne(repaymentSchedules.status, 'paid')))
          .orderBy(repaymentSchedules.installmentNumber)
          .limit(1);
        if (nextUnpaid && amount + 0.01 >= Number(nextUnpaid.totalEmi)) {
          await tx
            .update(repaymentSchedules)
            .set({ status: 'paid', paidAt: new Date() })
            .where(eq(repaymentSchedules.id, nextUnpaid.id));
        }
      }

      const newOutstanding = Math.max(0, Math.round((outstanding - amount) * 100) / 100);
      const newTotalRepaid = Math.round((Number(app.totalRepaid) + amount) * 100) / 100;
      const isCompleted = newOutstanding <= 0.5;
      const timeline = Array.isArray(app.timeline) ? [...app.timeline] : [];
      timeline.push({
        stage: isCompleted ? 'Completed' : 'Active',
        detail: `Simulated repayment of ₹${amount.toLocaleString('en-IN')} recorded (Receipt ${receiptNumber}).${isCompleted ? ' Loan closed.' : ''}`,
        actor: req.authUser!.fullName,
        at: new Date().toISOString(),
      });

      const [updatedApp] = await tx
        .update(loanApplications)
        .set({
          outstandingBalance: (isCompleted ? 0 : newOutstanding).toFixed(2),
          totalRepaid: newTotalRepaid.toFixed(2),
          status: isCompleted ? 'Completed' : 'Active',
          timeline,
          updatedAt: new Date(),
        })
        .where(eq(loanApplications.id, app.id))
        .returning();

      if (app.assignedLenderId) {
        await tx
          .update(lenderProfiles)
          .set({
            availableDemoBalance: sql`${lenderProfiles.availableDemoBalance} + ${amount.toFixed(2)}::numeric`,
            updatedAt: new Date(),
          })
          .where(eq(lenderProfiles.userId, app.assignedLenderId));
      }

      return { rep, updatedApp, isCompleted, repPayload };
    });

    if ('error' in txResult) {
      res.status(txResult.code ?? 400).json({ error: txResult.error });
      return;
    }

    await recordLedgerEvent({
      eventType: 'REPAYMENT_RECORDED',
      loanReference: txResult.updatedApp.applicationCode,
      entityType: 'repayment',
      entityId: txResult.rep.id,
      actorRole: 'borrower',
      payload: txResult.repPayload,
    });

    if (txResult.isCompleted) {
      await recordLedgerEvent({
        eventType: 'LOAN_CLOSED',
        loanReference: txResult.updatedApp.applicationCode,
        entityType: 'loan_application',
        entityId: txResult.updatedApp.id,
        actorRole: 'system',
        payload: {
          applicationCode: txResult.updatedApp.applicationCode,
          totalRepaid: txResult.updatedApp.totalRepaid,
          closedAt: new Date().toISOString(),
        },
      });
    }

    await sendNotification({
      userId: req.authUser!.id,
      targetRole: 'borrower',
      category: 'payment_confirmation',
      title: `Payment Receipt ${txResult.rep.receiptNumber}`,
      message: `Simulated repayment of ₹${Number(txResult.rep.amount).toLocaleString('en-IN')} recorded. Outstanding: ₹${Number(txResult.updatedApp.outstandingBalance).toLocaleString('en-IN')}.`,
      linkPath: '/borrower/repayments',
    });

    if (txResult.updatedApp.assignedLenderId) {
      await sendNotification({
        userId: txResult.updatedApp.assignedLenderId,
        targetRole: 'lender',
        category: 'repayment_update',
        title: `Repayment Received (${txResult.updatedApp.applicationCode})`,
        message: `Simulated installment of ₹${Number(txResult.rep.amount).toLocaleString('en-IN')} recorded (Receipt ${txResult.rep.receiptNumber}).`,
        linkPath: '/lender/repayments',
      });
    }

    res.status(201).json({ repayment: txResult.rep, application: txResult.updatedApp });
  } catch (err) {
    console.error('POST repay failed:', err);
    res.status(500).json({ error: 'Unable to process simulated repayment.' });
  }
});

// Download real PDF repayment receipt
router.get('/repayments/:id/receipt.pdf', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id ?? '');
    if (!isUuid(id)) {
      res.status(400).json({ error: 'Invalid repayment ID.' });
      return;
    }
    const [rep] = await db.select().from(repayments).where(eq(repayments.id, id)).limit(1);
    if (!rep) {
      res.status(404).json({ error: 'Receipt not found.' });
      return;
    }
    const [app] = await db.select().from(loanApplications).where(eq(loanApplications.id, rep.applicationId)).limit(1);
    if (req.authUser!.role === 'borrower' && rep.borrowerId !== req.authUser!.id) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }
    if (req.authUser!.role === 'lender' && app?.assignedLenderId !== req.authUser!.id) {
      res.status(403).json({ error: 'Lenders may only download receipts for their assigned loans.' });
      return;
    }
    const pdf = generateSimplePdf({
      title: 'SIMULATED REPAYMENT RECEIPT',
      subtitle: `Receipt ${rep.receiptNumber}  |  No Real Money Transferred`,
      sections: [
        {
          heading: 'Payment Summary',
          lines: [
            `Receipt Number: ${rep.receiptNumber}`,
            `Application Reference: ${app?.applicationCode ?? rep.applicationId}`,
            `Loan Category: ${app?.loanType ?? 'Loan'}`,
            `Amount Paid (Simulated): INR ${Number(rep.amount).toLocaleString('en-IN')}`,
            `Payment Channel: ${rep.paymentMethod}`,
            `Payment Date: ${rep.paidAt.toISOString()}`,
            `Remaining Balance: INR ${Number(app?.outstandingBalance ?? 0).toLocaleString('en-IN')}`,
          ],
        },
        {
          heading: 'Cryptographic Integrity Proof',
          lines: [
            `Record Hash (keccak256): ${rep.recordHash}`,
            'Anchored on the TrustLend immutable ledger for independent auditor verification.',
          ],
        },
      ],
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${rep.receiptNumber}.pdf"`);
    res.send(pdf);
  } catch (err) {
    console.error('receipt pdf failed:', err);
    res.status(500).json({ error: 'Unable to generate receipt PDF.' });
  }
});

// Download real PDF loan agreement
router.get('/applications/:id/agreement.pdf', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id ?? '');
    if (!isUuid(id)) {
      res.status(400).json({ error: 'Invalid application ID.' });
      return;
    }
    const [app] = await db.select().from(loanApplications).where(eq(loanApplications.id, id)).limit(1);
    if (!app) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    if (req.authUser!.role === 'borrower' && app.borrowerId !== req.authUser!.id) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }
    if (req.authUser!.role === 'lender' && app.assignedLenderId !== req.authUser!.id) {
      res.status(403).json({ error: 'Lenders may only download agreements for their assigned loans.' });
      return;
    }
    const pdf = generateSimplePdf({
      title: 'SIMULATED SMART LOAN AGREEMENT',
      subtitle: `Application ${app.applicationCode}  |  ${app.loanType}`,
      sections: [
        {
          heading: '1. Parties & Sanction Terms',
          lines: [
            `Borrower: ${req.authUser!.role === 'lender' ? `BRW-${app.borrowerId.slice(0, 6).toUpperCase()} (${app.fullName})` : app.fullName}`,
            `Loan Type: ${app.loanType}`,
            `Approved Principal (Simulated): INR ${Number(app.approvedAmount ?? app.requestedAmount).toLocaleString('en-IN')}`,
            `Annual Interest Rate: ${app.interestRate ?? 'Pending'}% p.a. (monthly reducing balance)`,
            `Repayment Tenure: ${app.requestedTenureMonths} months`,
            `Disbursement Status: ${app.disbursementStatus}`,
            `Decision Date: ${app.decisionDate ? app.decisionDate.toISOString().slice(0, 10) : 'Pending'}`,
          ],
        },
        {
          heading: '2. Transparency & Non-Automated Finality',
          lines: [
            'AI credit risk scores and SHAP explanations were used strictly as decision-support inputs.',
            'No protected personal characteristics were used for credit scoring.',
            'Final sanction was recorded by an authorized administrator-approved lender.',
            'This agreement governs a simulated academic demonstration. No real funds are disbursed.',
          ],
        },
        {
          heading: '3. Ledger Commitment',
          lines: [
            `Canonical Application Hash: ${app.canonicalPayloadHash}`,
            'Tampering with sanction terms or repayment records triggers an auditor integrity alert.',
          ],
        },
      ],
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${app.applicationCode}_agreement.pdf"`);
    res.send(pdf);
  } catch (err) {
    console.error('agreement pdf failed:', err);
    res.status(500).json({ error: 'Unable to generate agreement PDF.' });
  }
});

// Raise a dispute / rejection appeal / clarification (borrower or lender)
router.post('/disputes', requireAuth, requireRoles('borrower', 'lender'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      applicationId: z.string().regex(UUID_RE),
      category: z.string().trim().min(3).max(80),
      subject: z.string().trim().min(4).max(160),
      description: z.string().trim().min(10).max(1500),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid appeal payload.' });
      return;
    }
    const [app] = await db.select().from(loanApplications).where(eq(loanApplications.id, parsed.data.applicationId)).limit(1);
    if (!app) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    if (req.authUser!.role === 'borrower' && app.borrowerId !== req.authUser!.id) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }
    const disputeCode = `DSP-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
    const [created] = await db
      .insert(disputes)
      .values({
        disputeCode,
        applicationId: app.id,
        raisedBy: req.authUser!.id,
        category: parsed.data.category,
        subject: parsed.data.subject,
        description: parsed.data.description,
      })
      .returning();

    await notifyRole({
      role: 'admin',
      category: 'dispute',
      title: `New Dispute / Appeal ${disputeCode}`,
      message: `${req.authUser!.fullName} opened "${parsed.data.subject}" on ${app.applicationCode}.`,
      linkPath: '/admin/disputes',
    });

    res.status(201).json({ dispute: created });
  } catch (err) {
    console.error('POST dispute failed:', err);
    res.status(500).json({ error: 'Unable to submit dispute or appeal.' });
  }
});

// Notifications feed & mark read
router.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.authUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(50);
    res.json({ notifications: rows });
  } catch (err) {
    console.error('GET notifications failed:', err);
    res.status(500).json({ error: 'Unable to load notifications.' });
  }
});

router.patch('/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.authUser!.role === 'auditor') {
      res.status(403).json({ error: 'Auditor accounts are strictly read-only.' });
      return;
    }
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.authUser!.id));
    res.json({ success: true });
  } catch (err) {
    console.error('read-all failed:', err);
    res.status(500).json({ error: 'Unable to mark notifications as read.' });
  }
});

// List lender's sent offers or offers on a borrower's applications
router.get('/offers', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const rows = await db
      .select({
        offer: loanOffers,
        applicationCode: loanApplications.applicationCode,
        loanType: loanApplications.loanType,
        applicationStatus: loanApplications.status,
        borrowerId: loanApplications.borrowerId,
        lenderName: profiles.fullName,
      })
      .from(loanOffers)
      .innerJoin(loanApplications, eq(loanApplications.id, loanOffers.applicationId))
      .innerJoin(profiles, eq(profiles.id, loanOffers.lenderId))
      .orderBy(desc(loanOffers.createdAt));

    const scoped =
      user.role === 'lender'
        ? rows.filter((r) => r.offer.lenderId === user.id)
        : user.role === 'borrower'
          ? rows.filter((r) => r.borrowerId === user.id)
          : rows;

    res.json({
      offers: scoped.map((r) => ({
        ...r.offer,
        applicationCode: r.applicationCode,
        loanType: r.loanType,
        applicationStatus: r.applicationStatus,
        lenderName: r.lenderName,
        borrowerReference: `BRW-${r.borrowerId.slice(0, 6).toUpperCase()}`,
      })),
    });
  } catch (err) {
    console.error('GET /offers failed:', err);
    res.status(500).json({ error: 'Unable to load loan offers.' });
  }
});

// Borrower accepts a lender's pending offer
router.post('/applications/:id/offers/:offerId/accept', requireAuth, requireRoles('borrower'), async (req: AuthRequest, res) => {
  try {
    const appId = String(req.params.id ?? '');
    const offerId = String(req.params.offerId ?? '');
    if (!isUuid(appId) || !isUuid(offerId)) {
      res.status(400).json({ error: 'Invalid application or offer ID.' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const [app] = await tx.select().from(loanApplications).where(eq(loanApplications.id, appId)).limit(1);
      if (!app) return { error: 'Application not found.', code: 404 as const };
      if (app.borrowerId !== req.authUser!.id) return { error: 'Unauthorized.', code: 403 as const };
      if (['Accepted', 'Disbursement Pending', 'Active', 'Completed'].includes(app.status)) {
        return { error: `Offer cannot be accepted while application is ${app.status}.`, code: 409 as const };
      }
      const [offer] = await tx
        .select()
        .from(loanOffers)
        .where(and(eq(loanOffers.id, offerId), eq(loanOffers.applicationId, appId)))
        .limit(1);
      if (!offer || offer.status !== 'pending') {
        return { error: 'Pending loan offer not found.', code: 404 as const };
      }

      await tx.update(loanOffers).set({ status: 'declined', updatedAt: new Date() }).where(eq(loanOffers.applicationId, appId));
      const [acceptedOffer] = await tx
        .update(loanOffers)
        .set({ status: 'accepted', updatedAt: new Date() })
        .where(eq(loanOffers.id, offerId))
        .returning();

      const timeline = Array.isArray(app.timeline) ? [...app.timeline] : [];
      timeline.push({
        stage: 'Accepted',
        detail: `Borrower accepted lender offer of ₹${Number(offer.offeredAmount).toLocaleString('en-IN')} at ${offer.interestRate}% p.a. for ${offer.tenureMonths} months.`,
        actor: req.authUser!.fullName,
        at: new Date().toISOString(),
      });

      const decisionPayload = {
        applicationId: app.id,
        lenderId: offer.lenderId,
        decision: 'accepted',
        approvedAmount: offer.offeredAmount,
        interestRate: offer.interestRate,
        tenureMonths: offer.tenureMonths,
        reason: `Borrower accepted structured offer (${offer.termsSummary}).`,
      };
      const [dec] = await tx
        .insert(loanDecisions)
        .values({ ...decisionPayload, aiReviewed: true, recordHash: computeRecordHash(decisionPayload) })
        .returning();

      const [updatedApp] = await tx
        .update(loanApplications)
        .set({
          status: 'Accepted',
          lenderDecisionStatus: 'Accepted',
          assignedLenderId: offer.lenderId,
          approvedAmount: offer.offeredAmount,
          interestRate: offer.interestRate,
          requestedTenureMonths: offer.tenureMonths,
          disbursementStatus: 'Disbursement Pending',
          decisionDate: new Date(),
          timeline,
          updatedAt: new Date(),
        })
        .where(eq(loanApplications.id, app.id))
        .returning();

      return { updatedApp, acceptedOffer, dec, decisionPayload };
    });

    if ('error' in result) {
      res.status(result.code ?? 400).json({ error: result.error });
      return;
    }

    await recordLedgerEvent({
      eventType: 'LENDER_DECISION_RECORDED',
      loanReference: result.updatedApp.applicationCode,
      entityType: 'loan_decision',
      entityId: result.dec.id,
      actorRole: 'borrower',
      payload: result.decisionPayload,
    });

    await sendNotification({
      userId: result.acceptedOffer.lenderId,
      targetRole: 'lender',
      category: 'offer_accepted',
      title: `Loan Offer Accepted (${result.updatedApp.applicationCode})`,
      message: `Borrower accepted your offer of ₹${Number(result.acceptedOffer.offeredAmount).toLocaleString('en-IN')}. You may now trigger simulated disbursement.`,
      linkPath: '/lender/active-loans',
    });

    res.json({ application: result.updatedApp, offer: result.acceptedOffer });
  } catch (err) {
    console.error('Accept offer failed:', err);
    res.status(500).json({ error: 'Unable to accept loan offer.' });
  }
});

// Borrower's own repayment receipts and schedules
router.get('/repayments/mine', requireAuth, requireRoles('borrower'), async (req: AuthRequest, res) => {
  try {
    const uid = req.authUser!.id;
    const apps = await db
      .select()
      .from(loanApplications)
      .where(eq(loanApplications.borrowerId, uid))
      .orderBy(desc(loanApplications.createdAt));
    const appIds = apps.map((a) => a.id);
    const schedules =
      appIds.length > 0
        ? await db
            .select()
            .from(repaymentSchedules)
            .where(inArray(repaymentSchedules.applicationId, appIds))
            .orderBy(repaymentSchedules.installmentNumber)
        : [];
    const reps = await db
      .select()
      .from(repayments)
      .where(eq(repayments.borrowerId, uid))
      .orderBy(desc(repayments.paidAt));
    res.json({ applications: apps, schedules, repayments: reps });
  } catch (err) {
    console.error('GET /repayments/mine failed:', err);
    res.status(500).json({ error: 'Unable to load repayment history.' });
  }
});

// Borrower/Lender own disputes
router.get('/disputes/mine', requireAuth, requireRoles('borrower', 'lender'), async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        dispute: disputes,
        applicationCode: loanApplications.applicationCode,
      })
      .from(disputes)
      .innerJoin(loanApplications, eq(loanApplications.id, disputes.applicationId))
      .where(eq(disputes.raisedBy, req.authUser!.id))
      .orderBy(desc(disputes.createdAt));
    res.json({ disputes: rows });
  } catch (err) {
    console.error('GET /disputes/mine failed:', err);
    res.status(500).json({ error: 'Unable to load your appeals.' });
  }
});

export default router;
