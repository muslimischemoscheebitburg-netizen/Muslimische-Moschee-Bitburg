// Cloudflare Pages Function: /api/*
// Zero-dependency backend using Cloudflare D1 (SQLite) + R2 (PDF & Image storage) + Web Crypto.
import {
  PUSH_COPY,
  PUSH_SCHEMA_STATEMENTS,
  PushLang,
  getOrCreateVapidKeys,
  isValidPushEndpoint,
  sendWebPushNotification,
} from './webPush';

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  run(): Promise<{ success: boolean; meta?: { changes?: number } }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface R2ObjectBody {
  body: ReadableStream | null;
  httpMetadata?: { contentType?: string };
  size: number;
}

interface R2Bucket {
  put(
    key: string,
    value: ArrayBuffer | Uint8Array | ReadableStream | string,
    options?: { httpMetadata?: { contentType?: string } }
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectBody | null>;
  delete(key: string | string[]): Promise<void>;
}

interface Env {
  db?: D1Database;
  DB?: D1Database;
  FILES?: R2Bucket;
  ADMIN_STEP1_PASSWORD?: string;
  ADMIN_STEP2_PASSWORD?: string;
  SESSION_SECRET?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
  params: { path?: string[] | string };
}

const MAX_PDF_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_JSON_BYTES = 2 * 1024 * 1024; // 2 MB
const CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 min
const SESSION_TTL_SECONDS = 400 * 24 * 60 * 60; // 400 days (browser max cookie age; slides on visit)
const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;
const SESSION_SLIDE_THRESHOLD_MS = 300 * 24 * 60 * 60 * 1000;
const ADMIN_COOKIE_NAME = 'bitburger_admin_session';
const PBKDF2_ITERATIONS = 50000;
const AUTH_WINDOW_MS = 15 * 60 * 1000;
const AUTH_LOCK_MS = 10 * 60 * 1000;
const AUTH_MAX_FAILURES = 8;

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS site_state (id TEXT PRIMARY KEY, json TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS admin_auth (id INTEGER PRIMARY KEY CHECK (id = 1), step1_salt TEXT NOT NULL, step1_hash TEXT NOT NULL, step2_salt TEXT NOT NULL, step2_hash TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS admin_sessions (token_hash TEXT PRIMARY KEY, id TEXT, kind TEXT NOT NULL CHECK (kind IN ('challenge', 'session')), display_name TEXT NOT NULL DEFAULT '', user_agent TEXT NOT NULL DEFAULT '', step2_verified INTEGER NOT NULL DEFAULT 0, last_seen_at INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS auth_attempts (ip_key TEXT PRIMARY KEY, failures INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS files_meta (id TEXT PRIMARY KEY, r2_key TEXT NOT NULL UNIQUE, file_name TEXT NOT NULL, content_type TEXT NOT NULL, size_bytes INTEGER NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS inquiries (id TEXT PRIMARY KEY, subject TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', message TEXT NOT NULL, created_at TEXT NOT NULL, resolved INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS rsvps (id TEXT PRIMARY KEY, event_id TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, guests INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_rsvps_event_id ON rsvps(event_id)`,
  `CREATE INDEX IF NOT EXISTS idx_inquiries_created_at ON inquiries(created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON admin_sessions(expires_at)`,
  ...PUSH_SCHEMA_STATEMENTS,
];

const SESSION_MIGRATIONS = [
  `ALTER TABLE admin_sessions ADD COLUMN id TEXT`,
  `ALTER TABLE admin_sessions ADD COLUMN display_name TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE admin_sessions ADD COLUMN user_agent TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE admin_sessions ADD COLUMN step2_verified INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE admin_sessions ADD COLUMN last_seen_at INTEGER NOT NULL DEFAULT 0`,
];

let schemaInitialized = false;

async function ensureSchema(db: D1Database): Promise<void> {
  if (schemaInitialized) return;
  for (const sql of SCHEMA_STATEMENTS) {
    await db.prepare(sql).run();
  }
  for (const alterSql of SESSION_MIGRATIONS) {
    try {
      await db.prepare(alterSql).run();
    } catch {
      // Column already exists on migrated database
    }
  }
  schemaInitialized = true;
}

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{4,96}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function json(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...(extraHeaders ?? {}),
  };
  return new Response(JSON.stringify(data), {
    status,
    headers,
  });
}

function isHttpsRequest(request: Request, url: URL): boolean {
  if (url.protocol === 'https:') return true;
  const proto = request.headers.get('X-Forwarded-Proto') ?? '';
  return proto.split(',')[0].trim().toLowerCase() === 'https';
}

function buildSessionCookie(token: string, request: Request, url: URL, maxAge = SESSION_TTL_SECONDS): string {
  const expires = new Date(Date.now() + maxAge * 1000).toUTCString();
  const base = `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Max-Age=${maxAge}; Expires=${expires}`;
  if (isHttpsRequest(request, url)) {
    const fetchDest = (request.headers.get('Sec-Fetch-Dest') ?? '').toLowerCase();
    const fetchSite = (request.headers.get('Sec-Fetch-Site') ?? '').toLowerCase();
    const isCrossSiteIframe = fetchDest === 'iframe' && fetchSite === 'cross-site';
    if (isCrossSiteIframe) {
      return `${base}; Secure; SameSite=None; Partitioned`;
    }
    // First-party HTTPS (Cloudflare Pages & installed iOS/Android PWA): Lax survives app closes & reboots reliably
    return `${base}; Secure; SameSite=Lax`;
  }
  return `${base}; SameSite=Lax`;
}

function buildClearSessionCookie(request: Request, url: URL): string {
  return buildSessionCookie('', request, url, 0);
}

function getCookieToken(request: Request): string | null {
  const header = request.headers.get('Cookie') ?? '';
  if (!header) return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key !== ADMIN_COOKIE_NAME) continue;
    try {
      const value = decodeURIComponent(part.slice(eq + 1).trim());
      return value.length >= 16 ? value : null;
    } catch {
      return null;
    }
  }
  return null;
}

function isCsrfSafeForCookie(request: Request, url: URL): boolean {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (request.headers.get('X-Requested-With') === 'bitburger-admin') return true;
  const origin = request.headers.get('Origin');
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = (
      request.headers.get('X-Forwarded-Host') ??
      request.headers.get('Host') ??
      url.host
    )
      .split(',')[0]
      .trim()
      .toLowerCase();
    return Boolean(expectedHost) && originHost === expectedHost;
  } catch {
    return false;
  }
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

function randomHex(byteLength = 32): string {
  const buf = new Uint8Array(byteLength);
  crypto.getRandomValues(buf);
  return toHex(buf);
}

function randomId(prefix: string): string {
  return `${prefix}-${randomHex(8)}`;
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return toHex(new Uint8Array(digest));
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

async function timingSafeEqualString(a: string, b: string): Promise<boolean> {
  const ha = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(a)));
  const hb = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(b)));
  return timingSafeEqualBytes(ha, hb);
}

async function hashPasswordPbkdf2(password: string, saltHex: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password.trim()),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltBytes = fromHex(saltHex);
  const saltBuffer = new Uint8Array(saltBytes).buffer;
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    key,
    256
  );
  return toHex(new Uint8Array(derived));
}

async function verifyPasswordPbkdf2(
  password: string,
  saltHex: string,
  expectedHashHex: string
): Promise<boolean> {
  if (!password.trim() || !saltHex || !expectedHashHex) return false;
  const actual = await hashPasswordPbkdf2(password, saltHex);
  return timingSafeEqualBytes(fromHex(actual), fromHex(expectedHashHex));
}

function getBearerToken(request: Request): string | null {
  const header = request.headers.get('Authorization') ?? '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length >= 16 ? token : null;
}

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function cleanDisplayName(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

function parseDeviceLabel(userAgent: string | null): string {
  const ua = (userAgent ?? '').toLowerCase();
  let os = 'Gerät';
  if (ua.includes('iphone')) os = 'iPhone';
  else if (ua.includes('ipad')) os = 'iPad';
  else if (ua.includes('android')) os = 'Android';
  else if (ua.includes('windows')) os = 'Windows';
  else if (ua.includes('mac os') || ua.includes('macintosh')) os = 'Mac';
  else if (ua.includes('linux')) os = 'Linux';

  let browser = 'Browser';
  if (ua.includes('wv') && ua.includes('android')) browser = 'App';
  else if (ua.includes('edg/')) browser = 'Edge';
  else if (ua.includes('opr/') || ua.includes('opera')) browser = 'Opera';
  else if (ua.includes('firefox')) browser = 'Firefox';
  else if (ua.includes('chrome') || ua.includes('crios')) browser = 'Chrome';
  else if (ua.includes('safari')) browser = 'Safari';

  return `${os} · ${browser}`;
}

function sanitizeFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? 'file';
  return base.replace(/[\r\n"<>:|?*]/g, '_').slice(0, 120) || 'file';
}

function detectFileMime(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;
  // PDF: %PDF-
  if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'application/pdf';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

async function readJsonBody<T>(request: Request): Promise<T | null> {
  const lenHeader = Number(request.headers.get('Content-Length') ?? '0');
  if (lenHeader > MAX_JSON_BYTES) return null;
  try {
    const raw = await request.text();
    if (raw.length > MAX_JSON_BYTES) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function getIpKey(request: Request): Promise<string> {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  return sha256Hex(`bitburg-moschee:${ip}`);
}

async function isRateLimited(db: D1Database, ipKey: string): Promise<boolean> {
  const row = await db
    .prepare('SELECT locked_until FROM auth_attempts WHERE ip_key = ?')
    .bind(ipKey)
    .first<{ locked_until: number }>();
  return Boolean(row && row.locked_until > Date.now());
}

async function recordAuthFailure(db: D1Database, ipKey: string): Promise<void> {
  const now = Date.now();
  const row = await db
    .prepare('SELECT failures, updated_at FROM auth_attempts WHERE ip_key = ?')
    .bind(ipKey)
    .first<{ failures: number; updated_at: number }>();
  const withinWindow = row && now - row.updated_at < AUTH_WINDOW_MS;
  const failures = withinWindow ? row.failures + 1 : 1;
  const lockedUntil = failures >= AUTH_MAX_FAILURES ? now + AUTH_LOCK_MS : 0;
  await db
    .prepare(
      'INSERT INTO auth_attempts (ip_key, failures, locked_until, updated_at) VALUES (?, ?, ?, ?) ' +
        'ON CONFLICT(ip_key) DO UPDATE SET failures = excluded.failures, locked_until = excluded.locked_until, updated_at = excluded.updated_at'
    )
    .bind(ipKey, failures, lockedUntil, now)
    .run();
}

async function clearAuthFailures(db: D1Database, ipKey: string): Promise<void> {
  await db.prepare('DELETE FROM auth_attempts WHERE ip_key = ?').bind(ipKey).run();
}

async function createToken(
  db: D1Database,
  kind: 'challenge' | 'session',
  ttlMs: number,
  meta?: { displayName?: string; deviceLabel?: string; step2Verified?: boolean }
): Promise<string> {
  const res = await createTokenWithId(db, kind, ttlMs, meta);
  return res.token;
}

async function createTokenWithId(
  db: D1Database,
  kind: 'challenge' | 'session',
  ttlMs: number,
  meta?: { displayName?: string; deviceLabel?: string; step2Verified?: boolean }
): Promise<{ token: string; sessionId: string }> {
  const now = Date.now();
  await db.prepare('DELETE FROM admin_sessions WHERE expires_at < ?').bind(now).run();
  const token = randomHex(32);
  const tokenHash = await sha256Hex(token);
  const sessionId = randomId('sess');
  const displayName = cleanDisplayName(meta?.displayName ?? '');
  const deviceLabel = cleanText(meta?.deviceLabel ?? '', 80);
  const step2Verified = meta?.step2Verified ? 1 : 0;
  await db
    .prepare(
      'INSERT INTO admin_sessions (token_hash, id, kind, display_name, user_agent, step2_verified, last_seen_at, expires_at, created_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(tokenHash, sessionId, kind, displayName, deviceLabel, step2Verified, now, now + ttlMs, now)
    .run();
  return { token, sessionId };
}

async function verifySessionToken(
  db: D1Database,
  token: string | null,
  expectedKind: 'challenge' | 'session'
): Promise<{
  tokenHash: string;
  sessionId: string;
  displayName: string;
  step2Verified: boolean;
  lastSeenAt: number;
  expiresAt: number;
} | null> {
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const row = await db
    .prepare(
      'SELECT token_hash, id, display_name, step2_verified, last_seen_at, expires_at, kind FROM admin_sessions WHERE token_hash = ?'
    )
    .bind(tokenHash)
    .first<{
      token_hash: string;
      id: string | null;
      display_name: string | null;
      step2_verified: number | null;
      last_seen_at: number | null;
      expires_at: number;
      kind: string;
    }>();
  if (!row || row.kind !== expectedKind || row.expires_at < Date.now()) {
    return null;
  }
  let sessionId = row.id ?? '';
  if (!sessionId && expectedKind === 'session') {
    sessionId = randomId('sess');
    await db
      .prepare('UPDATE admin_sessions SET id = ? WHERE token_hash = ?')
      .bind(sessionId, tokenHash)
      .run();
  }
  return {
    tokenHash,
    sessionId,
    displayName: cleanDisplayName(row.display_name ?? ''),
    step2Verified: Boolean(row.step2_verified),
    lastSeenAt: Number(row.last_seen_at) || 0,
    expiresAt: row.expires_at,
  };
}

async function slideSessionIfNeeded(
  db: D1Database,
  tokenHash: string,
  currentExpiresAt: number,
  currentLastSeenAt = 0
): Promise<boolean> {
  const now = Date.now();
  const shouldSlideExpiry = currentExpiresAt - now < SESSION_SLIDE_THRESHOLD_MS;
  const shouldTouchSeen = now - currentLastSeenAt > 60 * 1000;
  if (shouldSlideExpiry) {
    await db
      .prepare('UPDATE admin_sessions SET expires_at = ?, last_seen_at = ? WHERE token_hash = ?')
      .bind(now + SESSION_TTL_MS, now, tokenHash)
      .run();
    return true;
  }
  if (shouldTouchSeen) {
    await db
      .prepare('UPDATE admin_sessions SET last_seen_at = ? WHERE token_hash = ?')
      .bind(now, tokenHash)
      .run();
  }
  return false;
}

function getEnvPasswords(env: Env): { step1: string; step2: string; active: boolean } {
  const step1 = (env.ADMIN_STEP1_PASSWORD ?? '').trim();
  const step2 = (env.ADMIN_STEP2_PASSWORD ?? '').trim();
  return { step1, step2, active: step1.length > 0 && step2.length > 0 };
}

interface AdminAuthRow {
  step1_salt: string;
  step1_hash: string;
  step2_salt: string;
  step2_hash: string;
  updated_at: string;
}

async function getAdminAuthRow(db: D1Database): Promise<AdminAuthRow | null> {
  return db
    .prepare(
      'SELECT step1_salt, step1_hash, step2_salt, step2_hash, updated_at FROM admin_auth WHERE id = 1'
    )
    .first<AdminAuthRow>();
}

async function signStatelessToken(
  kind: 'challenge' | 'session' | 'name_pending',
  ttlMs: number,
  secret: string,
  displayName?: string
): Promise<string> {
  const payload = JSON.stringify({
    k: kind,
    e: Date.now() + ttlMs,
    n: randomHex(12),
    ...(displayName ? { u: cleanDisplayName(displayName) } : {}),
  });
  const payloadB64 = btoa(unescape(encodeURIComponent(payload))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64));
  const sigHex = toHex(new Uint8Array(sig));
  return `st1.${payloadB64}.${sigHex}`;
}

async function verifyStatelessTokenPayload(
  token: string | null,
  expectedKind: 'challenge' | 'session' | 'name_pending',
  secret: string
): Promise<{ valid: boolean; displayName: string }> {
  if (!token || !token.startsWith('st1.') || !secret) return { valid: false, displayName: '' };
  const parts = token.split('.');
  if (parts.length !== 3) return { valid: false, displayName: '' };
  const [, payloadB64, sigHex] = parts;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const expectedSig = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64))
  );
  if (!timingSafeEqualBytes(expectedSig, fromHex(sigHex))) return { valid: false, displayName: '' };
  try {
    const padded = payloadB64.replace(/-/g, '+').replace(/_/g, '/');
    const jsonStr = decodeURIComponent(escape(atob(padded)));
    const parsed = JSON.parse(jsonStr) as { k?: string; e?: number; u?: string };
    const ok = parsed.k === expectedKind && typeof parsed.e === 'number' && parsed.e > Date.now();
    return { valid: ok, displayName: ok ? cleanDisplayName(parsed.u ?? '') : '' };
  } catch {
    return { valid: false, displayName: '' };
  }
}

async function verifyStatelessToken(
  token: string | null,
  expectedKind: 'challenge' | 'session' | 'name_pending',
  secret: string
): Promise<boolean> {
  return (await verifyStatelessTokenPayload(token, expectedKind, secret)).valid;
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const db = env.db ?? env.DB;
  const url = new URL(request.url);
  const pathParam = context.params.path;
  const segments = Array.isArray(pathParam)
    ? pathParam.filter(Boolean)
    : typeof pathParam === 'string'
      ? pathParam.split('/').filter(Boolean)
      : url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);

  const method = request.method.toUpperCase();
  const route = `/${segments.join('/')}`;

  if (method === 'GET' && route === '/health') {
    const envPw = getEnvPasswords(env);
    return json({
      ok: true,
      backend: 'cloudflare',
      hasDb: Boolean(db),
      hasR2: Boolean(env.FILES),
      authMode: envPw.active ? 'env' : db ? 'db' : 'unconfigured',
    });
  }

  // Pure Cloudflare Pages mode (no D1 binding): verify Admin login strictly via Secrets + HMAC cookie
  if (!db) {
    const envPw = getEnvPasswords(env);
    const hmacSecret = (env.SESSION_SECRET ?? '').trim() || (envPw.active ? `bm:${envPw.step1}:${envPw.step2}` : '');

    if (method === 'GET' && route === '/auth/status') {
      return json({
        configured: envPw.active,
        mode: envPw.active ? 'env' : 'setup',
        updatedAt: null,
      });
    }

    if (method === 'GET' && route === '/auth/session') {
      const tok = getBearerToken(request) ?? getCookieToken(request);
      const checked = envPw.active
        ? await verifyStatelessTokenPayload(tok, 'session', hmacSecret)
        : { valid: false, displayName: '' };
      if (!checked.valid) {
        return json(
          { authenticated: false },
          200,
          getCookieToken(request) ? { 'Set-Cookie': buildClearSessionCookie(request, url) } : undefined
        );
      }
      // Slide stateless session token + persistent cookie so active admins stay signed in across reloads & reboots
      const refreshedToken = await signStatelessToken('session', SESSION_TTL_MS, hmacSecret, checked.displayName);
      return json(
        { authenticated: true, adminName: checked.displayName, sessionId: 'local' },
        200,
        { 'Set-Cookie': buildSessionCookie(refreshedToken, request, url) }
      );
    }

    if (method === 'POST' && route === '/auth/step1') {
      if (!envPw.active) {
        return json({ ok: false, error: 'ADMIN_STEP1_PASSWORD / ADMIN_STEP2_PASSWORD secrets are not set.' }, 503);
      }
      const body = await readJsonBody<{ password?: string }>(request);
      const password = cleanText(body?.password, 128);
      if (!password) return json({ ok: false });
      const ok = await timingSafeEqualString(password, envPw.step1);
      if (!ok) return json({ ok: false });
      const challengeToken = await signStatelessToken('challenge', CHALLENGE_TTL_MS, hmacSecret);
      return json({ ok: true, challengeToken });
    }

    if (method === 'POST' && route === '/auth/step2') {
      if (!envPw.active) {
        return json({ ok: false, error: 'ADMIN_STEP1_PASSWORD / ADMIN_STEP2_PASSWORD secrets are not set.' }, 503);
      }
      const body = await readJsonBody<{ challengeToken?: string; password?: string }>(request);
      const challengeOk = await verifyStatelessToken(
        cleanText(body?.challengeToken, 256) || null,
        'challenge',
        hmacSecret
      );
      if (!challengeOk) return json({ ok: false, error: 'Challenge expired' }, 401);
      const password = cleanText(body?.password, 128);
      if (!password) return json({ ok: false }, 401);
      const ok = await timingSafeEqualString(password, envPw.step2);
      if (!ok) return json({ ok: false }, 401);
      const nameToken = await signStatelessToken('name_pending', CHALLENGE_TTL_MS, hmacSecret);
      return json({ ok: true, needsName: true, challengeToken: nameToken });
    }

    if (method === 'POST' && route === '/auth/complete-login') {
      if (!envPw.active) {
        return json({ ok: false, error: 'ADMIN_STEP1_PASSWORD / ADMIN_STEP2_PASSWORD secrets are not set.' }, 503);
      }
      const body = await readJsonBody<{ challengeToken?: string; displayName?: string }>(request);
      const pendingOk = await verifyStatelessToken(
        cleanText(body?.challengeToken, 256) || null,
        'name_pending',
        hmacSecret
      );
      if (!pendingOk) return json({ ok: false, error: 'Challenge expired' }, 401);
      const displayName = cleanDisplayName(body?.displayName);
      if (displayName.length < 2) {
        return json({ ok: false, error: 'Name required' }, 400);
      }
      const token = await signStatelessToken('session', SESSION_TTL_MS, hmacSecret, displayName);
      return json(
        { ok: true, token, adminName: displayName, sessionId: 'local' },
        200,
        { 'Set-Cookie': buildSessionCookie(token, request, url) }
      );
    }

    if (method === 'POST' && route === '/auth/logout') {
      return json(
        { ok: true },
        200,
        { 'Set-Cookie': buildClearSessionCookie(request, url) }
      );
    }

    return json(
      { error: 'Cloudflare D1 binding "db" is not configured yet.' },
      503
    );
  }

  try {
    await ensureSchema(db);

    // ── PUBLIC: Site config + aggregate RSVP counts ─────────────────────
    if (method === 'GET' && route === '/site') {
      const stateRow = await db
        .prepare('SELECT json, updated_at FROM site_state WHERE id = ?')
        .bind('main')
        .first<{ json: string; updated_at: string }>();

      const countRows = await db
        .prepare('SELECT event_id, COALESCE(SUM(guests), 0) AS total FROM rsvps GROUP BY event_id')
        .all<{ event_id: string; total: number }>();

      const rsvpCounts: Record<string, number> = {};
      for (const r of countRows.results ?? []) {
        rsvpCounts[r.event_id] = Number(r.total) || 0;
      }

      let site: unknown = null;
      if (stateRow?.json) {
        try {
          site = JSON.parse(stateRow.json);
        } catch {
          site = null;
        }
      }

      return json({ site, updatedAt: stateRow?.updated_at ?? null, rsvpCounts });
    }

    // ── PUBLIC: Serve PDF / image from R2 ───────────────────────────────
    if (method === 'GET' && segments[0] === 'files' && segments[1] && segments.length === 2) {
      const fileId = segments[1];
      if (!SAFE_ID_RE.test(fileId) || !env.FILES) {
        return json({ error: 'File not found' }, 404);
      }
      const meta = await db
        .prepare('SELECT r2_key, file_name, content_type FROM files_meta WHERE id = ?')
        .bind(fileId)
        .first<{ r2_key: string; file_name: string; content_type: string }>();
      if (!meta || !ALLOWED_MIME_TYPES.has(meta.content_type)) {
        return json({ error: 'File not found' }, 404);
      }
      const obj = await env.FILES.get(meta.r2_key);
      if (!obj || !obj.body) {
        return json({ error: 'File not found' }, 404);
      }
      const safeName = sanitizeFileName(meta.file_name);
      const isDownload = url.searchParams.get('download') === '1';
      return new Response(obj.body, {
        status: 200,
        headers: {
          'Content-Type': meta.content_type,
          'Content-Disposition': `${isDownload ? 'attachment' : 'inline'}; filename="${safeName}"`,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'public, max-age=3600',
        },
      });
    }

    // ── PUBLIC: Contact inquiry submission ──────────────────────────────
    if (method === 'POST' && route === '/inquiries') {
      const body = await readJsonBody<{
        subject?: string;
        name?: string;
        email?: string;
        phone?: string;
        message?: string;
      }>(request);
      if (!body) return json({ error: 'Invalid request body' }, 400);

      const subject = cleanText(body.subject, 120);
      const name = cleanText(body.name, 120);
      const email = cleanText(body.email, 180);
      const phone = cleanText(body.phone, 50);
      const message = cleanText(body.message, 4000);

      if (!name || !EMAIL_RE.test(email) || message.length < 3) {
        return json({ error: 'Invalid contact fields' }, 400);
      }

      const id = randomId('inq');
      const createdAt = new Date().toISOString();
      await db
        .prepare(
          'INSERT INTO inquiries (id, subject, name, email, phone, message, created_at, resolved) VALUES (?, ?, ?, ?, ?, ?, ?, 0)'
        )
        .bind(id, subject || 'Anfrage', name, email, phone, message, createdAt)
        .run();

      return json({ ok: true, id, createdAt }, 201);
    }

    // ── PUBLIC: Event RSVP creation ─────────────────────────────────────
    if (method === 'POST' && route === '/rsvps') {
      const body = await readJsonBody<{
        eventId?: string;
        name?: string;
        email?: string;
        guests?: number;
      }>(request);
      if (!body) return json({ error: 'Invalid request body' }, 400);

      const eventId = cleanText(body.eventId, 100);
      const name = cleanText(body.name, 120);
      const email = cleanText(body.email, 180);
      const guests = Math.min(20, Math.max(1, Math.floor(Number(body.guests) || 1)));

      if (!SAFE_ID_RE.test(eventId) || !name || !EMAIL_RE.test(email)) {
        return json({ error: 'Invalid RSVP fields' }, 400);
      }

      const id = randomId('rsvp');
      const createdAt = new Date().toISOString();
      await db
        .prepare('DELETE FROM rsvps WHERE event_id = ? AND lower(email) = lower(?)')
        .bind(eventId, email)
        .run();
      await db
        .prepare(
          'INSERT INTO rsvps (id, event_id, name, email, guests, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .bind(id, eventId, name, email, guests, createdAt)
        .run();

      const totalRow = await db
        .prepare('SELECT COALESCE(SUM(guests), 0) AS total FROM rsvps WHERE event_id = ?')
        .bind(eventId)
        .first<{ total: number }>();

      return json({ ok: true, id, eventId, guests, createdAt, total: Number(totalRow?.total) || 0 }, 201);
    }

    // ── PUBLIC/ADMIN: Cancel own RSVP by email ──────────────────────────
    if (method === 'DELETE' && segments[0] === 'rsvps' && segments[1] && segments.length === 2) {
      const eventId = segments[1];
      if (!SAFE_ID_RE.test(eventId)) return json({ error: 'Invalid event id' }, 400);
      const body = await readJsonBody<{ email?: string }>(request);
      const email = cleanText(body?.email ?? url.searchParams.get('email') ?? '', 180);
      if (!EMAIL_RE.test(email)) {
        return json({ error: 'Matching email required' }, 400);
      }
      await db
        .prepare('DELETE FROM rsvps WHERE event_id = ? AND lower(email) = lower(?)')
        .bind(eventId, email)
        .run();
      const totalRow = await db
        .prepare('SELECT COALESCE(SUM(guests), 0) AS total FROM rsvps WHERE event_id = ?')
        .bind(eventId)
        .first<{ total: number }>();
      return json({ ok: true, total: Number(totalRow?.total) || 0 });
    }

    // ── PUBLIC: Web Push (Background prayer alerts even when closed) ───
    if (method === 'GET' && route === '/push/public-key') {
      const vapid = await getOrCreateVapidKeys(db, env);
      return json({ ok: true, publicKey: vapid.publicKey });
    }

    if (method === 'POST' && route === '/push/subscribe') {
      const body = await readJsonBody<{
        subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
        lang?: string;
        leadMinutes?: number;
        notifyAtExact?: boolean;
        playSound?: boolean;
        prayers?: Record<string, boolean>;
      }>(request);

      const endpoint = cleanText(body?.subscription?.endpoint, 1000);
      const p256dh = cleanText(body?.subscription?.keys?.p256dh, 200);
      const auth = cleanText(body?.subscription?.keys?.auth, 100);
      if (!isValidPushEndpoint(endpoint) || p256dh.length < 40 || auth.length < 12) {
        return json({ error: 'Invalid push subscription' }, 400);
      }

      const lang: PushLang = body?.lang === 'en' || body?.lang === 'ar' ? body.lang : 'de';
      const leadRaw = Number(body?.leadMinutes);
      const leadMinutes = leadRaw === 0 || leadRaw === 5 || leadRaw === 10 || leadRaw === 15 ? leadRaw : 5;
      const notifyAtExact = body?.notifyAtExact === false ? 0 : 1;
      const playSound = body?.playSound ? 1 : 0;
      const pIn = body?.prayers ?? {};
      const prayersObj = {
        fajr: pIn.fajr !== false,
        dhuhr: pIn.dhuhr !== false,
        asr: pIn.asr !== false,
        maghrib: pIn.maghrib !== false,
        isha: pIn.isha !== false,
      };

      await db
        .prepare(
          'INSERT INTO push_subscriptions (endpoint, p256dh, auth, lang, lead_minutes, notify_at_exact, prayers_json, play_sound, updated_at) ' +
            'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ' +
            'ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, lang = excluded.lang, ' +
            'lead_minutes = excluded.lead_minutes, notify_at_exact = excluded.notify_at_exact, prayers_json = excluded.prayers_json, ' +
            'play_sound = excluded.play_sound, updated_at = excluded.updated_at'
        )
        .bind(
          endpoint,
          p256dh,
          auth,
          lang,
          leadMinutes,
          notifyAtExact,
          JSON.stringify(prayersObj),
          playSound,
          new Date().toISOString()
        )
        .run();

      return json({ ok: true });
    }

    if (method === 'POST' && route === '/push/unsubscribe') {
      const body = await readJsonBody<{ endpoint?: string }>(request);
      const endpoint = cleanText(body?.endpoint, 1000);
      if (!isValidPushEndpoint(endpoint)) {
        return json({ error: 'Invalid endpoint' }, 400);
      }
      await db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(endpoint).run();
      return json({ ok: true });
    }

    if (method === 'POST' && route === '/push/test') {
      const body = await readJsonBody<{ endpoint?: string; lang?: string; playSound?: boolean }>(request);
      const endpoint = cleanText(body?.endpoint, 1000);
      if (!isValidPushEndpoint(endpoint)) {
        return json({ error: 'Invalid endpoint' }, 400);
      }
      const subRow = await db
        .prepare('SELECT endpoint, p256dh, auth, lang, play_sound FROM push_subscriptions WHERE endpoint = ?')
        .bind(endpoint)
        .first<{ endpoint: string; p256dh: string; auth: string; lang: string; play_sound: number }>();
      if (!subRow) {
        return json({ error: 'Subscription not found' }, 404);
      }
      const lang: PushLang =
        body?.lang === 'en' || body?.lang === 'ar'
          ? body.lang
          : subRow.lang === 'en' || subRow.lang === 'ar'
            ? subRow.lang
            : 'de';
      const copy = PUSH_COPY[lang];
      const vapid = await getOrCreateVapidKeys(db, env);
      const result = await sendWebPushNotification(
        { endpoint: subRow.endpoint, p256dh: subRow.p256dh, auth: subRow.auth },
        {
          title: copy.testTitle,
          body: copy.testBody,
          tag: 'prayer-push-test',
          url: '/#erinnerungen',
          playSound: body?.playSound !== undefined ? Boolean(body.playSound) : Boolean(subRow.play_sound),
          prayerKey: 'test',
          kind: 'test',
        },
        vapid
      );
      if (result.gone) {
        await db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(endpoint).run();
      }
      return json({ ok: result.ok, status: result.status }, result.ok ? 200 : 502);
    }

    // ── AUTH: Status & One-Time First-Run Bootstrap ─────────────────────
    if (method === 'GET' && route === '/auth/status') {
      const envPw = getEnvPasswords(env);
      if (envPw.active) {
        return json({ configured: true, mode: 'env', updatedAt: null });
      }
      const row = await getAdminAuthRow(db);
      if (row) {
        return json({ configured: true, mode: 'db', updatedAt: row.updated_at });
      }
      return json({ configured: false, mode: 'setup', updatedAt: null });
    }

    if (method === 'POST' && route === '/auth/bootstrap') {
      const envPw = getEnvPasswords(env);
      if (envPw.active) {
        return json({ error: 'Admin passwords are already configured via environment secrets.' }, 409);
      }
      const existing = await getAdminAuthRow(db);
      if (existing) {
        return json({ error: 'Admin passwords have already been initialized.' }, 409);
      }
      const body = await readJsonBody<{ step1Password?: string; step2Password?: string }>(request);
      const p1 = cleanText(body?.step1Password, 128);
      const p2 = cleanText(body?.step2Password, 128);
      if (p1.length < 6 || p2.length < 6) {
        return json({ error: 'Both passwords must be at least 6 characters long.' }, 400);
      }

      const salt1 = randomHex(16);
      const salt2 = randomHex(16);
      const hash1 = await hashPasswordPbkdf2(p1, salt1);
      const hash2 = await hashPasswordPbkdf2(p2, salt2);
      const updatedAt = new Date().toISOString();

      const result = await db
        .prepare(
          'INSERT OR IGNORE INTO admin_auth (id, step1_salt, step1_hash, step2_salt, step2_hash, updated_at) VALUES (1, ?, ?, ?, ?, ?)'
        )
        .bind(salt1, hash1, salt2, hash2, updatedAt)
        .run();

      const inserted = await getAdminAuthRow(db);
      if (!inserted || (result.meta && result.meta.changes === 0)) {
        return json({ error: 'Admin passwords have already been initialized.' }, 409);
      }

      const { token: sessionToken, sessionId } = await createTokenWithId(db, 'session', SESSION_TTL_MS, {
        displayName: 'Admin',
        deviceLabel: parseDeviceLabel(request.headers.get('User-Agent')),
      });
      return json(
        { ok: true, token: sessionToken, sessionId, adminName: 'Admin', updatedAt },
        201,
        { 'Set-Cookie': buildSessionCookie(sessionToken, request, url) }
      );
    }

    // ── AUTH: Check persistent admin session (cookie or bearer) ─────────
    if (method === 'GET' && route === '/auth/session') {
      const bearer = getBearerToken(request);
      const cookieTok = getCookieToken(request);
      const tok = bearer ?? cookieTok;
      const verified = await verifySessionToken(db, tok, 'session');
      if (!verified) {
        return json(
          { authenticated: false },
          200,
          cookieTok ? { 'Set-Cookie': buildClearSessionCookie(request, url) } : undefined
        );
      }
      await slideSessionIfNeeded(db, verified.tokenHash, verified.expiresAt, verified.lastSeenAt);
      const refreshHeaders =
        !bearer && cookieTok
          ? { 'Set-Cookie': buildSessionCookie(cookieTok, request, url) }
          : undefined;
      return json(
        { authenticated: true, adminName: verified.displayName, sessionId: verified.sessionId },
        200,
        refreshHeaders
      );
    }

    // ── AUTH: Step 1 (entered inside Suche box) ─────────────────────────
    if (method === 'POST' && route === '/auth/step1') {
      const ipKey = await getIpKey(request);
      if (await isRateLimited(db, ipKey)) {
        return json({ ok: false, locked: true }, 429);
      }
      const body = await readJsonBody<{ password?: string }>(request);
      const password = cleanText(body?.password, 128);
      if (!password) return json({ ok: false });

      const envPw = getEnvPasswords(env);
      let ok = false;
      if (envPw.active) {
        ok = await timingSafeEqualString(password, envPw.step1);
      } else {
        const row = await getAdminAuthRow(db);
        if (row) {
          ok = await verifyPasswordPbkdf2(password, row.step1_salt, row.step1_hash);
        }
      }

      if (!ok) {
        return json({ ok: false });
      }

      const challengeToken = await createToken(db, 'challenge', CHALLENGE_TTL_MS);
      return json({ ok: true, challengeToken });
    }

    // ── AUTH: Step 2 (2nd password modal) ───────────────────────────────
    if (method === 'POST' && route === '/auth/step2') {
      const ipKey = await getIpKey(request);
      if (await isRateLimited(db, ipKey)) {
        return json({ ok: false, locked: true }, 429);
      }
      const body = await readJsonBody<{ challengeToken?: string; password?: string }>(request);
      const challengeSession = await verifySessionToken(
        db,
        cleanText(body?.challengeToken, 128) || null,
        'challenge'
      );
      if (!challengeSession) {
        return json({ ok: false, error: 'Challenge expired' }, 401);
      }
      const password = cleanText(body?.password, 128);
      if (!password) return json({ ok: false }, 401);

      const envPw = getEnvPasswords(env);
      let ok = false;
      if (envPw.active) {
        ok = await timingSafeEqualString(password, envPw.step2);
      } else {
        const row = await getAdminAuthRow(db);
        if (row) {
          ok = await verifyPasswordPbkdf2(password, row.step2_salt, row.step2_hash);
        }
      }

      if (!ok) {
        await recordAuthFailure(db, ipKey);
        return json({ ok: false }, 401);
      }

      // Step 2 succeeded — require the admin to enter their display name before issuing a session token
      await clearAuthFailures(db, ipKey);
      const challengeTokenStr = cleanText(body?.challengeToken, 128);
      await db
        .prepare('UPDATE admin_sessions SET step2_verified = 1, expires_at = ? WHERE token_hash = ?')
        .bind(Date.now() + CHALLENGE_TTL_MS, challengeSession.tokenHash)
        .run();
      return json({ ok: true, needsName: true, challengeToken: challengeTokenStr });
    }

    // ── AUTH: Step 3 (mandatory display name before entering Dashboard) ─
    if (method === 'POST' && route === '/auth/complete-login') {
      const body = await readJsonBody<{ challengeToken?: string; displayName?: string }>(request);
      const challengeSession = await verifySessionToken(
        db,
        cleanText(body?.challengeToken, 128) || null,
        'challenge'
      );
      if (!challengeSession || !challengeSession.step2Verified) {
        return json({ ok: false, error: 'Challenge expired' }, 401);
      }
      const displayName = cleanDisplayName(body?.displayName);
      if (displayName.length < 2) {
        return json({ ok: false, error: 'Name required' }, 400);
      }

      // Consume challenge and issue persistent named session
      await db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').bind(challengeSession.tokenHash).run();
      const { token, sessionId } = await createTokenWithId(db, 'session', SESSION_TTL_MS, {
        displayName,
        deviceLabel: parseDeviceLabel(request.headers.get('User-Agent')),
      });
      return json(
        { ok: true, token, sessionId, adminName: displayName },
        200,
        { 'Set-Cookie': buildSessionCookie(token, request, url) }
      );
    }

    // ── AUTH: Logout ────────────────────────────────────────────────────
    if (method === 'POST' && route === '/auth/logout') {
      const bearer = getBearerToken(request);
      const cookieTok = getCookieToken(request);
      if (!bearer && cookieTok && !isCsrfSafeForCookie(request, url)) {
        return json({ error: 'Forbidden' }, 403);
      }
      const token = bearer ?? cookieTok;
      if (token) {
        const tokenHash = await sha256Hex(token);
        await db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').bind(tokenHash).run();
      }
      return json(
        { ok: true },
        200,
        { 'Set-Cookie': buildClearSessionCookie(request, url) }
      );
    }

    // ── ALL ROUTES BELOW REQUIRE VALID ADMIN SESSION (BEARER OR COOKIE) ─
    const bearerToken = getBearerToken(request);
    const cookieToken = getCookieToken(request);
    const authToken = bearerToken ?? cookieToken;
    const isCookieAuth = !bearerToken && Boolean(cookieToken);
    if (isCookieAuth && !isCsrfSafeForCookie(request, url)) {
      return json({ error: 'Forbidden' }, 403);
    }
    const verifiedSession = await verifySessionToken(db, authToken, 'session');
    if (!verifiedSession) {
      return json({ error: 'Unauthorized' }, 401);
    }
    const sessionHash = verifiedSession.tokenHash;
    const currentSessionId = verifiedSession.sessionId;
    await slideSessionIfNeeded(db, verifiedSession.tokenHash, verifiedSession.expiresAt, verifiedSession.lastSeenAt);

    // ── ADMIN: List active named admin sessions (no token hashes/IPs) ───
    if (method === 'GET' && route === '/admin/sessions') {
      const now = Date.now();
      await db.prepare('DELETE FROM admin_sessions WHERE expires_at < ?').bind(now).run();
      const rows = await db
        .prepare(
          'SELECT id, token_hash, display_name, user_agent, created_at, last_seen_at FROM admin_sessions WHERE kind = ? ORDER BY COALESCE(NULLIF(last_seen_at, 0), created_at) DESC'
        )
        .bind('session')
        .all<{
          id: string | null;
          token_hash: string;
          display_name: string | null;
          user_agent: string | null;
          created_at: number;
          last_seen_at: number | null;
        }>();

      const sessions: Array<{
        id: string;
        name: string;
        device: string;
        createdAt: number;
        lastSeenAt: number;
        isCurrent: boolean;
      }> = [];

      for (const row of rows.results ?? []) {
        let sid = row.id ?? '';
        if (!sid) {
          sid = randomId('sess');
          await db.prepare('UPDATE admin_sessions SET id = ? WHERE token_hash = ?').bind(sid, row.token_hash).run();
        }
        sessions.push({
          id: sid,
          name: cleanDisplayName(row.display_name ?? ''),
          device: cleanText(row.user_agent ?? '', 80) || 'Browser',
          createdAt: Number(row.created_at) || now,
          lastSeenAt: Number(row.last_seen_at) || Number(row.created_at) || now,
          isCurrent: row.token_hash === sessionHash,
        });
      }

      return json({ sessions });
    }

    // ── ADMIN: Revoke (kick) a specific admin session immediately ───────
    if (method === 'DELETE' && segments[0] === 'admin' && segments[1] === 'sessions' && segments[2]) {
      const targetId = segments[2];
      if (!SAFE_ID_RE.test(targetId)) {
        return json({ error: 'Invalid session id' }, 400);
      }
      const isSelf = targetId === currentSessionId;
      await db
        .prepare('DELETE FROM admin_sessions WHERE kind = ? AND id = ?')
        .bind('session', targetId)
        .run();
      return json(
        { ok: true, selfRevoked: isSelf },
        200,
        isSelf ? { 'Set-Cookie': buildClearSessionCookie(request, url) } : undefined
      );
    }

    // ── ADMIN: Change passwords ─────────────────────────────────────────
    if (method === 'PUT' && route === '/auth/passwords') {
      const envPw = getEnvPasswords(env);
      if (envPw.active) {
        return json(
          { error: 'Passwords are managed by Cloudflare Secrets (ADMIN_STEP1_PASSWORD / ADMIN_STEP2_PASSWORD).' },
          409
        );
      }
      const body = await readJsonBody<{ step1Password?: string; step2Password?: string }>(request);
      const existing = await getAdminAuthRow(db);
      if (!existing) {
        return json({ error: 'Admin auth not initialized' }, 400);
      }

      const p1 = cleanText(body?.step1Password, 128);
      const p2 = cleanText(body?.step2Password, 128);
      if (!p1 && !p2) {
        return json({ error: 'Provide at least one new password' }, 400);
      }
      if ((p1 && p1.length < 6) || (p2 && p2.length < 6)) {
        return json({ error: 'Password too short (min 6 characters)' }, 400);
      }

      const salt1 = p1 ? randomHex(16) : existing.step1_salt;
      const hash1 = p1 ? await hashPasswordPbkdf2(p1, salt1) : existing.step1_hash;
      const salt2 = p2 ? randomHex(16) : existing.step2_salt;
      const hash2 = p2 ? await hashPasswordPbkdf2(p2, salt2) : existing.step2_hash;
      const updatedAt = new Date().toISOString();

      await db
        .prepare(
          'UPDATE admin_auth SET step1_salt = ?, step1_hash = ?, step2_salt = ?, step2_hash = ?, updated_at = ? WHERE id = 1'
        )
        .bind(salt1, hash1, salt2, hash2, updatedAt)
        .run();

      // Invalidate all other active sessions
      await db
        .prepare('DELETE FROM admin_sessions WHERE kind = ? AND token_hash != ?')
        .bind('session', sessionHash)
        .run();

      return json({ ok: true, updatedAt });
    }

    // ── ADMIN: Load full data including inquiries & RSVPs ───────────────
    if (method === 'GET' && route === '/admin/data') {
      const stateRow = await db
        .prepare('SELECT json, updated_at FROM site_state WHERE id = ?')
        .bind('main')
        .first<{ json: string; updated_at: string }>();
      const inquiriesRes = await db
        .prepare(
          'SELECT id, subject, name, email, phone, message, created_at, resolved FROM inquiries ORDER BY created_at DESC'
        )
        .all<{
          id: string;
          subject: string;
          name: string;
          email: string;
          phone: string;
          message: string;
          created_at: string;
          resolved: number;
        }>();
      const rsvpsRes = await db
        .prepare(
          'SELECT id, event_id, name, email, guests, created_at FROM rsvps ORDER BY created_at DESC'
        )
        .all<{
          id: string;
          event_id: string;
          name: string;
          email: string;
          guests: number;
          created_at: string;
        }>();

      let site: unknown = null;
      if (stateRow?.json) {
        try {
          site = JSON.parse(stateRow.json);
        } catch {
          site = null;
        }
      }

      return json({
        site,
        updatedAt: stateRow?.updated_at ?? null,
        inquiries: (inquiriesRes.results ?? []).map((r) => ({
          id: r.id,
          subject: r.subject,
          name: r.name,
          email: r.email,
          phone: r.phone || undefined,
          message: r.message,
          createdAt: r.created_at,
          resolved: Boolean(r.resolved),
        })),
        rsvps: (rsvpsRes.results ?? []).map((r) => ({
          eventId: r.event_id,
          name: r.name,
          email: r.email,
          guests: Number(r.guests) || 1,
          createdAt: r.created_at,
        })),
      });
    }

    // ── ADMIN: Save site configuration & content ────────────────────────
    if (method === 'PUT' && route === '/admin/site') {
      const body = await readJsonBody<{ site?: unknown }>(request);
      if (!body || typeof body.site !== 'object' || body.site === null) {
        return json({ error: 'Invalid site payload' }, 400);
      }
      // Strip private arrays from public site_state blob
      const cleanSite = { ...(body.site as Record<string, unknown>) };
      delete cleanSite.inquiries;
      delete cleanSite.rsvps;

      const updatedAt = new Date().toISOString();
      const serialized = JSON.stringify(cleanSite);
      await db
        .prepare(
          'INSERT INTO site_state (id, json, updated_at) VALUES (?, ?, ?) ' +
            'ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at'
        )
        .bind('main', serialized, updatedAt)
        .run();

      // Automatic cleanup: remove any unreferenced old R2 files older than 10 minutes
      try {
        const referencedIds = new Set<string>();
        const idMatches = serialized.matchAll(/\/api\/files\/([a-zA-Z0-9_-]{4,96})/g);
        for (const match of idMatches) {
          if (match[1]) referencedIds.add(match[1]);
        }
        const cutoffIso = new Date(Date.now() - 10 * 60 * 1000).toISOString();
        const oldFiles = await db
          .prepare('SELECT id, r2_key FROM files_meta WHERE created_at < ?')
          .bind(cutoffIso)
          .all<{ id: string; r2_key: string }>();
        const toDelete = (oldFiles.results ?? []).filter((f) => !referencedIds.has(f.id));
        if (toDelete.length > 0) {
          if (env.FILES) {
            await env.FILES.delete(toDelete.map((f) => f.r2_key));
          }
          for (const f of toDelete) {
            await db.prepare('DELETE FROM files_meta WHERE id = ?').bind(f.id).run();
          }
        }
      } catch (cleanupErr) {
        console.error('R2 orphan cleanup skipped:', cleanupErr instanceof Error ? cleanupErr.message : 'unknown');
      }

      return json({ ok: true, updatedAt });
    }

    // ── ADMIN: Update / delete inquiries ────────────────────────────────
    if (method === 'PATCH' && segments[0] === 'admin' && segments[1] === 'inquiries' && segments[2]) {
      const id = segments[2];
      if (!SAFE_ID_RE.test(id)) return json({ error: 'Invalid id' }, 400);
      const body = await readJsonBody<{ resolved?: boolean }>(request);
      const resolved = body?.resolved ? 1 : 0;
      await db.prepare('UPDATE inquiries SET resolved = ? WHERE id = ?').bind(resolved, id).run();
      return json({ ok: true });
    }

    if (method === 'DELETE' && segments[0] === 'admin' && segments[1] === 'inquiries' && segments[2]) {
      const id = segments[2];
      if (!SAFE_ID_RE.test(id)) return json({ error: 'Invalid id' }, 400);
      await db.prepare('DELETE FROM inquiries WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }

    // ── ADMIN: Upload PDF / Image to Cloudflare R2 ──────────────────────
    if (method === 'POST' && route === '/admin/files') {
      if (!env.FILES) {
        return json({ error: 'Cloudflare R2 binding "FILES" is not configured.' }, 503);
      }
      const formData = await request.formData();
      const file = formData.get('file');
      if (!(file instanceof File)) {
        return json({ error: 'Missing file field' }, 400);
      }
      if (file.size === 0 || file.size > MAX_PDF_BYTES) {
        return json({ error: 'File size exceeds allowed limit (max 25 MB)' }, 400);
      }

      const buf = new Uint8Array(await file.arrayBuffer());
      const detectedMime = detectFileMime(buf);
      if (!detectedMime || !ALLOWED_MIME_TYPES.has(detectedMime)) {
        return json({ error: 'Only PDF, PNG, JPEG, or WebP files are allowed' }, 400);
      }
      if (detectedMime.startsWith('image/') && file.size > MAX_IMAGE_BYTES) {
        return json({ error: 'Images must be 5 MB or smaller' }, 400);
      }

      const id = randomId(detectedMime === 'application/pdf' ? 'pdf' : 'img');
      const ext =
        detectedMime === 'application/pdf'
          ? 'pdf'
          : detectedMime === 'image/png'
            ? 'png'
            : detectedMime === 'image/webp'
              ? 'webp'
              : 'jpg';
      const r2Key = `${detectedMime === 'application/pdf' ? 'pdfs' : 'images'}/${id}.${ext}`;
      const safeName = sanitizeFileName(file.name);
      const createdAt = new Date().toISOString();

      await env.FILES.put(r2Key, buf, {
        httpMetadata: { contentType: detectedMime },
      });

      await db
        .prepare(
          'INSERT INTO files_meta (id, r2_key, file_name, content_type, size_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .bind(id, r2Key, safeName, detectedMime, file.size, createdAt)
        .run();

      return json(
        {
          id,
          fileName: safeName,
          sizeBytes: file.size,
          contentType: detectedMime,
          uploadedAt: createdAt.slice(0, 10),
          url: `/api/files/${id}`,
        },
        201
      );
    }

    // ── ADMIN: Delete file from R2 ──────────────────────────────────────
    if (method === 'DELETE' && segments[0] === 'admin' && segments[1] === 'files' && segments[2]) {
      const fileId = segments[2];
      if (!SAFE_ID_RE.test(fileId)) return json({ error: 'Invalid file id' }, 400);
      const meta = await db
        .prepare('SELECT r2_key FROM files_meta WHERE id = ?')
        .bind(fileId)
        .first<{ r2_key: string }>();
      if (meta && env.FILES) {
        await env.FILES.delete(meta.r2_key);
      }
      await db.prepare('DELETE FROM files_meta WHERE id = ?').bind(fileId).run();
      return json({ ok: true });
    }

    // ── ADMIN: Reset site data & clear uploaded files ───────────────────
    if (method === 'POST' && route === '/admin/reset') {
      const allFiles = await db
        .prepare('SELECT r2_key FROM files_meta')
        .all<{ r2_key: string }>();
      if (env.FILES && (allFiles.results ?? []).length > 0) {
        const keys = (allFiles.results ?? []).map((r) => r.r2_key);
        await env.FILES.delete(keys);
      }
      await db.prepare('DELETE FROM files_meta').run();
      await db.prepare('DELETE FROM site_state WHERE id = ?').bind('main').run();
      return json({ ok: true });
    }

    return json({ error: 'Not found' }, 404);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown';
    console.error('Cloudflare API error:', msg);
    if (msg.toLowerCase().includes('no such table')) {
      schemaInitialized = false;
      return json(
        { error: 'Datenbank-Tabellen fehlen noch. Bitte Seite neu laden oder schema.sql in D1 ausführen.' },
        500
      );
    }
    return json({ error: 'Serverfehler beim Speichern. Bitte prüfe die D1-Verbindung in Cloudflare.' }, 500);
  }
}
