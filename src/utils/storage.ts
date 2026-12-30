import { AdminAuthHashes, KhutbaConfig, Lang, MosqueSiteData } from '../types';

const DB_NAME = 'bitburger_moschee_db_v3';
const DB_VERSION = 1;
const FILES_STORE = 'files';
const STATE_KEY = 'bitburger_moschee_site_v3';
const AUTH_KEY = 'bitburger_moschee_auth_v2';
const LANG_KEY = 'bitburger_moschee_lang_v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(FILES_STORE)) {
        db.createObjectStore(FILES_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveBinaryFile(id: string, blob: Blob): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(FILES_STORE, 'readwrite');
    tx.objectStore(FILES_STORE).put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getBinaryFile(id: string): Promise<Blob | null> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(FILES_STORE, 'readonly');
      const req = tx.objectStore(FILES_STORE).get(id);
      req.onsuccess = () => resolve((req.result as Blob) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteBinaryFile(id: string): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(FILES_STORE, 'readwrite');
      tx.objectStore(FILES_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function clearAllBinaryFiles(): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(FILES_STORE, 'readwrite');
      tx.objectStore(FILES_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function loadLang(): Lang {
  try {
    const saved = window.localStorage.getItem(LANG_KEY);
    if (saved === 'de' || saved === 'en' || saved === 'ar') return saved;
  } catch {
    // ignore
  }
  return 'de';
}

export function saveLang(lang: Lang): void {
  try {
    window.localStorage.setItem(LANG_KEY, lang);
  } catch {
    // ignore
  }
}

export function loadSiteData(fallback: MosqueSiteData): MosqueSiteData {
  try {
    const raw = window.localStorage.getItem(STATE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<MosqueSiteData>;
    const mergedMedia = { ...fallback.media, ...(parsed.media ?? {}) };
    if (mergedMedia.architectureImage === '/src/assets/images/moschee_architektur_detail_1798663703481.jpg') {
      mergedMedia.architectureImage = fallback.media.architectureImage;
    }
    return {
      overrides: { ...fallback.overrides, ...(parsed.overrides ?? {}) },
      design: { ...fallback.design, ...(parsed.design ?? {}) },
      media: mergedMedia,
      khutba: { ...fallback.khutba, ...(parsed.khutba ?? {}) },
      monthlyPdfs:
        Array.isArray(parsed.monthlyPdfs) && parsed.monthlyPdfs.length === 12
          ? parsed.monthlyPdfs
          : fallback.monthlyPdfs,
      documents: Array.isArray(parsed.documents) ? parsed.documents : fallback.documents,
      events: Array.isArray(parsed.events) ? parsed.events : fallback.events,
      rsvps: Array.isArray(parsed.rsvps) ? parsed.rsvps : [],
      inquiries: Array.isArray(parsed.inquiries) ? parsed.inquiries : [],
      donationPurposes:
        Array.isArray(parsed.donationPurposes) && parsed.donationPurposes.length > 0
          ? parsed.donationPurposes
          : fallback.donationPurposes,
    };
  } catch {
    return fallback;
  }
}

export function saveSiteData(data: MosqueSiteData): void {
  try {
    window.localStorage.setItem(STATE_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}

export async function sha256Hex(input: string): Promise<string> {
  const normalized = input.trim();
  const buf = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// Verified SHA-256 hashes for initial access (changeable inside Admin Dashboard)
const INITIAL_STEP1_HASH = '4eadc03703f082cb3509e37a32be95098055310f1a7815c1e2d8c6e66517d269'; // bitburg-admin
const INITIAL_STEP2_HASH = '124009a66c40840a15d861388ee787448b1d894ffb7924529be4760e4a5e8d7f'; // moschee2026

export function loadAuthHashes(): AdminAuthHashes {
  try {
    const raw = window.localStorage.getItem(AUTH_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AdminAuthHashes;
      if (parsed.step1Hash && parsed.step2Hash) return parsed;
    }
  } catch {
    // fallback below
  }
  return {
    step1Hash: INITIAL_STEP1_HASH,
    step2Hash: INITIAL_STEP2_HASH,
    updatedAt: '',
  };
}

export function saveAuthHashes(hashes: AdminAuthHashes): void {
  try {
    window.localStorage.setItem(AUTH_KEY, JSON.stringify(hashes));
  } catch {
    // ignore
  }
}

export function isBerlinSummerTime(date: Date = new Date()): boolean {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Europe/Berlin',
      timeZoneName: 'shortOffset',
    }).formatToParts(date);
    const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value ?? '';
    return tzPart.includes('+2');
  } catch {
    const jan = new Date(date.getFullYear(), 0, 1).getTimezoneOffset();
    const jul = new Date(date.getFullYear(), 6, 1).getTimezoneOffset();
    return Math.min(jan, jul) === date.getTimezoneOffset();
  }
}

export function getActiveKhutbaInfo(khutba: KhutbaConfig, date: Date = new Date()) {
  const autoSummer = isBerlinSummerTime(date);
  const isSummer =
    khutba.mode === 'summer' ? true : khutba.mode === 'winter' ? false : autoSummer;
  return {
    isSummer,
    activeTime: isSummer ? khutba.summerTime : khutba.winterTime,
    isAuto: khutba.mode === 'auto',
  };
}
