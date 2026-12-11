import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import { db, sessionSecret, type UserRow } from './db';

const COOKIE = 'kickion_session';
const SEVEN_DAYS = 7 * 24 * 60 * 60;

export function hashPassword(password: string): { hash: string; salt: string } {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, user: Pick<UserRow, 'password_hash' | 'salt'>): boolean {
  const expected = Buffer.from(user.password_hash, 'hex');
  const actual = scryptSync(password, user.salt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function issueSession(res: Response, userId: string) {
  const token = jwt.sign({ sub: userId }, sessionSecret(), { expiresIn: SEVEN_DAYS });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    maxAge: SEVEN_DAYS * 1000,
    path: '/',
  });
}

export function clearSession(res: Response) {
  res.clearCookie(COOKIE, { path: '/' });
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: UserRow;
    }
  }
}

export function readSessionUserId(req: Request): string | null {
  const token = req.cookies?.[COOKIE];
  if (!token) return null;
  try {
    const payload = jwt.verify(token, sessionSecret()) as { sub?: string };
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

export function attachUser(req: Request, _res: Response, next: NextFunction) {
  const id = readSessionUserId(req);
  if (!id) return next();
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  if (row) req.user = row;
  next();
}

export function requireUser(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: 'You must be signed in.' });
  next();
}

/** Small in-memory limiter for login and signup. */
const attempts = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(bucket: string, limit = 12, windowMs = 60_000) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${bucket}:${req.ip ?? 'unknown'}`;
    const now = Date.now();
    const record = attempts.get(key);
    if (!record || record.resetAt < now) {
      attempts.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    record.count += 1;
    if (record.count > limit) {
      return res.status(429).json({ error: 'Too many attempts. Wait a minute and try again.' });
    }
    next();
  };
}
