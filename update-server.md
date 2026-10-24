# Update-plan — Centrale kantoorserver (build-modus actief)

Dit document beschrijft de aanbevolen volgorde voor het bijwerken van de
kantoor-dashboard applicatie op een centrale server, gebaseerd op de huidige
`main` (`design-system` + audit 0 + PHP 8.5.12 / DB 71).

## 1. Voorbereiding (system administrator)
- Bevestig OS / PHP / MB-versie (zie README.md §Vereisten)
- Controleer `C:
xampp\php\php.ini`: `extension=pdo_mysql` ingeschakeld
- Noteer `BACKUP_DIR` (buiten webroot, zie `.env`)
- Zorg voor `.env` met `DB_HOST`, `DB_PASS`, `CREDENTIALS_KEY`

## 2. Back-up (vooraf)
```powershell
# Voorbeeld (pas paden aan)
mysqldump -u kantoor -p kantoor_dashboard > C:\backups\kantoor_$(Get-Date -f yyyyMMdd).sql
# Config en design-tokens veiligstellen
copy .env .env.backup.$(date +%Y%m%d)
```

## 3. Update-volgorde
1. **Pull / kopieer** nieuwe bestanden naar server (`main` of tag).
2. **Build** frontend: `npm run build` (genereert `assets/design-tokens.css`, `dist/`).
3. **Migraties**: `php scripts/migrate.php --dry-run` → `php scripts/migrate.php` (idempotent; stop bij echte syntax-fouten, negeer "bestaat al").
4. **Bepaal DB-versie**: `SELECT version FROM migrations ...` moet `71` tonen.
5. **Herstart Apache** (XAMPP / IIS) zodat `php.ini` en nieuwe modules geladen worden.
6. **Test toegang**: `http://<server>/kantoor-dashboard/` → inloggen → `api/usage.php` geen 500.

## 4. Validatie (CI-achtig)
- `npm test` (866/866 verwacht)
- `npm run build` (garantieer geen build-fouten)
- `npm audit --audit-level=high` (0 kwetsbaarheden — met vitest 5.0.5)
- Controleer `check_db_version.php` via browser voor `DB_VERSION=71`

## 5. Rollback (als nodig)
```bash
git reset --hard b247ac4  # terug naar vorige stabiele docs-state
git push --force-with-lease origin main  # alleen als expliciet bedoeld
```

## 6. Opmerkingen bij deze release
- Design-system (Fase 2-3) op `main`: tokens, primitives, toast, docs.
- `php.ini` vereist `extension=pdo_mysql` (al ingesteld bij PHP 8.5.12 install).
- Geen productiedata gewijzigd in deze release.
