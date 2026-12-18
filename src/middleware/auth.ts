import type { Request, Response, NextFunction } from 'express';
import { and, eq, gt } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { profiles, userRoles, userSessions } from '../db/schema.ts';
import { sha256Hex, verifySessionTokenSignature } from '../server/crypto.ts';

export type UserRole = 'borrower' | 'lender' | 'admin' | 'auditor';

export interface AuthenticatedUser {
  id: string;
  firebaseUid: string | null;
  email: string;
  fullName: string;
  username: string;
  role: UserRole;
  accountStatus: string;
  emailVerifiedStatus: string;
  phoneVerifiedStatus: string;
  identityVerifiedStatus: string;
  authProvider: 'firebase' | 'password_session';
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
  firebaseToken?: {
    uid: string;
    email: string;
    name?: string;
    emailVerified: boolean;
  };
}

export async function loadUserByProfileId(profileId: string): Promise<Omit<AuthenticatedUser, 'authProvider'> | null> {
  const rows = await db
    .select({
      id: profiles.id,
      firebaseUid: profiles.firebaseUid,
      email: profiles.email,
      fullName: profiles.fullName,
      username: profiles.username,
      accountStatus: profiles.accountStatus,
      emailVerifiedStatus: profiles.emailVerifiedStatus,
      phoneVerifiedStatus: profiles.phoneVerifiedStatus,
      identityVerifiedStatus: profiles.identityVerifiedStatus,
      role: userRoles.role,
    })
    .from(profiles)
    .innerJoin(userRoles, eq(userRoles.userId, profiles.id))
    .where(eq(profiles.id, profileId))
    .limit(1);

  if (!rows[0]) return null;
  return {
    ...rows[0],
    role: rows[0].role as UserRole,
  };
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is empty.' });
    return;
  }

  try {
    // 1. Server-verified password session token (HMAC-signed + DB revocation check)
    if (token.startsWith('tl_')) {
      const verified = verifySessionTokenSignature(token);
      if (!verified) {
        res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
        return;
      }
      const tokenHash = sha256Hex(token);
      const [session] = await db
        .select()
        .from(userSessions)
        .where(
          and(
            eq(userSessions.tokenHash, tokenHash),
            eq(userSessions.revoked, false),
            gt(userSessions.expiresAt, new Date()),
          ),
        )
        .limit(1);

      if (!session) {
        res.status(401).json({ error: 'Session has been revoked or expired.' });
        return;
      }

      const user = await loadUserByProfileId(session.userId);
      if (!user) {
        res.status(401).json({ error: 'Account record not found.' });
        return;
      }
      if (user.accountStatus === 'suspended') {
        res.status(403).json({ error: 'This account is suspended. Please contact the administrator.' });
        return;
      }
      req.authUser = { ...user, authProvider: 'password_session' };
      next();
      return;
    }

    // 2. Firebase Auth ID token (cryptographically verified via Firebase Admin)
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseToken = {
      uid: decoded.uid,
      email: (decoded.email ?? '').toLowerCase(),
      name: decoded.name,
      emailVerified: Boolean(decoded.email_verified),
    };

    const [byUid] = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(eq(profiles.firebaseUid, decoded.uid))
      .limit(1);

    let profileId = byUid?.id;
    if (!profileId && decoded.email) {
      const [byEmail] = await db
        .select({ id: profiles.id })
        .from(profiles)
        .where(eq(profiles.email, decoded.email.toLowerCase()))
        .limit(1);
      if (byEmail) {
        await db
          .update(profiles)
          .set({
            firebaseUid: decoded.uid,
            emailVerifiedStatus: decoded.email_verified ? 'verified_provider' : undefined,
            updatedAt: new Date(),
          })
          .where(eq(profiles.id, byEmail.id));
        profileId = byEmail.id;
      }
    }

    if (!profileId) {
      res.status(403).json({ error: 'Profile onboarding required.', code: 'ONBOARDING_REQUIRED' });
      return;
    }

    const user = await loadUserByProfileId(profileId);
    if (!user) {
      res.status(403).json({ error: 'Role assignment missing.', code: 'ONBOARDING_REQUIRED' });
      return;
    }
    if (user.accountStatus === 'suspended') {
      res.status(403).json({ error: 'This account is suspended.' });
      return;
    }
    req.authUser = { ...user, authProvider: 'firebase' };
    next();
  } catch (err) {
    console.error('Auth verification failed:', err);
    res.status(401).json({ error: 'Unauthorized: invalid credentials or token.' });
  }
};

export const requireFirebaseTokenOnly = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Firebase bearer token.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseToken = {
      uid: decoded.uid,
      email: (decoded.email ?? '').toLowerCase(),
      name: decoded.name,
      emailVerified: Boolean(decoded.email_verified),
    };
    next();
  } catch (err) {
    console.error('Firebase token verification error:', err);
    res.status(401).json({ error: 'Invalid Firebase ID token.' });
  }
};

export const requireRoles = (...allowed: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowed.includes(req.authUser.role)) {
      res.status(403).json({
        error: `Access denied. This action requires one of the following roles: ${allowed.join(', ')}.`,
      });
      return;
    }
    next();
  };
};
