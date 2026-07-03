# Kantoor-Dashboard

Intern Fiscaal Juridisch Dashboard — takenbeheer, gebruikersbeheer en projectmanagement voor een klein team (5–15 medewerkers).

## Functionaliteiten

- **Takenbeheer** — Kanban-bord, kalenderweergave, overzichtstab; drag & drop wijzigt status
- **Gebruikersbeheer** — Aanmaken, bewerken, verwijderen; rollen: `medewerker` en `beheerder`
- **Authenticatie** — Wachtwoord (bcrypt), sessie (8 uur timeout), CSRF-bescherming, rate limiting (5/sec per IP)
- **Audit-log** — Alle mutaties worden gelogd (wie, wat, wanneer)
- **Backup** — PowerShell-script (mysqldump) voor Taakplanner
- **Web Installer** — `install.php` voor eerste inrichting (`.env`, database, admin-gebruiker)
- **Web Updater** — `update.php` voor schema-migraties met backup vooraf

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

## Tests

```bash
npm install
npm test          # Vitest unit tests (31)
.\test.ps1        # smoke tests API (14)
.\backup.ps1      # backup
```

## Licentie

© 2026 mr. M.L.M.A. Steegh RB — intern gebruik.
