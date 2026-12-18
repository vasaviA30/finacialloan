import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { and, desc, eq, gt, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  backgroundVerifications,
  borrowerProfiles,
  identityVerifications,
  lenderProfiles,
  organizations,
  platformConfig,
  profiles,
  userRoles,
  userSessions,
} from '../../db/schema.ts';
import {
  loadUserByProfileId,
  requireAuth,
  requireFirebaseTokenOnly,
  type AuthRequest,
} from '../../middleware/auth.ts';
import {
  generateOtpCode,
  hashOtp,
  hashPassword,
  mintSessionToken,
  sha256Hex,
  verifyOtpHash,
  verifyPassword,
} from '../crypto.ts';
import {
  buildInitials,
  computeProfileCompletion,
  getInitialAdminEmail,
  logAudit,
  notifyRole,
  sendNotification,
} from '../helpers.ts';
import { ensureSeeded } from '../seed.ts';

const router = Router();

const registerSchema = z
  .object({
    role: z.enum(['borrower', 'lender']),
    fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
    username: z
      .string()
      .trim()
      .min(3, 'Username must be at least 3 characters')
      .max(40)
      .regex(/^[a-zA-Z0-9_.-]+$/, 'Username may contain letters, numbers, dots, underscores, or hyphens'),
    email: z.string().trim().email('Enter a valid email address').max(160),
    phone: z.string().trim().min(8, 'Enter a valid phone number').max(24),
    address: z.string().trim().min(4, 'Enter your address').max(300),
    occupation: z.string().trim().min(2, 'Enter your occupation').max(120),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128),
    confirmPassword: z.string(),
    lenderCategory: z.enum(['individual', 'institution']).optional(),
    institutionName: z.string().trim().max(160).optional(),
    registrationNumber: z.string().trim().max(80).optional(),
    representativeName: z.string().trim().max(120).optional(),
    institutionType: z.string().trim().max(80).optional(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

const loginSchema = z.object({
  identifier: z.string().trim().min(2, 'Enter your email or username'),
  password: z.string().min(1, 'Enter your password'),
  expectedRole: z.enum(['borrower', 'lender', 'admin', 'auditor']).optional(),
});

const claimSchema = z
  .object({
    role: z.enum(['admin', 'auditor']),
    email: z.string().trim().email(),
    password: z.string().min(10, 'Privileged password must be at least 10 characters').max(128),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

function hasTwilioConfig(): boolean {
  return Boolean(
    process.env['TWILIO_ACCOUNT_SID']?.trim() &&
      process.env['TWILIO_AUTH_TOKEN']?.trim() &&
      process.env['TWILIO_FROM_NUMBER']?.trim(),
  );
}

async function createSessionForUser(userId: string) {
  const { rawToken, tokenHash, expiresAt } = mintSessionToken(userId);
  await db.insert(userSessions).values({ tokenHash, userId, expiresAt });
  return { token: rawToken, expiresAt: expiresAt.toISOString() };
}

async function buildFullUserPayload(profileId: string) {
  const [profile] = await db.select().from(profiles).where(eq(profiles.id, profileId)).limit(1);
  if (!profile) return null;
  const [roleRow] = await db.select().from(userRoles).where(eq(userRoles.userId, profileId)).limit(1);
  const role = roleRow?.role ?? 'borrower';
  const [borrower] =
    role === 'borrower'
      ? await db.select().from(borrowerProfiles).where(eq(borrowerProfiles.userId, profileId)).limit(1)
      : [null];
  const [lender] =
    role === 'lender'
      ? await db.select().from(lenderProfiles).where(eq(lenderProfiles.userId, profileId)).limit(1)
      : [null];
  const [org] =
    lender?.organizationId
      ? await db.select().from(organizations).where(eq(organizations.id, lender.organizationId)).limit(1)
      : [null];

  return {
    id: profile.id,
    fullName: profile.fullName,
    username: profile.username,
    email: profile.email,
    phone: profile.phone,
    address: profile.address,
    occupation: profile.occupation,
    avatarInitials: profile.avatarInitials,
    role,
    accountStatus: profile.accountStatus,
    emailVerifiedStatus: profile.emailVerifiedStatus,
    phoneVerifiedStatus: profile.phoneVerifiedStatus,
    identityVerifiedStatus: profile.identityVerifiedStatus,
    profileCompletion: profile.profileCompletion,
    createdAt: profile.createdAt,
    borrowerProfile: borrower ?? null,
    lenderProfile: lender ?? null,
    organization: org ?? null,
  };
}

// Public bootstrap check: reports whether admin/auditor first-run claim is available (never exposes secrets)
router.get('/bootstrap-status', async (_req, res) => {
  try {
    await ensureSeeded();
    const adminEmail = getInitialAdminEmail();
    const auditorEmail = 'auditor@trustlend.edu.in';

    const [adminProf] = await db.select({ passwordHash: profiles.passwordHash }).from(profiles).where(eq(profiles.email, adminEmail)).limit(1);
    const [auditorProf] = await db.select({ passwordHash: profiles.passwordHash }).from(profiles).where(eq(profiles.email, auditorEmail)).limit(1);

    const [adminClaimRow] = await db.select().from(platformConfig).where(eq(platformConfig.key, 'admin_claimed')).limit(1);
    const [auditorClaimRow] = await db.select().from(platformConfig).where(eq(platformConfig.key, 'auditor_claimed')).limit(1);

    const adminEnvConfigured = Boolean(process.env['ADMIN_PASSCODE']?.trim());
    const auditorEnvConfigured = Boolean(process.env['AUDITOR_PASSCODE']?.trim());

    res.json({
      adminEmailHint: adminEmail,
      auditorEmailHint: auditorEmail,
      adminNeedsClaim: !adminEnvConfigured && !adminProf?.passwordHash && !adminClaimRow,
      auditorNeedsClaim: !auditorEnvConfigured && !auditorProf?.passwordHash && !auditorClaimRow,
      adminEnvConfigured,
      auditorEnvConfigured,
      smsProviderConfigured: hasTwilioConfig(),
      emailProviderNote: 'Google Sign-In verifies email via Firebase Auth; password sign-ups use Development Mode verification codes.',
    });
  } catch (err) {
    console.error('bootstrap-status failed:', err);
    res.status(500).json({ error: 'Unable to verify authentication setup status.' });
  }
});

// One-time first-run password claim for Admin or Auditor (locks atomically once claimed or when env passcode is set)
router.post('/claim-privileged', async (req, res) => {
  try {
    await ensureSeeded();
    const parsed = claimSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid claim payload.' });
      return;
    }
    const { role, email, password } = parsed.data;
    const expectedEmail = role === 'admin' ? getInitialAdminEmail() : 'auditor@trustlend.edu.in';
    const envVar = role === 'admin' ? process.env['ADMIN_PASSCODE']?.trim() : process.env['AUDITOR_PASSCODE']?.trim();

    if (envVar) {
      res.status(403).json({ error: `${role} passcode is managed via server environment configuration.` });
      return;
    }
    if (email.toLowerCase() !== expectedEmail) {
      res.status(403).json({ error: `Only the pre-authorized ${role} email (${expectedEmail}) can be claimed here.` });
      return;
    }

    const lockKey = role === 'admin' ? 'admin_claimed' : 'auditor_claimed';
    const claimed = await db.transaction(async (tx) => {
      const [existingLock] = await tx.select().from(platformConfig).where(eq(platformConfig.key, lockKey)).limit(1);
      if (existingLock) return null;

      const [prof] = await tx.select().from(profiles).where(eq(profiles.email, expectedEmail)).limit(1);
      if (!prof || prof.passwordHash) return null;

      await tx.insert(platformConfig).values({
        key: lockKey,
        value: { claimedAt: new Date().toISOString(), email: expectedEmail },
      });
      await tx
        .update(profiles)
        .set({ passwordHash: hashPassword(password), updatedAt: new Date() })
        .where(eq(profiles.id, prof.id));
      return prof;
    });

    if (!claimed) {
      res.status(409).json({ error: `The ${role} account password has already been claimed.` });
      return;
    }

    const session = await createSessionForUser(claimed.id);
    const user = await buildFullUserPayload(claimed.id);
    await logAudit({
      actorId: claimed.id,
      actorEmail: claimed.email,
      actorRole: role,
      action: 'PRIVILEGED_ACCOUNT_CLAIMED',
      resourceType: 'profile',
      resourceId: claimed.id,
    });

    res.status(201).json({ ...session, user });
  } catch (err) {
    console.error('claim-privileged failed:', err);
    res.status(500).json({ error: 'Unable to complete privileged account setup.' });
  }
});

// Public Registration (STRICTLY borrower and lender only; privileged roles rejected with 403)
router.post('/register', async (req, res) => {
  try {
    await ensureSeeded();
    if (req.body?.role === 'admin' || req.body?.role === 'auditor') {
      res.status(403).json({
        error: 'Public registration is disabled for Administrator and Auditor accounts. Contact an authorized administrator.',
      });
      return;
    }

    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Please correct the highlighted fields.',
        fieldErrors: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const data = parsed.data;
    const emailLower = data.email.toLowerCase();
    const usernameLower = data.username.toLowerCase();

    if (data.role === 'lender' && data.lenderCategory === 'institution') {
      if (!data.institutionName || !data.registrationNumber || !data.representativeName) {
        res.status(400).json({
          error: 'Institution name, registration number, and representative name are required for institutional lenders.',
        });
        return;
      }
    }

    const existing = await db
      .select({ id: profiles.id, email: profiles.email, username: profiles.username })
      .from(profiles)
      .where(or(eq(profiles.email, emailLower), eq(profiles.username, usernameLower)))
      .limit(1);

    if (existing[0]) {
      const msg =
        existing[0].email === emailLower
          ? 'An account with this email already exists.'
          : 'This username is already taken.';
      res.status(409).json({ error: msg });
      return;
    }

    const completion = computeProfileCompletion({
      fullName: data.fullName,
      username: usernameLower,
      email: emailLower,
      phone: data.phone,
      address: data.address,
      occupation: data.occupation,
      emailVerifiedStatus: 'unverified',
      phoneVerifiedStatus: 'unverified',
    });

    const createdProfile = await db.transaction(async (tx) => {
      const [prof] = await tx
        .insert(profiles)
        .values({
          fullName: data.fullName,
          username: usernameLower,
          email: emailLower,
          phone: data.phone,
          address: data.address,
          occupation: data.occupation,
          avatarInitials: buildInitials(data.fullName),
          passwordHash: hashPassword(data.password),
          emailVerifiedStatus: 'unverified',
          phoneVerifiedStatus: 'unverified',
          identityVerifiedStatus: 'unverified',
          profileCompletion: completion,
        })
        .returning();

      await tx.insert(userRoles).values({ userId: prof.id, role: data.role });

      if (data.role === 'borrower') {
        await tx.insert(borrowerProfiles).values({
          userId: prof.id,
          employmentType: 'Student',
          syntheticIdRef: `SYN-ID-${Math.floor(100000 + Math.random() * 900000)}`,
        });
      } else {
        let orgId: string | null = null;
        const category = data.lenderCategory ?? 'individual';
        if (category === 'institution') {
          const [org] = await tx
            .insert(organizations)
            .values({
              name: data.institutionName!,
              registrationNumber: data.registrationNumber!,
              institutionType: data.institutionType || 'Bank / NBFC',
              representativeName: data.representativeName!,
              email: emailLower,
              phone: data.phone,
              address: data.address,
              verificationStatus: 'pending',
            })
            .returning();
          orgId = org.id;
        }
        await tx.insert(lenderProfiles).values({
          userId: prof.id,
          lenderCategory: category,
          organizationId: orgId,
          approvalStatus: 'pending',
          approvalNotes: 'Administrator approval is required before lending actions are enabled.',
        });
      }

      await tx.insert(backgroundVerifications).values({
        userId: prof.id,
        subjectRole: data.role,
        institutionCheck:
          data.role === 'lender' && data.lenderCategory === 'institution' ? 'pending' : 'not_applicable',
        overallStatus: 'pending',
      });

      return prof;
    });

    // Create initial email verification code (Dev Mode — never falsely marked verified!)
    const emailCode = generateOtpCode();
    await db.insert(identityVerifications).values({
      userId: createdProfile.id,
      channel: 'email',
      targetValue: emailLower,
      status: 'pending',
      codeHash: hashOtp(emailCode, `${createdProfile.id}:email`),
      expiresAt: new Date(Date.now() + 1000 * 60 * 15),
      provider: 'dev_mode',
      notes: 'No SMTP provider configured; generated development verification code.',
    });

    if (data.role === 'lender') {
      await notifyRole({
        role: 'admin',
        category: 'lender_request',
        title: 'New Lender Registration Pending Approval',
        message: `${data.fullName} (${data.lenderCategory === 'institution' ? data.institutionName : 'Individual P2P'}) registered and awaits review.`,
        linkPath: '/admin/lender-requests',
      });
    }

    await sendNotification({
      userId: createdProfile.id,
      targetRole: data.role,
      category: 'registration',
      title: 'Welcome to TrustLend — Verify Contact Details',
      message: 'Please complete email and mobile verification in your Profile to unlock all workflows.',
      linkPath: `/${data.role}/profile`,
    });

    await logAudit({
      actorId: createdProfile.id,
      actorEmail: emailLower,
      actorRole: data.role,
      action: 'USER_REGISTERED',
      resourceType: 'profile',
      resourceId: createdProfile.id,
    });

    const session = await createSessionForUser(createdProfile.id);
    const user = await buildFullUserPayload(createdProfile.id);

    res.status(201).json({
      ...session,
      user,
      verificationNotice: {
        devMode: true,
        channel: 'email',
        devCode: emailCode,
        message: 'Development Mode: No real email was sent. Enter this code to verify your email address.',
      },
    });
  } catch (err: unknown) {
    console.error('Register failed:', err);
    const pgCode = (err as { code?: string; cause?: { code?: string } })?.code ?? (err as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      res.status(409).json({ error: 'A record with that email, username, or registration number already exists.' });
      return;
    }
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

// Email / Username + Password Login
router.post('/login', async (req, res) => {
  try {
    await ensureSeeded();
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid login credentials.' });
      return;
    }

    const ident = parsed.data.identifier.toLowerCase();
    const [prof] = await db
      .select()
      .from(profiles)
      .where(or(eq(profiles.email, ident), eq(profiles.username, ident)))
      .limit(1);

    if (!prof) {
      res.status(401).json({ error: 'Invalid email/username or password.' });
      return;
    }

    const loaded = await loadUserByProfileId(prof.id);
    if (!loaded) {
      res.status(401).json({ error: 'Account role could not be loaded.' });
      return;
    }

    if (parsed.data.expectedRole && loaded.role !== parsed.data.expectedRole) {
      res.status(403).json({
        error: `This account is registered as a ${loaded.role}. Please sign in through the ${loaded.role} portal.`,
      });
      return;
    }

    if (prof.accountStatus === 'suspended') {
      res.status(403).json({ error: 'This account is suspended. Please contact the administrator.' });
      return;
    }

    // Configured env passcodes always override claimed fallback hash for admin / auditor
    let passwordOk = false;
    const adminEnv = process.env['ADMIN_PASSCODE']?.trim();
    const auditorEnv = process.env['AUDITOR_PASSCODE']?.trim();

    const safeEqual = (a: string, b: string) => {
      const ha = Buffer.from(sha256Hex(a), 'hex');
      const hb = Buffer.from(sha256Hex(b), 'hex');
      return ha.length === hb.length && timingSafeEqual(ha, hb);
    };
    if (loaded.role === 'admin' && adminEnv) {
      passwordOk = safeEqual(parsed.data.password, adminEnv);
    } else if (loaded.role === 'auditor' && auditorEnv) {
      passwordOk = safeEqual(parsed.data.password, auditorEnv);
    } else {
      passwordOk = verifyPassword(parsed.data.password, prof.passwordHash);
    }

    if (!passwordOk) {
      res.status(401).json({
        error:
          !prof.passwordHash && (loaded.role === 'admin' || loaded.role === 'auditor')
            ? `No password has been claimed for this ${loaded.role} account yet. Use the first-run setup form or Google Sign-In.`
            : 'Invalid email/username or password.',
      });
      return;
    }

    const session = await createSessionForUser(prof.id);
    const user = await buildFullUserPayload(prof.id);

    await logAudit({
      actorId: prof.id,
      actorEmail: prof.email,
      actorRole: loaded.role,
      action: 'USER_LOGIN',
      resourceType: 'session',
      resourceId: prof.id,
      metadata: { method: 'password' },
    });

    res.json({ ...session, user });
  } catch (err) {
    console.error('Login failed:', err);
    res.status(500).json({ error: 'Sign in failed. Please try again.' });
  }
});

// Sync Firebase Google Sign-In with PostgreSQL profile
router.post('/firebase-sync', requireFirebaseTokenOnly, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const fb = req.firebaseToken!;
    if (!fb.email) {
      res.status(400).json({ error: 'Google account must provide an email address.' });
      return;
    }

    let [prof] = await db
      .select()
      .from(profiles)
      .where(or(eq(profiles.firebaseUid, fb.uid), eq(profiles.email, fb.email)))
      .limit(1);

    if (prof) {
      await db
        .update(profiles)
        .set({
          firebaseUid: fb.uid,
          emailVerifiedStatus: fb.emailVerified ? 'verified_provider' : prof.emailVerifiedStatus,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, prof.id));

      const user = await buildFullUserPayload(prof.id);
      await logAudit({
        actorId: prof.id,
        actorEmail: prof.email,
        actorRole: user?.role ?? 'borrower',
        action: 'USER_LOGIN',
        resourceType: 'session',
        resourceId: prof.id,
        metadata: { method: 'firebase_google' },
      });
      res.json({ status: 'authenticated', user });
      return;
    }

    // Check whether caller provided desired role onboarding (borrower | lender only)
    const desiredRole = req.body?.role;
    if (desiredRole === 'admin' || desiredRole === 'auditor') {
      res.status(403).json({ error: 'Privileged roles cannot be self-assigned during onboarding.' });
      return;
    }
    if (desiredRole !== 'borrower' && desiredRole !== 'lender') {
      res.json({
        status: 'needs_onboarding',
        email: fb.email,
        fullName: fb.name || fb.email.split('@')[0],
      });
      return;
    }

    const baseUsername = fb.email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '_') + '_' + Math.floor(100 + Math.random() * 900);
    const fullName = (typeof req.body?.fullName === 'string' && req.body.fullName.trim()) || fb.name || baseUsername;
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
    const occupation = typeof req.body?.occupation === 'string' ? req.body.occupation.trim() : '';

    prof = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(profiles)
        .values({
          firebaseUid: fb.uid,
          fullName,
          username: baseUsername.toLowerCase(),
          email: fb.email,
          phone,
          address,
          occupation,
          avatarInitials: buildInitials(fullName),
          emailVerifiedStatus: fb.emailVerified ? 'verified_provider' : 'unverified',
          phoneVerifiedStatus: 'unverified',
          profileCompletion: computeProfileCompletion({
            fullName,
            username: baseUsername,
            email: fb.email,
            phone,
            address,
            occupation,
            emailVerifiedStatus: fb.emailVerified ? 'verified_provider' : 'unverified',
          }),
        })
        .returning();

      await tx.insert(userRoles).values({ userId: created.id, role: desiredRole });
      if (desiredRole === 'borrower') {
        await tx.insert(borrowerProfiles).values({
          userId: created.id,
          syntheticIdRef: `SYN-ID-${Math.floor(100000 + Math.random() * 900000)}`,
        });
      } else {
        await tx.insert(lenderProfiles).values({
          userId: created.id,
          lenderCategory: req.body?.lenderCategory === 'institution' ? 'institution' : 'individual',
          approvalStatus: 'pending',
        });
      }
      await tx.insert(backgroundVerifications).values({
        userId: created.id,
        subjectRole: desiredRole,
        emailCheck: fb.emailVerified ? 'passed' : 'pending',
      });
      return created;
    });

    const user = await buildFullUserPayload(prof.id);
    res.status(201).json({ status: 'authenticated', user });
  } catch (err) {
    console.error('firebase-sync failed:', err);
    res.status(500).json({ error: 'Unable to synchronize Google account.' });
  }
});

router.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await buildFullUserPayload(req.authUser!.id);
    res.json({ user });
  } catch (err) {
    console.error('/me failed:', err);
    res.status(500).json({ error: 'Unable to load user profile.' });
  }
});

router.put('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.authUser!.role === 'auditor') {
      res.status(403).json({ error: 'Auditor accounts are strictly read-only.' });
      return;
    }
    const schema = z.object({
      fullName: z.string().trim().min(2).max(120),
      phone: z.string().trim().min(6).max(24),
      address: z.string().trim().max(300),
      occupation: z.string().trim().max(120),
      employmentType: z.string().trim().max(60).optional(),
      employerName: z.string().trim().max(160).optional(),
      employmentDurationMonths: z.coerce.number().int().min(0).max(600).optional(),
      annualIncome: z.coerce.number().min(0).max(100000000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile data.' });
      return;
    }
    const d = parsed.data;
    const [existing] = await db.select().from(profiles).where(eq(profiles.id, req.authUser!.id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Profile not found.' });
      return;
    }
    const phoneChanged = d.phone !== existing.phone;
    const newPhoneStatus = phoneChanged ? 'unverified' : existing.phoneVerifiedStatus;

    await db
      .update(profiles)
      .set({
        fullName: d.fullName,
        phone: d.phone,
        address: d.address,
        occupation: d.occupation,
        avatarInitials: buildInitials(d.fullName),
        phoneVerifiedStatus: newPhoneStatus,
        profileCompletion: computeProfileCompletion({
          ...existing,
          fullName: d.fullName,
          phone: d.phone,
          address: d.address,
          occupation: d.occupation,
          phoneVerifiedStatus: newPhoneStatus,
        }),
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, existing.id));

    if (req.authUser!.role === 'borrower') {
      await db
        .insert(borrowerProfiles)
        .values({
          userId: existing.id,
          employmentType: d.employmentType ?? 'Student',
          employerName: d.employerName ?? '',
          employmentDurationMonths: d.employmentDurationMonths ?? 0,
          annualIncome: (d.annualIncome ?? 0).toFixed(2),
          syntheticIdRef: `SYN-ID-${Math.floor(100000 + Math.random() * 900000)}`,
        })
        .onConflictDoUpdate({
          target: borrowerProfiles.userId,
          set: {
            employmentType: d.employmentType ?? undefined,
            employerName: d.employerName ?? undefined,
            employmentDurationMonths: d.employmentDurationMonths ?? undefined,
            annualIncome: d.annualIncome !== undefined ? d.annualIncome.toFixed(2) : undefined,
            updatedAt: new Date(),
          },
        });
    }

    await logAudit({
      actorId: existing.id,
      actorEmail: existing.email,
      actorRole: req.authUser!.role,
      action: 'PROFILE_UPDATED',
      resourceType: 'profile',
      resourceId: existing.id,
    });

    const user = await buildFullUserPayload(existing.id);
    res.json({ user });
  } catch (err) {
    console.error('profile update failed:', err);
    res.status(500).json({ error: 'Unable to update profile.' });
  }
});

// Send Email or Mobile OTP verification (never pretends real SMS/email was sent without provider)
router.post('/verification/send', requireAuth, async (req: AuthRequest, res) => {
  try {
    const channel = req.body?.channel === 'phone' ? 'phone' : req.body?.channel === 'email' ? 'email' : null;
    if (!channel) {
      res.status(400).json({ error: 'Channel must be "email" or "phone".' });
      return;
    }
    const [prof] = await db.select().from(profiles).where(eq(profiles.id, req.authUser!.id)).limit(1);
    if (!prof) {
      res.status(404).json({ error: 'Profile not found.' });
      return;
    }
    const target = channel === 'phone' ? prof.phone : prof.email;
    if (!target.trim()) {
      res.status(400).json({ error: `Please save your ${channel} in your profile before requesting verification.` });
      return;
    }

    const code = generateOtpCode();
    const expiresAt = new Date(Date.now() + 1000 * 60 * 10); // 10 minutes
    let provider = 'dev_mode';
    let devMode = true;
    let message = `Development Mode: No ${channel === 'phone' ? 'SMS' : 'SMTP'} provider is configured. No real message was sent. Use the test code shown below (expires in 10 minutes, max 5 attempts).`;

    if (channel === 'phone' && hasTwilioConfig()) {
      try {
        const sid = process.env['TWILIO_ACCOUNT_SID']!;
        const token = process.env['TWILIO_AUTH_TOKEN']!;
        const from = process.env['TWILIO_FROM_NUMBER']!;
        const body = new URLSearchParams({
          To: target,
          From: from,
          Body: `Your TrustLend verification code is ${code}. It expires in 10 minutes.`,
        });
        const twRes = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
          method: 'POST',
          headers: {
            Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64'),
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body,
        });
        if (!twRes.ok) {
          throw new Error(`SMS provider returned HTTP ${twRes.status}`);
        }
        provider = 'twilio';
        devMode = false;
        message = 'OTP dispatched via configured Twilio SMS provider.';
      } catch (smsErr) {
        console.error('Twilio SMS dispatch failed:', smsErr);
        res.status(502).json({ error: 'Configured SMS provider failed to deliver OTP. Please retry later.' });
        return;
      }
    }

    await db.insert(identityVerifications).values({
      userId: prof.id,
      channel,
      targetValue: target,
      status: 'pending',
      codeHash: hashOtp(code, `${prof.id}:${channel}`),
      expiresAt,
      attempts: 0,
      maxAttempts: 5,
      provider,
      notes: message,
    });

    res.json({
      channel,
      provider,
      devMode,
      expiresAt: expiresAt.toISOString(),
      message,
      ...(devMode ? { devCode: code } : {}),
    });
  } catch (err) {
    console.error('verification send failed:', err);
    res.status(500).json({ error: 'Unable to issue verification code.' });
  }
});

router.post('/verification/verify', requireAuth, async (req: AuthRequest, res) => {
  try {
    const channel = req.body?.channel === 'phone' ? 'phone' : req.body?.channel === 'email' ? 'email' : null;
    const code = String(req.body?.code ?? '').trim();
    if (!channel || !/^\d{6}$/.test(code)) {
      res.status(400).json({ error: 'Enter a valid 6-digit verification code.' });
      return;
    }

    const [latest] = await db
      .select()
      .from(identityVerifications)
      .where(
        and(
          eq(identityVerifications.userId, req.authUser!.id),
          eq(identityVerifications.channel, channel),
          eq(identityVerifications.status, 'pending'),
        ),
      )
      .orderBy(desc(identityVerifications.createdAt))
      .limit(1);

    if (!latest) {
      res.status(404).json({ error: 'No pending verification code found. Please request a new code.' });
      return;
    }

    if (latest.expiresAt && new Date() > latest.expiresAt) {
      await db.update(identityVerifications).set({ status: 'expired' }).where(eq(identityVerifications.id, latest.id));
      res.status(400).json({ error: 'Verification code has expired. Please request a new code.' });
      return;
    }

    if (latest.attempts >= latest.maxAttempts) {
      await db.update(identityVerifications).set({ status: 'failed' }).where(eq(identityVerifications.id, latest.id));
      res.status(429).json({ error: 'Maximum OTP attempts exceeded. Please request a new code.' });
      return;
    }

    const valid = verifyOtpHash(code, `${req.authUser!.id}:${channel}`, latest.codeHash);
    if (!valid) {
      const nextAttempts = latest.attempts + 1;
      await db
        .update(identityVerifications)
        .set({
          attempts: nextAttempts,
          status: nextAttempts >= latest.maxAttempts ? 'failed' : 'pending',
        })
        .where(eq(identityVerifications.id, latest.id));
      res.status(400).json({
        error: `Incorrect code. ${Math.max(0, latest.maxAttempts - nextAttempts)} attempt(s) remaining.`,
      });
      return;
    }

    const verifiedLabel =
      latest.provider === 'twilio'
        ? 'verified_sms'
        : latest.provider === 'firebase'
          ? 'verified_provider'
          : 'verified_dev';

    await db
      .update(identityVerifications)
      .set({ status: verifiedLabel, verifiedAt: new Date() })
      .where(eq(identityVerifications.id, latest.id));

    const [prof] = await db.select().from(profiles).where(eq(profiles.id, req.authUser!.id)).limit(1);
    if (prof) {
      const nextEmail = channel === 'email' ? verifiedLabel : prof.emailVerifiedStatus;
      const nextPhone = channel === 'phone' ? verifiedLabel : prof.phoneVerifiedStatus;
      await db
        .update(profiles)
        .set({
          emailVerifiedStatus: nextEmail,
          phoneVerifiedStatus: nextPhone,
          profileCompletion: computeProfileCompletion({
            ...prof,
            emailVerifiedStatus: nextEmail,
            phoneVerifiedStatus: nextPhone,
          }),
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, prof.id));

      await db
        .update(backgroundVerifications)
        .set({
          emailCheck: channel === 'email' ? 'passed' : undefined,
          phoneCheck: channel === 'phone' ? 'passed' : undefined,
          updatedAt: new Date(),
        })
        .where(eq(backgroundVerifications.userId, prof.id));
    }

    await sendNotification({
      userId: req.authUser!.id,
      targetRole: req.authUser!.role,
      category: 'verification',
      title: `${channel === 'phone' ? 'Mobile' : 'Email'} Verified${verifiedLabel === 'verified_dev' ? ' (Dev Mode)' : ''}`,
      message: `Your ${channel} verification code was confirmed.`,
      linkPath: `/${req.authUser!.role}/profile`,
    });

    const user = await buildFullUserPayload(req.authUser!.id);
    res.json({ verified: true, status: verifiedLabel, user });
  } catch (err) {
    console.error('verification verify failed:', err);
    res.status(500).json({ error: 'Unable to verify code.' });
  }
});

// Forgot password & secure reset (Dev Mode code when no SMTP is configured)
router.post('/forgot-password', async (req, res) => {
  try {
    await ensureSeeded();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    const [prof] = await db.select().from(profiles).where(eq(profiles.email, email)).limit(1);
    if (!prof) {
      res.json({
        devMode: true,
        message: 'If an account matches that email, a password reset code has been prepared.',
      });
      return;
    }
    const loaded = await loadUserByProfileId(prof.id);
    if (loaded?.role === 'admin' || loaded?.role === 'auditor') {
      res.status(403).json({
        error: 'Privileged Admin and Auditor passwords cannot be reset through the public form. Use server environment configuration or Firebase Admin recovery.',
      });
      return;
    }

    const code = generateOtpCode();
    await db.insert(identityVerifications).values({
      userId: prof.id,
      channel: 'password_reset',
      targetValue: email,
      status: 'pending',
      codeHash: hashOtp(code, `${prof.id}:password_reset`),
      expiresAt: new Date(Date.now() + 1000 * 60 * 15),
      provider: 'dev_mode',
    });

    res.json({
      devMode: true,
      devCode: code,
      message: 'Development Mode: No real email was sent. Enter the 6-digit reset code below (expires in 15 minutes).',
    });
  } catch (err) {
    console.error('forgot-password failed:', err);
    res.status(500).json({ error: 'Unable to start password reset.' });
  }
});

router.post('/reset-password', async (req, res) => {
  try {
    const schema = z.object({
      email: z.string().trim().email(),
      code: z.string().trim().regex(/^\d{6}$/),
      newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid reset request.' });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const [prof] = await db.select().from(profiles).where(eq(profiles.email, email)).limit(1);
    if (!prof) {
      res.status(400).json({ error: 'Invalid reset code or email.' });
      return;
    }
    const [latest] = await db
      .select()
      .from(identityVerifications)
      .where(
        and(
          eq(identityVerifications.userId, prof.id),
          eq(identityVerifications.channel, 'password_reset'),
          eq(identityVerifications.status, 'pending'),
          gt(identityVerifications.expiresAt, new Date()),
        ),
      )
      .orderBy(desc(identityVerifications.createdAt))
      .limit(1);

    if (!latest || latest.attempts >= latest.maxAttempts) {
      res.status(400).json({ error: 'Reset code is invalid, expired, or exceeded max attempts.' });
      return;
    }
    if (!verifyOtpHash(parsed.data.code, `${prof.id}:password_reset`, latest.codeHash)) {
      await db
        .update(identityVerifications)
        .set({ attempts: latest.attempts + 1 })
        .where(eq(identityVerifications.id, latest.id));
      res.status(400).json({ error: 'Incorrect reset code.' });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.update(profiles).set({ passwordHash: hashPassword(parsed.data.newPassword), updatedAt: new Date() }).where(eq(profiles.id, prof.id));
      await tx.update(identityVerifications).set({ status: 'used', verifiedAt: new Date() }).where(eq(identityVerifications.id, latest.id));
      await tx.update(userSessions).set({ revoked: true }).where(eq(userSessions.userId, prof.id));
    });

    res.json({ success: true, message: 'Password updated successfully. Please sign in with your new password.' });
  } catch (err) {
    console.error('reset-password failed:', err);
    res.status(500).json({ error: 'Unable to reset password.' });
  }
});

router.post('/logout', requireAuth, async (req: AuthRequest, res) => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (token.startsWith('tl_')) {
      await db.update(userSessions).set({ revoked: true }).where(eq(userSessions.tokenHash, sha256Hex(token)));
    }
    await logAudit({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'USER_LOGOUT',
      resourceType: 'session',
      resourceId: req.authUser!.id,
    });
    res.json({ success: true });
  } catch (err) {
    console.error('logout failed:', err);
    res.status(500).json({ error: 'Unable to complete sign out.' });
  }
});

export default router;
