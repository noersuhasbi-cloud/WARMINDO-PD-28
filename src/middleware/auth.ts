import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  authMode?: 'firebase' | 'api_key';
}

function timingSafeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Token otentikasi kosong.' });
      return;
    }
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      req.user = decoded;
      req.authMode = 'firebase';
      // Sync user into Cloud SQL users table atomically without blocking failure
      if (decoded.uid) {
        try {
          await db
            .insert(users)
            .values({ uid: decoded.uid, email: decoded.email ?? '' })
            .onConflictDoUpdate({
              target: users.uid,
              set: { email: decoded.email ?? '' },
            });
        } catch (dbErr) {
          console.error('User sync warning:', dbErr);
        }
      }
      next();
      return;
    } catch (error) {
      console.error('Error verifying Firebase ID token:', error);
      res.status(401).json({ error: 'Sesi login tidak valid atau sudah berakhir.' });
      return;
    }
  }

  // Allow server-configured x-api-key for dedicated POS client integrations
  const configuredApiKey = process.env['POS_API_KEY'];
  const headerKeyRaw = req.headers['x-api-key'];
  const headerKey = Array.isArray(headerKeyRaw) ? headerKeyRaw[0] : headerKeyRaw;

  if (configuredApiKey && headerKey && timingSafeCompare(headerKey, configuredApiKey)) {
    req.authMode = 'api_key';
    next();
    return;
  }

  res.status(401).json({
    error: 'Akses ditolak. Silakan masuk dengan akun Google atau sertakan x-api-key yang valid.',
  });
};
