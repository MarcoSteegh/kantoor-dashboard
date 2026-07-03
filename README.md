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

- PHP 8.0+
- MySQL of MariaDB
- Windows Server (ontwikkeld en getest op Server 2022)

## Installatie

1. Clone de repo naar `C:\inetpub\wwwroot\kantoor-dashboard\` (of een andere webroot)
2. Maak een MySQL-database aan (bijv. `kantoor_dashboard`)
3. Maak een MySQL-gebruiker aan met `SELECT, INSERT, UPDATE, DELETE` op die database
4. Open `http://server/install.php` in een browser
5. Vul database-gegevens en admin-wachtwoord in
6. Klaar — dashboard is bereikbaar op `http://server/`

## Configuratie (`.env`)

| Variabele | Voorbeeld | Omschrijving |
|---|---|---|
| `DB_HOST` | `localhost` | MySQL-host |
| `DB_PORT` | `3306` | MySQL-poort |
| `DB_NAME` | `kantoor_dashboard` | Databasenaam |
| `DB_USER` | `dashboard_user` | MySQL-gebruiker |
| `DB_PASS` | `geheim` | MySQL-wachtwoord |
| `APP_DEBUG` | `false` | `true` voor foutmeldingen in browser |

## Tests

```bash
npm install
npm test          # Vitest unit tests (31)
.\test.ps1        # smoke tests API (14)
.\backup.ps1      # backup
```

## Licentie

© 2026 mr. M.L.M.A. Steegh RB — intern gebruik.
