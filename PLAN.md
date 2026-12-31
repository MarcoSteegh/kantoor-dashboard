# Actieplan — Kantoor-Dashboard

Prioriteit: 🔴 hoog / 🟡 midden / 🟢 laag — op basis van CTO-review Q3 2026.

## 📊 Scorebeeld CTO-review Q3 2026: 8.5/10

Deze score is de oorspronkelijke Q3-review en is niet opnieuw beoordeeld op basis
van de onderstaande werkboomwijzigingen.

| Dimensie | Score | Toelichting |
|---|---|---|
| CI/CD & tooling | 🟢 9/10 | GitHub Actions, Vite, PHPStan, 895 Vitest-unit-tests + 985 API-integratietests, ESLint, API-contract check |
| Security | 🟢 9/10 | bcrypt, prepared statements, CSRF, rate limiting, CSP, account lockout, AES-256-GCM versleuteling |
| API-design | 🟢 8/10 | RESTful, contract-validatie (Python, method-scoped), response helpers |
| Backend-architectuur | 🟢 8/10 | PHPStan level 5, centrale validatie, response format, audit- en foutenlogging |
| Testdekking | 🟢 9/10 | 895 Vitest + 64 Playwright E2E + 985 API-integratietests; **frontend-dekkingsdrempel 75% stmts/funcs/lines en 70% branches** geforceerd in CI, laatste meting 14-10-2026: 84.55/71.32/85.41/87.48 |
| Frontend-architectuur | 🟢 9/10 | 12+ Lit componenten, TypeScript strict, dashboard + toegang + mappenstructuur + modellenbank |
| ESLint/consistentie | 🟢 8/10 | Prettier + ESLint actief, alle .js verwijderd |
| Type safety | 🟢 9/10 | Volledige TS-migratie, strict mode, alle componenten getyped |

## Werkboomstatus 2026-12-31 (huidige stand 1.15.0)

Versie `1.15.0` in `api/version.php`, `package.json` en `openapi.yaml` (info-versie).
Migraties tot `db_version = 76` (75 bestanden, `001`-`076`; `018` ontbreekt),
1030 HTTP-integratiechecks, 958 Vitest-tests (49 bestanden), 64 E2E. Op 2026-12-28/29
en 2026-12-31 afgerond:

- **Klantdetail herbouwd** (`assets/components/client-detail.ts`, `assets/style.css`,
  `assets/components/ui/KcIcon.ts`): hero met klantnaam, pills voor klantnummer en
  rechtsvorm, acties voor planningitem/bewerken en een info-overzicht met iconen
  (e-mail, 3CX-telefoon, adres, relatiebeheerder, assistent, contactpersonen); lege
  velden worden verborgen. Bestaande design-tokens, dark mode, escaping en
  `data-on`-links zijn behouden; `KcIcon` kreeg eigen shadow-DOM-sizing.
- **Accountancyvelden uit Simplicate** (migratie `074_client_accountant_fields.sql`):
  `accountant` en `assistant_accountant` op `clients`; de Simplicate-client haalt de
  volledige respons op (incl. `custom_fields`), `simplicateCustomFieldValue()` leest
  de velden en de sync slaat ze op; `api/clients.php` levert ze aan de frontend.
- **Gedeactiveerde klanten** (`is_active = 0`): verborgen in klantenkaarten, recente
  klanten, verjaardagen, klantfilter, batch-planning en keuzelijsten voor nieuwe
  taken/planningitems; `api/clients.php` levert `is_active`, de frontend filtert met
  `isClientActive()`. Historische planningitems blijven zichtbaar/herleidbaar en bij
  bewerken blijft de bestaande klant behouden; `api/planning.php` weigert nieuwe items
  voor gedeactiveerde klanten (409) en batch-planning gebruikt alleen `is_active = 1`.
- **Syncwaarschuwing**: `inactiveClientsWithOpenTasks()` matcht open taken (status
  niet `Afgerond`/`gereed`) op genormaliseerde klantnaam uit `[[DOSSIER_META]]` of
  legacy notities/titel. `api/sync.php` retourneert `inactive_clients_with_open_tasks`
  en logt een samenvatting; de instellingen tonen een statusregel en `warning`-toast;
  `api/sync-cron.php` print dezelfde waarschuwing. Er worden geen taken automatisch
  verwijderd of afgesloten.
- **Planningsmodal sluiten**: preset-klant wordt vóór `showModal()` gezet via
  `openPlanningModal(undefined, clientId)` zodat Annuleren/× direct sluit; de
  bevestigingsdialoog (`KcConfirm`) krijgt een z-index boven de hoogste open modal.
- **Modal-wijzigingscontrole verfijnd**: `openUsersModal()` reset nu ook de bewerven/verwijderen selecten en velden vóór `showModal()`, zodat de async selectopvulling de snapshot niet als onopgeslagen wijziging markeert; `template-edit-modal` (met bewerkbaar naamveld) krijgt ook de bevestiging bij onopgeslagen wijzigingen bij sluiten; bij het vastleggen van een kantoordocument wordt de snapshot alleen voor de documentvelden bijgewerkt, en na het opslaan van de complianceinstellingen wordt de wijzigingsstatus gewist voordat het paneel sluit.
- **Planningsoverzicht rechtsvormen**: alle rechtsvormen expliciet herkend, personen zonder rechtsvorm als `Particulier`.
- **Jaarselecties/klantdetails**: drie jaarselecties blijven in sync, `viewClient()` gebruikt `store.planningYear` en klantdetails tonen het actieve jaar.
- **Dashboard "Nieuw voor jou"**: `#dashboard-panel` met `view-scroll`, begrenste intern scrollbare `.news-list` en optionele "Toon alles (N)"-uitklap bij grote batches.
- **Fiscale deadlines en BTW-reeks**: automatische standaarddeadline in de planningmodal, per klant een BTW-reeks voor een jaar met voorvertoning/optioneel deadline-herstel, en "Alle jaren" in klantdetails.
- **2FA-reset (nieuwe telefoon)**: `POST /api/mfa.php` met `action=reset` + `user_id` (beheerders-only) en CLI `scripts/reset-mfa.php <naam>` via `api/mfa-reset-lib.php`; wist 2FA-geheim, `mfa_login_tokens`, `active_sessions` en `login_attempts` en logt `mfa_reset`. Knop in **Medewerkers beheren**; de medewerker enrolt zelf bij de volgende login.
- **Tests**: 958 Vitest-tests in 49 bestanden (nieuw `tests/task-modal.test.ts` en
  uitbreidingen voor filtering, historie, warning-toast, syncwaarschuwing en
  modal-sluiten en BTW-reeks); datumafhankelijke verjaardagstest gebruikt fake timers.
  Typecheck, lint, build en PHP-syntaxiscontrole groen.

Fase 4 (kantoor-governance) is open; migratie 068 is daarvoor gereserveerd.

## Werkboomstatus 2026-10-23 (historie; stand 1.15.0)

Versie `1.15.0` in `api/version.php`, `package.json` en `openapi.yaml` (info-versie).
Migraties tot `db_version = 71`, 985 HTTP-integratiechecks, 895 Vitest-tests
(45 bestanden), 64 E2E. Sinds 2026-10-14 zijn toegevoegd:
- **Migratie 070** (`070_wwft_risk_indicators_reviewed.sql`): `risk_indicators_reviewed` op `wwft_dossiers` — bevestiging dat risico-indicatoren nagelopen zijn.
- **Migratie 071** (`071_task_reject_return.sql`): taakweigering/teruggeven-workflow — `created_by`, `rejected_at`, `rejected_by`, `rejection_reason`, `original_assignee` op `tasks`; API-acties `reject`/`reassign`; notificatie naar maker.
Fase 4 (kantoor-governance) is open; migratie 068 is daarvoor gereserveerd.

## Werkboomstatus 2026-10-07 (uitgebracht in main)

De applicatieversie blijft `1.14.1` in `api/version.php`, `package.json` en de
lockfile; de volgende wijzigingen staan in `main` en zijn nog niet als release
vastgesteld.

- Migraties 047–052 blokkeren hard-delete via klant/dossier, slaan relatie-einde
  en relatieweigering expliciet op, voegen versiegebonden seniorbesluiten toe,
  blokkeren directe audittrail-UPDATE/DELETE met database-triggers en voegen
  `wwft_identity_verifications` toe (identificatie en verificatie volgens
  kantoorformulier P1-02, versie 1 februari 2022).
- Identiteitsverificatie is een eigen dossieronderdeel (niet meer een veld in
  stapdata): de goedkeuringsgate eist minimaal één vastgelegde persoon; de UI toont
  de sectie in het dossierdetail en PDF/DOCX nemen het onderdeel op. UBO-gegevens en
  relatie-evidence zijn in de detail-UI vast te leggen. Old/new-audit-snapshots zijn
  aanwezig en de gepagineerde trail is zichtbaar en wordt volledig in PDF/DOCX
  opgenomen.
- Reviewtermijn volgt de risicoklasse (hoog 1 jaar, normaal 2 jaar, laag 5 jaar) en wordt
  server-side uit `last_review_date` afgeleid; de client mag de datum niet kiezen.
- Dossier plus acht stappen wordt atomair aangemaakt. Migratie 050 blokkeert
  audittrail-`UPDATE`/`DELETE` zolang triggers actief zijn; DDL/`TRIGGER`-rechten
  kunnen ze wijzigen, dus privilege-separatie blijft open.
- API weigert UBO-claims bij eenmanszaak en rechtsvormconversies zolang er
  UBO-claims bestaan; legacy-data wordt alleen expliciet, met audit-snapshot, geleegd.
- `senior_goedkeurder` is een afzonderlijke MFA-rol; de server handhaaft de gate
  en houdt bevestigde PEP-maatregelen canoniek bij vervanging.
- Er is geen automatische vijfjaarstermijn/purge. De bewaartermijn is wel
  instelbaar (`retentionYears`, standaard 5 jaar, rol `beheerder`) en de server
  berekent per dossier een vervaldatum uit relatie-einde of -weigering, zichtbaar
  in het dossierdetail en in een read-only overzicht; een wisbeweging bestaat
  niet. Occasionele transacties en
  transactieweigeringen blijven extern; overige open compliancepunten staan in
  [`WWFT-VASTLEGGING-COMPLIANCE.md`](WWFT-VASTLEGGING-COMPLIANCE.md).
- Laatste volledige Playwright-run: 64 tests, alle geslaagd.
- **Toepasselijke onderzoeksstappen per cliëntcategorie** (2026-10-06): de server leidt de
  toepasselijke van de acht WWFT-stappen uit de cliëntgegevens af en hanteert die in de
  goedkeuringsgate en het werkstroom-snapshot. Particulier → stappen 5–8, eenmanszaak →
  1 + 5–8, rechtspersoon/organisatie → 1–8 (conservatief bij onbekende kenmerken). De
  detail-UI, PDF/DOCX en het OpenAPI-schema zijn hierop bijgewerkt (`client_category`,
  `applicable_steps`). Unit 697 (40 bestanden), HTTP-integratie 701 checks.
- **HTTP-foutafhandeling refreshAll()** (2026-10-07): `assets/app.ts` valideert nu `res.ok`
  en gooit een fout bij HTTP 4xx/5xx, zodat `refreshAll()` geen lege data toont bij
  authenticatiefouten of serverfouten.
- **Bundle-splitting (lazy-load WWFT/export)** (2026-10-07): `assets/navigation.ts` laadt
  `assets/wwft.ts` en `assets/components/wwft-overview.ts` pas op eerste bezoek van het
  WWFT-tab. Main chunk 291 kB (was ~1,19 MB); WWFT-overview chunk 890 kB (lazy).
- **Toegankelijke hoofdnav** (2026-10-07): `index.html` + `assets/navigation.ts` + `assets/planning.ts`:
  `<div class="main-tab">` → `<button role="tab" aria-selected="...">`, correcte
  `tabindex`/`aria-selected`/`aria-controls`; sub-tabs in Planning/Dossiers eveneens
  semantisch (`<button role="tab">`).
- **E2E-tests in CI** (2026-10-07): Nieuwe `e2e`-job in `.github/workflows/test.yml`
  (Playwright + MySQL-service), draait naast `api-integration`.
- **npm audit fix** (2026-10-07): `source-map-js@1.2.1` HIGH advisory opgelost via
  `npm audit fix`; CI `npm audit --audit-level=high` is nu groen.

## ✅ Gereed

### Fase 1 — Basis
- ✅ CI/CD: GitHub Actions (`npm test`, `npm run build`, PHPStan)
- ✅ API-integratietests: 30+ tests, edge cases, auth, validatie
- ✅ OpenAPI spec: 28 paden / 56 operations / 55 schemas (`openapi.yaml`, bidirectionele PHP-contractcheck per pad/methode/action)
- ✅ Centrale frontend validatie: `validate.ts`
- ✅ KVK-nummer verwijderd, geboortedatum toegevoegd
- ✅ UI polish: dark toggle, loading spinner, modal fade-in
- ✅ ESLint + Prettier config + CI check
- ✅ Centrale error wrapper: `apiCall(fn, context, successMsg)`
- ✅ `tsconfig.json` — strict mode
- ✅ Frontend-rendering tests: 35+ tests (Kanban, calendar, summary, modals)
- ✅ API-contract validatie: Python script + CI

### Fase 2 — Stabiliteit & kwaliteit
- ✅ **PHP laag opschonen**: response helpers, centrale validatie, PHPStan level 5, audit logging
- ✅ **Lit componenten (12)**: alle componenten gemigreerd naar TypeScript
- ✅ **Volledige TS-migratie**: `store.ts`, `config.ts`, `api.ts`, `auth.ts`, `validate.ts`, `app.ts`, alle componenten
- ✅ **Legacy .js verwijderd**: geen JavaScript bestanden meer in de frontend
- ✅ **164 tests + 55 E2E tests + 129 API-integratietests**: alle onderdelen gedekt
- ✅ **Backup restore-test**: `scripts/test_restore.ps1`, CI syntax check

### Fase 3 — Security hardening
- ✅ **P0**: `install.php` hernoemd naar `.bak` na installatie; `update.php` CSRF token + check
- ✅ **P1**: Account lockout (10 pogingen/30 min); `reassign.php` validateExists; API rate limiting (30 req/min)
- ✅ **P2**: `import.php` CLI-only; `.htaccess` + `web.config` bescherming voor .env/.bak/.sql/.log
- ✅ **P3**: Rate limit hits gelogd in `audit_log`; `api_requests` table cleanup
- ✅ **Trusted proxy support**: `getClientIp()` met `TRUSTED_PROXY_IPS` configuratie
- ✅ **Backup veiligheid**: backup via temp `.cnf` i.p.v. `putenv()`; backups buiten webroot

### Fase 4 — UI/UX verbeteringen
- ✅ **Focus-visible**: keyboard-navigatie zichtbaar
- ✅ **Touch fallback**: status dropdown i.p.v. drag-drop op mobiel
- ✅ **Loading-state**: knop disable + "Opslaan…" tijdens save
- ✅ **Filter bar**: collapsibel op mobiel, wis-filters knop
- ✅ **Dark mode**: type badge kleuren via CSS variables, `.done` opacity aangepast
- ✅ **Jaargrid**: sticky gradient fade als scroll-indicator
- ✅ **Login polish**: `<form>` wrapper, `type="submit"`, button disable tijdens authenticatie

### Fase 5 — Telefonie & API stabiliteit
- ✅ **3CX integratie**: `ThreeCX.php` klasse, `call.php` endpoint, bel-icoon in klantdetails/klantenlijst, `call_log` tabel
- ✅ **Gebruikersbeheer uitgebreid**: bewerken (naam, rol, extensie), `PUT` endpoint
- ✅ **Klant contactpersonen**: telefoonveld, `mailto:` links, verticale weergave met iconen
- ✅ **API stabiliteit**: `apiRequest()` refactored — geen retry bij API-fouten, foutmelding 1× i.p.v. 3×
- ✅ **Bugfixes**: `currentUser()` → `requireAuth()`, deadline hint aangepast (dd-mm-jjj)

### Fase 6 — Simplicate integratie & klantclassificatie
- ✅ **Simplicate API client**: `Simplicate.php` klasse met paginering, SSL-fix, `.simplicate.nl` suffix handling
- ✅ **Simplicate sync**: handmatig via Instellingen-modal + automatisch via `sync-cron.php` (Windows Task Scheduler)
- ✅ **Klanttype classificatie**: `type` kolom (person/organization) op basis van Simplicate ID prefix
- ✅ **Medewerker filtering**: `relation_label` kolom, regex-patroon filtering op alle plekken
- ✅ **Klanttype filter**: op zowel Planning als Klanten tabs (Alle/Personen/Organisaties)
- ✅ **Instellingen-modal**: centrale plek voor Sync en Medewerkers beheren
- ✅ **Planning zoekfunctie**: zoekbalk die zoekt op klantnaam, taak-code en notities
- ✅ **Dynamische jaar-selecties**: automatisch gevuld (vorige jaar t/m +3 jaar)
- ✅ **Aria-labels**: toegankelijkheid op alle filter-elementen
- ✅ **Verjaardagsoverzicht**: gegroepeerd per dag in tabel-indeling
- ✅ **Dubbele klantdetectie**: fuzzy matching bij klant aanmaken

### Fase 7 — Dashboard, Toegang & Mappenstructuur
- ✅ **Dashboard homepage**: standaard startview met "Mijn taken vandaag", verlopen deadlines, aankomende deadlines, verjaardagen, jaarkalender
- ✅ **Toegang tab**: inloggegevens beheer met AES-256-GCM versleuteling; 7 categorieën; gegroepeerde weergave; zoeken; wachtwoord tonen/kopiëren
- ✅ **Mappenstructuur tab**: directe mapaanmaak via File System Access API; Zakelijk/Particulier templates; live preview; klantnummer-check; IB-dossier uitsluiten checkbox
- ✅ **Bugfixes**: multipart/form-data handling, `catch (\Throwable)`, TextRun extractie, `VALID_CATEGORIES` uitbreiding

### Fase 8 — Modellenbank, Performance & Kwaliteit
- ✅ **Modellenbank tab**: sjablonen beheren (upload, download, verwijderen); categorieën; backend API; `templates` tabel
- ✅ **Performance**: lazy loading (50 items, load-more), debounce 200ms op alle zoekvelden
- ✅ **E2E tests**: 50 Playwright tests (CRUD flows, edge cases, netwerkfouten, langzame connectie)
- ✅ **Error boundaries**: globale handlers + per-component try/catch in render()
- ✅ **Deadline-notificaties**: automatische meldingen bij inloggen + SSE push
- ✅ **CSV-export**: planning en klantenlijst
- ✅ **Accessibility**: 38 labels met `for` attributes
- ✅ **UI**: tab volgorde, h2 uitlijning, filter bar fix, klantnummer label
- ✅ **Data-integriteit**: E2E tests eigen testdata + afterEach cleanup; binary logging aangezet
- ✅ **Beveiliging**: user_id in audit_log, terugkerende taken
- ✅ **Modellenbank vereenvoudigd**: directe download i.p.v. variabele substitutie

### Fase 9 — Monitoring & deploy
- ✅ **Healthcheck + foutenlogboek**: `api/health.php` (alleen beheerder) toont DB/migratiestatus, credentials-key, fouten 24u/7d + recente, actieve sessies; `app_log`-tabel (migratie 024) met `logAppError()` op alle API-catches
- ✅ **CLI-migratierunner**: `scripts/migrate.php` — idempotent, `--dry-run`/`--backup`/`--env`, exit-codes voor de pipeline; lokaal + CI getest
- ✅ **Deploy-pipeline template**: `.github/workflows/deploy.yml` — build → tarball (incl. vendor, excl. .env) → SSH → `migrate.php --backup`
- ✅ **Gebruiksstatistieken** (1.9.18): `usage_log` (migratie 025) + `trackUsage()`-tracking in de frontend; "Gebruik"-kaart in het Status-scherm (per module en per medewerker)
- ✅ **Fouten als opgelost markeren** (1.9.19): `app_log.resolved_at/resolved_by` (migratie 026), `api/errors.php` (beheerder), badges + filter + markeer/Heropen-knoppen in het Status-scherm; tellers 24u/7d tellen alleen openstaande fouten
- ✅ **Actieve sessies kloppend** (1.9.19): `active_sessions.last_activity` (migratie 027) als hartslag per request; verlopen sessies worden bij inloggen opgeruimd; Status-teller telt alleen sessies binnen 8 uur
- ✅ **Request-logging met timing** (1.9.21): `request_log` (migratie 028) legt elke API-request met duur vast; Status-scherm toont per-endpoint response-tijden + traagste verzoeken
- ✅ **Backup-fix Windows/MariaDB**: gedeelde `api/mysqldump.php` (`--defaults-file` als eerste optie + `proc_open`); mislukte back-up stopt de migratie
- ✅ **Deploy-target (kantoor-LAN)**: `scripts/deploy-lan.ps1` — build → tarball (zelfde uitsluitingen als de pipeline) → scp → SSH → `php scripts/migrate.php --backup`; config via `deploy-lan.config.json` (niet in git), voorbeeld in `deploy-lan.config.example.json`; draait met `npm run deploy:lan`
- ✅ **Automatische deploy via self-hosted runner**: `deploy.yml` deployt handmatig via `workflow_dispatch` (automatisch bij merges is bewust uitgeschakeld). Omdat GitHub-hosted runners de LAN-server niet bereiken, draait de deploy-job op een **self-hosted runner met label `kantoor-lan` op de productieserver**: gate (pollt de CI-workflow `test.yml` op dezelfde commit en eist groen) → build (Vite-frontend gebundeld in de root, `vendor/` meegenomen, `.env`/`uploads`/`backups`/`deploy-lan.config.json`/`*.log` uitgesloten; fix: `dist/` wordt nu in de root geplaatst i.p.v. meegeleverd) → deploy (archief in `DEPLOY_PATH` leggen + `php scripts/migrate.php --backup`). Configuratie via repository-variabelen `DEPLOY_PATH` (verplicht) en `PHP_BIN` (optioneel); `concurrency`-groep voorkomt overlappende deploys; de SSH-route voor een publiek bereikbare server blijft als alternatief gedocumenteerd in README.
- ✅ **MFA (2FA/TOTP)** voor beheerdersaccounts (1.10.0): `totp_secret`/`totp_enabled` (migratie 029), `api/totp.php` (SHA1/6 cijfers/30s ±1), MFA-stap in login + eenmalige enroll bij nieuwe beheerders, self-service in/uitschakelen via `api/mfa.php`, QR-code + handmatige sleutel in de instellingen-modal

### Fase 10 — Dependency-veiligheid
- ✅ **Composer-pinning** (1.10.8): wildcards vervangen door concrete ranges (`phpword ^1.1`, `pdfparser ^2.12`), `license: proprietary`, lockfile-content-hash bijgewerkt
- ✅ **Kwetsbaarheidsmonitoring** (1.10.8): Dependabot (wekelijks: npm, Composer, GitHub Actions) + `npm audit --audit-level=high` en `composer audit` in CI; `npm audit fix` bracht `undici` 7.28.0 → 7.29.0 (4 high-advisories weg); beide audits nu schoon

### Fase 11 — WWFT/AMLR-module
- ✅ **WWFT/AMLR-dossiers** (1.14.0): een dossier per bestaande klant met de 8 verplichte TIKL-stappen, één verwijzing per stap naar Permanent dossier (`P12 - WWFT/T1..T8`), risicoklasse-voorstel met override + reden; Simplicate KVK/rechtsvorm-prefill; klanttype-filter in de WWFT-selectie (migraties 036-045)
- ✅ **Juridisch gecorrigeerde workflow**: feiten → risicofactoren → risicobeoordeling → CDD-maatregelen; gescheiden concepten `RiskProfile ≠ MandatoryMeasure ≠ ScreeningFinding ≠ CDDFailure ≠ Suspicion`; `RegulatoryContext` leidend (AMLR pas vanaf 10-07-2027), PENDING_LEGAL_REVIEW voor onzekere regels; UBO-graaf (eigendom & controle apart, Art. 51-60); ReviewEngine (Art. 26)
- ✅ **Post-implementatie-audit afgerond** (1.14.0):
  - State machine in `api/wwft.php` (statusovergangen afgedwongen; `geweigerd` terminal; goedkeuren vereist alle 8 stappen + alle blokkerende verplichte maatregelen)
  - `wwftAudit()`-audittrail in alle mutaties (create/update/delete + subentiteit-actions) naar `wwft_audit_trail`
  - PEP/adverse verhogen het profiel niet automatisch meer (`RiskAssessmentEngine.HIGH_RISK_FACTORS` gecorrigeerd; Art. 42 = maatregel, adverse = intern beleid); `validateCddFailure` (UBO_CANNOT_BE_ESTABLISHED vereist onderzoeksstappen)
  - Nieuwe POST-actions + frontend-wrappers + `openapi.yaml`; negatieve juridische invarianten-tests in nieuw `tests/wwft-engines.test.ts` (14) → toen **636 Vitest-tests / 39 bestanden**; nieuw WWFT-segment in `scripts/api-integration.php` (49 asserts) → toen **285 HTTP-integratietests**
- 🟡 **Fase 5 — Integratie WWFT/AMLR met bestaande UI & API** (§1 integratie-audit uitgevoerd): de server is de enige werkstroom-bron; `get detail` levert nu een werkstroom-snapshot (`workflow`: toegestane overgangen, blokkades, ontbrekende stappen, blokkerende maatregelen, openstaande CDD-failures, review-verval) — frontend spiegelt dat (statusopties beperkt tot toegestane overgangen, besluit-blokkadepaneel, review-waarschuwing). Reviewdatum via `ReviewEngine` (legale maximumintervallen Art. 26 lid 5-6) i.p.v. UI-hardcode; RegulatoryContext wordt bij opslaan gepersisteerd (regime/regelset op beoordelingsmoment)
- ✅ **PEP-keten geborgd** (vervolg review, 1.14.0): PEP + standaard-profiel → geen automatische profielsprong, maar de Art. 42-maatregel (`PEP_ENHANCED_CDD`, blocksCompletion, senior approval, herkomst/bestemmingswijze, monitoring) blijft actief en blokkeert goedkeuring tot `COMPLETED` — bewezen op engines-niveau (`getApplicableMeasures('STANDARD')`) én end-to-end in de API-integratietest (blokkade → status blijft `nieuw` → na afronding wél `goedgekeurd`, audittrail met `from_status`)

### Fase 12 — WWFT-dossierteam, export & canonicalisatie
- ✅ **Dossierteam** (1.14.1): `wwft_dossiers.handler_id` / `reviewer_id` (migratie 046) met Behandelaar- en Tweede-beoordelaarselect in stap 1. Server dwingt af dat `handler_id` gevuld is, dat een beoordelaar nooit gelijk is aan de behandelaar en dat `POST create` de aanmelder automatisch als behandelaar zet. `GET action=users` voedt de selectvelden; bij een laadfout zijn de velden disabled met een zichtbare melding i.p.v. stil te falen.
- ✅ **PDF/DOCX-export** (1.14.1): `assets/wwft-export.ts` (pdf-lib + docx) haalt de dossierdata per onderdeel op, bundelt die en downloadt het document met de dossiernaam in de bestandsnaam. Migratie 046 voegt `office_compliance_settings` toe.
- ✅ **Bugfix behandelerselectie** (1.14.1): `GET action=users` selecteerde een niet-bestaande kolom `active`; nu `SELECT id, name FROM users ORDER BY name`. 13 nieuwe integratiechecks dekken de users-actie, behandelbewaking, teamprojectie en dataminimalisatie → **375 HTTP-integratietests**.
- ✅ **API-contractvalidator method-scoped** (1.14.1): de validator scant per pad/methode in plaats van één globale `in_array`; leest comments en string-literals met brace-diepte, onderscheidt body- en query-actions en accepteert `oneOf`/`allOf`/`anyOf` en lokale `$ref`. 5 mutatietests bewaken de validator zelf. `openapi.yaml` staat nu op 26 paden / 55 operations / 48 schemas en kreeg `PlanningBatchRequest`/`PlanningBatchResult`, de planning-batch POST-acties en het WWFT GET `office_compliance`-enum.
- ✅ **Migratierunner statement-per-statement** (1.14.1): alleen DDL-fouten 1050/1060/1061/1091/1826 ("bestaat al") worden overgeslagen, zodat één al aanwezige kolom de rest van dezelfde migratie niet meer overslaat. `1062` (dubbele waarde) blijft bewust een harde fout.
- ✅ **Canonicalisatie WWFT-engines** (1.14.1, zie `CANONIEKE_ARCHITECTUUR.md`): `AuditTrailService` verwijderd, de dubbele `calculateNextReviewDate()` in `RiskAssessmentEngine` verwijderd, en `RiskAssessmentEngine.assess()` gebruikt nu `mandatoryMeasureTriggers` i.p.v. `hardTriggers` — triggers activeren verplichte maatregelen, niet het risicoprofiel.
- ✅ **Versiebron gerepareerd** (1.14.1): `api/version.php` stond nog op `1.13.0` terwijl de release-commit `1.14.0` nooit in de versiebron was gezet, zodat het Over-scherm een verouderde versie toonde. `api/version.php`, `package.json` en `package-lock.json` staan nu alle drie op `1.14.1`.
- ✅ **Dependency-veiligheid** (1.14.1): `npm audit` stond op 4 moderate kwetsbaarheden (uit `vitest` path-traversal en een `undici` DoS). `npm audit fix` plus een vitest-patchupgrade naar 4.1.11 (binnen de bestaande `^4.1.9`-range, geen major-jump naar 5.x) levert **0 kwetsbaarheden** op; alle 664 tests blijven groen.
- ✅ **Restwerk WWFT-canonicalisatie afgerond** (1.14.1): de dubbele `AMLR_ART_69` (twee byte-voor-byte identieke blokken) is uit het AMLR-ruleset verwijderd en de uniciteit van `getApplicableArticles` is nu vastgelegd in een test. De ongebruikte `MandatoryMeasureFactory` (153 regels, in zichzelf als deprecated gemarkeerd, alle zeven types al gedekt door `MandatoryMeasureRegistry`) is verwijderd; de PHP-comment die ernaar verwees wijst nu naar de registry. Zie `CANONIEKE_ARCHITECTUUR.md`.
- ✅ **Gates die stilletjes faalden gerepareerd** (1.14.1): de productiebuild brak op een ongebalanceerde accolade in `assets/style.css` (`Invalid empty selector`), PHPStan level 5 meldde 7 fouten in `api/wwft.php` (redundante `!== null` na `isset()` in vier plaatsen en een `@param` voor een parameter die niet bestaat) en de dekkingsdrempel voor branches stond op 69.73% tegen een vereiste 70%. Alle drie opgelost zonder de drempel te verlagen.
- ✅ **MySQL 8 weigerde waar MariaDB zwijgend accepteerde** (1.14.1): na het herstellen van de migratiesyntaxis bleven drie WWFT/usage-endpoints rood in CI. Oorzaak: XAMPP draait een ruimere `sql_mode` dan MySQL 8. (a) PDO stuurt een PHP-`false` als lege string, wat MySQL 8 in een NOT NULL `tinyint` weigert — booleanvelden worden nu expliciet naar 0/1 gecast; (b) de frontend stuurt ISO-8601 met tijdzone, wat MySQL 8 in een `DATETIME` weigert — nieuwe helper `wwftNormalizeDateTime()` zet dit om naar UTC; (c) het gebruiksoverzicht groepeerde op `user_id` terwijl `u.name` geselecteerd werd, wat `ONLY_FULL_GROUP_BY` weigert, en een te brede `catch` verborg dat als een leeg overzicht. De integratietest print nu de ruwe response bij een mislukte save, zodat de oorzaak zichtbaar wordt in plaats van 24 cascading-failures. Geverifieerd met MySQL 8' `sql_mode` lokaal aan: 375/375 in zowel de strenge als de XAMPP-luchtige standaardmodus.
- 🟡 **Nog open binnen deze fase**: browseracceptatie van de 40px-veldhoogte en de checkboxmarkering (incl. de gewenste niet-dikke koppen), en Playwright-dekking van de WWFT-flow.
- ✅ **Mappenstructuur/WWFT-map** (1.14.1): de WWFT-map is één eigen permanente map `P0 - WWFT` geworden (vóór `P1 - Basisgegevens`), zonder T1–T8-submappen, voor zowel zakelijke als particuliere klanten (`api/folder-templates.json`). Bestanden worden in die ene map opgeslagen met de vaste naamgeving `<stapnummer> - <onderwerp> - <subject> - <datum>`; het dossierdetail toont per stap de voorgeschreven bestandsnaam. Het veld `reference_folder` blijft bestaan met de vaste waarde `P0 - WWFT`.

### Fase 13 — WWFT-fasen 0–3, prefill, planner-taken, Nieuw voor jou (1.15.0)
- ✅ **WWFT fasen 0–3** (voorstel `WWFT-IMPLEMENTATIEVOORSTEL.md`): refactor van vijf grote bestanden zonder gedragswijziging; risicoklasse `standaard`→`normaal`; kantoorcompliance-instellingen (0.1); volledige entiteitsgegevens met bronverwijzing (1.2); KRA/risicobeleid-versies (1.1); UBO-registercontrole met terugmelding (1.3); onderzoeksvorm met acceptatiebeslissing (1.4); actualisatie met reden en monitoringsignalen (2.1); meldplicht met aanleiding en koppeling (2.2); gecontroleerd wissen met dry-run, expliciete bevestiging en purge-logboek (2.3); derden-onderzoek uitbesteed/overgenomen (3.1); identificatiewijze in persoon/afstand/overgenomen met risico-interplay en signaal bij hoog risico (3.2); cliëntinformatie art. 34a als soft requirement (3.3). Migraties 056–066; fase 4 (kantoor-governance) schuift door naar 068.
- ✅ **Simplicate-prefill + herstel**: statutaire/handelsnaam, adres, postcode, plaats en land uit sync-data met expliciete verificatie bij aanmaak; ISO-landcode op `clients.country` (migratie 063); eenmalige backfill voor bestaande dossiers; sync-verbinding hersteld (credentials, `.simplicate.app`-hosts).
- ✅ **Taakplanner**: `scripts/register-scheduled-tasks.ps1` voor `KantoorDashboard_SimplicateSync` (19:00), `KantoorDashboard_AlertCheck` (elke 10 min, incl. deadline-mails), `KantoorDashboard_Backup` (23:00) en `KantoorDashboard_RestoreTest` (zo 06:00).
- ✅ **Nieuw voor jou**: `api/news.php` + dashboardkaart met badge (toegewezen/gewijzigd werk sinds vorig bezoek; lezen markeert als gezien; live-verversing elke 30 seconden; Gezien-knop; klikbare rijen); grid past zes kaarten naast elkaar.
- ✅ **Over-dialog**: versie dynamisch uit `api/version.php`; `package.json` en `openapi.yaml` mee verhoogd naar `1.15.0`.

### Fase 14 — Klantdetail, accountancyvelden & gedeactiveerde klanten (2026-12-28)
- ✅ **Klantdetail**: hero met pills/acties, info-overzicht met iconen en alleen gevulde velden; `KcIcon` shadow-DOM-sizing en icoon `mapPin`; `data-on`, 3CX, `mailto` en escaping behouden.
- ✅ **Accountancyvelden**: migratie `074_client_accountant_fields.sql` (`accountant`, `assistant_accountant`); volledige Simplicate-respons, `simplicateCustomFieldValue()`, sync en `api/clients.php`.
- ✅ **Gedeactiveerde klanten**: verborgen in operationele weergaven/keuzelijsten voor nieuwe taken en planning; historie behouden; `api/planning.php` weigert nieuwe items (409) en batch-planning filtert op `is_active = 1`.
- ✅ **Syncwaarschuwing**: `inactive_clients_with_open_tasks` in `api/sync.php`, waarschuwing in instellingen (status + `warning`-toast), auditlog en `api/sync-cron.php`; matching op klantnaam, alleen open taken, geen automatische wijziging van taken.
- ✅ **Planningsmodal sluiten**: vooraf gekozen klant vóór snapshot/openen, zodat Annuleren/× direct sluit; bevestigingsdialoog altijd bovenop gestapelde modals.
- ✅ **Tests**: 932 Vitest-tests in 47 bestanden groen (incl. nieuw `tests/task-modal.test.ts`); typecheck, lint en `php -l` groen.

---

## 🟡 Toekomstige verbeteringen

### Open WWFT/AMLR-vervolg
- De dossier-UI en API-actions zijn geïntegreerd; bevestigde PEP-bevindingen activeren nu server-side `PEP_ENHANCED_CDD`, en de aparte seniorbesluitactie is beschikbaar. De client kan deze serverregel niet verwijderen of afzwakken.
- De bewaartermijn is ingevoerd als instelling (`retentionYears`, standaard 5 jaar, rol `beheerder`) met per dossier een berekende `retention_until` uit `relationship_ended_at` of `relationship_refused_at`, zichtbaar in het dossierdetail en in het overzicht. Na de termijn kan een beheerder gecontroleerd wissen (`retention_purge` met dry-run + bevestiging; audit trail blijft intact).
- Nog te valideren in de browser: een volledige Playwright-doorloop van aanmaken → onderzoek → seniorbesluit → goedkeuren.
- Open resterende compliancepunten: externe transactiedatums als bron en volledige AMLR-onveranderlijkheid (art. 77, uitgesteld en gedocumenteerd). Afgerond sinds 1.14.1: wis-/purgebeweging, UBO-registerraadpleging/discrepantiemelding, cliëntinformatievastlegging, entiteitsgegevens, onderzoeksvorm/acceptatie, actualisatie/monitoring, meldplicht-aanleiding, derden-onderzoek, identificatiewijze. De toetsingsgerichte prioritering staat in [`WWFT-GAPNOTITIE-TOETSING.md`](WWFT-GAPNOTITIE-TOETSING.md).

### Restwerk WWFT-canonicalisatie
Uitgevoerd in 1.14.1 en vastgelegd in `CANONIEKE_ARCHITECTUUR.md`. Wat overblijft is een keuze, geen achterstand:
- De domeintypes in `assets/wwft-domain.ts` (`RiskProfileAssessment`, het dossier-snapshot, het assessment-record) noemen het resultaatveld nog `hardTriggers`, terwijl de engine-parameter al `mandatoryMeasureTriggers` heet. Bij een schema-wijziging mee migreren, of expliciet als domeinnaam accepteren en documenteren.
- `SanctionsScreeningRegistry` en `WorkflowEngine` blijven bewust als domeinmodel staan; hun UI/API-integratie volgt in een latere fase.

### Compliance WWFT-dossiervastlegging (herzien 2026-10-01)
De bronanalyse en de actuele implementatiestatus staan in [`WWFT-VASTLEGGING-COMPLIANCE.md`](WWFT-VASTLEGGING-COMPLIANCE.md). Dit blijft een technische gap-analyse, geen juridisch advies of complianceverklaring.
De toetsingsgerichte prioritering - wat absoluut moet om een BFT-toetsing te doorstaan, met actuele bronnen en de BFT-boetepraktijk 2024-2026 - staat in [`WWFT-GAPNOTITIE-TOETSING.md`](WWFT-GAPNOTITIE-TOETSING.md). Samengevat: **P0 (blokkerend)** = kantoorbrede risicoanalyse + schriftelijk risicobeleid opslaan; complete art. 33-entiteitsgegevens; UBO-registeruittreksel/terugmelding; en de vorm van het cliëntenonderzoek incl. verscherpt bij hoog-risicoland/PEP met voorafgaande goedkeuring. **P1 (hoog)** = actualisatie/monitoring, complete meldplicht (ook mislukt CDD/beëindiging) en wissen na de bewaartermijn. **P2** = cliëntenonderzoek door derden, identificatiewijze (in persoon/op afstand) en cliëntinformatie (art. 34a). Daarnaast zijn er kantoorverplichtingen buiten de app (verantwoordelijke beleidsbepaler, compliance-/auditfunctie, opleiding, klokkenluiders/VOG, sanctiescreening).
- **Implementatievoorstel:** de concrete fasering om bovenstaande punten in te bouwen - migraties 055+, `office_compliance`-UI, `api/wwft.php`-actions + approval-gate, UI/export, `openapi.yaml` en tests - staat in [`WWFT-IMPLEMENTATIEVOORSTEL.md`](WWFT-IMPLEMENTATIEVOORSTEL.md). Vastgestelde keuzes: gate geldt op **alle** dossiers (app is pre-productie, er zijn via de app nog geen onderzoeken uitgevoerd); **3 risicoklassen** (laag/normaal/hoog) met expliciet opgeslagen `cdd_form` en een aparte `acceptance_decision` voor "onacceptabel"; **onveranderlijkheid (AMLR art. 77) uitgesteld** en expliciet als "niet volledig aangetoond" gedocumenteerd; **geen in-app intern meldpunt** (organisatorische voorziening buiten de app), de FIU-meldplicht blijft wel in de app.
- **Bewaren/verwijderen:** relatie-einde en relatieweigering zijn expliciete ankers (migratie 048), en hard-delete via klant- of dossierroute wordt geblokkeerd (migratie 047/API-guards). De vijfjaarspolicy is nu een centrale instelling (`retentionYears`, rol `beheerder`) met een per dossier berekende `retention_until`, een overzicht en een gecontroleerde purge met dry-run, bevestiging en logboek (migratie 062; audit trail blijft intact). Open blijft een bron voor occasionele transacties.
- **Reconstructie:** old/new-snapshots bestaan voor dossier/stappen en subentiteiten, en de audittrail is zichtbaar/exporteerbaar. De audit wordt binnen dezelfde transactie als de mutatie geschreven, dus een auditfout draait de mutatie terug. Migratie 050-triggers blokkeren directe audittrail-UPDATE/DELETE. Subentiteitsvervanging blijft bestaan; accounts met DDL/TRIGGER-rechten kunnen de triggers verwijderen, dus volledige AMLR-onveranderlijkheid is niet aangetoond.
- **Vastlegging:** identificatie en verificatie zijn vastgelegd als eigen dossieronderdeel in `wwft_identity_verifications` (incl. identificatiewijze met risico-interplay); de goedkeuringsgate eist minimaal één persoon, en UBO-nodes/relaties hebben aanvullende velden/evidence-notities. Verdenkinginvoer wordt server-side volledig gevalideerd voordat er iets wordt opgeslagen (incl. aanleiding en koppeling). Volledige juridische-entiteitsgegevens (met bron), UBO-registerraadpleging met discrepantiemelding, cliëntinformatie (art. 34a, soft), onderzoeksvorm met acceptatiebeslissing, actualisatie met monitoring en derden-onderzoek zijn vastgelegd.
- **Governance/toegankelijkheid:** een aparte MFA-rol en server-side senior approval zijn toegevoegd voor maatregelen die dit vereisen, met scheiding van functies (goedkeurder ≠ behandelaar). De WWFT-autorisatie is expliciet vastgelegd en met regressietests gedekt: elke ingelogde medewerker mag dossiers lezen, aanmaken en wijzigen; senior-goedkeuren, kantoorcompliance, bewaartermijn-overzicht, purge en `DELETE` zijn rolgebonden. Kantoorbeleid (KRA/risicobeleid als versies), opleiding, compliancefunctie en risicogebaseerde actualisatie zijn vastlegbaar; fase 4 (kantoor-governance) is open. Export bevat audittrail en alleen veilige verdenkingsmetadata.

### Integriteit audit-trail op databaseniveau (WWFT)
- Migratie 050 voegt `BEFORE UPDATE`- en `BEFORE DELETE`-triggers op `wwft_audit_trail` toe. De integratiesuite test beide directe DML-pogingen met dezelfde app-databaseverbinding; beide worden geweigerd zolang de triggers actief zijn.
- Resterende grens: een principal met DDL/`TRIGGER`-rechten kan de triggers verwijderen of vervangen; er is geen gescheiden migratie-/runtime-account en de oorspronkelijke subentiteitsrijen worden nog vervangen. Beperk DDL/TRIGGER-toegang en behandel art. 77 als niet volledig aangetoond.

### Deploy & infrastructuur
- ✅ **Automatisch deployen bij merges naar `main`** gerealiseerd via een self-hosted runner (zie Fase 9); SSH-route voor een publiek bereikbare server blijft als alternatief gedocumenteerd in README.

### Beveiliging (CTO-review Q3 2026)
- ✅ **Alerting op falende back-ups + periodieke restore-test** (1.10.4): nieuw `api/backup-status.php` (back-upmap via `BACKUP_DIR`, standaard buiten de webroot) + `backup`-object in `api/health.php`; het Status-scherm alert op `no_backup` (kritiek), `stale_backup` (≥ 48u), `backup_failed` (laatste poging uit `app_log`) en de wekelijks te plannen restore-test (`restore_test_failed`/`restore_test_stale`/`restore_test_missing`); `scripts/test_restore.ps1` kreeg `-Schedule` (Task Scheduler, zondag 06:00) en legt de uitkomst vast in `restore-test.json`; `api/backup.php` schrijft nu óók buiten de webroot. Tests: 16 unit-checks `test_backup_status.php`, 21 checks `test_health_alerts.php`, integratie-asserts incl. CI-dummy-back-up, e2e back-upkaart.
- ✅ **Productieserver-harden** (1.10.5): het Status-scherm alert nu ook op `https_disabled` (verkeer over onversleuteld HTTP buiten loopback) en `proxy_untrusted` (forwarded-headers waarvan het bron-IP niet in `TRUSTED_PROXY_IPS` staat); `api/health.php` levert `https`/`loopback`/`proxy_headers`/`proxy_trusted` mee; de session-cookie is `secure` ook achter een TLS-terminerende reverse proxy (`isSecureRequest()`); nieuw `scripts/security-check.php` — CLI-hardening-checklist (PHP ≥ 8.2, `APP_DEBUG` uit, geldige `CREDENTIALS_KEY`, `install.php` geblokkeerd, `.env/.bak/.sql/.log`-bescherming via `.htaccess`/`web.config`, back-upmap buiten webroot, cookie-flags), exit-code 0/1 voor de pipeline. Tests: `test_health_alerts.php` 21 → 27 checks, nieuw `test_security_check.php` (17 checks), integratie-asserts 167 → 172.
- ✅ **Wachtwoord-rotatie in de Toegang-module** (1.10.6): `credentials` krijgt `password_changed_at` (migratie 030, terugval = `created_at`); bij aanmaken en bij een bewerking met nieuw wachtwoord wordt de datum ververst; de lijst levert per regel `rotation` (`password_age_days`/`password_age_months`/`rotation_due`/`rotation_due_at`); drempel via `CREDENTIAL_ROTATION_MONTHS` (standaard 6) uit `.env`; badge op vervallen kaarten + samenvattingsbanner bovenaan de lijst (`assets/credential-rotation.ts`). Tests: `test_credential_rotation.php` (18 checks), 10 Vitest-tests, integratie-asserts 178 → 183.
- ✅ **Push-alerting (webhook + e-mail) bij drempels** (1.11.0): geplande controle `api/alert-cron.php` (Task Scheduler, elke 10 min) meldt alleen statusveranderingen (nieuw of hersteld) via `ALERT_WEBHOOK_URL` en/of `ALERT_EMAIL_TO`; antispam via tabel `alert_state` (migratie 032), herstelmeldingen via `ALERT_NOTIFY_RECOVERY`, `--force` stuurt de huidige toestand; DB-down geeft direct een kritieke melding. Status-scherm: Meldingen-kaart (kanalen, actieve alerts, laatste melding) + "Testmelding sturen"-knop (`api/health-alert-test.php`). Refactor: `api/health-collect.php` deelt de datacollectie tussen web en CLI. Tests: nieuw `test_alert_notify.php` (24 checks), integratie-asserts 220 → 228, health.ts 18 → 22.

### UX & toegankelijkheid
- ✅ **Toetsenbordnavigatie** (1.12.0): `?`-snelkoppelingshulp (of Shift+/; `?`-knop in de header) via `assets/shortcuts.ts` + help-modal; het takenbord is volledig toetsenbord-bedienbaar (`assets/kb-nav.ts`): Tab/pijlen bewegen binnen en tussen kolommen (buren-geclamped, lege kolommen overgeslagen), Home/End naar eerste/laatste kaart, Enter bewerkt, Delete verwijdert (met bevestiging), Ctrl+Alt+←/→ verplaatst de kaart naar de vorige/volgende status; focus blijft behouden bij re-render. Tests: `tests/kb-nav.test.ts` (11), `tests/shortcuts.test.ts` (9), `tests/kanban-board.test.ts` +9 → **430 Vitest-tests/28 bestanden**.
- ✅ **Mobiele leesweergave Planning** (1.13.0): jaar-overzicht-grid toont op smalle schermen (`@media max-width: 640px`) een leesbare kaartweergave met maandlabels (`data-month` op de jaar-grid-cellen) en full-width klantcel — geen horizontaal scrollen meer op telefoon.

### Efficiëntie & rapportage
- ✅ **Agenda-export (.ics) van planning-deadlines per medewerker** (1.10.3): knop "Agenda" in de Planning-toolbar naast "Export"; `assets/ics.ts` (pure RFC 5545-bouwer: all-day events, stabiele UID `planning-{id}@fisc-account.nl`, CRLF/UTF-8, escaping, STATUS-mapping van planningstatus) + `exportPlanningICS()` bouwt uit de huidige (gefilterde) weergave — medewerker-filter maakt het per medewerker. Tests: 11 unit-tests + e2e-downloadcheck. Later, apart punt: webcal-tokenfeed (per medewerker geheime URL) zodra de server publiek bereikbaar is.
- ✅ **Klant-gecentreerd overzicht** (1.13.0): het klantdetail (`assets/components/client-detail.ts`) toont naast de planningitems ook de taken (dossiers) van de klant — koppeling op klantnaam via `normalizeClientName` (hoofdletters/tekens ongevoelig), gesorteerd op deadline (zonder datum laatst), teller + lege-melding; "Naar Taken" sluit de modal, schakelt naar de Taken-module en vult de zoekbalk (`actions.ts` `open-client-tasks`). Tests: `client-detail.test.ts` +5, `actions.test.ts` +2.

### Modellenbank
- ✅ **Vaste documenten in de Modellenbank** (1.10.7): type-onderscheid `template` vs `document` (migratie 031, bestaande rijen → `template`), filter "Alle / Sjablonen / Vaste documenten", badge/icoon en géén variabele-hint bij documenten; formats uitgebreid met `pdf` (+ MIME-check via `finfo`); PDF-preview via inline + iframe-modal (`GET ?id=X&action=view`, `frame-ancestors 'self'`; docx/xlsx download-only); kaart toont bijwerkdatum; upload met zelfde naam vervangt (audit-log + `updated_at`); "Belangrijk"-pin zet documenten bovenaan. Rol-zichtbaarheid bewust NIET gewenst. Security: `uploads/` geblokkeerd via `.htaccess`/`web.config` (security-check #10), alleen geauthenticeerd downloaden, `nosniff`. Tests: 35 integratie-asserts, 3 e2e-tests, security-check-unit-tests 18 → 20. Synergie: dossierindeling-PDF later koppelbaar vanuit de Mappenstructuur-module.

### Kwaliteit & testdekking
- ✅ Frontend-unit-testdekkingsdrempel (1.10.9): `vitest.config.js` dwingt ≥75% stmts/branch/funcs/lines af (`npm run test:coverage`), CI-stap laat de pipeline falen onder de drempel; dekking All files 54.8/40.5/55.6/57.5 → 93.04/78.46/93.27/95.66. Nieuwe/uitgebreide tests: config (5), auth (15), audit (11), planning (60).
- ✅ **API-contractvalidatie + event-delegation-refactor** (1.13.0): `scripts/validate_api_contract.py` controleert nu bidirectioneel (elk PHP-endpoint ↔ openapi.yaml) met methode-detectie via `$method`-guards + GET-fallthrough; `openapi.yaml` dekt alle 28 endpoints/56 operations/55 schemas. Refactor van het app.ts-switch-blok naar `assets/delegator.ts` (registry + init), `assets/navigation.ts` (tabs/hash/refreshViews) en `assets/actions.ts` (50+ handlers, `data-action` + window-bridge); `refreshViews`/`refreshAll` blijven bestaan. Nieuwe tests: delegator (12), actions (20, incl. data-on-contract + smoke-test), navigation (11) → toen **514 Vitest-tests/32 bestanden**, dekking 93.22/77.99/94.71/95.92.
- ✅ **Documenten bewerken + confirm-consistentie** (1.13.0): `api/templates.php` kent nu een PUT-methode (naam ≤200, categorie ≤50, geen duplicaatnaam, audit `template_update`) en de frontend biedt via een edit-knop + bewerkmodal `openEditModal`/`saveTemplateEdit` (geen herupload nodig); nieuwe tests `tests/templates.test.ts` (34: laden/filter/empty-states, edit-modal, PUT incl. foutpaden, upload, preview, download, pin, delete, netwerkfouten) + 8 PUT-integratie-asserts (236 totaal); native `confirm()` vervangen door `askConfirm()` in templates en credentials.
- ✅ PHP-unit-tests in versiebeheer + CI: `scripts/test_*.php` (TOTP 18, drempel-alerting 27, back-up-status 16, security-check 18, wachtwoord-rotatie 18 — totaal 97 checks) zijn getracked en draaien in de `php`-GitHub-Actions-job vóór PHPStan; root-diagnosescripts (`test_parse.php`, `test_crypto.php`) blijven buiten git.
- ✅ E2E-suite uitgebreid voor recente flows: `e2e/status.spec.ts` (5 tests) dekt gebruiksstatistieken (modulebezoeken stijgen na tab-wissel), fouten-opgelost-markeren (markeren/filteren/heropenen), de actieve-sessies-teller én de drempel-alerting-sectie
- ✅ Status-scherm verder uitgebouwd met drempel-alerting (1.10.2): `api/health-alerts.php` berekent alerts op response-tijden (avg ≥ 1000 ms, max ≥ 5000 ms, per-endpoint avg ≥ 1000 ms), foutentelling (≥ 5 in 24u), omgevings- en kritieke zaken (DB down, `CREDENTIALS_KEY` ontbreekt, `APP_DEBUG`, openstaande migraties); `api/health.php` levert `alerts` mee, het Status-scherm toont ze bovenaan in de modal

### Performance
- ✅ Lazy loading voor clients-list en planning-list (50 items, load-more bij scroll)
- ✅ Debounce 200ms op alle zoekvelden

### Openstaand buiten bovenstaande fases
- 🟡 **`install.php` foutfeedback**: PDO-fouten worden bij mislukte aanmaak van de database momenteel stilzwijgend genegeerd. De installatie zou zichtbaar moeten melden waarom hij faalt.
- 🟡 **Browsermatrix**: alleen Chromium via Playwright; Safari/iOS en Firefox niet in de E2E-dekking, en de WWFT-detailpagina heeft nog geen handmatige acceptatietest op mobiel.
- 🟡 **Bundegrootte**: `index.js` is 1.137 kB (380 kB gzip) en wordt zowel statisch als dynamisch geïmporteerd, waardoor code-splitting niet werkt. Losse chunking levert op termijn winst op, maar is geen blocker.
