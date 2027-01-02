import { ContactInquiry, EventRsvp, MosqueSiteData, PdfAttachment } from '../types';
import { getBinaryFile } from './storage';
import {
  hasNativeDownloadBridge,
  isNativeAndroidOffline,
  saveBase64ToAndroidDownloads,
  saveBundledAssetToAndroidDownloads,
} from './nativeAdhan';

export type AuthMode = 'env' | 'db' | 'setup';

export interface BackendStatus {
  online: boolean;
  hasDb: boolean;
  hasR2: boolean;
  authMode: AuthMode;
  authUpdatedAt: string | null;
}

// Keep admin session token ONLY in JS memory (never in localStorage/sessionStorage)
let adminToken: string | null = null;

export function setAdminToken(token: string | null): void {
  adminToken = token;
}

export function getAdminToken(): string | null {
  return adminToken;
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'bitburger-admin',
    ...(extra ?? {}),
  };
  if (adminToken) {
    headers.Authorization = `Bearer ${adminToken}`;
  }
  return headers;
}

export type SessionCheckResult = 'authenticated' | 'unauthenticated' | 'offline';

export interface AdminSessionStatus {
  state: SessionCheckResult;
  adminName?: string;
  sessionId?: string;
}

export interface ActiveAdminSession {
  id: string;
  name: string;
  device: string;
  createdAt: number;
  lastSeenAt: number;
  isCurrent: boolean;
}

export async function apiCheckAdminSession(): Promise<SessionCheckResult> {
  const res = await apiGetAdminSessionStatus();
  return res.state;
}

export async function apiGetAdminSessionStatus(): Promise<AdminSessionStatus> {
  try {
    const res = await fetch('/api/auth/session', {
      headers: authHeaders(),
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) return { state: 'offline' };
    const json = (await res.json()) as {
      authenticated?: boolean;
      adminName?: string;
      sessionId?: string;
    };
    if (!json.authenticated) return { state: 'unauthenticated' };
    return {
      state: 'authenticated',
      adminName: json.adminName ?? '',
      sessionId: json.sessionId ?? '',
    };
  } catch {
    return { state: 'offline' };
  }
}

export async function checkCloudflareStatus(): Promise<BackendStatus> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3000);
    const res = await fetch('/api/health', {
      signal: controller.signal,
      cache: 'no-store',
    });
    window.clearTimeout(timer);
    if (!res.ok) {
      return { online: false, hasDb: false, hasR2: false, authMode: 'setup', authUpdatedAt: null };
    }
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return { online: false, hasDb: false, hasR2: false, authMode: 'setup', authUpdatedAt: null };
    }
    const health = (await res.json()) as {
      ok?: boolean;
      backend?: string;
      hasDb?: boolean;
      hasR2?: boolean;
    };
    if (!health.ok || health.backend !== 'cloudflare') {
      return {
        online: false,
        hasDb: false,
        hasR2: false,
        authMode: 'setup',
        authUpdatedAt: null,
      };
    }

    const authRes = await fetch('/api/auth/status', { cache: 'no-store' });
    let authMode: AuthMode = 'setup';
    let authUpdatedAt: string | null = null;
    if (authRes.ok) {
      const authJson = (await authRes.json()) as { mode?: AuthMode; updatedAt?: string | null };
      if (authJson.mode === 'env' || authJson.mode === 'db' || authJson.mode === 'setup') {
        authMode = authJson.mode;
      }
      authUpdatedAt = authJson.updatedAt ?? null;
    }

    return {
      online: true,
      hasDb: Boolean(health.hasDb),
      hasR2: Boolean(health.hasR2),
      authMode,
      authUpdatedAt,
    };
  } catch {
    return { online: false, hasDb: false, hasR2: false, authMode: 'setup', authUpdatedAt: null };
  }
}

export async function apiLoadPublicSite(): Promise<{
  site: MosqueSiteData | null;
  rsvpCounts: Record<string, number>;
}> {
  const res = await fetch('/api/site', { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to load site data');
  const json = (await res.json()) as {
    site: MosqueSiteData | null;
    rsvpCounts?: Record<string, number>;
  };
  return {
    site: json.site ?? null,
    rsvpCounts: json.rsvpCounts ?? {},
  };
}

export async function apiSubmitInquiry(input: {
  subject: string;
  name: string;
  email: string;
  phone?: string;
  message: string;
}): Promise<{ id: string; createdAt: string }> {
  const res = await fetch('/api/inquiries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error('Failed to submit inquiry');
  return (await res.json()) as { id: string; createdAt: string };
}

export async function apiSubmitRsvp(input: {
  eventId: string;
  name: string;
  email: string;
  guests: number;
}): Promise<{ id: string; createdAt: string; total: number }> {
  const res = await fetch('/api/rsvps', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error('Failed to submit RSVP');
  return (await res.json()) as { id: string; createdAt: string; total: number };
}

export async function apiCancelRsvp(eventId: string, email: string): Promise<{ total: number }> {
  const res = await fetch(`/api/rsvps/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) throw new Error('Failed to cancel RSVP');
  return (await res.json()) as { total: number };
}

export async function apiAuthBootstrap(
  step1Password: string,
  step2Password: string
): Promise<{ ok: boolean; token?: string; updatedAt?: string; error?: string }> {
  const res = await fetch('/api/auth/bootstrap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'bitburger-admin' },
    credentials: 'include',
    body: JSON.stringify({ step1Password, step2Password }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    token?: string;
    updatedAt?: string;
    error?: string;
  };
  if (res.ok && json.token) {
    setAdminToken(json.token);
    return { ok: true, token: json.token, updatedAt: json.updatedAt };
  }
  return { ok: false, error: json.error ?? 'Setup failed' };
}

export async function apiAuthStep1(
  password: string
): Promise<{ ok: boolean; challengeToken?: string; locked?: boolean; error?: string }> {
  try {
    const res = await fetch('/api/auth/step1', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'bitburger-admin' },
      credentials: 'include',
      body: JSON.stringify({ password }),
    });
    if (res.status === 429) return { ok: false, locked: true };
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      challengeToken?: string;
      error?: string;
    };
    if (!res.ok) return { ok: false, error: json.error ?? `HTTP ${res.status}` };
    return { ok: Boolean(json.ok), challengeToken: json.challengeToken };
  } catch {
    return { ok: false, error: 'NETWORK_ERROR' };
  }
}

export async function apiAuthStep2(
  challengeToken: string,
  password: string
): Promise<{
  ok: boolean;
  token?: string;
  needsName?: boolean;
  challengeToken?: string;
  locked?: boolean;
  expired?: boolean;
  error?: string;
}> {
  try {
    const res = await fetch('/api/auth/step2', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'bitburger-admin' },
      credentials: 'include',
      body: JSON.stringify({ challengeToken, password }),
    });
    if (res.status === 429) return { ok: false, locked: true };
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      token?: string;
      needsName?: boolean;
      challengeToken?: string;
      error?: string;
    };
    if (res.status === 401 && json.error === 'Challenge expired') {
      return { ok: false, expired: true, error: json.error };
    }
    if (res.status >= 500) {
      return { ok: false, error: json.error ?? `HTTP ${res.status}` };
    }
    if (!res.ok) return { ok: false };
    if (json.ok && json.token) {
      setAdminToken(json.token);
    }
    return {
      ok: Boolean(json.ok),
      token: json.token,
      needsName: Boolean(json.needsName),
      challengeToken: json.challengeToken,
    };
  } catch {
    return { ok: false, error: 'NETWORK_ERROR' };
  }
}

export async function apiAuthCompleteLogin(
  challengeToken: string,
  displayName: string
): Promise<{
  ok: boolean;
  token?: string;
  adminName?: string;
  sessionId?: string;
  expired?: boolean;
  error?: string;
}> {
  try {
    const res = await fetch('/api/auth/complete-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'bitburger-admin' },
      credentials: 'include',
      body: JSON.stringify({ challengeToken, displayName }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      token?: string;
      adminName?: string;
      sessionId?: string;
      error?: string;
    };
    if (res.status === 401 && json.error === 'Challenge expired') {
      return { ok: false, expired: true, error: json.error };
    }
    if (!res.ok) return { ok: false, error: json.error ?? `HTTP ${res.status}` };
    if (json.ok && json.token) {
      setAdminToken(json.token);
    }
    return {
      ok: Boolean(json.ok),
      token: json.token,
      adminName: json.adminName,
      sessionId: json.sessionId,
    };
  } catch {
    return { ok: false, error: 'NETWORK_ERROR' };
  }
}

export async function apiAdminListSessions(): Promise<{
  sessions: ActiveAdminSession[];
  unauthorized?: boolean;
}> {
  const res = await fetch('/api/admin/sessions', {
    headers: authHeaders(),
    credentials: 'include',
    cache: 'no-store',
  });
  if (res.status === 401) return { sessions: [], unauthorized: true };
  if (!res.ok) throw new Error('Failed to load active sessions');
  const json = (await res.json()) as { sessions?: ActiveAdminSession[] };
  return { sessions: json.sessions ?? [] };
}

export async function apiAdminRevokeSession(
  sessionId: string
): Promise<{ ok: boolean; selfRevoked?: boolean; unauthorized?: boolean }> {
  const res = await fetch(`/api/admin/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
    headers: authHeaders(),
    credentials: 'include',
  });
  if (res.status === 401) return { ok: false, unauthorized: true };
  if (!res.ok) throw new Error('Failed to revoke session');
  const json = (await res.json()) as { ok?: boolean; selfRevoked?: boolean };
  return { ok: Boolean(json.ok), selfRevoked: Boolean(json.selfRevoked) };
}

export async function apiAuthLogout(): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: authHeaders(),
      credentials: 'include',
    });
  } catch {
    // ignore
  } finally {
    setAdminToken(null);
  }
}

export async function apiChangePasswords(input: {
  step1Password?: string;
  step2Password?: string;
}): Promise<{ ok: boolean; updatedAt?: string; error?: string }> {
  const res = await fetch('/api/auth/passwords', {
    method: 'PUT',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    credentials: 'include',
    body: JSON.stringify(input),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    updatedAt?: string;
    error?: string;
  };
  if (!res.ok) return { ok: false, error: json.error ?? 'Error' };
  return { ok: true, updatedAt: json.updatedAt };
}

export async function apiAdminLoadData(): Promise<{
  site: MosqueSiteData | null;
  inquiries: ContactInquiry[];
  rsvps: EventRsvp[];
}> {
  const res = await fetch('/api/admin/data', {
    headers: authHeaders(),
    credentials: 'include',
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('Unauthorized');
  return (await res.json()) as {
    site: MosqueSiteData | null;
    inquiries: ContactInquiry[];
    rsvps: EventRsvp[];
  };
}

export async function apiAdminSaveSite(site: MosqueSiteData): Promise<void> {
  const res = await fetch('/api/admin/site', {
    method: 'PUT',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    credentials: 'include',
    body: JSON.stringify({ site }),
  });
  if (res.status === 401) throw new Error('UNAUTHORIZED');
  if (!res.ok) throw new Error('Failed to save site');
}

export async function apiAdminToggleInquiry(id: string, resolved: boolean): Promise<void> {
  const res = await fetch(`/api/admin/inquiries/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    credentials: 'include',
    body: JSON.stringify({ resolved }),
  });
  if (!res.ok) throw new Error('Failed to update inquiry');
}

export async function apiAdminDeleteInquiry(id: string): Promise<void> {
  const res = await fetch(`/api/admin/inquiries/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders(),
    credentials: 'include',
  });
  if (!res.ok) throw new Error('Failed to delete inquiry');
}

export async function apiUploadFile(file: File): Promise<PdfAttachment> {
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch('/api/admin/files', {
    method: 'POST',
    headers: authHeaders(),
    credentials: 'include',
    body: fd,
  });
  if (!res.ok) throw new Error('Upload failed');
  const json = (await res.json()) as {
    id: string;
    fileName: string;
    sizeBytes: number;
    uploadedAt: string;
    url: string;
  };
  return {
    id: json.id,
    fileName: json.fileName,
    sizeBytes: json.sizeBytes,
    uploadedAt: json.uploadedAt,
    url: json.url,
  };
}

export async function apiDeleteFile(id: string): Promise<void> {
  try {
    await fetch(`/api/admin/files/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(),
      credentials: 'include',
    });
  } catch {
    // ignore
  }
}

export async function apiAdminReset(): Promise<void> {
  const res = await fetch('/api/admin/reset', {
    method: 'POST',
    headers: authHeaders(),
    credentials: 'include',
  });
  if (!res.ok) throw new Error('Reset failed');
}

export function isSafeHttpOrRelativeUrl(url?: string): boolean {
  if (!url) return false;
  if (url.startsWith('/api/files/') || url.startsWith('/pdfs/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getSafePaypalUrl(raw?: string): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    const isPaypal =
      host === 'paypal.com' ||
      host.endsWith('.paypal.com') ||
      host === 'paypal.me' ||
      host === 'www.paypal.me';
    return isPaypal ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export const DEFAULT_ANDROID_APK_URL =
  'https://github.com/muslimischemoscheebitburg-netizen/Muslimische-Moschee-Bitburg/releases/latest/download/Bitburger-Moschee.apk';

export function getSafeApkUrl(raw?: string): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && /\.apk($|\?)/i.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (!/\.apk$/i.test(parsed.pathname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Invalid data URL'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Read failed'));
    reader.readAsDataURL(blob);
  });
}

function triggerWebBlobDownload(blob: Blob, fileName: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = fileName;
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 15000);
}

/**
 * Downloads PDF reliably across Android APK WebView (online & offline via MediaStore / bundled APK assets),
 * PWA/Service Worker offline cache, iPhone Safari, and desktop browsers.
 */
export async function downloadPdfAttachment(pdf: PdfAttachment): Promise<boolean> {
  const safeName = (pdf.fileName || 'Bitburger_Moschee.pdf').trim();

  if (pdf.url && isSafeHttpOrRelativeUrl(pdf.url)) {
    const cleanUrl = pdf.url.split('#')[0];
    const isBundledStaticPdf = cleanUrl.startsWith('/pdfs/');
    const fetchUrl = cleanUrl.startsWith('/api/files/')
      ? `${cleanUrl}${cleanUrl.includes('?') ? '&' : '?'}download=1`
      : cleanUrl;

    // 1. Inside native Android APK: save directly into Android Downloads (MediaStore)
    if (hasNativeDownloadBridge()) {
      // If offline and this is a bundled official PDF, save straight from APK assets instantly
      if (isBundledStaticPdf && isNativeAndroidOffline()) {
        if (saveBundledAssetToAndroidDownloads(cleanUrl.slice(1), safeName)) {
          return true;
        }
      }

      try {
        const res = await fetch(fetchUrl, { cache: 'default' });
        if (res.ok) {
          const blob = await res.blob();
          if (blob.size > 0) {
            const b64 = await blobToBase64(blob);
            if (saveBase64ToAndroidDownloads(b64, 'application/pdf', safeName)) {
              return true;
            }
          }
        }
      } catch {
        // Offline or network failure — fall through to bundled APK asset or local IndexedDB
      }

      if (isBundledStaticPdf) {
        if (saveBundledAssetToAndroidDownloads(cleanUrl.slice(1), safeName)) {
          return true;
        }
      }

      // Check local IndexedDB backup before giving up
      const localBlob = await getBinaryFile(pdf.id);
      if (localBlob && localBlob.size > 0) {
        const b64 = await blobToBase64(localBlob);
        if (saveBase64ToAndroidDownloads(b64, 'application/pdf', safeName)) {
          return true;
        }
      }

      return false;
    }

    // 2. Web / iPhone Safari / Desktop: fetch blob (uses SW offline cache!) then trigger download
    try {
      const res = await fetch(fetchUrl, { cache: 'default' });
      if (res.ok) {
        const blob = await res.blob();
        if (blob.size > 0) {
          triggerWebBlobDownload(blob, safeName);
          return true;
        }
      }
    } catch {
      // Cross-origin or offline fallback
    }

    // Fallback: direct link (works for CORS-restricted external PDFs)
    const a = document.createElement('a');
    a.href = fetchUrl;
    a.download = safeName;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  }

  // 3. IndexedDB-only attachment (e.g. local preview mode)
  const blob = await getBinaryFile(pdf.id);
  if (!blob) return false;

  if (hasNativeDownloadBridge()) {
    try {
      const b64 = await blobToBase64(blob);
      return saveBase64ToAndroidDownloads(b64, 'application/pdf', safeName);
    } catch {
      return false;
    }
  }

  triggerWebBlobDownload(blob, safeName);
  return true;
}

// ── Background Web Push (works even when the web app / browser is closed) ──

export async function apiGetVapidPublicKey(): Promise<string | null> {
  try {
    const res = await fetch('/api/push/public-key', { cache: 'no-store' });
    if (!res.ok) return null;
    const json = (await res.json()) as { ok?: boolean; publicKey?: string };
    return json.ok && json.publicKey ? json.publicKey : null;
  } catch {
    return null;
  }
}

export async function apiSavePushSubscription(input: {
  subscription: PushSubscriptionJSON;
  lang: 'de' | 'en' | 'ar';
  leadMinutes: 0 | 5 | 10 | 15;
  notifyAtExact: boolean;
  playSound: boolean;
  prayers: Record<'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha', boolean>;
}): Promise<boolean> {
  try {
    const res = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function apiRemovePushSubscription(endpoint: string): Promise<boolean> {
  try {
    const res = await fetch('/api/push/unsubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function apiSendTestPush(input: {
  endpoint: string;
  lang: 'de' | 'en' | 'ar';
  playSound: boolean;
}): Promise<boolean> {
  try {
    const res = await fetch('/api/push/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    return res.ok;
  } catch {
    return false;
  }
}
