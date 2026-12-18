import { count, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  backgroundVerifications,
  borrowerFinancialProfiles,
  borrowerProfiles,
  creditAssessments,
  disputes,
  duplicateDetectionRecords,
  fraudAssessments,
  ipfsDocuments,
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
  userRoles,
} from '../db/schema.ts';
import { sha256Hex } from './crypto.ts';
import { buildAmortizationSchedule, getInitialAdminEmail } from './helpers.ts';
import { buildApplicationCanonicalPayload, computeRecordHash, recordLedgerEvent } from './ledger.ts';
import { runCreditRiskPrediction } from './ml.ts';

let seedPromise: Promise<void> | null = null;
let seededChecked = false;

export const LOAN_PRODUCTS_SEED: Array<typeof loanProducts.$inferInsert> = [
  {
    code: 'EDU',
    name: 'Education Loan',
    description:
      'Structured financing for undergraduate, postgraduate, and technical tuition, laboratory, and hostel fees.',
    minAmount: '25000.00',
    maxAmount: '1500000.00',
    minTenureMonths: 12,
    maxTenureMonths: 84,
    baseInterestRate: '8.50',
    maxInterestRate: '10.50',
    requiredDocuments: [
      { category: 'Identity Documents', label: 'Accepted Identity Proof (Synthetic ID / Student ID)' },
      { category: 'Supporting Documents', label: 'Institution Admission or Fee Structure Letter' },
      { category: 'Income Documents', label: 'Applicant or Co-Applicant Income Proof' },
    ],
    optionalDocuments: [
      { category: 'Consent Letters', label: 'Guardian / Sponsor Confirmation Letter' },
      { category: 'Other Documents', label: 'Previous Semester Marksheet' },
    ],
  },
  {
    code: 'BUS',
    name: 'Business Loan',
    description: 'Working capital, equipment procurement, and expansion credit for small enterprises and startups.',
    minAmount: '50000.00',
    maxAmount: '3500000.00',
    minTenureMonths: 12,
    maxTenureMonths: 60,
    baseInterestRate: '10.50',
    maxInterestRate: '14.50',
    requiredDocuments: [
      { category: 'Identity Documents', label: 'Accepted Identity Proof (Synthetic ID)' },
      { category: 'Supporting Documents', label: 'Business Registration / Udyam Certificate' },
      { category: 'Income Documents', label: '6-Month Bank Statement or Revenue Summary' },
    ],
    optionalDocuments: [
      { category: 'Income Documents', label: 'GST Filing or ITR Summary' },
      { category: 'Other Documents', label: 'Equipment Quotation / Invoice' },
    ],
  },
  {
    code: 'PER',
    name: 'Personal Loan',
    description: 'Flexible unsecured financing for personal milestones, relocation, or short-term household goals.',
    minAmount: '15000.00',
    maxAmount: '1000000.00',
    minTenureMonths: 6,
    maxTenureMonths: 48,
    baseInterestRate: '11.25',
    maxInterestRate: '16.00',
    requiredDocuments: [
      { category: 'Identity Documents', label: 'Accepted Identity Proof (Synthetic ID)' },
      { category: 'Income Documents', label: 'Recent Salary Slip or Income Proof' },
      { category: 'Employment Documents', label: 'Employment Confirmation Letter' },
    ],
    optionalDocuments: [{ category: 'Consent Letters', label: 'Workplace Verification Consent' }],
  },
  {
    code: 'HOM',
    name: 'Home Loan',
    description: 'Long-tenure housing finance for residential purchase, construction, or essential renovation.',
    minAmount: '200000.00',
    maxAmount: '7500000.00',
    minTenureMonths: 24,
    maxTenureMonths: 240,
    baseInterestRate: '8.25',
    maxInterestRate: '10.25',
    requiredDocuments: [
      { category: 'Identity Documents', label: 'Accepted Identity Proof (Synthetic ID)' },
      { category: 'Income Documents', label: 'Income Proof & Tax Return Summary' },
      { category: 'Employment Documents', label: 'Employment / Business Continuity Proof' },
      { category: 'Supporting Documents', label: 'Property Agreement or Estimate Sheet' },
    ],
    optionalDocuments: [{ category: 'Consent Letters', label: 'Co-Owner Consent Declaration' }],
  },
  {
    code: 'MED',
    name: 'Medical/Emergency Loan',
    description: 'Fast-tracked transparent support for urgent medical procedures, hospitalization, or family emergencies.',
    minAmount: '15000.00',
    maxAmount: '800000.00',
    minTenureMonths: 6,
    maxTenureMonths: 36,
    baseInterestRate: '9.00',
    maxInterestRate: '12.50',
    requiredDocuments: [
      { category: 'Identity Documents', label: 'Accepted Identity Proof (Synthetic ID)' },
      { category: 'Supporting Documents', label: 'Hospital Estimate or Doctor Summary' },
    ],
    optionalDocuments: [
      { category: 'Income Documents', label: 'Income Proof (if available)' },
      { category: 'Other Documents', label: 'Insurance Coverage Summary' },
    ],
  },
  {
    code: 'AGR',
    name: 'Agriculture Loan',
    description: 'Seasonal crop inputs, drip irrigation, solar pumps, and allied rural farming equipment loans.',
    minAmount: '20000.00',
    maxAmount: '1200000.00',
    minTenureMonths: 6,
    maxTenureMonths: 60,
    baseInterestRate: '7.50',
    maxInterestRate: '9.50',
    requiredDocuments: [
      { category: 'Identity Documents', label: 'Accepted Identity Proof (Synthetic ID)' },
      { category: 'Supporting Documents', label: 'Land Holding or Farmer Cooperative Reference' },
    ],
    optionalDocuments: [{ category: 'Income Documents', label: 'Mandi Receipt / Crop Sale Record' }],
  },
  {
    code: 'VEH',
    name: 'Vehicle Loan',
    description: 'Accessible financing for commuter two-wheelers, electric vehicles, or four-wheelers.',
    minAmount: '30000.00',
    maxAmount: '2000000.00',
    minTenureMonths: 12,
    maxTenureMonths: 72,
    baseInterestRate: '9.00',
    maxInterestRate: '12.00',
    requiredDocuments: [
      { category: 'Identity Documents', label: 'Accepted Identity Proof (Synthetic ID)' },
      { category: 'Income Documents', label: 'Income Proof' },
      { category: 'Supporting Documents', label: 'Dealer Proforma Invoice' },
    ],
    optionalDocuments: [{ category: 'Employment Documents', label: 'Employment Confirmation Letter' }],
  },
];

async function runSeedInternal(): Promise<void> {
  // Always ensure the 7 loan products exist
  const [{ value: prodCount }] = await db.select({ value: count() }).from(loanProducts);
  if (Number(prodCount) === 0) {
    await db.insert(loanProducts).values(LOAN_PRODUCTS_SEED).onConflictDoNothing();
  }

  const allProducts = await db.select().from(loanProducts);
  const byCode = new Map(allProducts.map((p) => [p.code, p]));

  // Ensure initial authorized admin profile row exists (passwordHash stays null until claimed or Google Sign-In)
  const adminEmail = getInitialAdminEmail();
  const [existingAdmin] = await db.select().from(profiles).where(eq(profiles.email, adminEmail)).limit(1);
  let adminId = existingAdmin?.id;
  if (!adminId) {
    const [createdAdmin] = await db
      .insert(profiles)
      .values({
        fullName: 'TrustLend Administrator',
        username: 'trustlend_admin',
        email: adminEmail,
        phone: '+91 98480 00001',
        address: 'Department of CSE, LBRCE Campus, Mylavaram, Andhra Pradesh',
        occupation: 'Platform Administrator',
        avatarInitials: 'TA',
        emailVerifiedStatus: 'verified_provider',
        phoneVerifiedStatus: 'verified_dev',
        identityVerifiedStatus: 'verified',
        profileCompletion: 100,
      })
      .returning();
    adminId = createdAdmin.id;
    await db.insert(userRoles).values({ userId: adminId, role: 'admin', grantedBy: adminId }).onConflictDoNothing();
  }

  // Ensure synthetic auditor profile row exists (passwordHash stays null until claimed or configured via env)
  const auditorEmail = 'auditor@trustlend.edu.in';
  const [existingAuditor] = await db.select().from(profiles).where(eq(profiles.email, auditorEmail)).limit(1);
  let auditorId = existingAuditor?.id;
  if (!auditorId) {
    const [createdAuditor] = await db
      .insert(profiles)
      .values({
        fullName: 'Dr. Madhavi Rao',
        username: 'trustlend_auditor',
        email: auditorEmail,
        phone: '+91 98480 00002',
        address: 'Department of CSE, LBRCE Campus, Mylavaram, Andhra Pradesh',
        occupation: 'Independent Compliance Auditor',
        avatarInitials: 'MR',
        emailVerifiedStatus: 'verified_dev',
        phoneVerifiedStatus: 'verified_dev',
        identityVerifiedStatus: 'verified',
        profileCompletion: 100,
      })
      .returning();
    auditorId = createdAuditor.id;
    await db.insert(userRoles).values({ userId: auditorId, role: 'auditor', grantedBy: adminId }).onConflictDoNothing();
  }

  // Only seed synthetic demonstration records once when loan_applications is empty
  const [{ value: appCount }] = await db.select({ value: count() }).from(loanApplications);
  if (Number(appCount) > 0) {
    seededChecked = true;
    return;
  }

  // Synthetic Borrowers (no real Aadhaar/PAN, no hardcoded login passwords)
  const [b1] = await db
    .insert(profiles)
    .values({
      fullName: 'Ananya Reddy',
      username: 'ananya_reddy_demo',
      email: 'ananya.demo@trustlend.edu.in',
      phone: '+91 90001 11223',
      address: 'Mylavaram, NTR District, Andhra Pradesh',
      occupation: 'Final-Year B.Tech Student (CSE)',
      avatarInitials: 'AR',
      emailVerifiedStatus: 'verified_dev',
      phoneVerifiedStatus: 'verified_dev',
      identityVerifiedStatus: 'verified',
      profileCompletion: 100,
    })
    .returning();

  const [b2] = await db
    .insert(profiles)
    .values({
      fullName: 'Karthik Varma',
      username: 'karthik_varma_demo',
      email: 'karthik.demo@trustlend.edu.in',
      phone: '+91 90002 33445',
      address: 'Vijayawada, Andhra Pradesh',
      occupation: 'Textile Micro-Enterprise Owner',
      avatarInitials: 'KV',
      emailVerifiedStatus: 'verified_dev',
      phoneVerifiedStatus: 'verified_dev',
      identityVerifiedStatus: 'verified',
      profileCompletion: 100,
    })
    .returning();

  const [b3] = await db
    .insert(profiles)
    .values({
      fullName: 'Priya Nambiar',
      username: 'priya_nambiar_demo',
      email: 'priya.demo@trustlend.edu.in',
      phone: '+91 90003 55667',
      address: 'Guntur, Andhra Pradesh',
      occupation: 'Software Analyst',
      avatarInitials: 'PN',
      emailVerifiedStatus: 'verified_dev',
      phoneVerifiedStatus: 'unverified',
      identityVerifiedStatus: 'pending',
      profileCompletion: 78,
    })
    .returning();

  const [b4] = await db
    .insert(profiles)
    .values({
      fullName: 'Ramesh Naidu',
      username: 'ramesh_naidu_demo',
      email: 'ramesh.demo@trustlend.edu.in',
      phone: '+91 90004 77889',
      address: 'Nuzvid, Eluru District, Andhra Pradesh',
      occupation: 'Horticulture Farmer',
      avatarInitials: 'RN',
      emailVerifiedStatus: 'verified_dev',
      phoneVerifiedStatus: 'verified_dev',
      identityVerifiedStatus: 'verified',
      profileCompletion: 96,
    })
    .returning();

  await db.insert(userRoles).values([
    { userId: b1.id, role: 'borrower' },
    { userId: b2.id, role: 'borrower' },
    { userId: b3.id, role: 'borrower' },
    { userId: b4.id, role: 'borrower' },
  ]);

  await db.insert(borrowerProfiles).values([
    {
      userId: b1.id,
      employmentType: 'Student',
      employerName: 'Lakireddy Bali Reddy College of Engineering (Co-Applicant Employed)',
      employmentDurationMonths: 48,
      annualIncome: '720000.00',
      syntheticIdRef: 'SYN-ID-IND-8841',
    },
    {
      userId: b2.id,
      employmentType: 'Self-Employed',
      employerName: 'Varma Handloom Works',
      employmentDurationMonths: 54,
      annualIncome: '1080000.00',
      syntheticIdRef: 'SYN-ID-IND-4429',
    },
    {
      userId: b3.id,
      employmentType: 'Salaried',
      employerName: 'Kaveri Digital Systems',
      employmentDurationMonths: 14,
      annualIncome: '540000.00',
      syntheticIdRef: 'SYN-ID-IND-6612',
    },
    {
      userId: b4.id,
      employmentType: 'Agriculture',
      employerName: 'Nuzvid Mango Growers Collective',
      employmentDurationMonths: 120,
      annualIncome: '660000.00',
      syntheticIdRef: 'SYN-ID-IND-7730',
    },
  ]);

  // Synthetic Organizations & Lenders
  const [org1] = await db
    .insert(organizations)
    .values({
      name: 'Deccan Cooperative FinServe',
      registrationNumber: 'SYN-NBFC-2021-4091',
      institutionType: 'NBFC / Cooperative Bank',
      representativeName: 'Suresh Babu Chowdary',
      email: 'lending@deccanfinserve.demo',
      phone: '+91 86624 10010',
      address: 'MG Road, Vijayawada, Andhra Pradesh',
      verificationStatus: 'approved',
    })
    .returning();

  const [orgPending] = await db
    .insert(organizations)
    .values({
      name: 'Krishna Valley MicroCredit Bank',
      registrationNumber: 'SYN-BANK-2024-8820',
      institutionType: 'Regional Credit Institution',
      representativeName: 'Lakshmi Narayana',
      email: 'onboarding@krishnavalley.demo',
      phone: '+91 86322 44019',
      address: 'Brodipet, Guntur, Andhra Pradesh',
      verificationStatus: 'pending',
    })
    .returning();

  const [l1] = await db
    .insert(profiles)
    .values({
      fullName: 'Suresh Babu Chowdary',
      username: 'deccan_finserve_demo',
      email: 'lending@deccanfinserve.demo',
      phone: '+91 98481 20010',
      address: 'MG Road, Vijayawada, Andhra Pradesh',
      occupation: 'Head of Retail Credit',
      avatarInitials: 'SC',
      emailVerifiedStatus: 'verified_dev',
      phoneVerifiedStatus: 'verified_dev',
      identityVerifiedStatus: 'verified',
      profileCompletion: 100,
    })
    .returning();

  const [l2] = await db
    .insert(profiles)
    .values({
      fullName: 'Meenakshi Sundaram',
      username: 'meenakshi_p2p_demo',
      email: 'meenakshi.lender@trustlend.edu.in',
      phone: '+91 98482 30020',
      address: 'Hyderabad, Telangana',
      occupation: 'Peer-to-Peer Impact Lender',
      avatarInitials: 'MS',
      emailVerifiedStatus: 'verified_dev',
      phoneVerifiedStatus: 'verified_dev',
      identityVerifiedStatus: 'verified',
      profileCompletion: 100,
    })
    .returning();

  const [l3] = await db
    .insert(profiles)
    .values({
      fullName: 'Lakshmi Narayana',
      username: 'krishna_valley_pending',
      email: 'onboarding@krishnavalley.demo',
      phone: '+91 98483 40030',
      address: 'Brodipet, Guntur, Andhra Pradesh',
      occupation: 'Authorized Bank Representative',
      avatarInitials: 'LN',
      emailVerifiedStatus: 'verified_dev',
      phoneVerifiedStatus: 'verified_dev',
      identityVerifiedStatus: 'pending',
      profileCompletion: 92,
    })
    .returning();

  await db.insert(userRoles).values([
    { userId: l1.id, role: 'lender' },
    { userId: l2.id, role: 'lender' },
    { userId: l3.id, role: 'lender' },
  ]);

  await db.insert(lenderProfiles).values([
    {
      userId: l1.id,
      lenderCategory: 'institution',
      organizationId: org1.id,
      approvalStatus: 'approved',
      approvalNotes: 'Institutional credentials and synthetic registration verified.',
      approvedBy: adminId,
      approvedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 25),
      availableDemoBalance: '9650000.00',
      deployedDemoBalance: '350000.00',
    },
    {
      userId: l2.id,
      lenderCategory: 'individual',
      approvalStatus: 'approved',
      approvalNotes: 'Individual KYC and background verification cleared.',
      approvedBy: adminId,
      approvedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 18),
      availableDemoBalance: '1800000.00',
      deployedDemoBalance: '0.00',
    },
    {
      userId: l3.id,
      lenderCategory: 'institution',
      organizationId: orgPending.id,
      approvalStatus: 'pending',
      approvalNotes: 'Awaiting administrator review of registration dossier.',
      availableDemoBalance: '5000000.00',
      deployedDemoBalance: '0.00',
    },
  ]);

  // Dual-sided background verifications
  await db.insert(backgroundVerifications).values([
    {
      userId: b1.id,
      subjectRole: 'borrower',
      emailCheck: 'passed',
      phoneCheck: 'passed',
      identityDocCheck: 'passed',
      docConsistencyCheck: 'passed',
      duplicateSignalCheck: 'clear',
      suspiciousHashCheck: 'clear',
      overallStatus: 'cleared',
      reviewerId: adminId,
      reviewerNotes: 'Synthetic identity and admission fee letter consistent.',
    },
    {
      userId: b2.id,
      subjectRole: 'borrower',
      emailCheck: 'passed',
      phoneCheck: 'passed',
      identityDocCheck: 'passed',
      docConsistencyCheck: 'passed',
      duplicateSignalCheck: 'clear',
      suspiciousHashCheck: 'clear',
      overallStatus: 'cleared',
      reviewerId: adminId,
    },
    {
      userId: b3.id,
      subjectRole: 'borrower',
      emailCheck: 'passed',
      phoneCheck: 'pending',
      identityDocCheck: 'pending',
      docConsistencyCheck: 'manual_review',
      duplicateSignalCheck: 'clear',
      suspiciousHashCheck: 'clear',
      overallStatus: 'manual_review',
      reviewerNotes: 'Awaiting phone OTP completion and employment confirmation letter.',
    },
    {
      userId: l1.id,
      subjectRole: 'lender',
      emailCheck: 'passed',
      phoneCheck: 'passed',
      identityDocCheck: 'passed',
      docConsistencyCheck: 'passed',
      institutionCheck: 'passed',
      overallStatus: 'cleared',
      reviewerId: adminId,
    },
    {
      userId: l3.id,
      subjectRole: 'lender',
      emailCheck: 'passed',
      phoneCheck: 'passed',
      identityDocCheck: 'pending',
      docConsistencyCheck: 'pending',
      institutionCheck: 'pending',
      overallStatus: 'pending',
      reviewerNotes: 'Pending review of synthetic registration certificate.',
    },
  ]);

  // --- Application 1: Ananya Reddy — Active Education Loan (Disbursed + 2 Paid EMIs) ---
  const eduProd = byCode.get('EDU')!;
  const app1Base = {
    applicationCode: 'TL-2026-1001',
    borrowerId: b1.id,
    loanType: eduProd.name,
    requestedAmount: '200000.00',
    monthlyIncome: '60000.00',
    monthlyExpenses: '24000.00',
    existingLoans: '0.00',
    requestedTenureMonths: 12,
    loanPurpose: 'Final-year B.Tech CSE tuition fees and capstone research hardware.',
  };
  const app1Hash = computeRecordHash(buildApplicationCanonicalPayload(app1Base));
  const [app1] = await db
    .insert(loanApplications)
    .values({
      ...app1Base,
      productId: eduProd.id,
      fullName: b1.fullName,
      approvedAmount: '200000.00',
      interestRate: '8.75',
      employmentType: 'Student',
      occupation: b1.occupation,
      employmentDurationMonths: 48,
      consentAccepted: true,
      consentTimestamp: new Date(Date.now() - 1000 * 60 * 60 * 24 * 62),
      status: 'Active',
      verificationStatus: 'Verified',
      aiAssessmentStatus: 'Completed',
      lenderDecisionStatus: 'Accepted',
      disbursementStatus: 'Simulated Disbursement Completed',
      disbursedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 60),
      assignedLenderId: l1.id,
      decisionDate: new Date(Date.now() - 1000 * 60 * 60 * 24 * 61),
      canonicalPayloadHash: app1Hash,
      timeline: [
        { stage: 'Submitted', detail: 'Education Loan application submitted with 3 verified documents.', actor: b1.fullName, at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 62).toISOString() },
        { stage: 'AI Assessment Completed', detail: 'Trained Logistic Regression model evaluated risk as Low Risk.', actor: 'TrustLend AI Engine', at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 62).toISOString() },
        { stage: 'Accepted', detail: 'Approved by Deccan Cooperative FinServe at 8.75% p.a. for 12 months.', actor: l1.fullName, at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 61).toISOString() },
        { stage: 'Active', detail: 'Simulated disbursement recorded on ledger; 12-month EMI schedule generated.', actor: l1.fullName, at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 60).toISOString() },
      ],
    })
    .returning();

  const pred1 = runCreditRiskPrediction({
    monthlyIncome: 60000,
    monthlyExpenses: 24000,
    existingDebt: 0,
    employmentDurationMonths: 48,
    repaymentHistoryScore: 86,
    missedPayments: 0,
    requestedLoanAmount: 200000,
    loanTenureMonths: 12,
    benchmarkRatePct: 8.75,
  });
  const ai1Hash = computeRecordHash({
    applicationId: app1.id,
    modelName: pred1.modelName,
    modelVersion: pred1.modelVersion,
    defaultProbability: pred1.defaultProbability.toFixed(5),
    creditScore: pred1.creditScore,
    riskCategory: pred1.riskCategory,
  });
  const [ca1] = await db
    .insert(creditAssessments)
    .values({
      applicationId: app1.id,
      modelName: pred1.modelName,
      modelVersion: pred1.modelVersion,
      defaultProbability: pred1.defaultProbability.toFixed(5),
      creditScore: pred1.creditScore,
      riskCategory: pred1.riskCategory,
      recommendedRateBand: pred1.recommendedRateBand,
      maxSafeEmi: pred1.maxSafeEmi.toFixed(2),
      estimatedEmi: pred1.estimatedEmi.toFixed(2),
      featureInputs: pred1.featureInputs,
      shapContributions: pred1.shapContributions,
      positiveFactors: pred1.positiveFactors,
      negativeFactors: pred1.negativeFactors,
      explanationEn: pred1.explanationEn,
      explanationTe: pred1.explanationTe,
      modelMetrics: pred1.modelMetrics,
      recordHash: ai1Hash,
    })
    .returning();

  await db.insert(borrowerFinancialProfiles).values({
    userId: b1.id,
    applicationId: app1.id,
    monthlyIncome: '60000.00',
    monthlyExpenses: '24000.00',
    existingDebt: '0.00',
    debtToIncomeRatio: pred1.debtToIncomeRatio.toFixed(4),
    employmentDurationMonths: 48,
    repaymentHistoryScore: '86.00',
    missedPayments: 0,
    netDisposableIncome: pred1.netDisposableIncome.toFixed(2),
  });

  const dec1Payload = {
    applicationId: app1.id,
    lenderId: l1.id,
    decision: 'accepted',
    approvedAmount: '200000.00',
    interestRate: '8.75',
    tenureMonths: 12,
    reason: 'Strong co-applicant income surplus and verified university admission dossier.',
  };
  const [dec1] = await db
    .insert(loanDecisions)
    .values({
      applicationId: app1.id,
      lenderId: l1.id,
      decision: 'accepted',
      approvedAmount: '200000.00',
      interestRate: '8.75',
      tenureMonths: 12,
      reason: dec1Payload.reason,
      aiReviewed: true,
      recordHash: computeRecordHash(dec1Payload),
    })
    .returning();

  await db.insert(fraudAssessments).values({
    applicationId: app1.id,
    userId: b1.id,
    fraudRiskScore: 0,
    fraudStatus: 'clear',
    signals: [],
  });

  const sched1 = buildAmortizationSchedule({
    applicationId: app1.id,
    principal: 200000,
    annualRatePct: 8.75,
    tenureMonths: 12,
    startDate: new Date(Date.now() - 1000 * 60 * 60 * 24 * 60),
  });
  const insertedSched1 = await db.insert(repaymentSchedules).values(sched1.rows).returning();

  let paidSoFar1 = 0;
  const repRecords1: Array<typeof repayments.$inferSelect> = [];
  for (let i = 0; i < 2; i++) {
    const s = insertedSched1[i];
    const amt = Number(s.totalEmi);
    paidSoFar1 = Math.round((paidSoFar1 + amt) * 100) / 100;
    const receiptNumber = `RCPT-2026-1001-0${i + 1}`;
    const repPayload = { receiptNumber, applicationId: app1.id, borrowerId: b1.id, amount: amt.toFixed(2) };
    const [rep] = await db
      .insert(repayments)
      .values({
        receiptNumber,
        applicationId: app1.id,
        scheduleId: s.id,
        borrowerId: b1.id,
        amount: amt.toFixed(2),
        recordHash: computeRecordHash(repPayload),
        paidAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * (30 - i * 28)),
      })
      .returning();
    repRecords1.push(rep);
    await db
      .update(repaymentSchedules)
      .set({ status: 'paid', paidAt: rep.paidAt })
      .where(eq(repaymentSchedules.id, s.id));
  }
  await db
    .update(loanApplications)
    .set({
      totalRepaid: paidSoFar1.toFixed(2),
      outstandingBalance: Math.max(0, Math.round((sched1.totalPayable - paidSoFar1) * 100) / 100).toFixed(2),
    })
    .where(eq(loanApplications.id, app1.id));

  // Anchor App 1 full lifecycle onto cryptographic ledger
  await recordLedgerEvent({
    eventType: 'APPLICATION_RECORDED',
    loanReference: app1.applicationCode,
    entityType: 'loan_application',
    entityId: app1.id,
    actorRole: 'borrower',
    payload: buildApplicationCanonicalPayload(app1Base),
  });
  await recordLedgerEvent({
    eventType: 'AI_ASSESSMENT_RECORDED',
    loanReference: app1.applicationCode,
    entityType: 'credit_assessment',
    entityId: ca1.id,
    actorRole: 'system',
    payload: {
      applicationId: app1.id,
      modelName: pred1.modelName,
      modelVersion: pred1.modelVersion,
      defaultProbability: pred1.defaultProbability.toFixed(5),
      creditScore: pred1.creditScore,
      riskCategory: pred1.riskCategory,
    },
  });
  await recordLedgerEvent({
    eventType: 'LENDER_DECISION_RECORDED',
    loanReference: app1.applicationCode,
    entityType: 'loan_decision',
    entityId: dec1.id,
    actorRole: 'lender',
    payload: dec1Payload,
  });
  await recordLedgerEvent({
    eventType: 'DISBURSEMENT_RECORDED',
    loanReference: app1.applicationCode,
    entityType: 'loan_application',
    entityId: app1.id,
    actorRole: 'lender',
    payload: {
      applicationCode: app1.applicationCode,
      disbursedAmount: '200000.00',
      mode: 'simulated_sandbox',
      lenderId: l1.id,
    },
  });
  for (const rep of repRecords1) {
    await recordLedgerEvent({
      eventType: 'REPAYMENT_RECORDED',
      loanReference: app1.applicationCode,
      entityType: 'repayment',
      entityId: rep.id,
      actorRole: 'borrower',
      payload: {
        receiptNumber: rep.receiptNumber,
        applicationId: app1.id,
        borrowerId: b1.id,
        amount: Number(rep.amount).toFixed(2),
      },
    });
  }

  // --- Application 2: Karthik Varma — Business Loan (AI Assessment Completed, ready in Lender Request Box) ---
  const busProd = byCode.get('BUS')!;
  const app2Base = {
    applicationCode: 'TL-2026-1002',
    borrowerId: b2.id,
    loanType: busProd.name,
    requestedAmount: '450000.00',
    monthlyIncome: '90000.00',
    monthlyExpenses: '38000.00',
    existingLoans: '75000.00',
    requestedTenureMonths: 36,
    loanPurpose: 'Purchase two automated Jacquard weaving looms and organic yarn inventory.',
  };
  const [app2] = await db
    .insert(loanApplications)
    .values({
      ...app2Base,
      productId: busProd.id,
      fullName: b2.fullName,
      employmentType: 'Self-Employed',
      occupation: b2.occupation,
      employmentDurationMonths: 54,
      consentAccepted: true,
      consentTimestamp: new Date(Date.now() - 1000 * 60 * 60 * 24 * 4),
      status: 'AI Assessment Completed',
      verificationStatus: 'Verified',
      aiAssessmentStatus: 'Completed',
      lenderDecisionStatus: 'Pending',
      canonicalPayloadHash: computeRecordHash(buildApplicationCanonicalPayload(app2Base)),
      timeline: [
        { stage: 'Submitted', detail: 'Business Loan application submitted with 3 supporting documents.', actor: b2.fullName, at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 4).toISOString() },
        { stage: 'Verification Pending', detail: 'Identity and business registration verified by administrator.', actor: 'TrustLend Administrator', at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 3).toISOString() },
        { stage: 'AI Assessment Completed', detail: 'Trained credit risk model completed scoring and SHAP explanation.', actor: 'TrustLend AI Engine', at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 3).toISOString() },
      ],
    })
    .returning();

  const pred2 = runCreditRiskPrediction({
    monthlyIncome: 90000,
    monthlyExpenses: 38000,
    existingDebt: 75000,
    employmentDurationMonths: 54,
    repaymentHistoryScore: 81,
    missedPayments: 0,
    requestedLoanAmount: 450000,
    loanTenureMonths: 36,
    benchmarkRatePct: 11.25,
  });
  const [ca2] = await db
    .insert(creditAssessments)
    .values({
      applicationId: app2.id,
      modelName: pred2.modelName,
      modelVersion: pred2.modelVersion,
      defaultProbability: pred2.defaultProbability.toFixed(5),
      creditScore: pred2.creditScore,
      riskCategory: pred2.riskCategory,
      recommendedRateBand: pred2.recommendedRateBand,
      maxSafeEmi: pred2.maxSafeEmi.toFixed(2),
      estimatedEmi: pred2.estimatedEmi.toFixed(2),
      featureInputs: pred2.featureInputs,
      shapContributions: pred2.shapContributions,
      positiveFactors: pred2.positiveFactors,
      negativeFactors: pred2.negativeFactors,
      explanationEn: pred2.explanationEn,
      explanationTe: pred2.explanationTe,
      modelMetrics: pred2.modelMetrics,
      recordHash: computeRecordHash({
        applicationId: app2.id,
        modelName: pred2.modelName,
        modelVersion: pred2.modelVersion,
        defaultProbability: pred2.defaultProbability.toFixed(5),
        creditScore: pred2.creditScore,
        riskCategory: pred2.riskCategory,
      }),
    })
    .returning();

  await db.insert(fraudAssessments).values({
    applicationId: app2.id,
    userId: b2.id,
    fraudRiskScore: 0,
    fraudStatus: 'clear',
    signals: [],
  });

  await db.insert(loanOffers).values({
    applicationId: app2.id,
    lenderId: l2.id,
    offeredAmount: '425000.00',
    interestRate: '11.40',
    tenureMonths: 36,
    monthlyEmi: '13993.00',
    termsSummary: 'Zero simulated prepayment penalty after 6 installments; monthly reducing balance.',
    status: 'pending',
  });

  await recordLedgerEvent({
    eventType: 'APPLICATION_RECORDED',
    loanReference: app2.applicationCode,
    entityType: 'loan_application',
    entityId: app2.id,
    actorRole: 'borrower',
    payload: buildApplicationCanonicalPayload(app2Base),
  });
  await recordLedgerEvent({
    eventType: 'AI_ASSESSMENT_RECORDED',
    loanReference: app2.applicationCode,
    entityType: 'credit_assessment',
    entityId: ca2.id,
    actorRole: 'system',
    payload: {
      applicationId: app2.id,
      modelName: pred2.modelName,
      modelVersion: pred2.modelVersion,
      defaultProbability: pred2.defaultProbability.toFixed(5),
      creditScore: pred2.creditScore,
      riskCategory: pred2.riskCategory,
    },
  });

  // --- Application 3: Priya Nambiar — Personal Loan (Documents Missing + Manual Fraud Review example) ---
  const perProd = byCode.get('PER')!;
  const app3Base = {
    applicationCode: 'TL-2026-1003',
    borrowerId: b3.id,
    loanType: perProd.name,
    requestedAmount: '320000.00',
    monthlyIncome: '45000.00',
    monthlyExpenses: '29000.00',
    existingLoans: '140000.00',
    requestedTenureMonths: 24,
    loanPurpose: 'Relocation deposit and workstation upgrade.',
  };
  const [app3] = await db
    .insert(loanApplications)
    .values({
      ...app3Base,
      productId: perProd.id,
      fullName: b3.fullName,
      employmentType: 'Salaried',
      occupation: b3.occupation,
      employmentDurationMonths: 14,
      consentAccepted: true,
      consentTimestamp: new Date(Date.now() - 1000 * 60 * 60 * 24 * 2),
      status: 'Documents Missing',
      verificationStatus: 'Pending',
      aiAssessmentStatus: 'Completed',
      lenderDecisionStatus: 'Pending',
      canonicalPayloadHash: computeRecordHash(buildApplicationCanonicalPayload(app3Base)),
      timeline: [
        { stage: 'Submitted', detail: 'Personal Loan application created.', actor: b3.fullName, at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 2).toISOString() },
        { stage: 'Documents Missing', detail: 'Employment Confirmation Letter is still required.', actor: 'Verification Policy Engine', at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 2).toISOString() },
      ],
    })
    .returning();

  const pred3 = runCreditRiskPrediction({
    monthlyIncome: 45000,
    monthlyExpenses: 29000,
    existingDebt: 140000,
    employmentDurationMonths: 14,
    repaymentHistoryScore: 63,
    missedPayments: 1,
    requestedLoanAmount: 320000,
    loanTenureMonths: 24,
    benchmarkRatePct: 13.0,
  });
  await db.insert(creditAssessments).values({
    applicationId: app3.id,
    modelName: pred3.modelName,
    modelVersion: pred3.modelVersion,
    defaultProbability: pred3.defaultProbability.toFixed(5),
    creditScore: pred3.creditScore,
    riskCategory: pred3.riskCategory,
    recommendedRateBand: pred3.recommendedRateBand,
    maxSafeEmi: pred3.maxSafeEmi.toFixed(2),
    estimatedEmi: pred3.estimatedEmi.toFixed(2),
    featureInputs: pred3.featureInputs,
    shapContributions: pred3.shapContributions,
    positiveFactors: pred3.positiveFactors,
    negativeFactors: pred3.negativeFactors,
    explanationEn: pred3.explanationEn,
    explanationTe: pred3.explanationTe,
    modelMetrics: pred3.modelMetrics,
    recordHash: computeRecordHash({
      applicationId: app3.id,
      modelName: pred3.modelName,
      modelVersion: pred3.modelVersion,
      defaultProbability: pred3.defaultProbability.toFixed(5),
      creditScore: pred3.creditScore,
      riskCategory: pred3.riskCategory,
    }),
  });

  await db.insert(missingDocuments).values({
    applicationId: app3.id,
    borrowerId: b3.id,
    documentCategory: 'Employment Documents',
    documentLabel: 'Employment Confirmation Letter',
    reason: 'Required under Personal Loan verification policy before lender approval.',
    status: 'missing',
  });

  await db.insert(fraudAssessments).values({
    applicationId: app3.id,
    userId: b3.id,
    fraudRiskScore: 28,
    fraudStatus: 'manual_review',
    signals: [
      {
        code: 'INCOMPLETE_PHONE_AND_EMPLOYMENT',
        severity: 'low',
        detail: 'Phone verification pending and employment letter not yet uploaded. Manual review only.',
      },
    ],
  });

  // Synthetic duplicate detection sample record (clearly flagged for manual review, never auto-rejected)
  await db.insert(duplicateDetectionRecords).values({
    primaryUserId: b3.id,
    matchedUserId: b2.id,
    primaryApplicationId: app3.id,
    matchedApplicationId: app2.id,
    signalType: 'document_hash',
    matchedValueMasked: 'sha256:9f4a21c8e3…0b771a (Synthetic Demo Sample)',
    confidence: '0.89',
    status: 'manual_review',
    reviewerNotes: 'Seeded demonstration case illustrating human-in-the-loop review before any adverse action.',
  });

  // --- Application 4: Ramesh Naidu — Agriculture Loan (Accepted, Disbursement Pending) ---
  const agrProd = byCode.get('AGR')!;
  const app4Base = {
    applicationCode: 'TL-2026-1004',
    borrowerId: b4.id,
    loanType: agrProd.name,
    requestedAmount: '150000.00',
    monthlyIncome: '55000.00',
    monthlyExpenses: '20000.00',
    existingLoans: '20000.00',
    requestedTenureMonths: 18,
    loanPurpose: 'Install drip irrigation lines across 4 acres of mango orchard.',
  };
  const [app4] = await db
    .insert(loanApplications)
    .values({
      ...app4Base,
      productId: agrProd.id,
      fullName: b4.fullName,
      approvedAmount: '150000.00',
      interestRate: '7.90',
      employmentType: 'Agriculture',
      occupation: b4.occupation,
      employmentDurationMonths: 120,
      consentAccepted: true,
      consentTimestamp: new Date(Date.now() - 1000 * 60 * 60 * 24 * 6),
      status: 'Accepted',
      verificationStatus: 'Verified',
      aiAssessmentStatus: 'Completed',
      lenderDecisionStatus: 'Accepted',
      disbursementStatus: 'Disbursement Pending',
      assignedLenderId: l1.id,
      decisionDate: new Date(Date.now() - 1000 * 60 * 60 * 24 * 1),
      canonicalPayloadHash: computeRecordHash(buildApplicationCanonicalPayload(app4Base)),
      timeline: [
        { stage: 'Submitted', detail: 'Agriculture Loan submitted.', actor: b4.fullName, at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 6).toISOString() },
        { stage: 'AI Assessment Completed', detail: 'Low Risk profile confirmed by trained ML model.', actor: 'TrustLend AI Engine', at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 5).toISOString() },
        { stage: 'Accepted', detail: 'Approved at 7.90% p.a. — awaiting simulated disbursement trigger.', actor: l1.fullName, at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 1).toISOString() },
      ],
    })
    .returning();

  const pred4 = runCreditRiskPrediction({
    monthlyIncome: 55000,
    monthlyExpenses: 20000,
    existingDebt: 20000,
    employmentDurationMonths: 120,
    repaymentHistoryScore: 91,
    missedPayments: 0,
    requestedLoanAmount: 150000,
    loanTenureMonths: 18,
    benchmarkRatePct: 7.9,
  });
  await db.insert(creditAssessments).values({
    applicationId: app4.id,
    modelName: pred4.modelName,
    modelVersion: pred4.modelVersion,
    defaultProbability: pred4.defaultProbability.toFixed(5),
    creditScore: pred4.creditScore,
    riskCategory: pred4.riskCategory,
    recommendedRateBand: pred4.recommendedRateBand,
    maxSafeEmi: pred4.maxSafeEmi.toFixed(2),
    estimatedEmi: pred4.estimatedEmi.toFixed(2),
    featureInputs: pred4.featureInputs,
    shapContributions: pred4.shapContributions,
    positiveFactors: pred4.positiveFactors,
    negativeFactors: pred4.negativeFactors,
    explanationEn: pred4.explanationEn,
    explanationTe: pred4.explanationTe,
    modelMetrics: pred4.modelMetrics,
    recordHash: computeRecordHash({
      applicationId: app4.id,
      modelName: pred4.modelName,
      modelVersion: pred4.modelVersion,
      defaultProbability: pred4.defaultProbability.toFixed(5),
      creditScore: pred4.creditScore,
      riskCategory: pred4.riskCategory,
    }),
  });
  await db.insert(fraudAssessments).values({
    applicationId: app4.id,
    userId: b4.id,
    fraudRiskScore: 0,
    fraudStatus: 'clear',
    signals: [],
  });
  await recordLedgerEvent({
    eventType: 'APPLICATION_RECORDED',
    loanReference: app4.applicationCode,
    entityType: 'loan_application',
    entityId: app4.id,
    actorRole: 'borrower',
    payload: buildApplicationCanonicalPayload(app4Base),
  });

  // Synthetic Documents (honest IPFS status: awaiting_ipfs_config, cid: null — zero fabricated CIDs!)
  const sampleDocs: Array<typeof loanDocuments.$inferInsert> = [
    {
      ownerId: b1.id,
      applicationId: app1.id,
      category: 'Identity Documents',
      documentLabel: 'Synthetic Student Identity Card',
      originalFilename: 'ananya_synthetic_id.pdf',
      storedFilename: 'sample_ananya_id.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 24180,
      sha256Hash: sha256Hex('SEEDED:TL-2026-1001:IDENTITY:ananya_synthetic_id'),
      isEncrypted: true,
      verificationStatus: 'Verified',
      isSensitive: true,
      ipfsStatus: 'awaiting_ipfs_config',
      ipfsCid: null,
      accessPolicy: 'owner_admin_auditor',
      isSeededSample: true,
      sampleKind: 'identity',
    },
    {
      ownerId: b1.id,
      applicationId: app1.id,
      category: 'Supporting Documents',
      documentLabel: 'LBRCE Fee Structure Letter',
      originalFilename: 'lbrce_fee_structure_2026.pdf',
      storedFilename: 'sample_ananya_fee.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 38420,
      sha256Hash: sha256Hex('SEEDED:TL-2026-1001:SUPPORTING:lbrce_fee_structure'),
      isEncrypted: true,
      verificationStatus: 'Verified',
      isSensitive: false,
      ipfsStatus: 'awaiting_ipfs_config',
      ipfsCid: null,
      accessPolicy: 'owner_lender_admin_auditor',
      isSeededSample: true,
      sampleKind: 'supporting',
    },
    {
      ownerId: b1.id,
      applicationId: app1.id,
      category: 'Loan Agreements',
      documentLabel: 'Executed Education Loan Agreement',
      originalFilename: 'TL-2026-1001_agreement.pdf',
      storedFilename: 'sample_ananya_agreement.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 42910,
      sha256Hash: sha256Hex('SEEDED:TL-2026-1001:AGREEMENT:v1'),
      isEncrypted: true,
      verificationStatus: 'Verified',
      isSensitive: false,
      ipfsStatus: 'awaiting_ipfs_config',
      ipfsCid: null,
      accessPolicy: 'owner_lender_admin_auditor',
      isSeededSample: true,
      sampleKind: 'agreement',
    },
    {
      ownerId: b2.id,
      applicationId: app2.id,
      category: 'Supporting Documents',
      documentLabel: 'Udyam Registration Certificate (Synthetic)',
      originalFilename: 'varma_handloom_udyam.pdf',
      storedFilename: 'sample_karthik_udyam.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 31500,
      sha256Hash: sha256Hex('SEEDED:TL-2026-1002:SUPPORTING:udyam'),
      isEncrypted: true,
      verificationStatus: 'Verified',
      isSensitive: false,
      ipfsStatus: 'awaiting_ipfs_config',
      ipfsCid: null,
      accessPolicy: 'owner_lender_admin_auditor',
      isSeededSample: true,
      sampleKind: 'supporting',
    },
    {
      ownerId: b2.id,
      applicationId: app2.id,
      category: 'Income Documents',
      documentLabel: '6-Month Revenue Summary (Synthetic)',
      originalFilename: 'varma_revenue_summary.pdf',
      storedFilename: 'sample_karthik_income.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 29840,
      sha256Hash: sha256Hex('SEEDED:TL-2026-1002:INCOME:revenue'),
      isEncrypted: true,
      verificationStatus: 'Verified',
      isSensitive: false,
      ipfsStatus: 'awaiting_ipfs_config',
      ipfsCid: null,
      accessPolicy: 'owner_lender_admin_auditor',
      isSeededSample: true,
      sampleKind: 'income',
    },
    {
      ownerId: l3.id,
      category: 'Supporting Documents',
      documentLabel: 'Institution Registration Dossier (Synthetic)',
      originalFilename: 'krishna_valley_registration.pdf',
      storedFilename: 'sample_lender_reg.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 51200,
      sha256Hash: sha256Hex('SEEDED:ORG:SYN-BANK-2024-8820:reg'),
      isEncrypted: true,
      verificationStatus: 'Pending Verification',
      isSensitive: false,
      ipfsStatus: 'awaiting_ipfs_config',
      ipfsCid: null,
      accessPolicy: 'owner_admin_auditor',
      isSeededSample: true,
      sampleKind: 'institution',
    },
  ];
  const insertedDocs = await db.insert(loanDocuments).values(sampleDocs).returning();
  await db.insert(ipfsDocuments).values(
    insertedDocs.map((d) => ({
      documentId: d.id,
      provider: 'none_configured',
      cid: null,
      encryptedSha256: sha256Hex(`ENC:${d.sha256Hash}`),
      pinStatus: 'awaiting_ipfs_config',
      errorMessage: 'Configure PINATA_JWT or IPFS_API_URL to pin encrypted documents and obtain a real CID.',
    })),
  );

  // Sample dispute / clarification appeal
  await db.insert(disputes).values({
    disputeCode: 'DSP-2026-001',
    applicationId: app3.id,
    raisedBy: b3.id,
    category: 'Verification Clarification',
    subject: 'Clarification on employment letter timeline',
    description:
      'HR confirmation letter is signed and ready to be uploaded. Requesting review once attached; synthetic ID matches my employee record.',
    status: 'open',
  });

  // Initial notifications
  await db.insert(notifications).values([
    {
      userId: adminId,
      targetRole: 'admin',
      category: 'lender_request',
      title: 'New Institutional Lender Request',
      message: 'Krishna Valley MicroCredit Bank submitted registration for approval.',
      linkPath: '/admin/lender-requests',
    },
    {
      userId: adminId,
      targetRole: 'admin',
      category: 'duplicate_alert',
      title: 'Duplicate Hash Signal (Demo Case)',
      message: 'Application TL-2026-1003 queued for manual human verification.',
      linkPath: '/admin/duplicates',
    },
    {
      userId: auditorId,
      targetRole: 'auditor',
      category: 'audit_record',
      title: 'Cryptographic Ledger Ready',
      message: '9 initial lifecycle commitments are available for hash verification.',
      linkPath: '/auditor/tamper-detection',
    },
  ]);

  await db.insert(auditLogs).values({
    actorId: adminId,
    actorEmail: adminEmail,
    actorRole: 'system',
    action: 'SEED_SYNTHETIC_DEMO_DATA',
    resourceType: 'platform',
    resourceId: 'initial',
    metadata: { applications: 4, loanProducts: 7, note: 'All identities and documents are synthetic.' },
  });

  seededChecked = true;
}

export async function ensureSeeded(): Promise<void> {
  if (seededChecked) return;
  if (!seedPromise) {
    seedPromise = runSeedInternal().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  await seedPromise;
}
