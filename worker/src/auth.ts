// Password hashing and cookie sessions for the Worker runtime.
// Passwords use PBKDF2-SHA256 (WebCrypto); sessions are signed with HMAC-SHA256.

import type { D1Database, UserRow } from './d1';

const ITERATIONS = 100_000;
const SESSION_SECRET_KEY = 'session_secret';
const COOKIE = 'kickion_session';
const MAX_AGE = 7 * 24 * 60 * 60; // seconds

const encoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

async function derive(password: string, saltHex: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: hexToBytes(saltHex) as unknown as BufferSource, iterations: ITERATIONS, hash: 'SHA-256' },
    key,
    256,
  );
  return bytesToHex(new Uint8Array(bits));
}

export async function hashPassword(password: string): Promise<{ hash: string; salt: string }> {
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const salt = bytesToHex(saltBytes);
  return { hash: await derive(password, salt), salt };
}

export async function verifyPassword(password: string, user: Pick<UserRow, 'password_hash' | 'salt'>): Promise<boolean> {
  const actual = await derive(password, user.salt);
  const expected = user.password_hash;
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i += 1) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

/* ------------------------------ sessions ------------------------------ */

let cachedSecret: string | null = null;

async function sessionSecret(db: D1Database): Promise<string> {
  if (cachedSecret) return cachedSecret;
  const existing = await db
    .prepare('SELECT value FROM settings WHERE key = ?')
    .bind(SESSION_SECRET_KEY)
    .first<{ value: string }>();
  if (existing?.value) {
    cachedSecret = existing.value;
    return cachedSecret;
  }
  const fresh = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
  await db
    .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING')
    .bind(SESSION_SECRET_KEY, fresh)
    .run();
  const stored = await db
    .prepare('SELECT value FROM settings WHERE key = ?')
    .bind(SESSION_SECRET_KEY)
    .first<{ value: string }>();
  cachedSecret = stored?.value ?? fresh;
  return cachedSecret;
}

async function hmacKey(db: D1Database): Promise<CryptoKey> {
  const secret = await sessionSecret(db);
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
}

async function sign(db: D1Database, payload: string): Promise<string> {
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(db), encoder.encode(payload));
  return toBase64Url(new Uint8Array(signature));
}

export async function createSessionToken(db: D1Database, userId: string): Promise<string> {
  const payload = toBase64Url(encoder.encode(JSON.stringify({ sub: userId, exp: Date.now() + MAX_AGE * 1000 })));
  return `${payload}.${await sign(db, payload)}`;
}

export async function readSession(request: Request, db: D1Database): Promise<string | null> {
  const cookie = request.headers.get('Cookie') ?? '';
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!match) return null;
  const [payload, signature] = match[1].split('.');
  if (!payload || !signature) return null;
  if (signature !== (await sign(db, payload))) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(fromBase64Url(payload))) as { sub?: unknown; exp?: unknown };
    if (typeof data.sub !== 'string') return null;
    if (typeof data.exp !== 'number' || data.exp < Date.now()) return null;
    return data.sub;
  } catch {
    return null;
  }
}

export async function sessionCookie(db: D1Database, userId: string, request: Request): Promise<string> {
  const token = await createSessionToken(db, userId);
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${secure}`;
}

export function clearSessionCookie(): string {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}
