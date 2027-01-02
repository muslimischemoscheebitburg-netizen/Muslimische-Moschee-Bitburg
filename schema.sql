-- Bitburger Moschee — Cloudflare D1 Database Schema
-- Ausführen mit:
--   npx wrangler d1 execute bitburger-moschee-db --remote --file=./schema.sql
--   (oder lokal: npx wrangler d1 execute bitburger-moschee-db --local --file=./schema.sql)

-- Gesamter öffentlicher Seiteninhalt (Texte, Design, Khutba, Monats-PDF-Infos, Dokumente, Termine, Medien-Links)
CREATE TABLE IF NOT EXISTS site_state (
  id TEXT PRIMARY KEY,
  json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Admin-Passwort-Hashes (gesalzen mit PBKDF2-SHA256)
CREATE TABLE IF NOT EXISTS admin_auth (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  step1_salt TEXT NOT NULL,
  step1_hash TEXT NOT NULL,
  step2_salt TEXT NOT NULL,
  step2_hash TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Server-seitige Admin-Sessions (nur SHA-256-Hash des Tokens gespeichert)
CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('challenge', 'session')),
  display_name TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  step2_verified INTEGER NOT NULL DEFAULT 0,
  last_seen_at INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

-- Schutz gegen Passwort-Brute-Force
CREATE TABLE IF NOT EXISTS auth_attempts (
  ip_key TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

-- Metadaten für in Cloudflare R2 gespeicherte PDFs und Bilder
CREATE TABLE IF NOT EXISTS files_meta (
  id TEXT PRIMARY KEY,
  r2_key TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

-- Private Kontaktanfragen (nur für angemeldete Admins sichtbar)
CREATE TABLE IF NOT EXISTS inquiries (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  created_at TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0
);

-- Veranstaltungs-Anmeldungen (öffentlich nur Anzahl sichtbar, Namen/E-Mails nur im Admin)
CREATE TABLE IF NOT EXISTS rsvps (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  guests INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rsvps_event_id ON rsvps(event_id);
CREATE INDEX IF NOT EXISTS idx_inquiries_created_at ON inquiries(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON admin_sessions(expires_at);

-- Web Push (Hintergrund-Benachrichtigungen auch bei geschlossener App)
CREATE TABLE IF NOT EXISTS push_vapid (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  public_key TEXT NOT NULL,
  private_jwk TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  lang TEXT NOT NULL DEFAULT 'de',
  lead_minutes INTEGER NOT NULL DEFAULT 5,
  notify_at_exact INTEGER NOT NULL DEFAULT 1,
  prayers_json TEXT NOT NULL,
  play_sound INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS push_sent_log (
  sent_key TEXT PRIMARY KEY,
  sent_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_push_sent_at ON push_sent_log(sent_at);
