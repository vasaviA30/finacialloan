import crypto from 'node:crypto';
import fs from 'node:fs';
import { Router } from 'express';
import multer from 'multer';
import { and, desc, eq, ne } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  duplicateDetectionRecords,
  fileAccessLogs,
  ipfsDocuments,
  loanApplications,
  loanDocuments,
  missingDocuments,
  profiles,
} from '../../db/schema.ts';
import { requireAuth, requireRoles, type AuthRequest } from '../../middleware/auth.ts';
import {
  decryptBuffer,
  encryptBuffer,
  resolveVaultPath,
  sha256Hex,
  validateFileMagicBytes,
} from '../crypto.ts';
import { logAudit, sendNotification } from '../helpers.ts';
import { getIpfsConfigurationStatus, pinEncryptedBufferToIpfs } from '../ipfs.ts';
import { recordLedgerEvent } from '../ledger.ts';
import { generateSimplePdf } from '../pdf.ts';

const router = Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_MIMES = new Set(['application/pdf', 'image/jpeg', 'image/jpg', 'image/png']);
const ALLOWED_CATEGORIES = new Set([
  'Identity Documents',
  'Income Documents',
  'Employment Documents',
  'Consent Letters',
  'Loan Agreements',
  'Supporting Documents',
  'Repayment Receipts',
  'Other Documents',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB max
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIMES.has(file.mimetype.toLowerCase())) {
      cb(new Error('Only PDF, JPG, JPEG, and PNG files are permitted.'));
      return;
    }
    cb(null, true);
  },
});

function canAccessDocument(
  user: { id: string; role: string },
  doc: typeof loanDocuments.$inferSelect,
): boolean {
  if (user.role === 'admin') return true;
  if (user.role === 'auditor') return true;
  if (user.role === 'borrower') return doc.ownerId === user.id;
  if (user.role === 'lender') {
    if (doc.ownerId === user.id) return true;
    // Do not expose private identity documents to lenders unnecessarily
    if (doc.isSensitive || doc.category === 'Identity Documents') return false;
    return doc.accessPolicy.includes('lender');
  }
  return false;
}

router.get('/ipfs-status', requireAuth, (_req, res) => {
  res.json({ ipfs: getIpfsConfigurationStatus() });
});

// List documents strictly scoped by role
router.get('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const allDocs = await db
      .select({
        doc: loanDocuments,
        ownerName: profiles.fullName,
        ownerEmail: profiles.email,
        ipfs: ipfsDocuments,
      })
      .from(loanDocuments)
      .innerJoin(profiles, eq(profiles.id, loanDocuments.ownerId))
      .leftJoin(ipfsDocuments, eq(ipfsDocuments.documentId, loanDocuments.id))
      .orderBy(desc(loanDocuments.createdAt));

    const visible = allDocs.filter((row) => canAccessDocument(user, row.doc));
    const apps = await db
      .select({ id: loanApplications.id, applicationCode: loanApplications.applicationCode })
      .from(loanApplications);
    const appCodeMap = new Map(apps.map((a) => [a.id, a.applicationCode]));

    if (user.role === 'auditor') {
      await logAudit({
        actorId: user.id,
        actorEmail: user.email,
        actorRole: 'auditor',
        action: 'AUDITOR_LIST_DOCUMENTS',
        resourceType: 'loan_documents',
        resourceId: 'list',
        metadata: { count: visible.length },
      });
    }

    res.json({
      ipfsStatus: getIpfsConfigurationStatus(),
      documents: visible.map((row) => ({
        id: row.doc.id,
        ownerId: row.doc.ownerId,
        ownerLabel:
          user.role === 'lender' && row.doc.ownerId !== user.id
            ? `BRW-${row.doc.ownerId.slice(0, 6).toUpperCase()}`
            : row.ownerName,
        applicationId: row.doc.applicationId,
        applicationCode: row.doc.applicationId ? appCodeMap.get(row.doc.applicationId) ?? null : null,
        category: row.doc.category,
        documentLabel: row.doc.documentLabel,
        originalFilename: row.doc.originalFilename,
        mimeType: row.doc.mimeType,
        fileSizeBytes: row.doc.fileSizeBytes,
        sha256Hash: row.doc.sha256Hash,
        isEncrypted: row.doc.isEncrypted,
        verificationStatus: row.doc.verificationStatus,
        reviewerNotes: row.doc.reviewerNotes,
        isSensitive: row.doc.isSensitive,
        ipfsStatus: row.doc.ipfsStatus,
        ipfsCid: row.doc.ipfsCid,
        ipfsError: row.ipfs?.errorMessage ?? null,
        ipfsProvider: row.ipfs?.provider ?? 'none_configured',
        accessPolicy: row.doc.accessPolicy,
        isSeededSample: row.doc.isSeededSample,
        createdAt: row.doc.createdAt,
        updatedAt: row.doc.updatedAt,
      })),
    });
  } catch (err) {
    console.error('GET /documents failed:', err);
    res.status(500).json({ error: 'Unable to load documents.' });
  }
});

// Upload encrypted document (Borrower, Lender, Admin — NEVER Auditor)
router.post(
  '/upload',
  requireAuth,
  requireRoles('borrower', 'lender', 'admin'),
  (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'File upload validation failed.' });
        return;
      }
      next();
    });
  },
  async (req: AuthRequest, res) => {
    try {
      const file = req.file;
      if (!file || !file.buffer.length) {
        res.status(400).json({ error: 'Please select a non-empty PDF, JPG, JPEG, or PNG file.' });
        return;
      }
      const mime = file.mimetype.toLowerCase();
      if (!validateFileMagicBytes(file.buffer, mime)) {
        res.status(400).json({
          error: 'File content does not match its declared PDF/JPEG/PNG signature. Please upload a valid file.',
        });
        return;
      }

      const category = ALLOWED_CATEGORIES.has(String(req.body?.category ?? ''))
        ? String(req.body.category)
        : 'Other Documents';
      const documentLabel = String(req.body?.documentLabel ?? file.originalname).trim().slice(0, 140) || file.originalname;
      const applicationIdRaw = String(req.body?.applicationId ?? '').trim();
      const applicationId = UUID_RE.test(applicationIdRaw) ? applicationIdRaw : null;

      if (applicationId) {
        const [app] = await db.select().from(loanApplications).where(eq(loanApplications.id, applicationId)).limit(1);
        if (!app) {
          res.status(404).json({ error: 'Linked application not found.' });
          return;
        }
        if (req.authUser!.role === 'borrower' && app.borrowerId !== req.authUser!.id) {
          res.status(403).json({ error: 'You cannot attach files to another borrower’s application.' });
          return;
        }
      }

      const plaintextHash = sha256Hex(file.buffer);
      const { ciphertext, ivHex, authTagHex } = encryptBuffer(file.buffer);
      const encryptedSha256 = sha256Hex(ciphertext);
      const storedFilename = `${crypto.randomUUID()}.enc`;
      const vaultPath = resolveVaultPath(storedFilename);
      fs.writeFileSync(vaultPath, ciphertext);

      const isSensitive = category === 'Identity Documents';
      const accessPolicy = isSensitive ? 'owner_admin_auditor' : 'owner_lender_admin_auditor';

      // Attempt honest IPFS pinning (Pinata or local IPFS node; never fabricates a CID!)
      const pinResult = await pinEncryptedBufferToIpfs(ciphertext, storedFilename);

      const [doc] = await db
        .insert(loanDocuments)
        .values({
          ownerId: req.authUser!.id,
          applicationId,
          category,
          documentLabel,
          originalFilename: file.originalname.slice(0, 200),
          storedFilename,
          mimeType: mime,
          fileSizeBytes: file.size,
          sha256Hash: plaintextHash,
          isEncrypted: true,
          encryptionIv: ivHex,
          encryptionAuthTag: authTagHex,
          verificationStatus: applicationId ? 'Pending Verification' : 'Uploaded',
          isSensitive,
          ipfsStatus: pinResult.pinStatus,
          ipfsCid: pinResult.cid,
          accessPolicy,
          isSeededSample: false,
        })
        .returning();

      await db.insert(ipfsDocuments).values({
        documentId: doc.id,
        provider: pinResult.provider,
        cid: pinResult.cid,
        encryptedSha256,
        pinStatus: pinResult.pinStatus,
        pinnedAt: pinResult.cid ? new Date() : null,
        errorMessage: pinResult.errorMessage,
      });

      await db.insert(fileAccessLogs).values({
        documentId: doc.id,
        actorId: req.authUser!.id,
        actorRole: req.authUser!.role,
        action: 'upload',
      });

      // Check if an identical document hash exists under a different user account (manual review signal)
      const [otherMatch] = await db
        .select({ id: loanDocuments.id, ownerId: loanDocuments.ownerId })
        .from(loanDocuments)
        .where(and(eq(loanDocuments.sha256Hash, plaintextHash), ne(loanDocuments.ownerId, req.authUser!.id)))
        .limit(1);

      if (otherMatch) {
        await db.insert(duplicateDetectionRecords).values({
          primaryUserId: req.authUser!.id,
          matchedUserId: otherMatch.ownerId,
          primaryApplicationId: applicationId,
          signalType: 'document_hash',
          matchedValueMasked: `sha256:${plaintextHash.slice(0, 10)}…${plaintextHash.slice(-6)}`,
          confidence: '0.96',
          status: 'manual_review',
          reviewerNotes: 'Identical uploaded file hash matched across two accounts. Routed for manual review.',
        });
      }

      // Resolve any matching missing_documents entries on the linked application
      if (applicationId) {
        await db
          .update(missingDocuments)
          .set({ status: 'uploaded', resolvedDocumentId: doc.id, updatedAt: new Date() })
          .where(
            and(
              eq(missingDocuments.applicationId, applicationId),
              eq(missingDocuments.documentCategory, category),
              eq(missingDocuments.status, 'missing'),
            ),
          );

        const remainingMissing = await db
          .select()
          .from(missingDocuments)
          .where(and(eq(missingDocuments.applicationId, applicationId), eq(missingDocuments.status, 'missing')));

        const [app] = await db.select().from(loanApplications).where(eq(loanApplications.id, applicationId)).limit(1);
        if (app && remainingMissing.length === 0 && app.status === 'Documents Missing') {
          const timeline = Array.isArray(app.timeline) ? [...app.timeline] : [];
          timeline.push({
            stage: 'Under Review',
            detail: `All required documents uploaded (latest: ${documentLabel}). Moved to Under Review.`,
            actor: req.authUser!.fullName,
            at: new Date().toISOString(),
          });
          await db
            .update(loanApplications)
            .set({ status: 'Under Review', verificationStatus: 'Pending Verification', timeline, updatedAt: new Date() })
            .where(eq(loanApplications.id, app.id));
        }

        if (app) {
          await recordLedgerEvent({
            eventType: 'DOCUMENT_ANCHORED',
            loanReference: app.applicationCode,
            entityType: 'loan_document',
            entityId: doc.id,
            actorRole: req.authUser!.role,
            payload: {
              documentId: doc.id,
              ownerId: doc.ownerId,
              category: doc.category,
              sha256Hash: doc.sha256Hash,
              ipfsCid: doc.ipfsCid ?? null,
            },
          });
        }
      }

      res.status(201).json({
        document: doc,
        ipfs: pinResult,
        duplicateHashDetected: Boolean(otherMatch),
      });
    } catch (err) {
      console.error('POST /documents/upload failed:', err);
      res.status(500).json({ error: 'Unable to store uploaded document.' });
    }
  },
);

// Replace an existing file (owner or admin only; never auditor)
router.put(
  '/:id/replace',
  requireAuth,
  requireRoles('borrower', 'lender', 'admin'),
  (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'File upload failed.' });
        return;
      }
      next();
    });
  },
  async (req: AuthRequest, res) => {
    try {
      const id = String(req.params.id ?? '');
      if (!UUID_RE.test(id)) {
        res.status(400).json({ error: 'Invalid document ID.' });
        return;
      }
      const file = req.file;
      if (!file || !validateFileMagicBytes(file.buffer, file.mimetype.toLowerCase())) {
        res.status(400).json({ error: 'Upload a valid PDF, JPG, JPEG, or PNG file.' });
        return;
      }
      const [existing] = await db.select().from(loanDocuments).where(eq(loanDocuments.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      if (req.authUser!.role !== 'admin' && existing.ownerId !== req.authUser!.id) {
        res.status(403).json({ error: 'Only the document owner can replace this file.' });
        return;
      }
      if (existing.verificationStatus === 'Verified' && req.authUser!.role !== 'admin') {
        res.status(409).json({ error: 'Verified documents cannot be replaced unless marked Re-upload Required.' });
        return;
      }

      const plaintextHash = sha256Hex(file.buffer);
      const { ciphertext, ivHex, authTagHex } = encryptBuffer(file.buffer);
      const storedFilename = `${crypto.randomUUID()}.enc`;
      fs.writeFileSync(resolveVaultPath(storedFilename), ciphertext);
      const pinResult = await pinEncryptedBufferToIpfs(ciphertext, storedFilename);

      const [updated] = await db
        .update(loanDocuments)
        .set({
          originalFilename: file.originalname.slice(0, 200),
          storedFilename,
          mimeType: file.mimetype.toLowerCase(),
          fileSizeBytes: file.size,
          sha256Hash: plaintextHash,
          encryptionIv: ivHex,
          encryptionAuthTag: authTagHex,
          verificationStatus: 'Pending Verification',
          ipfsStatus: pinResult.pinStatus,
          ipfsCid: pinResult.cid,
          isSeededSample: false,
          updatedAt: new Date(),
        })
        .where(eq(loanDocuments.id, id))
        .returning();

      await db
        .insert(ipfsDocuments)
        .values({
          documentId: id,
          provider: pinResult.provider,
          cid: pinResult.cid,
          encryptedSha256: sha256Hex(ciphertext),
          pinStatus: pinResult.pinStatus,
          pinnedAt: pinResult.cid ? new Date() : null,
          errorMessage: pinResult.errorMessage,
        })
        .onConflictDoUpdate({
          target: ipfsDocuments.documentId,
          set: {
            provider: pinResult.provider,
            cid: pinResult.cid,
            encryptedSha256: sha256Hex(ciphertext),
            pinStatus: pinResult.pinStatus,
            pinnedAt: pinResult.cid ? new Date() : null,
            errorMessage: pinResult.errorMessage,
          },
        });

      await db.insert(fileAccessLogs).values({
        documentId: id,
        actorId: req.authUser!.id,
        actorRole: req.authUser!.role,
        action: 'replace',
      });

      res.json({ document: updated, ipfs: pinResult });
    } catch (err) {
      console.error('replace document failed:', err);
      res.status(500).json({ error: 'Unable to replace document.' });
    }
  },
);

// Retry IPFS pin for a stored encrypted file
router.post('/:id/retry-ipfs', requireAuth, requireRoles('borrower', 'lender', 'admin'), async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id ?? '');
    if (!UUID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const [doc] = await db.select().from(loanDocuments).where(eq(loanDocuments.id, id)).limit(1);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (req.authUser!.role !== 'admin' && doc.ownerId !== req.authUser!.id) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }

    let ciphertext: Buffer;
    if (doc.isSeededSample) {
      const sampleBuf = buildSeededSamplePdf(doc);
      ciphertext = encryptBuffer(sampleBuf).ciphertext;
    } else {
      const vaultPath = resolveVaultPath(doc.storedFilename);
      if (!fs.existsSync(vaultPath)) {
        res.status(404).json({ error: 'Encrypted vault file not found on disk.' });
        return;
      }
      ciphertext = fs.readFileSync(vaultPath);
    }

    const pinResult = await pinEncryptedBufferToIpfs(ciphertext, doc.storedFilename);
    await db
      .update(loanDocuments)
      .set({ ipfsStatus: pinResult.pinStatus, ipfsCid: pinResult.cid, updatedAt: new Date() })
      .where(eq(loanDocuments.id, id));
    await db
      .insert(ipfsDocuments)
      .values({
        documentId: id,
        provider: pinResult.provider,
        cid: pinResult.cid,
        encryptedSha256: sha256Hex(ciphertext),
        pinStatus: pinResult.pinStatus,
        pinnedAt: pinResult.cid ? new Date() : null,
        errorMessage: pinResult.errorMessage,
      })
      .onConflictDoUpdate({
        target: ipfsDocuments.documentId,
        set: {
          provider: pinResult.provider,
          cid: pinResult.cid,
          pinStatus: pinResult.pinStatus,
          pinnedAt: pinResult.cid ? new Date() : null,
          errorMessage: pinResult.errorMessage,
        },
      });

    res.json({ ipfs: pinResult });
  } catch (err) {
    console.error('retry-ipfs failed:', err);
    res.status(500).json({ error: 'Unable to contact IPFS service.' });
  }
});

// Admin updates document verification status
router.patch('/:id/status', requireAuth, requireRoles('admin'), async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id ?? '');
    if (!UUID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const allowed = new Set(['Uploaded', 'Pending Verification', 'Verified', 'Rejected', 'Missing', 'Re-upload Required']);
    const status = String(req.body?.verificationStatus ?? '');
    if (!allowed.has(status)) {
      res.status(400).json({ error: 'Invalid verification status.' });
      return;
    }
    const notes = String(req.body?.reviewerNotes ?? '').trim().slice(0, 400);
    const [updated] = await db
      .update(loanDocuments)
      .set({ verificationStatus: status, reviewerNotes: notes, updatedAt: new Date() })
      .where(eq(loanDocuments.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    if (status === 'Verified') {
      await db
        .update(missingDocuments)
        .set({ status: 'resolved', updatedAt: new Date() })
        .where(eq(missingDocuments.resolvedDocumentId, updated.id));
    }

    await sendNotification({
      userId: updated.ownerId,
      targetRole: 'borrower',
      category: 'document_review',
      title: `Document "${updated.documentLabel}" — ${status}`,
      message: notes || `Your uploaded document status was updated to ${status}.`,
      linkPath: '/borrower/documents',
    });

    await db.insert(fileAccessLogs).values({
      documentId: updated.id,
      actorId: req.authUser!.id,
      actorRole: 'admin',
      action: 'verify',
    });

    res.json({ document: updated });
  } catch (err) {
    console.error('PATCH document status failed:', err);
    res.status(500).json({ error: 'Unable to update document status.' });
  }
});

// Delete document (owner for unverified files, or admin; strictly blocked for auditor)
router.delete('/:id', requireAuth, requireRoles('borrower', 'lender', 'admin'), async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id ?? '');
    if (!UUID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const [doc] = await db.select().from(loanDocuments).where(eq(loanDocuments.id, id)).limit(1);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (req.authUser!.role !== 'admin' && doc.ownerId !== req.authUser!.id) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }
    if (doc.verificationStatus === 'Verified' && req.authUser!.role !== 'admin') {
      res.status(409).json({ error: 'Verified documents are locked for audit integrity and cannot be deleted.' });
      return;
    }
    await db.delete(loanDocuments).where(eq(loanDocuments.id, id));
    if (!doc.isSeededSample) {
      const vp = resolveVaultPath(doc.storedFilename);
      if (fs.existsSync(vp)) fs.unlinkSync(vp);
    }
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE document failed:', err);
    res.status(500).json({ error: 'Unable to delete document.' });
  }
});

function buildSeededSamplePdf(doc: typeof loanDocuments.$inferSelect): Buffer {
  return generateSimplePdf({
    title: 'SYNTHETIC DEMO DOCUMENT',
    subtitle: `${doc.category}  |  ${doc.documentLabel}`,
    sections: [
      {
        heading: 'Document Metadata',
        lines: [
          `File Name: ${doc.originalFilename}`,
          `Category: ${doc.category}`,
          `Verification Status: ${doc.verificationStatus}`,
          `Access Policy: ${doc.accessPolicy}`,
          `SHA-256 Digest: ${doc.sha256Hash}`,
          `IPFS CID: ${doc.ipfsCid ?? 'Not pinned (configure PINATA_JWT or IPFS_API_URL)'}`,
        ],
      },
      {
        heading: 'Academic Demonstration Notice',
        lines: [
          'This file is a synthetic demonstration placeholder generated by TrustLend.',
          'No real Aadhaar, PAN, passport, or personal banking credentials are stored here.',
          'User-uploaded PDF/JPG/PNG files are validated by magic bytes and encrypted with AES-256-GCM.',
        ],
      },
    ],
  });
}

// Authenticated preview or download (strictly no public unrestricted URLs!)
router.get('/:id/content', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id ?? '');
    if (!UUID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const [doc] = await db.select().from(loanDocuments).where(eq(loanDocuments.id, id)).limit(1);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (!canAccessDocument(req.authUser!, doc)) {
      await db.insert(fileAccessLogs).values({
        documentId: doc.id,
        actorId: req.authUser!.id,
        actorRole: req.authUser!.role,
        action: 'download',
        status: 'denied',
      });
      res.status(403).json({ error: 'You are not authorized to access this document.' });
      return;
    }

    const isDownload = req.query.download === '1';
    let buffer: Buffer;
    let contentType = doc.mimeType;

    if (doc.isSeededSample) {
      buffer = buildSeededSamplePdf(doc);
      contentType = 'application/pdf';
    } else {
      const vaultPath = resolveVaultPath(doc.storedFilename);
      if (!fs.existsSync(vaultPath)) {
        res.status(404).json({ error: 'Encrypted file missing from vault storage.' });
        return;
      }
      const ciphertext = fs.readFileSync(vaultPath);
      if (doc.isEncrypted && doc.encryptionIv && doc.encryptionAuthTag) {
        try {
          buffer = decryptBuffer(ciphertext, doc.encryptionIv, doc.encryptionAuthTag);
        } catch {
          res.status(409).json({
            error:
              'File was encrypted under a prior ephemeral server key. Configure a persistent DOCUMENT_ENCRYPTION_KEY or replace the file.',
          });
          return;
        }
      } else {
        buffer = ciphertext;
      }
    }

    await db.insert(fileAccessLogs).values({
      documentId: doc.id,
      actorId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: isDownload ? 'download' : 'preview',
    });

    if (req.authUser!.role === 'auditor') {
      await logAudit({
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: 'auditor',
        action: isDownload ? 'AUDITOR_DOWNLOAD_DOCUMENT' : 'AUDITOR_PREVIEW_DOCUMENT',
        resourceType: 'loan_document',
        resourceId: doc.id,
        metadata: { filename: doc.originalFilename },
      });
    }

    const safeFilename = doc.originalFilename.replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `${isDownload ? 'attachment' : 'inline'}; filename="${safeFilename}"`);
    res.send(buffer);
  } catch (err) {
    console.error('GET document content failed:', err);
    res.status(500).json({ error: 'Unable to retrieve document.' });
  }
});

export default router;
