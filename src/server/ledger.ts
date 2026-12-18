import { ethers } from 'ethers';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  blockchainTransactions,
  creditAssessments,
  loanApplications,
  loanDecisions,
  loanDocuments,
  repayments,
} from '../db/schema.ts';
import { signLedgerCommitment } from './crypto.ts';

const GENESIS_HASH = '0x' + '0'.repeat(64);
const LOCAL_CONTRACT_ADDRESS =
  process.env['BLOCKCHAIN_CONTRACT_ADDRESS']?.trim() || '0x5FbDB2315678afecb367f032d93F642f64180aa3';

const TRUSTLEND_ABI = [
  'function recordApplication(string applicationCode, bytes32 recordHash) external',
  'function recordAIAssessment(string applicationCode, bytes32 recordHash) external',
  'function recordLoanDecision(string applicationCode, bool approved, uint256 approvedAmountPaise, uint256 interestRateBps, uint256 tenureMonths, bytes32 recordHash) external',
  'function anchorAgreement(string applicationCode, bytes32 agreementHash, string ipfsCid) external',
  'function recordSimulatedDisbursement(string applicationCode, bytes32 recordHash) external',
  'function recordRepayment(string applicationCode, string receiptNumber, uint256 amountPaise, uint256 totalPayableCapPaise, bytes32 recordHash) external',
  'function closeLoan(string applicationCode, bytes32 closureHash) external',
];

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

export function computeRecordHash(payload: Record<string, unknown>): string {
  return ethers.keccak256(ethers.toUtf8Bytes(stableStringify(payload)));
}

export function buildApplicationCanonicalPayload(app: {
  applicationCode: string;
  borrowerId: string;
  loanType: string;
  requestedAmount: string | number;
  monthlyIncome: string | number;
  monthlyExpenses: string | number;
  existingLoans: string | number;
  requestedTenureMonths: number;
  loanPurpose: string;
}): Record<string, unknown> {
  return {
    applicationCode: app.applicationCode,
    borrowerId: app.borrowerId,
    loanType: app.loanType,
    requestedAmount: Number(app.requestedAmount).toFixed(2),
    monthlyIncome: Number(app.monthlyIncome).toFixed(2),
    monthlyExpenses: Number(app.monthlyExpenses).toFixed(2),
    existingLoans: Number(app.existingLoans).toFixed(2),
    requestedTenureMonths: Number(app.requestedTenureMonths),
    loanPurpose: app.loanPurpose.trim(),
  };
}

export function getBlockchainNetworkInfo() {
  const rpcUrl = process.env['BLOCKCHAIN_RPC_URL']?.trim();
  const privateKey = process.env['BLOCKCHAIN_OPERATOR_PRIVATE_KEY']?.trim();
  const liveRpcEnabled = Boolean(rpcUrl && privateKey && process.env['BLOCKCHAIN_CONTRACT_ADDRESS']?.trim());
  return {
    mode: liveRpcEnabled ? 'ethereum_rpc_live' : 'local_signed_ledger',
    label: liveRpcEnabled
      ? 'Ethereum / Hardhat JSON-RPC (Live)'
      : 'Local Cryptographic Hash-Chained Ledger (EVM keccak256)',
    contractAddress: LOCAL_CONTRACT_ADDRESS,
    contractName: 'TrustLendLedger.sol',
  };
}

export async function recordLedgerEvent(params: {
  eventType:
    | 'APPLICATION_RECORDED'
    | 'AI_ASSESSMENT_RECORDED'
    | 'LENDER_DECISION_RECORDED'
    | 'AGREEMENT_ANCHORED'
    | 'DOCUMENT_ANCHORED'
    | 'DISBURSEMENT_RECORDED'
    | 'REPAYMENT_RECORDED'
    | 'LOAN_CLOSED';
  loanReference: string;
  entityType: 'loan_application' | 'credit_assessment' | 'loan_decision' | 'loan_document' | 'repayment';
  entityId: string;
  actorRole: string;
  payload: Record<string, unknown>;
  onChainCall?: { method: string; args: unknown[] };
}) {
  const recordHash = computeRecordHash(params.payload);

  const [latest] = await db
    .select()
    .from(blockchainTransactions)
    .orderBy(desc(blockchainTransactions.blockNumber))
    .limit(1);

  const nextBlockNumber = latest ? latest.blockNumber + 1 : 1;
  const prevBlockHash = latest ? latest.txHash : GENESIS_HASH;
  const timestampIso = new Date().toISOString();

  let networkMode = 'local_signed_ledger';
  let txHash = ethers.keccak256(
    ethers.toUtf8Bytes(
      `${nextBlockNumber}|${prevBlockHash}|${params.eventType}|${params.loanReference}|${recordHash}|${timestampIso}`,
    ),
  );
  let blockNumber = nextBlockNumber;
  let txStatus = 'confirmed';

  // Optional live EVM JSON-RPC dispatch when operator wallet & RPC are configured
  const rpcUrl = process.env['BLOCKCHAIN_RPC_URL']?.trim();
  const operatorKey = process.env['BLOCKCHAIN_OPERATOR_PRIVATE_KEY']?.trim();
  if (rpcUrl && operatorKey && params.onChainCall && /^https?:\/\//i.test(rpcUrl)) {
    try {
      const provider = new ethers.JsonRpcProvider(rpcUrl);
      const wallet = new ethers.Wallet(operatorKey, provider);
      const contract = new ethers.Contract(LOCAL_CONTRACT_ADDRESS, TRUSTLEND_ABI, wallet);
      const fn = contract[params.onChainCall.method] as (...args: unknown[]) => Promise<ethers.TransactionResponse>;
      if (typeof fn === 'function') {
        const tx = await fn(...params.onChainCall.args);
        const receipt = await tx.wait(1);
        if (receipt) {
          networkMode = 'ethereum_rpc_live';
          txHash = receipt.hash;
          txStatus = receipt.status === 1 ? 'confirmed' : 'reverted';
        }
      }
    } catch (err) {
      console.error('External EVM RPC unavailable; falling back to signed local hash-chain ledger:', err);
      networkMode = 'local_signed_ledger_fallback';
    }
  }

  const signerSignature = signLedgerCommitment(
    `${blockNumber}:${prevBlockHash}:${txHash}:${recordHash}:${params.eventType}`,
  );

  const [inserted] = await db
    .insert(blockchainTransactions)
    .values({
      blockNumber,
      txHash,
      prevBlockHash,
      networkMode,
      contractAddress: LOCAL_CONTRACT_ADDRESS,
      eventType: params.eventType,
      loanReference: params.loanReference,
      entityType: params.entityType,
      entityId: params.entityId,
      actorRole: params.actorRole,
      recordHash,
      payloadSnapshot: params.payload,
      signerSignature,
      txStatus,
    })
    .returning();

  return inserted;
}

export async function runFullIntegrityVerification() {
  const txs = await db
    .select()
    .from(blockchainTransactions)
    .orderBy(blockchainTransactions.blockNumber);

  const apps = await db.select().from(loanApplications);
  const assessments = await db.select().from(creditAssessments);
  const decisions = await db.select().from(loanDecisions);
  const docs = await db.select().from(loanDocuments);
  const reps = await db.select().from(repayments);

  const appMap = new Map(apps.map((a) => [a.id, a]));
  const assessMap = new Map(assessments.map((a) => [a.id, a]));
  const decMap = new Map(decisions.map((d) => [d.id, d]));
  const docMap = new Map(docs.map((d) => [d.id, d]));
  const repMap = new Map(reps.map((r) => [r.id, r]));

  const results: Array<{
    blockNumber: number;
    txHash: string;
    loanReference: string;
    eventType: string;
    entityType: string;
    recordedHash: string;
    recomputedHash: string | null;
    chainLinkValid: boolean;
    recordHashValid: boolean;
    status: 'verified' | 'integrity_violation' | 'missing_source';
    detail: string;
    createdAt: string;
  }> = [];

  let prevExpected = GENESIS_HASH;
  let violationCount = 0;

  for (const tx of txs) {
    const chainLinkValid = tx.prevBlockHash === prevExpected;
    prevExpected = tx.txHash;

    let recomputedHash: string | null = null;
    let detail = 'Recorded commitment matches live database state and parent block hash.';

    if (tx.entityType === 'loan_application' && tx.eventType === 'APPLICATION_RECORDED') {
      const app = appMap.get(tx.entityId);
      if (app) {
        recomputedHash = computeRecordHash(buildApplicationCanonicalPayload(app));
      }
    } else if (tx.entityType === 'credit_assessment') {
      const a = assessMap.get(tx.entityId);
      if (a) {
        recomputedHash = computeRecordHash({
          applicationId: a.applicationId,
          modelName: a.modelName,
          modelVersion: a.modelVersion,
          defaultProbability: Number(a.defaultProbability).toFixed(5),
          creditScore: a.creditScore,
          riskCategory: a.riskCategory,
        });
      }
    } else if (tx.entityType === 'loan_decision') {
      const d = decMap.get(tx.entityId);
      if (d) {
        recomputedHash = computeRecordHash({
          applicationId: d.applicationId,
          lenderId: d.lenderId,
          decision: d.decision,
          approvedAmount: d.approvedAmount ? Number(d.approvedAmount).toFixed(2) : null,
          interestRate: d.interestRate ? Number(d.interestRate).toFixed(2) : null,
          tenureMonths: d.tenureMonths ?? null,
          reason: d.reason,
        });
      }
    } else if (tx.entityType === 'loan_document') {
      const doc = docMap.get(tx.entityId);
      if (doc) {
        recomputedHash = computeRecordHash({
          documentId: doc.id,
          ownerId: doc.ownerId,
          category: doc.category,
          sha256Hash: doc.sha256Hash,
          ipfsCid: doc.ipfsCid ?? null,
        });
      }
    } else if (tx.entityType === 'repayment') {
      const r = repMap.get(tx.entityId);
      if (r) {
        recomputedHash = computeRecordHash({
          receiptNumber: r.receiptNumber,
          applicationId: r.applicationId,
          borrowerId: r.borrowerId,
          amount: Number(r.amount).toFixed(2),
        });
      }
    } else {
      // Disbursement / closure snapshots re-hashed from committed snapshot
      recomputedHash = computeRecordHash(tx.payloadSnapshot);
    }

    const recordHashValid = recomputedHash !== null && recomputedHash === tx.recordHash;
    let status: 'verified' | 'integrity_violation' | 'missing_source' = 'verified';

    if (recomputedHash === null) {
      status = 'missing_source';
      detail = 'Referenced source row could not be found for verification.';
      violationCount += 1;
    } else if (!chainLinkValid || !recordHashValid) {
      status = 'integrity_violation';
      detail = !chainLinkValid
        ? 'Parent block hash mismatch — chain link may have been altered.'
        : 'Current database record hash differs from the originally recorded cryptographic proof.';
      violationCount += 1;
    }

    results.push({
      blockNumber: tx.blockNumber,
      txHash: tx.txHash,
      loanReference: tx.loanReference,
      eventType: tx.eventType,
      entityType: tx.entityType,
      recordedHash: tx.recordHash,
      recomputedHash,
      chainLinkValid,
      recordHashValid,
      status,
      detail,
      createdAt: tx.createdAt.toISOString(),
    });
  }

  return {
    checkedAt: new Date().toISOString(),
    network: getBlockchainNetworkInfo(),
    totalBlocks: txs.length,
    verifiedCount: results.filter((r) => r.status === 'verified').length,
    violationCount,
    overallStatus: violationCount === 0 ? 'INTACT' : 'INTEGRITY_VIOLATION_DETECTED',
    results: results.reverse(),
  };
}

export async function getTransactionByBlock(blockNumber: number) {
  const [tx] = await db
    .select()
    .from(blockchainTransactions)
    .where(eq(blockchainTransactions.blockNumber, blockNumber))
    .limit(1);
  return tx ?? null;
}
