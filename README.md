# Kantoor-Dashboard

Intern Dashboard — takenbeheer, gebruikersbeheer en projectmanagement voor een klein team (5–15 medewerkers).

## Functionaliteiten

- **Dashboard** — Overzichtspagina met "Mijn taken vandaag", verlopen deadlines, aankomende deadlines (7 dagen), verjaardagen, jaarkalender
- **Dossiermodule** — Kanban-bord, kalenderweergave, managementoverzicht; drag & drop wijzigt status; filteren op medewerker/status/type/prioriteit/zoekterm
- **Planningmodule** — Planninglijst filterbaar op jaar/medewerker/status/klant/klantsoort, jaaroverzicht per medewerker (12-maanden grid), klantbeheer met contactpersonen (incl. telefoon), overzicht per type/status, zoekfunctie
- **Toegang** — Beheer van inloggegevens (versleuteld met AES-256-GCM); categorieën: Accountancy, Fiscaal, Juridisch, Hosting, Overheid, Software, Overig; gegroepeerde weergave; zoeken; wachtwoord tonen/kopiëren
- **Mappenstructuur** — Directe mapaanmaak op de PC via File System Access API (Chrome/Edge); Zakelijk/Particulier templates met `{year}` placeholders; live preview; IB-dossier uitsluiten
- **Modellenbank** — Sjablonen beheren (upload, genereren met variabele substitutie, verwijderen); categorieën: Accountancy, Fiscaal, Juridisch, Overig
- **Simplicate Integratie** — Automatische synchronisatie van klantgegevens (personen & organisaties); klantclassificatie (person/organization); medewerkers gefilterd uit klantenlijst
- **3CX Telefonie** — Direct bellen vanuit klantdetails of klantenlijst via 3CX Call Control API; belhistorie per gebruiker
- **Gebruikersbeheer** — Aanmaken, bewerken, verwijderen; rollen: `medewerker` en `beheerder`; 3CX-extensie per medewerker; bulk herkoppelen dossiers + planning
- **Authenticatie** — Wachtwoord (bcrypt), sessie (8 uur timeout), CSRF-bescherming, rate limiting (30 muterende requests per gebruiker per minuut)
- **Audit-log** — Alle mutaties worden gelogd (wie, wat, wanneer); raadpleegbaar met paginering
- **Backup** — PowerShell-script (mysqldump) voor Taakplanner
- **Web Installer** — `install.php` voor eerste inrichting (`.env`, database, admin-gebruiker)
- **Web Updater** — `update.php` voor schema-migraties met backup vooraf

> Backups worden buiten de webroot opgeslagen om directe HTTP-toegang te voorkomen.

## Vereisten

- PHP 8.0+ met `pdo_mysql` extensie
- MySQL 8.0+ of MariaDB 10.5+
- Windows Server (ontwikkeld en getest op Server 2022)

## Voor de beheerder — aandachtspunten

### PHP installeren op Windows Server

1. Download PHP van https://windows.php.net/download/ (kies de **non-thread-safe** versie, bijv. `php-8.x.x-nts-Win32-vs16-x64.zip`)
2. Pak uit naar `C:\PHP\`
3. Voeg `C:\PHP` toe aan het `PATH`-systeemvariabele (anders werken sommige scripts niet)
4. Ga naar `C:\PHP\` en hernoem `php.ini-development` naar `php.ini`
5. Open `php.ini` en **haal de `;` weg** voor deze regels:
   ```
   extension_dir = "ext"
   extension=pdo_mysql
   extension=mbstring
   ```
6. Start IIS opnieuw (`iisreset` in cmd/admin)

### IIS — PHP laten verwerken

1. Open **IIS Manager**
2. Klik op de server (hoogste niveau) → **Handler Mappings** → **Add Module Mapping**
   - Request path: `*.php`
   - Module: `FastCgiModule`
   - Executable: `C:\PHP\php-cgi.exe`
   - Name: `PHP via FastCGI`
3. Klik **OK** — bevestig bij de vraag "Create FastCGI application?" met **Yes**

Of gebruik het [PHP Manager for IIS](https://www.iis.net/downloads/community/2017/05/php-manager-20-for-iis-10) om dit eenvoudiger in te stellen.

### ZIP downloaden van GitHub

Bij ZIP-download via de groene knop "Code" → "Download ZIP" heet de map `kantoor-dashboard-main`. Hernoem deze naar `kantoor-dashboard` voordat je hem in `wwwroot` plaatst, anders wordt de URL `http://server/kantoor-dashboard-main/`.

### Schrijfrechten voor `.env`

De `install.php` maakt het `.env`-bestand aan. De IIS AppPool-identiteit heeft daarvoor `Write`-recht nodig op de doelmap.

1. Klik met rechts op de doelmap (bijv. `C:\inetpub\wwwroot\kantoor-dashboard\`)
2. Eigenschappen → **Beveiliging** → **Bewerken**
3. Voeg `IIS_IUSRS` toe (of `IIS AppPool\DefaultAppPool`) met `Wijzigen`-recht
4. **Let op**: na installatie kun je `.env` weer op `Alleen lezen` zetten voor extra veiligheid

## Installatie

### 1. Bestanden plaatsen

Kopieer de map naar de webserver, bijvoorbeeld:

| Webserver | Doelmap |
|---|---|
| **IIS** | `C:\inetpub\wwwroot\kantoor-dashboard\` |
| **Apache/XAMPP** | `C:\xampp\htdocs\kantoor-dashboard\` |

### 2. MySQL-gebruiker aanmaken

Voer deze SQL-commando's uit via een MySQL-client (zoals phpMyAdmin, HeidiSQL, of de MySQL Command Line Client):

```sql
CREATE DATABASE kantoor_dashboard
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE USER 'kantoor'@'localhost' IDENTIFIED BY 'kies een sterk wachtwoord';
GRANT SELECT, INSERT, UPDATE, DELETE ON kantoor_dashboard.* TO 'kantoor'@'localhost';
FLUSH PRIVILEGES;
```

> **Let op**: `'kantoor'@'localhost'` werkt alleen als MySQL op dezelfde server draait.
> Staat MySQL op een andere machine? Gebruik dan `'kantoor'@'%'` of het IP-adres van de webserver.

### 3. Installatie via browser

Open in een browser:

```
http://server/kantoor-dashboard/install.php
```

(Vervang `server` door de computernaam of het IP-adres.)

Het installatieformulier vraagt om:
- **Database-gegevens** — de host, poort, database, gebruiker en wachtwoord uit stap 2
- **Eerste beheerder** — naam en wachtwoord voor de admin-gebruiker

Na het invullen maakt de installer automatisch de tabellen aan en schrijft het `.env`-bestand.

### 4. Beveiliging

Verwijder na installatie `install.php` van de server — deze mag niet toegankelijk blijven.

### 5. Klaar

Het dashboard is bereikbaar op:

```
http://server/kantoor-dashboard/
```

## Configuratie (`.env`)

| Variabele | Voorbeeld | Omschrijving |
|---|---|---|
| `DB_HOST` | `127.0.0.1` | MySQL-host |
| `DB_PORT` | `3306` | MySQL-poort |
| `DB_NAME` | `kantoor_dashboard` | Databasenaam |
| `DB_USER` | `kantoor` | MySQL-gebruiker |
| `DB_PASS` | `...` | MySQL-wachtwoord |
| `APP_DEBUG` | `false` | `true` voor foutmeldingen in browser (alleen bij ontwikkeling) |
| `TRUSTED_PROXY_IPS` | `127.0.0.1,10.0.0.10` | Komma-gescheiden proxy-IP's die `X-Forwarded-For` mogen doorgeven |
| `THREECX_SERVER_URL` | `https://fisc-account.my3cx.nl` | URL van de 3CX server |
| `THREECX_API_KEY` | `...` | API sleutel uit 3CX admin (niet nodig voor Call Control) |
| `SIMPLICATE_DOMAIN` | `fisc-account` | Simplicate subdomein (voor `.simplicate.nl`) |
| `SIMPLICATE_API_KEY` | `...` | Simplicate API sleutel |
| `SIMPLICATE_API_SECRET` | `...` | Simplicate API geheim |

## Onderhoud

### Gegevensopschoning

Oude records worden automatisch opgeruimd bij het aanroepen van betreffende endpoints:
- **`login_attempts`**: pogingen ouder dan 90 dagen worden verwijderd
- **`audit_log`**: logs ouder dan 90 dagen worden verwijderd
- **`api_requests`**: rate-limit tellingen ouder dan 90 dagen worden verwijderd

Geen handmatige cron job nodig — de opschoning draait mee met normaal gebruik.

### Simplicate Sync

Handmatige synchronisatie via **Instellingen** (⚙️-knop rechtsboven).  

Automatische sync via CLI in te plannen via **Windows Task Scheduler**:

```
Programma: C:\xampp\php\php.exe
Argument:  C:\xampp\htdocs\kantoor-dashboard\api\sync-cron.php
Trigger:   Dagelijks om 19:00
```

Opties:
- `php api/sync-cron.php` — incrementele sync (sinds laatste succesvolle sync)
- `php api/sync-cron.php --full` — volledige sync (alles)

### Backups

Backups worden opgeslagen buiten de webroot (bijv. `C:\xampp\backups\`) en zijn niet toegankelijk via HTTP.

```powershell
.\backup.ps1          # maak backup (max 30 worden bewaard)
.\scripts\test_restore.ps1   # test of een backup hersteld kan worden
```

Backups bevatten `password_hash` waarden in plaintext. Berg backupbestanden veilig op.

### Beveiligingsmaatregelen

| Maatregel | Beschrijving |
|---|---|
| CSRF | Token per sessie, gevalideerd op alle mutating requests |
| Rate limiting | Login: 5 pogingen per IP per 15 min; API: 30 muterende requests per gebruiker per minuut; globaal IP-limit: 100 requests per minuut |
| Account lockout | Na 10 mislukte pogingen in 30 min: geblokkeerd |
| Session | `httponly`, `samesite=Strict`, `secure` bij HTTPS, 8 uur timeout |
| Wachtwoorden | Min 10 tekens, hoofdletter, cijfer, common password blacklist |
| Headers | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, CSP |
| Bestanden | `.env`, `.bak`, `.sql`, `.log` geblokkeerd via `.htaccess` + `web.config` |
| Trusted proxies | `TRUSTED_PROXY_IPS` in `.env` voor reverse proxy configuratie |

### HTTPS (optioneel)

Voor intern gebruik op een veilig LAN is HTTP acceptabel. Voor externe toegang of naleving van beveiligingsnormen:

1. Installeer een reverse proxy (nginx/IIS) met een TLS-certificaat (bijv. Let's Encrypt)
2. Stel `secure` in op `true` in de session cookie params (automatisch gedetecteerd)
3. Voeg `TRUSTED_PROXY_IPS` toe aan `.env` als de proxy op een ander IP draait

## Ontwikkeling

Het project gebruikt **Vite** als dev-server en build tool. Frontend JS is geschreven als ES modules.

```bash
npm install
npm run dev       # Vite dev server op http://localhost:5173 (proxied naar /api)
npm run build     # Build naar dist/ voor productie
npm run preview   # Preview de build lokaal
npm test          # Vitest unit tests (154)
npm run test:e2e  # Playwright E2E tests (50)
.\test.ps1        # smoke tests API (14 tests)
.\backup.ps1      # database backup via mysqldump
```

### Lokale E2E-stabiliteit (localhost)

Om lokale test-runs stabiel te houden op `localhost`/`127.0.0.1`/`::1` zijn een paar safeguards toegevoegd:

- Rate-limits voor login/API/IP/upload worden op loopback-IP's overgeslagen.
- Bij login op loopback worden bestaande sessies van dezelfde gebruiker niet geforceerd verwijderd (voorkomt dat parallel Playwright-workers elkaar uitloggen).
- In `api/sse.php` wordt na authenticatie direct `session_write_close()` gedaan, zodat een open SSE-verbinding geen andere API-calls blokkeert.

Deze uitzonderingen gelden alleen voor loopback-verkeer. In productie (niet-loopback) blijven de normale limieten en sessieregels actief.

## Deploy

```bash
npm run build               # maak dist/
npm run deploy:local        # kopieer dist/ naar XAMPP htdocs (overschrijft bron-index.html niet)
```

> Gebruik `npm run build` en kopieer `dist/` naar de productieserver. De bronbestanden (JS-modules) hoeven niet mee.
> **Opgelet**: `deploy:local` overschrijft `index.html` in de bronmap — herstel met `git checkout index.html` indien nodig.

## Licentie

© 2026 mr. M.L.M.A. Steegh RB — intern gebruik.
