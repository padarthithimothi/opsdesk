import crypto from 'node:crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
import type { UserRole } from '../config/constants.js';

export interface AuthTokenPayload {
  sub: string;
  role: UserRole;
  iat?: number;
  exp?: number;
}

const FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
let warnedFallback = false;

function getJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  if (configured) {
    return configured;
  }
  if (!warnedFallback) {
    warnedFallback = true;
    console.warn(
      '[Auth] JWT_SECRET is not set. Using an ephemeral runtime secret (tokens reset on server restart). Set JWT_SECRET in your environment for persistent sessions.'
    );
  }
  return FALLBACK_SECRET;
}

export function generateAuthToken(userId: string, role: UserRole): string {
  const expiresIn = (process.env.JWT_EXPIRES_IN?.trim() || '7d') as SignOptions['expiresIn'];
  return jwt.sign({ sub: userId, role }, getJwtSecret(), { expiresIn });
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  const decoded = jwt.verify(token, getJwtSecret());
  if (
    typeof decoded !== 'object' ||
    decoded === null ||
    typeof decoded.sub !== 'string' ||
    typeof decoded.role !== 'string'
  ) {
    throw new jwt.JsonWebTokenError('Malformed token payload');
  }
  return decoded as AuthTokenPayload;
}
