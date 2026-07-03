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

## Installatie

### 1. Bestanden plaatsen

Kopieer de volledige map naar de webserver, bijvoorbeeld:

| Webserver | Doelmap |
|---|---|
| **IIS** | `C:\inetpub\wwwroot\kantoor-dashboard\` |
| **Apache/XAMPP** | `C:\xampp\htdocs\kantoor-dashboard\` |

Je kunt de repo klonen of de ZIP downloaden van GitHub.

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

> **Let op**: `'kantoor'@'localhost'` werkt alleen als de database op dezelfde server draait.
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
