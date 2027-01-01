# Bitburger Moschee — Deployment auf Cloudflare Pages (.pages.dev)

Diese Web-App ist vollständig als **installierbare PWA (Progressive Web App)** für **Cloudflare Pages** optimiert:
- **Statische Dateien & PDFs (unbegrenzt kostenlos):** HTML, CSS, JS, Icons, Service Worker, Audio (`adhan.mp3` von Saad Al-Ghamdi) und alle PDFs (max. 25 MB pro Datei) werden direkt über das weltweite Cloudflare Pages CDN ausgeliefert.
- **Pages Functions nur für `/api/*`:** Durch `public/_routes.json` laufen statische Dateien **niemals** durch Functions — nur der sichere Admin-Login (und optionale D1/R2-Endpunkte) nutzt Pages Functions.
- **Keine Passwörter im Frontend-Code:** Alle Admin-Passwörter werden ausschließlich serverseitig über **Cloudflare Secrets** geprüft.
- **Echter Offline-Kaltstart:** Beim `npm run build` trägt Vite automatisch eine eindeutige Build-Version und alle Core-Dateien (inkl. App-Shell, Icons und den beiden offiziellen PDFs) in `dist/sw.js` ein.

---

## Ordner- & Architektur-Übersicht

```text
/
├── public/
│   ├── manifest.json         # PWA-Manifest (Deutsch/EN/AR, standalone)
│   ├── sw.js                 # Service Worker (Build-Version, Offline-Kaltstart, Cache-Purge)
│   ├── _routes.json          # Nur /api/* geht an Pages Functions; Rest = gratis CDN
│   ├── _headers              # Cache-Control & Sicherheitsheader
│   ├── pwa-192x192.png       # Android-Icon (any)
│   ├── pwa-512x512.png       # Android-Icon (any)
│   ├── pwa-maskable-512x512.png # Maskable Icon mit Safe-Zone
│   ├── apple-touch-icon.png  # iOS Home-Screen Icon (180x180 PNG)
│   ├── audio/                # Lokale Adhan-MP3s (Saad Al-Ghamdi + Fajr)
│   └── pdfs/                 # Statische Gebetspläne (max. 25 MB pro PDF)
├── functions/
│   └── api/
│       ├── [[path]].ts       # Pages Function: Admin-Login (Secrets + HMAC-Cookie) & optional D1/R2
│       └── webPush.ts        # Web-Push-Hilfsfunktionen
├── src/
│   ├── App.tsx               # Startseite, Offline-Mirror, Cache-Purge nach Admin-Änderung
│   ├── main.tsx              # SW-Registrierung + automatisches Update bei neuem Deploy
│   ├── components/           # Header, Live-Gebetstafel, PDF-Bereich, Suche/Admin-Login, Admin-Dashboard
│   ├── i18n/translations.ts  # Deutsch, Englisch & Arabisch (inkl. RTL)
│   └── utils/storage.ts      # Lokaler Offline-Cache (KEINE Passwörter/Hashes!)
└── vite.config.ts            # Injiziert automatisch Build-Hash & Precache-Liste in dist/sw.js
```

---

## Schritt 1: Kurze kostenlose Adresse bei Cloudflare Pages sichern

1. Öffne das **Cloudflare Dashboard** → **Workers & Pages** → **Create** → Reiter **Pages** → **Connect to Git**.
2. Wähle dein GitHub-Repository.
3. **Wichtig für die kurze Adresse:** Trage bei **Project name** einen möglichst kurzen Namen ein, z. B.:
   - **`moschee-bitburg`** → ergibt **`https://moschee-bitburg.pages.dev`**
   - *(Falls schon vergeben, z. B. `bitburg-moschee` → `https://bitburg-moschee.pages.dev`)*
   - Den Projektnamen wählst du direkt beim ersten Anlegen — er bestimmt automatisch deine `.pages.dev`-Adresse (viel kürzer als eine `.workers.dev`-Adresse).
4. Build-Einstellungen eintragen:
   - **Framework preset:** `Vite`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
5. **Save and Deploy** klicken.

---

## Schritt 2: Admin-Passwörter sicher als Secrets hinterlegen

Im Cloudflare Pages-Projekt → **Settings** → **Environment variables** → **Add variable** (unbedingt Typ **Encrypt / Secret** aktivieren!):

- `ADMIN_STEP1_PASSWORD` = geheimes Wort für das **Suchfeld** (Stufe 1)
- `ADMIN_STEP2_PASSWORD` = zweites Passwort für das **Admin-Fenster** (Stufe 2)
- *(Optional)* `SESSION_SECRET` = langer Zufallstext zum Signieren der HttpOnly-Session-Cookies

Nach dem Speichern einmal **Retry deployment** (oder neuen Push) ausführen.

> **Wichtig:** Normale Besucher melden sich nie an. Nur der Admin gibt im **Such-Button** sein Stufe-1-Wort ein, danach öffnet sich die Passwortabfrage für Stufe 2. Die Prüfung läuft zu 100 % serverseitig in `functions/api/[[path]].ts`.

---

## Schritt 3 (Optional): Datenbank (D1) & Datei-Speicher (R2) verbinden

Auch **ohne** D1/R2 funktionieren Startseite, Offline-Gebetszeiten, PDF-Downloads, Saad Al-Ghamdi Adhan und der sichere Admin-Login über Secrets sofort.

Wenn Änderungen im Admin-Dashboard **dauerhaft zentral für alle Besucher** gespeichert werden sollen:
1. Unter **Settings → Bindings → Add → D1 database**: Variable **`db`**, Datenbank `bitburger-moschee-db` (einmal `schema.sql` ausführen).
2. Unter **Settings → Bindings → Add → R2 bucket**: Variable **`FILES`**, Bucket `bitburger-moschee-files`.
3. Danach neu deployen.

---

## Update- & Cache-Strategie

- **Bei jedem neuen Deploy** erzeugt `vite.config.ts` automatisch einen neuen `CACHE_VERSION`-Hash in `dist/sw.js`.
- Sobald ein Smartphone wieder online ist, lädt `sw.js` die neue Version, **löscht alle alten Caches** (`activate`) und aktiviert sich sofort (`skipWaiting` + `clients.claim`).
- **HTML & PDFs** nutzen *Network-First* (immer aktuell wenn online, offline lesbar ohne Internet).
- **Hashed `/assets/*`** nutzen *Cache-First* mit `immutable`-Header (blitzschneller Kaltstart ohne Internet).
- **Admin-Änderungen** werden live gespeichert, im Browser für den Offline-Modus gespiegelt und senden `PURGE_CONTENT_CACHE` an den Service Worker.
