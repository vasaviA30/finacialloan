export type UserRole = 'borrower' | 'lender' | 'admin' | 'auditor';

export interface BorrowerProfile {
  id: number;
  userId: string;
  employmentType: string;
  employerName: string;
  employmentDurationMonths: number;
  annualIncome: string;
  syntheticIdRef: string;
}

export interface Organization {
  id: string;
  name: string;
  registrationNumber: string;
  institutionType: string;
  representativeName: string;
  email: string;
  phone: string;
  address: string;
  verificationStatus: string;
}

export interface LenderProfile {
  id: number;
  userId: string;
  lenderCategory: 'individual' | 'institution';
  organizationId: string | null;
  approvalStatus: 'pending' | 'approved' | 'rejected' | 'info_requested';
  approvalNotes: string;
  availableDemoBalance: string;
  deployedDemoBalance: string;
}

export interface AuthUser {
  id: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  address: string;
  occupation: string;
  avatarInitials: string;
  role: UserRole;
  accountStatus: string;
  emailVerifiedStatus: string;
  phoneVerifiedStatus: string;
  identityVerifiedStatus: string;
  profileCompletion: number;
  createdAt: string;
  borrowerProfile: BorrowerProfile | null;
  lenderProfile: LenderProfile | null;
  organization: Organization | null;
}

export interface LoanProduct {
  id: number;
  code: string;
  name: string;
  description: string;
  minAmount: string;
  maxAmount: string;
  minTenureMonths: number;
  maxTenureMonths: number;
  baseInterestRate: string;
  maxInterestRate: string;
  requiredDocuments: Array<{ category: string; label: string }>;
  optionalDocuments: Array<{ category: string; label: string }>;
  isActive: boolean;
}

export interface ShapContribution {
  feature: string;
  label: string;
  value: number;
  shapValue: number;
  impact: 'positive' | 'negative';
}

export interface CreditAssessment {
  id?: string;
  applicationId?: string;
  modelName: string;
  modelVersion: string;
  defaultProbability: string | number;
  creditScore: number;
  riskCategory: 'Low Risk' | 'Moderate Risk' | 'High Risk' | string;
  recommendedRateBand: string;
  maxSafeEmi: string | number;
  estimatedEmi: string | number;
  featureInputs: Record<string, number>;
  shapContributions: ShapContribution[];
  positiveFactors: Array<{ en: string; te: string }>;
  negativeFactors: Array<{ en: string; te: string }>;
  explanationEn: string;
  explanationTe: string;
  modelMetrics: Record<string, unknown>;
  recordHash?: string;
  assessedAt?: string;
}

export interface FraudAssessment {
  id: string;
  applicationId: string;
  userId: string;
  fraudRiskScore: number;
  fraudStatus: string;
  signals: Array<{ code: string; severity: string; detail: string }>;
  sharedDeviceNote: string;
  reviewerNotes: string;
  assessedAt: string;
}

export interface MissingDocument {
  id: number;
  applicationId: string;
  borrowerId: string;
  documentCategory: string;
  documentLabel: string;
  reason: string;
  status: string;
  createdAt: string;
}

export interface LoanOffer {
  id: string;
  applicationId: string;
  lenderId: string;
  offeredAmount: string;
  interestRate: string;
  tenureMonths: number;
  monthlyEmi: string;
  termsSummary: string;
  status: string;
  createdAt: string;
  applicationCode?: string;
  loanType?: string;
  applicationStatus?: string;
  lenderName?: string;
  borrowerReference?: string;
}

export interface LoanDecision {
  id: string;
  applicationId: string;
  lenderId: string;
  decision: string;
  approvedAmount: string | null;
  interestRate: string | null;
  tenureMonths: number | null;
  reason: string;
  recordHash: string;
  createdAt: string;
}

export interface TimelineEntry {
  stage: string;
  detail: string;
  actor: string;
  at: string;
}

export interface LoanApplication {
  id: string;
  applicationCode: string;
  borrowerId: string;
  borrowerReference?: string;
  productId: number;
  loanType: string;
  fullName: string;
  requestedAmount: string;
  approvedAmount: string | null;
  interestRate: string | null;
  loanPurpose: string;
  monthlyIncome: string;
  monthlyExpenses: string;
  employmentType: string;
  occupation: string;
  employmentDurationMonths: number;
  existingLoans: string;
  requestedTenureMonths: number;
  consentAccepted: boolean;
  status: string;
  verificationStatus: string;
  aiAssessmentStatus: string;
  lenderDecisionStatus: string;
  disbursementStatus: string;
  disbursedAt: string | null;
  assignedLenderId: string | null;
  rejectionReason: string | null;
  decisionDate: string | null;
  outstandingBalance: string | null;
  totalRepaid: string;
  canonicalPayloadHash: string;
  timeline: TimelineEntry[];
  createdAt: string;
  updatedAt: string;
  latestCreditAssessment?: CreditAssessment | null;
  latestFraudAssessment?: FraudAssessment | null;
  missingDocuments?: MissingDocument[];
  offers?: LoanOffer[];
}

export interface LoanDocumentItem {
  id: string;
  ownerId: string;
  ownerLabel: string;
  applicationId: string | null;
  applicationCode: string | null;
  category: string;
  documentLabel: string;
  originalFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256Hash: string;
  isEncrypted: boolean;
  verificationStatus: string;
  reviewerNotes: string;
  isSensitive: boolean;
  ipfsStatus: string;
  ipfsCid: string | null;
  ipfsError: string | null;
  ipfsProvider: string;
  accessPolicy: string;
  isSeededSample: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RepaymentScheduleRow {
  id: number;
  applicationId: string;
  installmentNumber: number;
  dueDate: string;
  principalComponent: string;
  interestComponent: string;
  totalEmi: string;
  remainingBalance: string;
  status: string;
  paidAt: string | null;
}

export interface RepaymentRecord {
  id: string;
  receiptNumber: string;
  applicationId: string;
  scheduleId: number | null;
  borrowerId: string;
  amount: string;
  paymentMethod: string;
  status: string;
  recordHash: string;
  paidAt: string;
}

export interface BlockchainTransaction {
  id: number;
  blockNumber: number;
  txHash: string;
  prevBlockHash: string;
  networkMode: string;
  contractAddress: string;
  eventType: string;
  loanReference: string;
  entityType: string;
  entityId: string;
  actorRole: string;
  recordHash: string;
  payloadSnapshot: Record<string, unknown>;
  signerSignature: string;
  txStatus: string;
  createdAt: string;
}

export interface NotificationItem {
  id: number;
  userId: string;
  targetRole: string;
  category: string;
  title: string;
  message: string;
  linkPath: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface DisputeRecord {
  id: string;
  disputeCode: string;
  applicationId: string;
  raisedBy: string;
  category: string;
  subject: string;
  description: string;
  status: string;
  adminResponse: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VerificationNotice {
  devMode: boolean;
  channel: 'email' | 'phone';
  devCode?: string;
  message: string;
}
