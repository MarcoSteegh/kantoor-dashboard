# Kantoor-Dashboard

Intern Dashboard — takenbeheer, gebruikersbeheer en projectmanagement voor een klein team (5–15 medewerkers).

**Implementatiestatus gecontroleerd op 2026-12-31**: app-versie `1.15.0`.
De huidige branch heeft migraties tot `db_version = 76` en 1030 HTTP-integratiechecks
(958 Vitest-tests in 49 bestanden, 64 Playwright E2E-tests). De server leidt
per dossier af welke van de acht onderzoeksstappen van toepassing zijn (particulier 5-8,
eenmanszaak 1 + 5-8, rechtspersoon 1-8); de goedkeuringsgate, de werkstroom-snapshot
(`client_category`, `applicable_steps`) en PDF/DOCX tonen alleen deze stappen. Migratie 052
voegt `wwft_identity_verifications` toe: het eigen dossieronderdeel "Identificatie en
verificatie" (formulier P1-02, versie 1 februari 2022) met server-canonieke
`source_form(Version)`/`identified_by`; de goedkeuringsgate eist minimaal één
vastgelegde identificatie. Migratie 051 voegt
`last_review_date` toe als anker voor de server-afgeleide reviewtermijn. Migratie 050
voegt triggers toe die WWFT-auditregels tegen gewone `UPDATE`/`DELETE` blokkeren;
dossier en acht stappen worden binnen één transactie aangemaakt;
installatie vereist `TRIGGER`-recht en een account met DDL-/TRIGGER-rechten kan de
triggers nog steeds verwijderen. De migratierunners behandelen MySQL-fout 1359
(trigger bestaat al) als idempotent bij een herhaalde bootstrap. Sinds fase 2.3 is er
gecontroleerd wissen na de bewaartermijn (POST `retention_purge` met dry-run en
expliciete bevestiging, logboek `wwft_purge_log`); audit trail en purge-logboek blijven
altijd intact. Op 2026-12-28 zijn daarnaast het klantdetail herbouwd (incl.
accountancyvelden uit Simplicate), gedeactiveerde klanten uit operationele weergaven
gefilterd met behoud van historie, en een syncwaarschuwing toegevoegd voor
gedeactiveerde klanten met openstaande taken. Deze status is leidend waar oudere
productopsommingen hieronder afwijken.

## Functionaliteiten

- **Dashboard** — Overzichtspagina met "Nieuw voor jou" (toegewezen/gewijzigd werk sinds het vorige bezoek, met badge, live-verversing, begrensde intern scrollbare lijst en "Toon alles (N)" voor een grote eenmalige batch), "Mijn taken vandaag", verlopen deadlines, aankomende deadlines (7 dagen), verjaardagen, jaarkalender
- **Dossiermodule** — Kanban-bord, kalenderweergave, managementoverzicht; drag & drop wijzigt status; filteren op medewerker/status/type/prioriteit/zoekterm
- **WWFT/AMLR-module** — Een dossier per bestaande klant met 8 stappen; de vijf identiteitsverificatievelden zijn vereist bij de eerste afronding van stap 1. Verder: UBO-identiteits-/relatiegegevens en bewijsnotities, risicoklassevoorstel, screening, CDD en server-afgeleide PEP-maatregelen. Gemarkeerde maatregelen vereisen voorafgaande goedkeuring door een afzonderlijke `senior_goedkeurder`-rol met MFA en auditbaar besluit. De audittrail bevat old/new-snapshots en is zichtbaar in dossierdetail en PDF/DOCX-export; database-triggers blokkeren directe audittrail-`UPDATE`/`DELETE` zolang actief. Verdenkingen worden alleen als metadata geëxporteerd. Relatie-einde en relatieweigering zijn retentieankers: de bewaartermijn is een kantoorbrede instelling (`retentionYears`, standaard 5 jaar) en de server berekent per dossier de vervaldatum, zichtbaar in het dossierdetail en in een overzicht voor beheerders; na de termijn kan een beheerder gecontroleerd wissen via `retention_purge` (dry-run + expliciete bevestiging, met `wwft_purge_log`; audit trail blijft intact). Volledige entiteitsgegevens (art. 33 lid 2, met bronverwijzing), KRA/risicobeleid-versies, UBO-registercontrole met terugmelding, vorm van het cliëntenonderzoek met acceptatiebeslissing, actualisatie met monitoringsignalen, verdenkingen met aanleiding en koppeling, derden-onderzoek (uitbesteed/overgenomen), identificatiewijze (in persoon/afstand/overgenomen) en cliëntinformatie (art. 34a, soft requirement) zijn vastlegbaar; Simplicate-gegevens zijn als geverifieerde prefill over te nemen. Open Source Research legt per zoekopdracht een resultaat vast (`google` of `opensanctions`; het onderzoekslogboek is append-only en vermeldt de zoekmachine); wie een bevinding vastlegt mag het eindresultaat niet zelf bevestigen (functionele scheiding), en de wachtrij "Wacht op jou" boven het WWFT-overzicht toont de dossiers waarvan de ingelogde gebruiker reviewer is en die nog te bevestigen bevindingen hebben, met een teller in de kolom Aandacht. Hard-delete is geblokkeerd. AMLR-regels gelden vanaf 10-07-2027. Migraties 036–069.
- **Canonieke WWFT-regels** — De regels die de server hanteert staan in [`CANONIEKE_ARCHITECTUUR.md`](CANONIEKE_ARCHITECTUUR.md): regime-afleiding, risicofactorcanon (`RiskFactorRegistry`), goedkeuringsblokkades en de regels waarom PEP of een CDD-failure *niet* automatisch tot HIGH of STR leidt.
- **Compliance-beoordeling WWFT-dossier** — De gap-analyse van de dossiervastlegging tegen de Wwft, de BFT-leidraad, de NOB/RB/NBA-richtsnoeren en de AMLR (vanaf 10-07-2027) staat in [`WWFT-VASTLEGGING-COMPLIANCE.md`](WWFT-VASTLEGGING-COMPLIANCE.md), met bronverwijzingen en `file:line`-bewijs. **Status: voldoet op dit moment niet** — zie dat document voor de herstelvolgorde.
- **Planningmodule** - Planninglijst filterbaar op jaar/medewerker/status/klant/klantsoort, jaaroverzicht per medewerker (12-maanden grid), klantbeheer met contactpersonen (incl. telefoon) en klantdetail (e-mail, 3CX-telefoon, adres, relatiebeheerder/assistent uit Simplicate; lege velden verborgen), overzicht per type/status, zoekfunctie, sorteren op naam of klantnummer, agenda-export (.ics) van deadlines uit de huidige weergave (per medewerker via het medewerker-filter). Gedeactiveerde klanten (`is_active = 0`) worden verborgen in klantenkaarten, recente klanten, verjaardagen, klantfilter, batch-planning en keuzelijsten voor nieuwe taken/planningitems; historische planningitems blijven zichtbaar en bij bewerken blijft de bestaande klant behouden; het overzicht per rechtsvorm herkent alle rechtsvormen en toont personen zonder rechtsvorm als "Particulier"; de jaarselecties over alle tabs blijven gesynchroniseerd en klantdetails tonen het gekozen jaar; nieuwe planningitems krijgen automatisch de fiscale standaarddeadline (aanpasbaar), per klant is een "BTW-reeks" voor een heel jaar te genereren met voorvertoning en optioneel deadline-herstel, en klantdetails kunnen "Alle jaren" tonen
- **Toegang** — Beheer van inloggegevens (versleuteld met AES-256-GCM); categorieën: Accountancy, Fiscaal, Juridisch, Hosting, Overheid, Software, Overig; gegroepeerde weergave; zoeken; wachtwoord tonen/kopiëren; herinnering voor wachtwoord-rotatie zodra een inlog X maanden oud is (badge op de kaart + samenvattingsbanner; drempel via `CREDENTIAL_ROTATION_MONTHS`)
- **Mappenstructuur** - Directe mapaanmaak op de PC via File System Access API (Chrome/Edge); Zakelijk/Particulier templates met `{year}` placeholders; live preview; IB-dossier uitsluiten; controle op bestaande klantnummers in de juiste submap (Zakelijk/Particulier)
- **Modellenbank** - Sjablonen beheren (uploaden, downloaden, verwijderen); categorieën: Accountancy, Fiscaal, Juridisch, Overig
- **AI-prompts** - Promptbibliotheek (ingebouwd + eigen prompts); zoeken en filteren op categorie; eigen prompts toevoegen, importeren (JSON) en verwijderen; kopiëren naar klembord
- **Opdrachtpalet** - Ctrl+K opent een zoekbaar palet met snelle acties (modals openen/sluiten, modusschakeling, taak opslaan)
- **Simplicate Integratie** — Automatische synchronisatie van klantgegevens (personen & organisaties), inclusief accountancyvelden (`accountant`, `assistant_accountant`); klantclassificatie (person/organization); medewerkers gefilterd uit klantenlijst; soft-deactivatie (`is_active = 0`) met behoud van historie; na sync (handmatig en cron) een waarschuwing met klantnamen en openstaande taaktitels wanneer gedeactiveerde klanten nog open taken hebben
- **3CX Telefonie** — Direct bellen vanuit klantdetails of klantenlijst via 3CX Call Control API; belhistorie per gebruiker
- **Gebruikersbeheer** — Aanmaken, bewerken, verwijderen; rollen: `medewerker`, `beheerder` en `senior_goedkeurder`; 3CX-extensie per medewerker; bulk herkoppelen dossiers + planning
- **Authenticatie** — Wachtwoord (bcrypt), sessie (8 uur timeout), CSRF-bescherming, rate limiting (30 muterende requests per gebruiker per minuut)
- **MFA (2FA/TOTP)** — Verplicht bij inloggen voor alle rollen (`beheerder`, `senior_goedkeurder` en `medewerker`); self-service enrollment en beheer met QR-code of handmatige sleutel (`api/mfa.php` + `api/totp.php`); beheerder kan 2FA van een medewerker resetten via **Medewerkers beheren** (of `php scripts/reset-mfa.php <naam>`), waarna de medewerker bij de volgende login zelf een nieuwe telefoon koppelt
- **Audit-log** — Alle mutaties worden gelogd (wie, wat, wanneer); raadpleegbaar met paginering
- **Backup** — PowerShell-script (mysqldump) voor Taakplanner; alle vier de `KantoorDashboard_*`-taken (sync, alerts, backup, restore-test) in één keer via `scripts/register-scheduled-tasks.ps1`
- **Web Installer** — `install.php` voor eerste inrichting (`.env`, database, admin-gebruiker). Laadt `schema.sql` (basistabellen) en zet `db_version = 1`; draai daarna `update.php` of `scripts/migrate.php` om de WWFT/AMLR-module en de overige migraties te laden. Hernoemt zich daarna naar `install.php.bak`
- **Web Updater** — `update.php` voor schema-migraties met backup vooraf; beheerders-only
- **CLI-migratierunner** — `scripts/migrate.php`: idempotent, `--dry-run`/`--backup`, exit-codes (voor lokale updates en deploy-pipeline). Voert elke migratie statement-per-statement uit en negeert uitsluitend DDL-fouten die betekenen "deze kolom/tabel/index bestaat al" (1050, 1060, 1061, 1091, 1826); echte syntaxfouten (bijv. 1146) laten de migratie wél falen. Het aantal overgeslagen statements wordt gerapporteerd.
- **Hardening-checklist** — `scripts/security-check.php`: CLI-controle op PHP ≥ 8.2, `APP_DEBUG`, `CREDENTIALS_KEY`, `install.php`, `.env/.bak/.sql/.log`-bescherming, back-upmap buiten webroot en cookie-flags; exit-code 0/1 voor de pipeline
- **Status** — Healthcheck voor beheerders (`api/health.php` + Status-knop in header): DB/migratiestatus, foutenlogboek 24u/7d (alleen openstaande), actieve sessies, gebruiksoverzicht per module/medewerker, request-timing (totaal/per-endpoint); drempel-alerting toont waarschuwingen/kritieke meldingen bovenaan (trage response-tijden, veel fouten, openstaande migraties, `APP_DEBUG`, DB/CREDENTIALS_KEY-problemen, geen HTTPS, onvertrouwde reverse proxy); fouten worden centraal gelogd in `app_log` en kunnen als opgelost worden gemarkeerd (`api/errors.php`)
- **Push-alerting** — geplande controle (`php api/alert-cron.php`, elke 10 min in de Taakplanner) stuurt bij statusverandering (nieuw of hersteld) een melding via webhook (`ALERT_WEBHOOK_URL`, bv. Teams/Slack/Discord/ntfy) en/of e-mail (`ALERT_EMAIL_TO`); herstelmeldingen via `ALERT_NOTIFY_RECOVERY`; alleen echte veranderingen worden gemeld (state in tabel `alert_state`, migratie 032). De Meldingen-kaart in het Status-scherm toont de configuratie en heeft een "Testmelding sturen"-knop (`api/health-alert-test.php`)
- **Toetsenbordnavigatie** — `?` toont de snelkoppelingshulp (of Shift+/; ook als `?`-knop in de header). Op het takenbord zijn kaarten met Tab/pijltjestoetsen bereikbaar: pijlen bewegen binnen en tussen kolommen, Home/End naar eerste/laatste kaart, Enter bewerkt, Delete verwijdert (met bevestiging) en Ctrl+Alt+←/→ verplaatst de kaart naar de vorige/volgende status

> Backups worden buiten de webroot opgeslagen om directe HTTP-toegang te voorkomen.

## Vereisten

- PHP **8.2+** met `pdo_mysql`, `mbstring` + `openssl` (getest op 8.5.12; CVE-2026-109618/109619 opgelost). `curl` is optioneel - `file_get_contents` als fallback.
- MySQL 8.0+ of MariaDB 10.5+ (aanbevolen: MariaDB LTS 10.11 of 11.4)
- Windows Server 2022 of 2025 (ontwikkeld en getest op Server 2022) of een vergelijkbare Linux-distributie
- **PowerShell 7+** (`pwsh`) voor de geplande back-up-, herstel- en synchronisatietaken
- **Node.js 18+** (alleen nodig voor de frontend-build; niet op de server zelf)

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

### Mappenstructuur-instellingen

De Mappenstructuur-module gebruikt submapnamen (bijv. `Ondernemingen` / `Particulieren`) die de beheerder configureert via **Instellingen → Mappenstructuur**. Deze worden centraal in de database opgeslagen (`app_settings`, via `api/folder-settings.php`; alleen voor beheerders te wijzigen) en bepalen in welke submap de app zoekt naar bestaande klantnummers. Standaard: `Ondernemingen` (zakelijk) en `Particulieren` (particulier).

## Installatie

> **IT-afdeling / productieserver?** Volg dan de uitgebreide werkinstructie in
> *Installatie op de kantoorserver (IT-afdeling)* onderin deze README — die vat
> de stappen hieronder samen tot één volgorde, inclusief hardening, geplande
> taken en acceptatiecriteria. Deze sectie blijft de gedetailleerde basisinstallatie.

### 1. Bestanden plaatsen

Kopieer de map naar de webserver, bijvoorbeeld:

| Webserver | Doelmap |
|---|---|
| **IIS** | `C:\inetpub\wwwroot\kantoor-dashboard\` |
| **Apache/XAMPP** | `C:\xampp\htdocs\kantoor-dashboard\` |

> **Let op — wat je níét alleen kunt kopiëren**: de map `dist/` bevat alleen de
> gebouwde frontend. Daarin zitten géén PHP-routes, geen `api/` en geen `vendor/`.
> Een webroot die alleen uit `dist/` bestaat serveert de interface maar heeft geen
> enkele API: het scherm blijft leeg en elke aanvraag geeft een 404. Zet daarom de
> **hele projectmap** in de webroot, mét `api/`, `vendor/`, `install.php` en
> `index.html`. Alleen `index.html` wordt overschreven door de build; de rest van de
> PHP-backend blijft ongewijzigd staan.
>
> **Frontend-build (vereist vóór deployment):** de frontend is geschreven in TypeScript
> en moet worden gebouwd met Vite. Voer `npm run build` uit op een ontwikkelmachine
> (Node.js vereist). Dit genereert de bestanden in `dist/`. Kopieer daarna de
> inhoud van `dist/` over de bestaande map heen, of gebruik `npm run deploy:local`
> (bouwt en kopieert in één stap). De map `vendor/` is al meegeleverd in de repo;
> `composer install` is **niet** nodig.
>
> Gebruik je liever `npm run deploy:local`, dan wordt `dist/` over de bestaande map heen
> gekopieerd en blijft de PHP-backend dus staan. `scripts/report-deploy-state.mjs`
> controleert na afloop of `index.html` de gebouwde versie is en waarschuwt anders.

### 2. MySQL-gebruiker aanmaken

Voer deze SQL-commando's uit via een MySQL-client (zoals phpMyAdmin, HeidiSQL, of de MySQL Command Line Client):

```sql
CREATE DATABASE kantoor_dashboard
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE USER 'kantoor'@'localhost' IDENTIFIED BY 'kies een sterk wachtwoord';
GRANT ALL PRIVILEGES ON kantoor_dashboard.* TO 'kantoor'@'localhost';
FLUSH PRIVILEGES;
```

> **Let op**: de migraties (WWFT/AMLR-module) hebben naast DML ook DDL- en
> `TRIGGER`-rechten nodig, dus alleen `SELECT, INSERT, UPDATE, DELETE` is niet
> genoeg. `ALL PRIVILEGES` is veilig omdat het alleen op deze ene database geldt;
> een least-privilege-alternatief staat in *Installatie op de kantoorserver (IT-afdeling)* §4.
>
> `'kantoor'@'localhost'` werkt alleen als MySQL op dezelfde server draait.
> Staat MySQL op een andere machine? Gebruik dan `'kantoor'@'%'` of het IP-adres van de webserver.
>
> Voor de wekelijkse hersteltest (`scripts/test_restore.ps1`) heeft het account ook rechten
> op een aparte testdatabase nodig; de volledige SQL en uitleg staan in §4 van
> *Installatie op de kantoorserver (IT-afdeling)*.

### 3. Installatie via browser

Open in een browser:

```
http://server/kantoor-dashboard/install.php
```

(Vervang `server` door de computernaam of het IP-adres.)

Het installatieformulier vraagt om:
- **Database-gegevens** — de host, poort, database, gebruiker en wachtwoord uit stap 2
- **Eerste beheerder** — naam en wachtwoord voor de admin-gebruiker

Na het invullen maakt de installer de basistabellen aan en schrijft het `.env`-bestand.
De installer zet de database daarna op `db_version = 1`.

### 4. Migraties draaien — verplicht

> **Dit is de stap die je niet mag overslaan.** `install.php` laadt alleen
> `schema.sql`, en dat bestand bevat uitsluitend de basistabellen van het
> kantoorgedeelte (`users`, `tasks`, `clients`, `planning_items`,
> `credentials`, `templates`, …). De volledige **WWFT/AMLR-module** en alle
> kantoorbrede instellingen komen uit migratiebestanden. Zonder deze stap is
> het dashboard technisch gestart maar ontbreekt de cliëntenonderzoek-module.

Open in de browser (inloggen als de beheerder die je zojuist hebt aangemaakt):

```
http://server/kantoor-dashboard/update.php
```

De pagina toont de huidige versie en de beschikbare migraties. Maak eerst een
back-up en voer ze daarna uit. Of via de CLI:

```
php scripts/migrate.php --dry-run    # toont wat er zou draaien
php scripts/migrate.php --backup     # back-up buiten de webroot, daarna migreren
```

Klaar wanneer `php scripts/migrate.php` meldt dat er geen migraties meer
beschikbaar zijn. `scripts/security-check.php` controleert dit voortaan ook en
geeft een fout als de database achterloopt.

### 5. Beveiliging

Verwijder na installatie `install.php` van de server — deze mag niet toegankelijk blijven.
De installer doet dat overigens zelf: hij hernoemt zich naar `install.php.bak`.
Blokkeer `update.php` na de eerste migraties, of laat hem beheerders-only.

### 6. Klaar

Het dashboard is bereikbaar op:

```
http://server/kantoor-dashboard/
```

Draai vóór ingebruikname de hardingchecklist (zie onder
**Productieserver-harden**); die controleert ook de migratiestatus:

```
php scripts/security-check.php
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
| `BACKUP_DIR` | `D:\backups\kantoor` | Map voor database-back-ups (standaard buiten de webroot, bijv. `C:\xampp\backups\`) |
| `CREDENTIAL_ROTATION_MONTHS` | `6` | Aantal maanden waarna een opgeslagen inlog om wachtwoord-rotatie vraagt (standaard 6) |
| `MFA_ISSUER` | `Fisc-Account lokaal` | Issuer-naam in de 2FA/TOTP-URI (QR-code); maak deze per omgeving verschillend (bijv. `Fisc-Account lokaal` vs. `Fisc-Account server`) zodat entries in een authenticator elkaar niet overschrijven (standaard `Fisc-Account`) |
| `THREECX_SERVER_URL` | `https://fisc-account.my3cx.nl` | URL van de 3CX server |
| `THREECX_API_KEY` | `...` | API sleutel uit 3CX admin (niet nodig voor Call Control) |
| `SIMPLICATE_DOMAIN` | `fiscaccount.simplicate.nl` | Volledige host van de Simplicate-omgeving (klassiek `.simplicate.nl` of nieuw `.simplicate.app`; alleen subdomein mag ook) |
| `SIMPLICATE_API_KEY` | `...` | Simplicate API sleutel |
| `SIMPLICATE_API_SECRET` | `...` | Simplicate API geheim |

## Productieserver-harden

Draai vóór ingebruikname en na configuratiewijzigingen de checklist:

```
php scripts/security-check.php
```

Controles: PHP ≥ 8.2, `APP_DEBUG=false`, geldige `CREDENTIALS_KEY` (64 hex-tekens),
`install.php` geblokkeerd/hernieuwd, `.env/.bak/.sql/.log` niet downloadbaar
(`.htaccess` of `web.config`), back-upmap buiten de webroot, de session-cookie-flags
en of de databasemigraties bij zijn (verouderde `db_version` is een kritieke fout,
omdat dan de WWFT/AMLR-module ontbreekt). Zonder databaseverbinding blijft die laatste
controle informatief en wordt alleen de verwachte versie getoond.
Exit-code `0` = alles ok, `1` = minimaal één controle gefaald.

Het Status-scherm waarschuwt daarnaast op transportbeveiliging:
- `https_disabled` — verkeer over onversleuteld HTTP buiten loopback; schakel TLS in
  (`.htaccess`/`web.config`-redirect of reverse proxy die `X-Forwarded-Proto: https` zet).
- `proxy_untrusted` — request bevat `X-Forwarded-For`/`X-Real-IP`, maar het bron-IP staat
  niet in `TRUSTED_PROXY_IPS`; voeg het proxy-IP toe aan `.env` zodat client-IP's correct
  worden gelogd.

De session-cookie wordt `secure` gezet zodra de request via HTTPS of een TLS-terminerende
reverse proxy (`X-Forwarded-Proto`) binnenkomt.

## Onderhoud

### Gegevensopschoning

Oude records worden automatisch opgeruimd bij het aanroepen van betreffende endpoints:
- **`login_attempts`**: pogingen ouder dan 90 dagen worden verwijderd
- **`audit_log`**: logs ouder dan 90 dagen worden verwijderd
- **`api_requests`**: rate-limit tellingen ouder dan 90 dagen worden verwijderd
- **`usage_log`**: modulebezoeken ouder dan 90 dagen worden verwijderd (probabilistisch: steekproefsgewijs tijdens het loggen)

Geen handmatige cron job nodig — de opschoning draait mee met normaal gebruik.

### Simplicate Sync

Handmatige synchronisatie via **Instellingen** (⚙️-knop rechtsboven).  

Automatische sync via CLI in te plannen via **Windows Task Scheduler**:

```
Programma: C:\xampp\php\php.exe
Argument:  C:\xampp\htdocs\kantoor-dashboard\api\sync-cron.php
Trigger:   Dagelijks om 19:00
```

Of registreer alle taken in één keer (elevated PowerShell, paden aanpasbaar
voor de kantooromgeving):

```
pwsh .\scripts\register-scheduled-tasks.ps1
```

Dit maakt `KantoorDashboard_SimplicateSync` (dagelijks 19:00) en
`KantoorDashboard_AlertCheck` (elke 10 minuten, incl. deadline-mails).
Hetzelfde script registreert ook `KantoorDashboard_Backup` (dagelijks 23:00)
en `KantoorDashboard_RestoreTest` (wekelijks zondag 06:00) via hun eigen
`-Schedule`-modus.
Opties:
- `php api/sync-cron.php` — incrementele sync (sinds laatste succesvolle sync)
- `php api/sync-cron.php --full` — volledige sync (alles)

### Backups

Backups worden opgeslagen buiten de webroot (bijv. `C:\xampp\backups\`) en zijn niet toegankelijk via HTTP. De map is in te stellen via `BACKUP_DIR` in `.env`; zonder deze variabele wordt `C:\xampp\backups` (of `..\backups` t.o.v. de webroot) gebruikt.

```powershell
.\backup.ps1          # maak backup (max 30 worden bewaard)
.\scripts\test_restore.ps1   # test of een backup hersteld kan worden
```

Plan de restore-test wekelijks in (bijv. via Task Scheduler). Het resultaat wordt vastgelegd in `restore-test.json` in de back-upmap en is zichtbaar in het Status-scherm, samen met back-up-alerts (ontbrekend, verouderd, mislukte poging):

```powershell
pwsh .\scripts\test_restore.ps1 -Schedule   # wekelijkse taak op zondag 06:00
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
npm test          # Vitest unit tests (958 in 49 bestanden)
npm run test:coverage  # Vitest + dekking (drempel 75% stmts/funcs/lines, 69% branches)
npm run validate:api   # API-contractcheck: openapi.yaml ↔ PHP-endpoints (per pad, methode én action-enum, bidirectioneel)
npm run test:e2e  # Playwright E2E tests (64)
php scripts/api-integration.php   # HTTP-integratietests (1030 checks, echte MySQL, incl. WWFT/AMLR-keten, P1-02-identificatie en toepasselijke stappen per categorie)
php scripts/load-concurrency.php [--users=10]  # gelijktijdigheidsproef tegen Apache (N gebruikers tegelijk, incl. muterende requests; `--cleanup` ruimt testrijen op)
php scripts/test_totp.php  # unit-test TOTP (MFA)
php scripts/reset-mfa.php <naam>  # CLI: 2FA van een medewerker resetten (bij verloren/vervangen telefoon)
php scripts/test_health_alerts.php  # unit-test drempel-alerting Status-scherm
php scripts/test_backup_status.php  # unit-test back-up-alerting
php scripts/test_security_check.php  # unit-test hardening-checklist (incl. uploads-blokkade)
php scripts/test_credential_rotation.php  # unit-test wachtwoord-rotatie
php scripts/test_alert_notify.php  # unit-test push-alerting (statusdiff, webhook, e-mail)
.\test.ps1        # smoke tests API (14 tests)
.\backup.ps1      # database backup via mysqldump
php scripts/migrate.php --dry-run  # migratiestatus checken / migraties draaien
npm audit           # controleer npm-afhankelijkheden op kwetsbaarheden (drempel high)
composer audit      # idem voor PHP-afhankelijkheden
```

`npm run validate:api` eindigt op `Result: PASS`, maar meldt nog één waarschuwing:
`/api/backup.php` en `/api/task-templates.php` zijn gedocumenteerd en bestaan, maar
worden niet door de frontend aangeroepen. Dat is geen fout, wel iets om te weten.

Dependency-updates lopen via **Dependabot** (wekelijks, npm + Composer + GitHub Actions) en beide audits draaien ook in CI, zodat een kwetsbaarheid de pipeline laat falen.

### Lokale E2E-stabiliteit (localhost)

Om lokale test-runs stabiel te houden op `localhost`/`127.0.0.1`/`::1` zijn een paar safeguards toegevoegd:

- Rate-limits voor login/API/IP/upload worden op loopback-IP's overgeslagen.
- Bij login op loopback worden bestaande sessies van dezelfde gebruiker niet geforceerd verwijderd (voorkomt dat parallel Playwright-workers elkaar uitloggen).
- In `api/sse.php` wordt na authenticatie direct `session_write_close()` gedaan, zodat een open SSE-verbinding geen andere API-calls blokkeert.

Deze uitzonderingen gelden alleen voor loopback-verkeer. In productie (niet-loopback) blijven de normale limieten en sessieregels actief.

## Deploy

### Lokale omgeving (bijv. thuis / kantoor-LAN)

```bash
npm run build               # maak dist/
npm run deploy:local        # kopieer dist/ naar XAMPP htdocs
```

Daarna database-migraties draaien via de CLI-runner (idempotent):

```
php scripts/migrate.php              # toont status + draait pending migraties
php scripts/migrate.php --dry-run    # alleen tonen wat er zou draaien
php scripts/migrate.php --backup     # eerst mysqldump-back-up buiten de webroot
```

> **Opgelet**: `deploy:local` overschrijft `index.html` in de bronmap — herstel met `git checkout index.html` indien nodig.

### Kantoor-LAN (productie via OpenSSH)

De aanbevolen route wanneer de productieserver alleen op het kantoor-LAN bereikbaar
is (geen publieke SSH-toegang): `scripts/deploy-lan.ps1` doet build → tarball
(dezelfde uitsluitingen als de GitHub-pipeline) → scp → SSH → migraties met back-up.

1. Maak `deploy-lan.config.json` (kopie van `deploy-lan.config.example.json`) en
   vul het adres/deploy-gebruiker/webroot van de server in:
   ```json
   {
     "sshHost": "192.168.1.20",
     "user": "deploy",
     "port": 22,
     "path": "C:/xampp/htdocs/kantoor-dashboard",
     "sshKey": "C:/Users/<jij>/.ssh/id_ed25519",
     "php": "php"
   }
   ```
   `deploy-lan.config.json` staat in `.gitignore` (bevat servergegevens).
2. Draai: `npm run deploy:lan`
3. De server moet OpenSSH-server (optioneel onderdeel van Windows) draaien en PHP
   8.2+ met `pdo_mysql` hebben, met een `.env` in de webroot (eerste keer via
   `install.php`). De deploy-gebruiker moet schrijfrechten op de webroot hebben.

Opties: `-SkipBuild` (dist/ al gebouwd), `-SkipMigrate` (alleen bestanden,
migraties daarna handmatig op de server), `-RemoteShell bash` (indien de
OpenSSH-server bash i.p.v. cmd als standaardshell gebruikt), `-DryRun`
(alleen tonen welke commando's draaien).

### Deploy via self-hosted runner (kantoor-LAN, aanbevolen)

`.github/workflows/deploy.yml` deployt **handmatig via Actions → Deploy → Run workflow**
(automatisch deployen bij elke push is bewust uitgeschakeld; zie de header van dat
bestand). Een GitHub-hosted runner
kan een server op het kantoor-LAN niet bereiken, daarom draait een
**self-hosted runner op de productieserver zelf**: die downloadt het door de
pipeline gebouwde productie-archief en schrijft rechtstreeks naar de webroot.

De workflow doet: **gate** (wacht op de CI-workflow op dezelfde commit en eist
groen) → **build** (frontend via Vite gebouwd en in de root gebundeld, `vendor/`
meegenomen, `.env`/`uploads`/`backups`/deploy-config uitgesloten) →
**deploy** (archief in de webroot leggen + `php scripts/migrate.php --backup`).

Eenmalig configureren:

1. **Runner installeren op de productieserver**: GitHub → **Settings → Actions →
   Runners → New self-hosted runner** → volg de Windows-stappen. Registreer met
   label `kantoor-lan` (repo-scoped). Installeer de runner bij voorkeur als
   **Windows-service** onder een dedicated laag-rechtig account met schrijfrechten
   op alleen de webroot.
2. **Variabelen instellen**: GitHub → **Settings → Variables**:
   - `DEPLOY_PATH` — het webroot, bijv. `C:\xampp\htdocs\kantoor-dashboard`
   - `PHP_BIN` *(optioneel)* — het php-binaire, bijv. `C:\xampp\php\php.exe`;
     standaard wordt `php` gebruikt.
3. De server moet PHP 8.2+ met `pdo_mysql` en een `.env` in de webroot hebben
   (eerste keer via `install.php`). `deploy-lan.ps1` blijft bruikbaar als
   handmatige fallback vanaf een werkstation.

> **Veiligheid**: de deploy-job schrijft rechtstreeks naar productie. Bescherm
> `main` met branch protection (alleen merges via PR met goedgekeurde CI), en
> beperk de runner-rechten tot het webroot. Concurrente deploys zijn uitgesloten
> via een `concurrency`-groep.

### Alternatief: deploy via SSH vanaf GitHub (publiek bereikbare server)

Heeft de server wel een publiek IP of VPN-poort-forward, dan kan ook de
oorspronkelijke SSH-route worden gebruikt (build → tarball → scp → SSH →
`php scripts/migrate.php --backup`). Configureren:

1. GitHub → **Settings → Secrets and variables → Actions** → voeg toe:
   - `DEPLOY_HOST` — bijv. `192.168.x.x` of een domeinnaam
   - `DEPLOY_USER` — SSH-gebruiker van een deploy-account
   - `DEPLOY_PORT` — SSH-poort (default `22`)
   - `DEPLOY_PATH` — webroot, bijv. `/var/www/kantoor-dashboard`
   - `DEPLOY_SSH_KEY` — private SSH-sleutel van dat account
2. Open **Actions → Deploy → Run workflow** (of pas de `runs-on` in de
   `deploy`-job aan naar `ubuntu-latest` en zet de SSH-stappen terug).

### CLI-migraties in elke omgeving

`scripts/migrate.php` werkt overal waar PHP + de `.env` aanwezig zijn en is bedoeld
voor zowel de pipeline als handmatig gebruik:

| Optie | Werking |
|---|---|
| *(geen)* | Toont huidige versie en draait alle pending migraties |
| `--dry-run` | Toont alleen welke migraties er zouden draaien |
| `--backup` | Maakt eerst een `mysqldump`-back-up (buiten de webroot) |
| `--env=<pad>` | Wijst een specifiek `.env`-bestand aan |
| `--backup-dir=<pad>` | Wijzigt de back-upmap (default: `..\backups`) |

Exit-code `0` = niets pending of alles gelukt, `1` = fout. Zo faalt de deploy-pipeline
netjes als een migratie mislukt. Een verse database zonder `db_version`-tabel geeft
een duidelijke foutmelding: dan eerst `install.php` (of `schema.sql`) draaien.

### Migraties

Er staan 74 migratiebestanden (`001`-`075`; migratie `018` is in 1.13.0 verwijderd nadat
de tabel `task_comments` verviel, zie migratie `033`). Een verse installatie bestaat uit
twee stappen en landt op `db_version = 76`:

1. `install.php` (of handmatig) draait `schema.sql` en zet `db_version = 1`.
2. De runner draait daarna de resterende migraties.

**Vereiste voor de productieserver: `db_version = 76`.** Draai `php scripts/migrate.php
--dry-run` op de server om de huidige versie te achterhalen; staat die lager, dan draai
`php scripts/migrate.php --backup` voordat de app in gebruik wordt genomen. De Status-knop
in de header meldt openstaande migraties ook zelf.

De runner is tolerant voor historische migraties die niet idempotent geschreven zijn
(zie bovenstaande tabel): een echte installatie én een herhaalde run geven allebei
een groene uitkomst. De web-`update.php` toont hetzelfde, inclusief het aantal
statements dat al aanwezig was.

### Recente wijzigingen (vanaf db_version 71)
- **Migratie 070** (`070_wwft_risk_indicators_reviewed.sql`): kolom `risk_indicators_reviewed` op `wwft_dossiers` — bevestiging dat de risico-indicatoren zijn nagelopen en geen van toepassing is (WWFT art. 9 / AMLR art. 14).
- **Migratie 071** (`071_task_reject_return.sql`): taakweigering/teruggeven-workflow — kolommen `created_by`, `rejected_at`, `rejected_by`, `rejection_reason`, `original_assignee` op `tasks`; API-acties `reject`/`reassign`; notificatie naar maker van de taak bij weigering.
- **Migratie 072** (`072_add_action_to_api_requests.sql`, 2026-12-19): kolom `action` en index `(user_id, action, requested_at)` op `api_requests` voor upload-rate-limiting.
- **Migratie 073** (`073_folder_subdir_settings.sql`, 2026-12-19): tabel `app_settings` voor centrale submapinstellingen van de Mappenstructuur (standaard `Ondernemingen`/`Particulieren`).
- **Migratie 074** (`074_client_accountant_fields.sql`, 2026-12-28): kolommen `accountant` en `assistant_accountant` (VARCHAR(100), nullable) op `clients`, gevuld uit Simplicate-`custom_fields` en getoond in het klantdetail als Relatiebeheerder/Assistent.
- **Migratie 075** (`075_mfa_login_tokens.sql`, 2026-12-28): tabel `mfa_login_tokens` voor eenmalige MFA-login-tokens; het `mfaToken` wordt na succesvolle TOTP-verificatie geconsumeerd, zodat replay wordt geweigerd.
- **Gedeactiveerde klanten (2026-12-28)**: `api/clients.php` levert `is_active`; de frontend filtert gedeactiveerde klanten uit operationele weergaven en keuzelijsten (nieuwe taken/planning); bij bewerken en in historische planningitems blijft de bestaande klant behouden. `api/planning.php` weigert nieuwe items voor gedeactiveerde klanten (409) en de batch-planning gebruikt alleen `is_active = 1`.
- **Syncwaarschuwing (2026-12-28)**: `api/sync.php` retourneert `inactive_clients_with_open_tasks` en `api/sync-cron.php` print dezelfde waarschuwing; de instellingen tonen een statusregel en een `warning`-toast. Matching gebeurt op genormaliseerde klantnaam uit taakmetadata/legacy notities; alleen niet-afgeronde taken (`status` niet `Afgerond`/`gereed`) tellen mee en er worden geen taken automatisch aangepast.
- **Modal-wijzigingscontrole verfijnd**: `openUsersModal()` reset nu ook de bewerven/verwijderen selecten en velden vóór `showModal()`, zodat de async selectopvulling de snapshot niet als onopgeslagen wijziging markeert; `template-edit-modal` (met bewerkbaar naamveld) krijgt ook de bevestiging bij onopgeslagen wijzigingen bij sluiten; bij het vastleggen van een kantoordocument wordt de snapshot alleen voor de documentvelden bijgewerkt, en na het opslaan van de complianceinstellingen wordt de wijzigingsstatus gewist voordat het paneel sluit.
- **Planningsmodal sluiten (2026-12-28)**: vanuit klantdetails wordt de klant vóór het openen van de modal geselecteerd, zodat Annuleren en × direct sluiten zonder onterechte wijzigingsbevestiging; bevestigingsdialogen verschijnen altijd bovenop gestapelde modals.

## Installatie op de kantoorserver (IT-afdeling)

Deze sectie is de **uitgebreide installatie-instructie voor de IT-afdeling** om het
Kantoor-Dashboard op de centrale kantoorserver in productie te nemen. Volg de stappen
in deze volgorde; sla geen stap over. Zie voor achtergrond de secties *Installatie*,
*Configuratie*, *Productieserver-harden* en *Deploy* hierboven — dit hoofdstuk vat die
samen tot één uitvoerbare werkinstructie.

> **Kernprincipe:** de webroot is de **hele projectmap** (met `index.html`, `api/`,
> `vendor/`, `install.php` en de gebouwde frontend), **niet alleen `dist/`**. Een
> webroot die alleen uit `dist/` bestaat serveert de interface maar heeft geen enkele
> API: het scherm blijft leeg en elke aanvraag geeft 404.

### 0. Overzicht van de volgorde

1. Server-vereisten controleren (§1).
2. Bestanden op de server krijgen — frontend vooraf bouwen op een werkstation (§2).
3. Webserver configureren met webroot = projectmap, en HTTPS (§3).
4. Database + DB-account aanmaken met de juiste rechten (§4).
5. `.env` inrichten (via `install.php` of handmatig) (§5).
6. Eerste inrichting + migraties draaien tot `db_version = 76` (§6).
7. Gebouwde frontend activeren (§7).
8. Hardening toepassen en `security-check.php` laten slagen (§8).
9. Geplande taken registreren (sync, alerts, back-up, restore-test) (§9).
10. Acceptatietest uitvoeren (§10).
11. Rollback- en wijzigingsplan vastleggen (§11).

### 1. Server-vereisten

Controleer vóór aanvang (leg de uitkomsten vast):

- **OS:** Windows Server 2022 of 2025 (of een vergelijkbare Linux-distributie).
  Server 2022 is de geteste ontwikkelomgeving; valideer 2025 via de acceptatietest (§10).
- **Webserver:** IIS 10+, Apache 2.4 of Nginx, met de projectmap als webroot.
  - IIS vereist de **URL Rewrite**-module: `web.config` bevat een rewrite-regel en
    zonder de module geeft IIS een 500.19-fout.
  - Nginx is alleen bruikbaar als je zelf de `.env`-, upload- en logbestand-
    bescherming regelt: de meegeleverde `.htaccess`/`web.config` gelden daar niet.
- **PHP 8.2+** (getest op 8.5.12), onder IIS de **Non-Thread-Safe (NTS)**-versie, met de extensies:
  - `pdo_mysql` (database)
  - `openssl` (wachtwoorden/MFA)
  - `mbstring` (tekstverwerking — **vereist**, niet optioneel)
  - `curl` is optioneel; zonder `curl` gebruikt de app `file_get_contents`.
  - `zip` is optioneel (gecomprimeerde back-ups via de web-interface).
  - Zet in `php.ini` minstens:
    ```ini
    extension_dir = "ext"
    extension=pdo_mysql
    extension=mbstring
    extension=openssl
    upload_max_filesize = 10M
    post_max_size = 12M
    max_execution_time = 300
    date.timezone = Europe/Amsterdam
    ```
    `upload_max_filesize`/`post_max_size` zijn nodig voor sjabloon-uploads
    (max 10 MB), `max_execution_time` voor de SSE-stream (max 5 minuten) en
    `date.timezone` omdat de app zelf geen tijdzone zet (PHP staat op Windows
    anders op UTC, terwijl MariaDB de servertijd gebruikt). Sta voor de
    back-upfunctie `exec` en `proc_open` toe.
- **Database:** MariaDB 10.5+ (aanbevolen: LTS-versie 10.11 of 11.4) of MySQL 8.0+.
  Voeg de `bin`-map van MariaDB toe aan de Windows-`PATH`-variabele, zodat
  `mariadb-dump` en `mariadb` vindbaar zijn voor de back-up- en herstelscripts.
- **PowerShell 7+ (`pwsh`):** vereist voor de geplande back-up-, herstel- en
  synchronisatiescripts.
- **Node.js 18+:** **alleen op een werkstation** voor de frontend-build — **niet op de
  productieserver**. De server draait uitsluitend de gebouwde bestanden.
- **Netwerk/firewall:**
  - Poort **443** (HTTPS) intern open voor de kantoor-pc's.
  - Poort **3306 (MySQL) gesloten** voor kantoor-pc's — de DB is alleen op de server
    bereikbaar (bijv. via `bind-address=127.0.0.1`).
- **Back-upmap buiten de webroot**, bijv. `D:\backups\kantoor` (nooit binnen de
  webroot, zodat back-ups niet via HTTP te downloaden zijn).

### 2. Bestanden op de server krijgen

De frontend is TypeScript en moet worden gebouwd; de server krijgt de **gebouwde**
bestanden. Bouw daarom op een werkstation:

```bash
npm ci
npm run build        # genereert dist/ (build:tokens + vite build)
```

> Let op: `npm run build:tokens` **alleen** genereert `design-tokens.css` en is
> **niet** voldoende — gebruik altijd `npm run build`.

Overdracht naar de server (kies één):

- **Aanbevolen (ondersteund):** de self-hosted-runner-route (`deploy.yml`, zie *Deploy*)
  of `scripts/deploy-lan.ps1` vanaf een werkstation. Deze bouwt, pakt in, kopieert naar
  de webroot en draait migraties met back-up.
- **Handmatig:** kopieer de **hele projectmap** (met `api/`, `vendor/`, `install.php`,
  `index.html`) naar de webroot en kopieer daarna de inhoud van `dist/` over de projectmap
  heen (zodat `index.html` de gebouwde versie wordt en de gehashte `assets/` erbij komen).

### 3. Webserver configureren

**Apache (XAMPP/2.4):** zet de projectmap als DocumentRoot, of voeg een Alias toe
(bijv. `Alias /kantoor-dashboard "D:/apps/kantoor-dashboard"` met een `<Directory>`-blok
dat `AllowOverride All` toestaat zodat de meegeleverde `.htaccess` actief blijft).
Zorg dat `mod_php`/`php_module` globaal is ingesteld (`.php` → `SetHandler`).

**IIS:** voeg een site toe met de projectmap als fysieke pad, en koppel `*.php` aan
`php-cgi.exe` via FastCGI (zie *PHP installeren op Windows Server* en *IIS — PHP laten
verwerken* hierboven). Geef de IIS AppPool-identiteit leesrechten op de projectmap en
schrijfrechten op `.env` (tijdens installatie) en `uploads/`.

**HTTPS:** installeer een intern certificaat (interne CA of zelfgetekend) en forceer
HTTPS. De app detecteert HTTPS en zet de session-cookie dan op `secure`.

**CSP (optioneel, alleen als ondersteund):** `default-src 'self'`. Verwijder
`unsafe-inline` **alleen** als de gebouwde frontend nonce/hash-ondersteuning heeft;
anders breekt de weergave. Test dit expliciet voordat je het in productie aanzet.

### 4. Database + DB-account aanmaken

Maak een lege database met utf8mb4-tekenset, een wegwerp-testdatabase voor de
wekelijkse hersteltest en een toegewijde applicatiegebruiker aan (via
phpMyAdmin/HeidiSQL of de MariaDB-client). Omdat `install.php` het schema (DDL) laadt,
de migraties **TRIGGER**-rechten nodig hebben voor de WWFT-audit-triggers en de
hersteltest tabellen en triggers in de testdatabase aanmaakt, moet het account meer
dan alleen DML-rechten hebben:

```sql
CREATE DATABASE kantoor_dashboard
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE kantoor_dashboard_test_restore
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE USER 'kantoor'@'localhost' IDENTIFIED BY '<sterk-wachtwoord>';
GRANT ALL PRIVILEGES ON kantoor_dashboard.* TO 'kantoor'@'localhost';
GRANT ALL PRIVILEGES ON kantoor_dashboard_test_restore.* TO 'kantoor'@'localhost';
FLUSH PRIVILEGES;
```

> `ALL PRIVILEGES` is hier bewust en veilig omdat het **alleen op deze databases**
> van toepassing is. Heb je een least-privilege-model nodig, geef dan minimaal
> `SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES, CREATE VIEW,
> SHOW VIEW, TRIGGER, CREATE TEMPORARY TABLES, LOCK TABLES` op beide databases.
> Staat de DB op een andere machine dan de webserver, gebruik dan `'kantoor'@'<server-ip>'`
> i.p.v. `'localhost'`.

> **Testdatabase:** `scripts/test_restore.ps1` dropt en hermaakt
> `kantoor_dashboard_test_restore` elke week en importeert daar de laatste back-up.
> `CREATE DATABASE`/`DROP DATABASE` vereisen `CREATE`/`DROP` op dat databaseschema
> (inbegrepen in `ALL PRIVILEGES`); dat recht geldt ook als de database nog niet bestaat.
> Zet nooit iets belangrijks in deze database.
>
> **Zelfde account voor alles:** voer `install.php`, de migraties én de hersteltest
> met hetzelfde DB-account uit. Audit-triggers worden met hun `DEFINER` in de back-up
> opgeslagen; is de database via een ander account (bijv. `root`) ingericht, dan kan
> het herstel van de triggers met fout 1227 mislukken.
>
> **Hostnaam:** met `DB_HOST=127.0.0.1` werkt `'kantoor'@'localhost'` zolang MariaDB
> reverse DNS doet (standaard). Staat `skip-name-resolve` aan, gebruik dan
> `'kantoor'@'127.0.0.1'`.
>
> **`sql_mode`:** een verse MariaDB draait standaard `STRICT_TRANS_TABLES` (XAMPP
> niet). Test de app met de `sql_mode` van de server; dat gebeurt in de acceptatietest (§10).

### 5. `.env` inrichten

De `.env` in de webroot bevat de configuratie. Twee manieren:

- **Via `install.php`** (stap 6): de installer schrijft zelf een `.env` en genereert
  `CREDENTIALS_KEY` automatisch (`bin2hex(random_bytes(32))` → 64 hex-tekens).
- **Handmatig:** kopieer `.env.example` naar `.env` en vul in. Verplichte sleutels:

  | Variabele | Waarde |
  |---|---|
  | `DB_HOST` | `127.0.0.1` (of DB-server) |
  | `DB_PORT` | `3306` |
  | `DB_NAME` | `kantoor_dashboard` |
  | `DB_USER` | `kantoor` |
  | `DB_PASS` | het DB-wachtwoord |
  | `APP_DEBUG` | `false` (nooit `true` in productie) |
  | `CREDENTIALS_KEY` | 64 hex-tekens, bijv. `openssl rand -hex 32` |

  Optioneel: `BACKUP_DIR` (buiten webroot), `TRUSTED_PROXY_IPS` (bij reverse proxy),
  `CREDENTIAL_ROTATION_MONTHS`, `ALERT_*`/`SMTP_*` (meldingen/e-mail), `SIMPLICATE_*`,
  `THREECX_*` (zie `.env.example`).

> **Kritiek — `CREDENTIALS_KEY`:** deze sleutel versleutelt de opgeslagen
> inloggegevens (AES-256-GCM). **Raak je hem kwijt, dan zijn die gegevens onherstelbaar.**
> Bewaar hem daarom veilig (bijv. in de wachtwoordkluis) en houd hem stabiel tussen
> herstarts en updates. Wijzig hem nooit zonder de opgeslagen inloggegevens opnieuw in te
> voeren.

### 6. Eerste inrichting + migraties (tot `db_version = 76`)

1. **Eerste inrichting** via de browser:
   ```
   https://<server>/kantoor-dashboard/install.php
   ```
   De installer draait `schema.sql`, zet `db_version = 1` en hernoemt zichzelf daarna
   naar `install.php.bak`. (Of gebruik `scripts/migrate.php` / `update.php` als je de DB
   al handmatig hebt ingericht.)
2. **Migraties draaien** voor de WWFT/AMLR-module en overige migraties — met back-up
   vooraf via de CLI-runner (idempotent):
   ```
   php scripts/migrate.php --dry-run    # toont wat er zou draaien
   php scripts/migrate.php --backup     # back-up buiten de webroot, daarna migreren
   ```
   Klaar wanneer gemeld wordt dat er geen migraties meer beschikbaar zijn en
   `db_version = 76` is bereikt. (Web-`update.php` kan ook, beheerders-only.)

### 7. Gebouwde frontend activeren

Zorg dat de **gebouwde** frontend in de webroot staat (zie §2): `index.html` verwijst dan
naar de gehashte bestanden in `assets/` (`.js`/`.css`), niet naar `assets/main.ts`. De
dev-`index.html` (die naar `.ts` verwijst) werkt alleen onder de Vite dev-server en niet
onder Apache/IIS in productie.

### 8. Hardening toepassen

Draai de hardening-checklist en eis exit-code 0 vóór ingebruikname:

```
php scripts/security-check.php
```

Controles/aanpak:

- `install.php` geblokkeerd/hernoemd (doet de installer zelf; controleer het).
- `.env`, `*.bak`, `*.sql`, `*.log` niet downloadbaar (via `.htaccess`/`web.config`).
- Back-upmap buiten de webroot; `uploads/` niet direct bereikbaar.
- `APP_DEBUG=false`; geldige `CREDENTIALS_KEY`; `db_version` actueel.
- Session-cookie `httponly` + `samesite=Strict` + `secure` (bij HTTPS).
- `TRUSTED_PROXY_IPS` instellen als de app achter een reverse proxy draait.

### 9. Geplande taken registreren

Registreer de Windows-taken (elevated PowerShell) voor sync, alerts, back-up en
restore-test:

```powershell
pwsh .\scripts\register-scheduled-tasks.ps1
```

Dit maakt `KantoorDashboard_SimplicateSync` (dagelijks 19:00),
`KantoorDashboard_AlertCheck` (elke 10 min, incl. deadline-mails),
`KantoorDashboard_Backup` (dagelijks 23:00) en `KantoorDashboard_RestoreTest`
(wekelijks zondag 06:00). De back-up/restore-resultaten zijn zichtbaar in het
Status-scherm.

### 10. Acceptatietest

Leg de volgende acceptatiecriteria vast (allemaal moeten slagen):

- [ ] Interne URL `https://<server>/kantoor-dashboard/` laadt de volledige UI.
- [ ] Inloggen met een beheerder lukt; MFA/TOTP werkt voor beheerders.
- [ ] Status-scherm toont `db_version = 76` en "geen openstaande migraties".
- [ ] `php scripts/security-check.php` geeft exit-code 0 ("alles ok").
- [ ] `php scripts/migrate.php --dry-run` meldt "up-to-date".
- [ ] 2+ tabbladen/browser-sessies tegelijk werken zonder elkaars sessie te breken.
- [ ] DB-transacties werken (taak/dossier aanmaken + wijzigen).
- [ ] App getest met de `sql_mode` van de server (standaard `STRICT_TRANS_TABLES`): geen databasefouten bij aanmaken/wijzigen.
- [ ] Server-restart getest; app komt vanzelf weer omhoog.
- [ ] Back-up gemaakt (buiten webroot) en restore-test geslaagd.
- [ ] CSP/HTTPS-check: geen console-fouten, cookie `secure`, geen mixed-content.
- [ ] Geplande taken staan actief in de Taakplanner.

### 11. Rollback en wijzigingsbeheer

- Plan een onderhoudsvenster en maak **vóór** elke wijziging een back-up (DB + webroot).
- Rollback: herstel de vorige webroot-map en de back-up; draai `migrate.php` niet terug
  (migraties zijn vooruitlopend) — herstel liever de DB uit de back-up.
- Houd `main` beschermd (branch protection) en beperk runner-rechten tot de webroot.

### 12. Verwijzingen binnen deze README

- Gedetailleerde basisinstallatie: *Installatie* (§1–§6).
- `.env`-variabelen: *Configuratie (.env)* en `.env.example`.
- Hardening: *Productieserver-harden*.
- Deploy (runner / LAN / SSH): *Deploy*.
- Migraties: *Migraties* en `scripts/migrate.php`.

## Licentie

© 2026 mr. M.L.M.A. Steegh RB — intern gebruik.
