// Zero-dependency Web Push (RFC 8291 aes128gcm + RFC 8292 VAPID ES256)
// and scheduled prayer notification dispatcher for Cloudflare Workers + D1.
import { CalculationMethod, Coordinates, Madhab, PrayerTimes } from 'adhan';
import {
  berlinLocalTimeToDate,
  getOfficialTimesForDate,
} from '../../src/data/prayerTimes2027';

export interface PushD1PreparedStatement {
  bind(...values: unknown[]): PushD1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  run(): Promise<{ success: boolean; meta?: { changes?: number } }>;
}

export interface PushD1Database {
  prepare(query: string): PushD1PreparedStatement;
}

export interface PushEnv {
  db?: PushD1Database;
  DB?: PushD1Database;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}

export type PrayerKey = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';
export const PRAYER_KEYS: PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
export type PushLang = 'de' | 'en' | 'ar';

export interface VapidKeypair {
  publicKey: string; // base64url uncompressed 65-byte P-256 point
  privateKey: CryptoKey;
  subject: string;
}

export interface PushSubscriptionRecord {
  endpoint: string;
  p256dh: string;
  auth: string;
  lang: PushLang;
  leadMinutes: 0 | 5 | 10 | 15;
  notifyAtExact: boolean;
  prayers: Record<PrayerKey, boolean>;
  playSound: boolean;
}

export interface PushPayload {
  title: string;
  body: string;
  tag: string;
  url?: string;
  playSound?: boolean;
  prayerKey?: PrayerKey | 'test';
  kind?: 'pre' | 'exact' | 'test';
}

const BITBURG_COORDS = new Coordinates(49.9675, 6.526);
const DEFAULT_VAPID_SUBJECT = 'mailto:muslimische.moschee.bitburg@gmail.com';
const SENT_LOG_RETENTION_MS = 48 * 60 * 60 * 1000;

export const PUSH_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS push_vapid (id INTEGER PRIMARY KEY CHECK (id = 1), public_key TEXT NOT NULL, private_jwk TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS push_subscriptions (endpoint TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL, lang TEXT NOT NULL DEFAULT 'de', lead_minutes INTEGER NOT NULL DEFAULT 5, notify_at_exact INTEGER NOT NULL DEFAULT 1, prayers_json TEXT NOT NULL, play_sound INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS push_sent_log (sent_key TEXT PRIMARY KEY, sent_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_push_sent_at ON push_sent_log(sent_at)`,
];

export const PUSH_COPY: Record<
  PushLang,
  {
    prayers: Record<PrayerKey, string>;
    preTitle: (prayer: string) => string;
    preBody: (prayer: string, mins: number) => string;
    exactTitle: (prayer: string) => string;
    exactBody: (prayer: string) => string;
    testTitle: string;
    testBody: string;
  }
> = {
  de: {
    prayers: { fajr: 'Fajr', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha' },
    preTitle: (p) => `Gleich ist ${p}`,
    preBody: (p, m) => `In ${m} Minuten beginnt das ${p}-Gebet (Bitburger Moschee).`,
    exactTitle: (p) => `Zeit für ${p}`,
    exactBody: (p) => `Es ist jetzt Zeit für das ${p}-Gebet (Bitburger Moschee).`,
    testTitle: 'Bitburger Moschee — Push aktiv',
    testBody: 'Test erfolgreich: Du erhältst Gebets-Benachrichtigungen auch bei geschlossener App.',
  },
  en: {
    prayers: { fajr: 'Fajr', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha' },
    preTitle: (p) => `${p} starts soon`,
    preBody: (p, m) => `${p} prayer begins in ${m} minutes (Bitburg Mosque).`,
    exactTitle: (p) => `Time for ${p}`,
    exactBody: (p) => `It is now time for ${p} prayer (Bitburg Mosque).`,
    testTitle: 'Bitburg Mosque — Push active',
    testBody: 'Test successful: You will receive prayer notifications even when the app is closed.',
  },
  ar: {
    prayers: { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' },
    preTitle: (p) => `اقتربت صلاة ${p}`,
    preBody: (p, m) => `تبدأ صلاة ${p} بعد ${m} دقائق (مسجد بيتبورغ).`,
    exactTitle: (p) => `حان وقت صلاة ${p}`,
    exactBody: (p) => `حان الآن وقت صلاة ${p} (مسجد بيتبورغ).`,
    testTitle: 'مسجد بيتبورغ — الإشعارات مفعّلة',
    testBody: 'نجح الاختبار: ستصلك إشعارات الصلاة حتى عندما يكون التطبيق مغلقًا.',
  },
};

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlDecode(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function hmacSha256(keyBytes: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(keyBytes),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, toArrayBuffer(data));
  return new Uint8Array(sig);
}

async function hkdfExtractAndExpandOne(
  salt: Uint8Array,
  ikm: Uint8Array,
  info: Uint8Array,
  length: number
): Promise<Uint8Array> {
  const prk = await hmacSha256(salt, ikm);
  const t1 = await hmacSha256(prk, concatBytes(info, new Uint8Array([0x01])));
  return t1.slice(0, length);
}

async function sha256ShortHex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest).slice(0, 10))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function getOrCreateVapidKeys(db: PushD1Database, env: PushEnv): Promise<VapidKeypair> {
  const subject = (env.VAPID_SUBJECT ?? '').trim() || DEFAULT_VAPID_SUBJECT;

  // Allow optional Cloudflare Secrets override
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
    const pubRaw = base64UrlDecode(env.VAPID_PUBLIC_KEY.trim());
    const dRaw = env.VAPID_PRIVATE_KEY.trim();
    const x = base64UrlEncode(pubRaw.slice(1, 33));
    const y = base64UrlEncode(pubRaw.slice(33, 65));
    const jwk: JsonWebKey = {
      kty: 'EC',
      crv: 'P-256',
      x,
      y,
      d: dRaw,
      ext: true,
      key_ops: ['sign'],
    };
    const privateKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign']
    );
    return { publicKey: env.VAPID_PUBLIC_KEY.trim(), privateKey, subject };
  }

  const existing = await db
    .prepare('SELECT public_key, private_jwk FROM push_vapid WHERE id = 1')
    .first<{ public_key: string; private_jwk: string }>();

  if (existing?.public_key && existing?.private_jwk) {
    const jwk = JSON.parse(existing.private_jwk) as JsonWebKey;
    const privateKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign']
    );
    return { publicKey: existing.public_key, privateKey, subject };
  }

  // Generate a fresh P-256 VAPID keypair once and store in D1
  const kp = (await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  )) as CryptoKeyPair;

  const publicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const publicKey = base64UrlEncode(publicRaw);
  const privateJwk = JSON.stringify(await crypto.subtle.exportKey('jwk', kp.privateKey));

  await db
    .prepare(
      'INSERT OR IGNORE INTO push_vapid (id, public_key, private_jwk, created_at) VALUES (1, ?, ?, ?)'
    )
    .bind(publicKey, privateJwk, new Date().toISOString())
    .run();

  // Re-read in case of concurrent first request
  const stored = await db
    .prepare('SELECT public_key, private_jwk FROM push_vapid WHERE id = 1')
    .first<{ public_key: string; private_jwk: string }>();

  if (stored?.public_key && stored?.private_jwk) {
    const jwk = JSON.parse(stored.private_jwk) as JsonWebKey;
    const privateKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign']
    );
    return { publicKey: stored.public_key, privateKey, subject };
  }

  return { publicKey, privateKey: kp.privateKey, subject };
}

export async function createVapidAuthorizationHeader(
  endpoint: string,
  vapid: VapidKeypair
): Promise<string> {
  const origin = new URL(endpoint).origin;
  const exp = Math.floor(Date.now() / 1000) + 12 * 60 * 60;
  const headerB64 = base64UrlEncode(new TextEncoder().encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claimsB64 = base64UrlEncode(
    new TextEncoder().encode(JSON.stringify({ aud: origin, exp, sub: vapid.subject }))
  );
  const signingInput = `${headerB64}.${claimsB64}`;
  const sigBuf = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    vapid.privateKey,
    toArrayBuffer(new TextEncoder().encode(signingInput))
  );
  const jwt = `${signingInput}.${base64UrlEncode(new Uint8Array(sigBuf))}`;
  return `vapid t=${jwt}, k=${vapid.publicKey}`;
}

export async function encryptWebPushPayload(
  plaintext: Uint8Array,
  p256dhBase64Url: string,
  authBase64Url: string
): Promise<Uint8Array> {
  const uaPublicBytes = base64UrlDecode(p256dhBase64Url);
  const authSecret = base64UrlDecode(authBase64Url);
  if (uaPublicBytes.length !== 65 || uaPublicBytes[0] !== 0x04) {
    throw new Error('Invalid p256dh public key');
  }
  if (authSecret.length < 16) {
    throw new Error('Invalid auth secret');
  }

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(uaPublicBytes),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const asKeyPair = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  )) as CryptoKeyPair;

  const asPublicBytes = new Uint8Array(await crypto.subtle.exportKey('raw', asKeyPair.publicKey));
  const sharedSecretBuf = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: uaPublicKey },
    asKeyPair.privateKey,
    256
  );
  const sharedSecret = new Uint8Array(sharedSecretBuf);

  const encoder = new TextEncoder();
  const keyInfo = concatBytes(
    encoder.encode('WebPush: info\0'),
    uaPublicBytes,
    asPublicBytes
  );
  const ikm = await hkdfExtractAndExpandOne(authSecret, sharedSecret, keyInfo, 32);

  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);

  const cek = await hkdfExtractAndExpandOne(
    salt,
    ikm,
    encoder.encode('Content-Encoding: aes128gcm\0'),
    16
  );
  const nonce = await hkdfExtractAndExpandOne(
    salt,
    ikm,
    encoder.encode('Content-Encoding: nonce\0'),
    12
  );

  const paddedPlaintext = concatBytes(plaintext, new Uint8Array([0x02]));
  const aesKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(cek),
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );

  const ciphertextBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(nonce), tagLength: 128 },
    aesKey,
    toArrayBuffer(paddedPlaintext)
  );

  const rsBytes = new Uint8Array(4);
  new DataView(rsBytes.buffer).setUint32(0, 4096, false);

  return concatBytes(
    salt,
    rsBytes,
    new Uint8Array([asPublicBytes.length]),
    asPublicBytes,
    new Uint8Array(ciphertextBuf)
  );
}

export async function sendWebPushNotification(
  sub: { endpoint: string; p256dh: string; auth: string },
  payload: PushPayload,
  vapid: VapidKeypair
): Promise<{ ok: boolean; status: number; gone: boolean }> {
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const body = await encryptWebPushPayload(plaintext, sub.p256dh, sub.auth);
  const authHeader = await createVapidAuthorizationHeader(sub.endpoint, vapid);

  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'aes128gcm',
      TTL: '600',
      Urgency: 'high',
    },
    body: toArrayBuffer(body),
  });

  return {
    ok: res.ok,
    status: res.status,
    gone: res.status === 404 || res.status === 410,
  };
}

export function isValidPushEndpoint(endpoint: string): boolean {
  if (!endpoint || endpoint.length > 1000) return false;
  try {
    const parsed = new URL(endpoint);
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

export function formatBerlinDateKey(date: Date): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Berlin',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback below
  }
  return date.toISOString().slice(0, 10);
}

function getBerlinCalendarDate(date: Date): Date {
  const parts = formatBerlinDateKey(date).split('-').map((n) => parseInt(n, 10));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }
  return date;
}

export function computeBitburgPrayerTimes(date: Date): Record<PrayerKey, Date> {
  const dateKey = formatBerlinDateKey(date);
  const official = getOfficialTimesForDate(dateKey);
  if (official) {
    // Official format: [fajr, shuruk, dhuhr, asr, maghrib, isha]
    return {
      fajr: berlinLocalTimeToDate(dateKey, official[0]),
      dhuhr: berlinLocalTimeToDate(dateKey, official[2]),
      asr: berlinLocalTimeToDate(dateKey, official[3]),
      maghrib: berlinLocalTimeToDate(dateKey, official[4]),
      isha: berlinLocalTimeToDate(dateKey, official[5]),
    };
  }
  const params = CalculationMethod.MuslimWorldLeague();
  params.madhab = Madhab.Shafi;
  const pt = new PrayerTimes(BITBURG_COORDS, getBerlinCalendarDate(date), params);
  return {
    fajr: pt.fajr,
    dhuhr: pt.dhuhr,
    asr: pt.asr,
    maghrib: pt.maghrib,
    isha: pt.isha,
  };
}

interface SubRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  lang: string;
  lead_minutes: number;
  notify_at_exact: number;
  prayers_json: string;
  play_sound: number;
}

function parsePrayersMap(jsonText: string): Record<PrayerKey, boolean> {
  const defaults: Record<PrayerKey, boolean> = {
    fajr: true,
    dhuhr: true,
    asr: true,
    maghrib: true,
    isha: true,
  };
  try {
    const parsed = JSON.parse(jsonText) as Partial<Record<PrayerKey, boolean>>;
    return {
      fajr: parsed.fajr !== false,
      dhuhr: parsed.dhuhr !== false,
      asr: parsed.asr !== false,
      maghrib: parsed.maghrib !== false,
      isha: parsed.isha !== false,
    };
  } catch {
    return defaults;
  }
}

export async function dispatchScheduledPrayerPushes(env: PushEnv): Promise<{
  checked: number;
  sent: number;
  removed: number;
}> {
  const db = env.db ?? env.DB;
  if (!db) return { checked: 0, sent: 0, removed: 0 };

  for (const sql of PUSH_SCHEMA_STATEMENTS) {
    await db.prepare(sql).run();
  }

  const now = Date.now();
  const dateKey = formatBerlinDateKey(new Date(now));
  const times = computeBitburgPrayerTimes(new Date(now));

  // Quick exit if no prayer window is active right now
  const activeEvents: Array<{ key: PrayerKey; kind: 'pre' | 'exact'; lead: number; timeMs: number }> = [];
  for (const key of PRAYER_KEYS) {
    const tMs = times[key].getTime();
    if (now >= tMs && now < tMs + 95000) {
      activeEvents.push({ key, kind: 'exact', lead: 0, timeMs: tMs });
    }
    for (const lead of [5, 10, 15]) {
      const preMs = tMs - lead * 60000;
      if (now >= preMs && now < preMs + 95000) {
        activeEvents.push({ key, kind: 'pre', lead, timeMs: preMs });
      }
    }
  }

  // Periodically prune old sent log entries even when idle
  if (new Date(now).getUTCMinutes() === 0) {
    await db.prepare('DELETE FROM push_sent_log WHERE sent_at < ?').bind(now - SENT_LOG_RETENTION_MS).run();
  }

  if (activeEvents.length === 0) {
    return { checked: 0, sent: 0, removed: 0 };
  }

  const subsRes = await db
    .prepare(
      'SELECT endpoint, p256dh, auth, lang, lead_minutes, notify_at_exact, prayers_json, play_sound FROM push_subscriptions'
    )
    .all<SubRow>();

  const rows = subsRes.results ?? [];
  if (rows.length === 0) {
    return { checked: 0, sent: 0, removed: 0 };
  }

  const vapid = await getOrCreateVapidKeys(db, env);
  let sent = 0;
  let removed = 0;

  await Promise.allSettled(
    rows.map(async (row) => {
      const lang: PushLang = row.lang === 'en' || row.lang === 'ar' ? row.lang : 'de';
      const copy = PUSH_COPY[lang];
      const prayers = parsePrayersMap(row.prayers_json);
      const endpointHash = await sha256ShortHex(row.endpoint);

      for (const ev of activeEvents) {
        if (!prayers[ev.key]) continue;
        if (ev.kind === 'exact' && !row.notify_at_exact) continue;
        if (ev.kind === 'pre' && Number(row.lead_minutes) !== ev.lead) continue;

        const sentKey = `${dateKey}:${endpointHash}:${ev.key}:${ev.kind}:${ev.lead}`;
        const insertRes = await db
          .prepare('INSERT OR IGNORE INTO push_sent_log (sent_key, sent_at) VALUES (?, ?)')
          .bind(sentKey, now)
          .run();

        if (insertRes.meta && insertRes.meta.changes === 0) continue;

        const label = copy.prayers[ev.key];
        const payload: PushPayload = {
          title: ev.kind === 'pre' ? copy.preTitle(label) : copy.exactTitle(label),
          body: ev.kind === 'pre' ? copy.preBody(label, ev.lead) : copy.exactBody(label),
          tag: `prayer-${dateKey}-${ev.key}-${ev.kind}`,
          url: '/#erinnerungen',
          playSound: Boolean(row.play_sound),
          prayerKey: ev.key,
          kind: ev.kind,
        };

        try {
          const result = await sendWebPushNotification(
            { endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth },
            payload,
            vapid
          );
          if (result.ok) {
            sent++;
          } else if (result.gone) {
            await db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(row.endpoint).run();
            removed++;
          }
        } catch (err) {
          console.error('Web Push send error:', err instanceof Error ? err.message : 'unknown');
        }
      }
    })
  );

  return { checked: rows.length, sent, removed };
}
