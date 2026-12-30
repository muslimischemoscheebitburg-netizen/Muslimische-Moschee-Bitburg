# Bitburger Moschee — Deployment auf Cloudflare (Pages + D1 + R2 + Domain)

Dieses Projekt ist vollständig vorbereitet für **Cloudflare Pages** mit:
- **Cloudflare D1** (SQL-Datenbank für alle Texte, Design, Dokumente, Termine, Anmeldungen & Kontaktanfragen)
- **Cloudflare R2** (Dateispeicher für die 12 Monats-PDFs, Dokument-PDFs & hochgeladene Fotos)
- **Eigene Domain** (z. B. `bitburger-moschee.de` über Cloudflare DNS)
- **Server-seitige Sicherheit** (zweistufiger Admin-Login mit PBKDF2-SHA256, Session-Tokens nur im Arbeitsspeicher, Schutz vor Brute-Force)

In der lokalen Vorschau ohne Cloudflare nutzt die Seite automatisch den Browser-Speicher als Fallback. Sobald sie auf Cloudflare mit **D1** und **R2** läuft, schaltet sie automatisch auf die echte Cloudflare-Datenbank um.

---

## Schritt 1: Datenbank (D1) & Dateispeicher (R2) anlegen

### Per Dashboard (einfachste Methode)
1. **Cloudflare Dashboard öffnen** → **Storage & Databases** → **D1 SQL Database** → **Create**
   - Name: `bitburger-moschee-db`
   - Danach unter **Console** den Inhalt der Datei `schema.sql` einfügen und ausführen.
2. **Storage & Databases** → **R2 Object Storage** → **Create bucket**
   - Name: `bitburger-moschee-files`

### Oder per Terminal (Wrangler CLI)
```bash
npx wrangler login
npx wrangler d1 create bitburger-moschee-db
# Erhaltene database_id in wrangler.toml eintragen
npm run cf:schema
npx wrangler r2 bucket create bitburger-moschee-files
```

---

## Schritt 2: Projekt bei Cloudflare hinzufügen (Workers Builds)

1. Lade diesen Code in ein **GitHub-Repository** hoch.
2. Im Cloudflare Dashboard → **Workers & Pages** → **Create** → **Connect to Git** (Workers Builds)
3. Repository auswählen und diese Einstellungen verwenden:
   - **Build command**: `bun run build` (oder `npm run build`)
   - **Deploy command**: `npx wrangler deploy`
4. **Save and Deploy** klicken – durch `worker/index.ts` und `wrangler.toml` funktioniert das direkt ohne Fehler!

*(Alternativ direkt per Terminal: `npm run cf:deploy`)*

---

## Schritt 3: D1 & R2 mit dem Worker-Projekt verbinden

Im Cloudflare Dashboard → dein Worker-Projekt → **Settings** → **Bindings**:
1. **Add** → **D1 database**:
   - Variable name: **`DB`** (genau so!)
   - D1 database: `bitburger-moschee-db`
2. **Add** → **R2 bucket**:
   - Variable name: **`FILES`** (genau so!)
   - R2 bucket: `bitburger-moschee-files`
3. Danach einmal **Retry deployment** (oder neuen Push) ausführen, damit die Bindings aktiv sind.

---

## Schritt 4: Admin-Passwörter einrichten (2 Möglichkeiten)

**Option A — Direkt beim ersten Besuch (einfach):**
- Öffne deine deployed Cloudflare-Seite und klicke auf **Suche**.
- Du siehst oben den Hinweis zur Ersteinrichtung und legst einmalig beide Admin-Passwörter fest (Stufe 1 für **Suche**, Stufe 2 für das **Admin-Fenster**). Sie werden verschlüsselt in D1 gespeichert und lassen sich danach jederzeit im Admin-Dashboard ändern.

**Option B — Als verschlüsselte Cloudflare Secrets (empfohlen für maximale Kontrolle):**
- Unter **Settings** → **Environment variables** (Typ **Encrypted / Secret**):
  - `ADMIN_STEP1_PASSWORD` = dein erstes Passwort
  - `ADMIN_STEP2_PASSWORD` = dein zweites Passwort
- Wenn diese beiden Secrets gesetzt sind, überschreiben sie die Datenbank-Passwörter automatisch.

---

## Schritt 5: Eigene Domain verbinden

1. Im Cloudflare Pages-Projekt → **Custom domains** → **Set up a custom domain**
2. Deine Domain eingeben (z. B. `bitburger-moschee.de` und optional `www.bitburger-moschee.de`).
3. Cloudflare richtet DNS und HTTPS/SSL-Zertifikat automatisch ein.
