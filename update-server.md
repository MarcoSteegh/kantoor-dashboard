# Update-plan - Centrale kantoorserver

Dit document beschrijft de aanbevolen volgorde voor het bijwerken van de
kantoor-dashboard applicatie op de centrale server (huidige `main`, DB-versie 76).

## 1. Voorbereiding (system administrator)
- Bevestig OS / PHP / MariaDB-versie (zie README.md "Vereisten").
- Controleer `php.ini`: `extension=pdo_mysql` ingeschakeld.
- Noteer `BACKUP_DIR` (buiten webroot, zie `.env`).
- Zorg voor een werkend `.env` (`DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS`, `CREDENTIALS_KEY`, enz.).

## 2. Back-up (vooraf)
```powershell
# Voorbeeld (pas paden aan)
mysqldump -u kantoor -p kantoor_dashboard > C:\backups\kantoor_$(Get-Date -f yyyyMMdd).sql
# Config veiligstellen
Copy-Item .env .env.backup.$(Get-Date -f yyyyMMdd)
```

## 3. Update-volgorde
1. **Pull / kopieer** nieuwe bestanden naar de server (`main` of tag).
2. **Build** frontend: `npm run build` (genereert `dist/`).
3. **Migraties (dry-run eerst)**:
   - `php scripts/migrate.php --dry-run`
   - `php scripts/migrate.php`
   (idempotent; voert alleen pending migraties uit.)
4. **Controleer DB-versie**: de runner rapporteert de versie, of controleer in MySQL:
   - `SELECT MAX(version) AS db_version FROM db_version;` (verwacht: `76`).
5. **Herstart webserver/PHP** (IIS/Apache) zodat nieuwe code/config geladen is.
6. **Test toegang**: open de applicatie, log in, controleer dashboard/planning en een muterende actie.

## 4. Validatie
- `npm test` (958 tests verwacht)
- `npm run typecheck`
- `npm run lint`
- `npm run build`
- `php scripts/migrate.php --dry-run` (geen pending migraties)

## 5. Rollback (als nodig)
- Herstel de database-back-up (`mysql ... < backup.sql`).
- Zet de vorige applicatiebestanden terug (vorige release/tag).
- Herstart webserver/PHP en controleer login + kernschermen.

## 6. Opmerkingen bij deze release
- Bevat o.a. BTW maand-/jaaraangifte met per klant regime (migratie 076), MFA-hardening
  (eenmalige MFA-login tokens, migratie 075), WWFT/validatie-fixes en UI-verbeteringen
  aan planning (rechtsvormen, jaarselecties, fiscale standaarddeadlines, BTW-reeks per klant en "Alle jaren" in klantdetails) en dashboard ("Nieuw voor jou" compact/scrollbaar).
- `php.ini` vereist `extension=pdo_mysql`.
- Geen handmatige productiedata-wijziging nodig; migraties regelen de schema-update.
