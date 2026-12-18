import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

// 1. profiles
export const profiles = pgTable(
  'profiles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    firebaseUid: text('firebase_uid').unique(),
    fullName: text('full_name').notNull(),
    username: text('username').notNull().unique(),
    email: text('email').notNull().unique(),
    phone: text('phone').notNull().default(''),
    address: text('address').notNull().default(''),
    occupation: text('occupation').notNull().default(''),
    avatarInitials: text('avatar_initials').notNull().default('TL'),
    passwordHash: text('password_hash'),
    emailVerifiedStatus: text('email_verified_status').notNull().default('unverified'),
    phoneVerifiedStatus: text('phone_verified_status').notNull().default('unverified'),
    identityVerifiedStatus: text('identity_verified_status').notNull().default('unverified'),
    accountStatus: text('account_status').notNull().default('active'),
    profileCompletion: integer('profile_completion').notNull().default(40),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_profiles_email').on(t.email), index('idx_profiles_firebase_uid').on(t.firebaseUid)],
);

// 2. user_roles
export const userRoles = pgTable(
  'user_roles',
  {
    id: serial('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .unique()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    role: text('role').notNull(), // borrower | lender | admin | auditor
    grantedBy: uuid('granted_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_user_roles_role').on(t.role)],
);

// 3. borrower_profiles
export const borrowerProfiles = pgTable('borrower_profiles', {
  id: serial('id').primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  employmentType: text('employment_type').notNull().default('Student'),
  employerName: text('employer_name').notNull().default(''),
  employmentDurationMonths: integer('employment_duration_months').notNull().default(0),
  annualIncome: numeric('annual_income', { precision: 14, scale: 2 }).notNull().default('0'),
  syntheticIdRef: text('synthetic_id_ref').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 4. organizations
export const organizations = pgTable('organizations', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  registrationNumber: text('registration_number').notNull().unique(),
  institutionType: text('institution_type').notNull().default('Bank'),
  representativeName: text('representative_name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull(),
  address: text('address').notNull(),
  verificationStatus: text('verification_status').notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 5. lender_profiles
export const lenderProfiles = pgTable(
  'lender_profiles',
  {
    id: serial('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .unique()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    lenderCategory: text('lender_category').notNull().default('individual'), // individual | institution
    organizationId: uuid('organization_id').references(() => organizations.id, { onDelete: 'set null' }),
    approvalStatus: text('approval_status').notNull().default('pending'), // pending | approved | rejected | info_requested
    approvalNotes: text('approval_notes').notNull().default(''),
    approvedBy: uuid('approved_by'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    availableDemoBalance: numeric('available_demo_balance', { precision: 14, scale: 2 })
      .notNull()
      .default('2500000.00'),
    deployedDemoBalance: numeric('deployed_demo_balance', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_lender_profiles_status').on(t.approvalStatus)],
);

// 6. identity_verifications
export const identityVerifications = pgTable(
  'identity_verifications',
  {
    id: serial('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    channel: text('channel').notNull(), // email | phone | password_reset | identity_doc
    targetValue: text('target_value').notNull(),
    status: text('status').notNull().default('pending'), // pending | verified_dev | verified_provider | failed | expired | used
    codeHash: text('code_hash'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    provider: text('provider').notNull().default('dev_mode'),
    notes: text('notes').notNull().default(''),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_identity_verifications_user_channel').on(t.userId, t.channel)],
);

// 7. background_verifications
export const backgroundVerifications = pgTable(
  'background_verifications',
  {
    id: serial('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    subjectRole: text('subject_role').notNull(),
    emailCheck: text('email_check').notNull().default('pending'),
    phoneCheck: text('phone_check').notNull().default('pending'),
    identityDocCheck: text('identity_doc_check').notNull().default('pending'),
    docConsistencyCheck: text('doc_consistency_check').notNull().default('pending'),
    duplicateSignalCheck: text('duplicate_signal_check').notNull().default('clear'),
    suspiciousHashCheck: text('suspicious_hash_check').notNull().default('clear'),
    institutionCheck: text('institution_check').notNull().default('not_applicable'),
    overallStatus: text('overall_status').notNull().default('pending'), // pending | cleared | manual_review | flagged | rejected
    reviewerId: uuid('reviewer_id'),
    reviewerNotes: text('reviewer_notes').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_bg_verifications_user').on(t.userId)],
);

// 8. loan_products
export const loanProducts = pgTable('loan_products', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  minAmount: numeric('min_amount', { precision: 14, scale: 2 }).notNull(),
  maxAmount: numeric('max_amount', { precision: 14, scale: 2 }).notNull(),
  minTenureMonths: integer('min_tenure_months').notNull(),
  maxTenureMonths: integer('max_tenure_months').notNull(),
  baseInterestRate: numeric('base_interest_rate', { precision: 5, scale: 2 }).notNull(),
  maxInterestRate: numeric('max_interest_rate', { precision: 5, scale: 2 }).notNull(),
  requiredDocuments: jsonb('required_documents').$type<Array<{ category: string; label: string }>>().notNull(),
  optionalDocuments: jsonb('optional_documents').$type<Array<{ category: string; label: string }>>().notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 9. loan_applications
export const loanApplications = pgTable(
  'loan_applications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    applicationCode: text('application_code').notNull().unique(),
    borrowerId: uuid('borrower_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    productId: integer('product_id')
      .notNull()
      .references(() => loanProducts.id),
    loanType: text('loan_type').notNull(),
    fullName: text('full_name').notNull(),
    requestedAmount: numeric('requested_amount', { precision: 14, scale: 2 }).notNull(),
    approvedAmount: numeric('approved_amount', { precision: 14, scale: 2 }),
    interestRate: numeric('interest_rate', { precision: 5, scale: 2 }),
    loanPurpose: text('loan_purpose').notNull(),
    monthlyIncome: numeric('monthly_income', { precision: 14, scale: 2 }).notNull(),
    monthlyExpenses: numeric('monthly_expenses', { precision: 14, scale: 2 }).notNull(),
    employmentType: text('employment_type').notNull(),
    occupation: text('occupation').notNull(),
    employmentDurationMonths: integer('employment_duration_months').notNull(),
    existingLoans: numeric('existing_loans', { precision: 14, scale: 2 }).notNull().default('0'),
    requestedTenureMonths: integer('requested_tenure_months').notNull(),
    consentAccepted: boolean('consent_accepted').notNull().default(false),
    consentTimestamp: timestamp('consent_timestamp', { withTimezone: true }),
    status: text('status').notNull().default('Draft'),
    verificationStatus: text('verification_status').notNull().default('Pending'),
    aiAssessmentStatus: text('ai_assessment_status').notNull().default('Not Run'),
    lenderDecisionStatus: text('lender_decision_status').notNull().default('Pending'),
    disbursementStatus: text('disbursement_status').notNull().default('Not Disbursed'),
    disbursedAt: timestamp('disbursed_at', { withTimezone: true }),
    assignedLenderId: uuid('assigned_lender_id'),
    rejectionReason: text('rejection_reason'),
    decisionDate: timestamp('decision_date', { withTimezone: true }),
    outstandingBalance: numeric('outstanding_balance', { precision: 14, scale: 2 }),
    totalRepaid: numeric('total_repaid', { precision: 14, scale: 2 }).notNull().default('0'),
    canonicalPayloadHash: text('canonical_payload_hash').notNull().default(''),
    timeline: jsonb('timeline')
      .$type<Array<{ stage: string; detail: string; actor: string; at: string }>>()
      .notNull()
      .default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_loan_apps_borrower').on(t.borrowerId),
    index('idx_loan_apps_status').on(t.status),
    index('idx_loan_apps_code').on(t.applicationCode),
  ],
);

// 10. loan_documents
export const loanDocuments = pgTable(
  'loan_documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    applicationId: uuid('application_id').references(() => loanApplications.id, { onDelete: 'set null' }),
    category: text('category').notNull(),
    documentLabel: text('document_label').notNull(),
    originalFilename: text('original_filename').notNull(),
    storedFilename: text('stored_filename').notNull(),
    mimeType: text('mime_type').notNull(),
    fileSizeBytes: integer('file_size_bytes').notNull(),
    sha256Hash: text('sha256_hash').notNull(),
    isEncrypted: boolean('is_encrypted').notNull().default(true),
    encryptionIv: text('encryption_iv'),
    encryptionAuthTag: text('encryption_auth_tag'),
    verificationStatus: text('verification_status').notNull().default('Uploaded'),
    reviewerNotes: text('reviewer_notes').notNull().default(''),
    isSensitive: boolean('is_sensitive').notNull().default(false),
    ipfsStatus: text('ipfs_status').notNull().default('awaiting_ipfs_config'),
    ipfsCid: text('ipfs_cid'),
    accessPolicy: text('access_policy').notNull().default('owner_admin_auditor'),
    isSeededSample: boolean('is_seeded_sample').notNull().default(false),
    sampleKind: text('sample_kind'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_loan_docs_owner').on(t.ownerId),
    index('idx_loan_docs_app').on(t.applicationId),
    index('idx_loan_docs_hash').on(t.sha256Hash),
  ],
);

// 11. missing_documents
export const missingDocuments = pgTable(
  'missing_documents',
  {
    id: serial('id').primaryKey(),
    applicationId: uuid('application_id')
      .notNull()
      .references(() => loanApplications.id, { onDelete: 'cascade' }),
    borrowerId: uuid('borrower_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    documentCategory: text('document_category').notNull(),
    documentLabel: text('document_label').notNull(),
    reason: text('reason').notNull().default('Required by loan product verification policy'),
    status: text('status').notNull().default('missing'), // missing | uploaded | resolved
    requestedBy: uuid('requested_by'),
    resolvedDocumentId: uuid('resolved_document_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_missing_docs_app').on(t.applicationId)],
);

// 12. loan_offers
export const loanOffers = pgTable(
  'loan_offers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    applicationId: uuid('application_id')
      .notNull()
      .references(() => loanApplications.id, { onDelete: 'cascade' }),
    lenderId: uuid('lender_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    offeredAmount: numeric('offered_amount', { precision: 14, scale: 2 }).notNull(),
    interestRate: numeric('interest_rate', { precision: 5, scale: 2 }).notNull(),
    tenureMonths: integer('tenure_months').notNull(),
    monthlyEmi: numeric('monthly_emi', { precision: 14, scale: 2 }).notNull(),
    termsSummary: text('terms_summary').notNull().default(''),
    status: text('status').notNull().default('pending'), // pending | accepted | declined | withdrawn
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_loan_offers_app').on(t.applicationId)],
);

// 13. loan_decisions
export const loanDecisions = pgTable(
  'loan_decisions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    applicationId: uuid('application_id')
      .notNull()
      .references(() => loanApplications.id, { onDelete: 'cascade' }),
    lenderId: uuid('lender_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    decision: text('decision').notNull(), // accepted | rejected | more_docs_requested
    approvedAmount: numeric('approved_amount', { precision: 14, scale: 2 }),
    interestRate: numeric('interest_rate', { precision: 5, scale: 2 }),
    tenureMonths: integer('tenure_months'),
    reason: text('reason').notNull(),
    aiReviewed: boolean('ai_reviewed').notNull().default(true),
    recordHash: text('record_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_loan_decisions_app').on(t.applicationId)],
);

// 14. borrower_financial_profiles
export const borrowerFinancialProfiles = pgTable('borrower_financial_profiles', {
  id: serial('id').primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  applicationId: uuid('application_id'),
  monthlyIncome: numeric('monthly_income', { precision: 14, scale: 2 }).notNull(),
  monthlyExpenses: numeric('monthly_expenses', { precision: 14, scale: 2 }).notNull(),
  existingDebt: numeric('existing_debt', { precision: 14, scale: 2 }).notNull().default('0'),
  debtToIncomeRatio: numeric('debt_to_income_ratio', { precision: 6, scale: 4 }).notNull(),
  employmentDurationMonths: integer('employment_duration_months').notNull(),
  repaymentHistoryScore: numeric('repayment_history_score', { precision: 5, scale: 2 }).notNull().default('78'),
  missedPayments: integer('missed_payments').notNull().default(0),
  netDisposableIncome: numeric('net_disposable_income', { precision: 14, scale: 2 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 15. credit_assessments
export const creditAssessments = pgTable(
  'credit_assessments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    applicationId: uuid('application_id')
      .notNull()
      .references(() => loanApplications.id, { onDelete: 'cascade' }),
    modelName: text('model_name').notNull(),
    modelVersion: text('model_version').notNull(),
    defaultProbability: numeric('default_probability', { precision: 6, scale: 5 }).notNull(),
    creditScore: integer('credit_score').notNull(),
    riskCategory: text('risk_category').notNull(), // Low Risk | Moderate Risk | High Risk
    recommendedRateBand: text('recommended_rate_band').notNull(),
    maxSafeEmi: numeric('max_safe_emi', { precision: 14, scale: 2 }).notNull(),
    estimatedEmi: numeric('estimated_emi', { precision: 14, scale: 2 }).notNull(),
    featureInputs: jsonb('feature_inputs').$type<Record<string, number>>().notNull(),
    shapContributions: jsonb('shap_contributions')
      .$type<Array<{ feature: string; label: string; value: number; shapValue: number; impact: 'positive' | 'negative' }>>()
      .notNull(),
    positiveFactors: jsonb('positive_factors').$type<Array<{ en: string; te: string }>>().notNull(),
    negativeFactors: jsonb('negative_factors').$type<Array<{ en: string; te: string }>>().notNull(),
    explanationEn: text('explanation_en').notNull(),
    explanationTe: text('explanation_te').notNull(),
    modelMetrics: jsonb('model_metrics').$type<Record<string, unknown>>().notNull(),
    recordHash: text('record_hash').notNull(),
    assessedAt: timestamp('assessed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_credit_assessments_app').on(t.applicationId)],
);

// 16. fraud_assessments
export const fraudAssessments = pgTable(
  'fraud_assessments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    applicationId: uuid('application_id')
      .notNull()
      .references(() => loanApplications.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    fraudRiskScore: integer('fraud_risk_score').notNull().default(0),
    fraudStatus: text('fraud_status').notNull().default('clear'), // clear | manual_review | flagged | cleared_after_review
    signals: jsonb('signals').$type<Array<{ code: string; severity: string; detail: string }>>().notNull().default([]),
    sharedDeviceNote: text('shared_device_note')
      .notNull()
      .default('No automated adverse decision is taken from IP address or shared campus/home devices alone.'),
    reviewerId: uuid('reviewer_id'),
    reviewerNotes: text('reviewer_notes').notNull().default(''),
    assessedAt: timestamp('assessed_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_fraud_assessments_app').on(t.applicationId)],
);

// 17. duplicate_detection_records
export const duplicateDetectionRecords = pgTable(
  'duplicate_detection_records',
  {
    id: serial('id').primaryKey(),
    primaryUserId: uuid('primary_user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    matchedUserId: uuid('matched_user_id').references(() => profiles.id, { onDelete: 'set null' }),
    primaryApplicationId: uuid('primary_application_id'),
    matchedApplicationId: uuid('matched_application_id'),
    signalType: text('signal_type').notNull(), // identity_ref | document_hash | email_phone | repeated_application
    matchedValueMasked: text('matched_value_masked').notNull(),
    confidence: numeric('confidence', { precision: 4, scale: 2 }).notNull(),
    status: text('status').notNull().default('manual_review'), // open | manual_review | confirmed_duplicate | dismissed
    reviewerNotes: text('reviewer_notes').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_duplicate_records_status').on(t.status)],
);

// 18. repayment_schedules
export const repaymentSchedules = pgTable(
  'repayment_schedules',
  {
    id: serial('id').primaryKey(),
    applicationId: uuid('application_id')
      .notNull()
      .references(() => loanApplications.id, { onDelete: 'cascade' }),
    installmentNumber: integer('installment_number').notNull(),
    dueDate: text('due_date').notNull(),
    principalComponent: numeric('principal_component', { precision: 14, scale: 2 }).notNull(),
    interestComponent: numeric('interest_component', { precision: 14, scale: 2 }).notNull(),
    totalEmi: numeric('total_emi', { precision: 14, scale: 2 }).notNull(),
    remainingBalance: numeric('remaining_balance', { precision: 14, scale: 2 }).notNull(),
    status: text('status').notNull().default('upcoming'), // upcoming | paid | overdue
    paidAt: timestamp('paid_at', { withTimezone: true }),
  },
  (t) => [index('idx_repayment_sched_app').on(t.applicationId)],
);

// 19. repayments
export const repayments = pgTable(
  'repayments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    receiptNumber: text('receipt_number').notNull().unique(),
    applicationId: uuid('application_id')
      .notNull()
      .references(() => loanApplications.id, { onDelete: 'cascade' }),
    scheduleId: integer('schedule_id')
      .unique()
      .references(() => repaymentSchedules.id, { onDelete: 'set null' }),
    borrowerId: uuid('borrower_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    paymentMethod: text('payment_method').notNull().default('Simulated UPI/NEFT Sandbox'),
    status: text('status').notNull().default('completed'),
    recordHash: text('record_hash').notNull(),
    paidAt: timestamp('paid_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_repayments_app').on(t.applicationId)],
);

// 20. blockchain_transactions
export const blockchainTransactions = pgTable(
  'blockchain_transactions',
  {
    id: serial('id').primaryKey(),
    blockNumber: integer('block_number').notNull().unique(),
    txHash: text('tx_hash').notNull().unique(),
    prevBlockHash: text('prev_block_hash').notNull(),
    networkMode: text('network_mode').notNull().default('local_signed_ledger'),
    contractAddress: text('contract_address').notNull(),
    eventType: text('event_type').notNull(),
    loanReference: text('loan_reference').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    actorRole: text('actor_role').notNull(),
    recordHash: text('record_hash').notNull(),
    payloadSnapshot: jsonb('payload_snapshot').$type<Record<string, unknown>>().notNull(),
    signerSignature: text('signer_signature').notNull(),
    txStatus: text('tx_status').notNull().default('confirmed'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_bc_tx_loan_ref').on(t.loanReference),
    index('idx_bc_tx_event').on(t.eventType),
  ],
);

// 21. ipfs_documents
export const ipfsDocuments = pgTable('ipfs_documents', {
  id: serial('id').primaryKey(),
  documentId: uuid('document_id')
    .notNull()
    .unique()
    .references(() => loanDocuments.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull().default('none_configured'),
  cid: text('cid'),
  encryptedSha256: text('encrypted_sha256').notNull(),
  encryptionAlgorithm: text('encryption_algorithm').notNull().default('AES-256-GCM'),
  pinStatus: text('pin_status').notNull().default('awaiting_ipfs_config'),
  pinnedAt: timestamp('pinned_at', { withTimezone: true }),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 22. notifications
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    targetRole: text('target_role').notNull(),
    category: text('category').notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    linkPath: text('link_path'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_notifications_user').on(t.userId)],
);

// 23. disputes
export const disputes = pgTable(
  'disputes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    disputeCode: text('dispute_code').notNull().unique(),
    applicationId: uuid('application_id')
      .notNull()
      .references(() => loanApplications.id, { onDelete: 'cascade' }),
    raisedBy: uuid('raised_by')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    category: text('category').notNull(),
    subject: text('subject').notNull(),
    description: text('description').notNull(),
    status: text('status').notNull().default('open'), // open | under_review | resolved_upheld | resolved_overturned
    adminResponse: text('admin_response'),
    resolvedBy: uuid('resolved_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_disputes_status').on(t.status)],
);

// 24. audit_logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorId: uuid('actor_id'),
    actorEmail: text('actor_email').notNull(),
    actorRole: text('actor_role').notNull(),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_audit_logs_role').on(t.actorRole), index('idx_audit_logs_created').on(t.createdAt)],
);

// 25. file_access_logs
export const fileAccessLogs = pgTable(
  'file_access_logs',
  {
    id: serial('id').primaryKey(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => loanDocuments.id, { onDelete: 'cascade' }),
    actorId: uuid('actor_id').notNull(),
    actorRole: text('actor_role').notNull(),
    action: text('action').notNull(),
    status: text('status').notNull().default('allowed'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_file_access_doc').on(t.documentId)],
);

// 26. user_sessions (server-verified session revocation for password accounts)
export const userSessions = pgTable(
  'user_sessions',
  {
    id: serial('id').primaryKey(),
    tokenHash: text('token_hash').notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revoked: boolean('revoked').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_user_sessions_user').on(t.userId)],
);

// 27. platform_config (non-secret runtime flags and bootstrap lock records)
export const platformConfig = pgTable('platform_config', {
  key: text('key').primaryKey(),
  value: jsonb('value').$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
