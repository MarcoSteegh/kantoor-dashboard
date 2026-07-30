# Actieplan — Kantoor-Dashboard

Prioriteit: 🔴 hoog / 🟡 midden / 🟢 laag — op basis van CTO-review Q3 2026.

## 📊 Huidige score: 8.5/10

| Dimensie | Score | Toelichting |
|---|---|---|
| CI/CD & tooling | 🟢 9/10 | GitHub Actions, Vite, PHPStan, 142+ tests, ESLint, API-contract check |
| Security | 🟢 9/10 | bcrypt, prepared statements, CSRF, rate limiting, CSP, account lockout, AES-256-GCM versleuteling |
| API-design | 🟢 8/10 | RESTful, contract-validatie (Python), response helpers |
| Backend-architectuur | 🟢 8/10 | PHPStan level 5, centrale validatie, response format, audit logging |
| Testdekking | 🟢 8/10 | 142+ tests (frontend rendering + API mocks), geen E2E |
| Frontend-architectuur | 🟢 9/10 | 12+ Lit componenten, TypeScript strict, dashboard + toegang + mappenstructuur |
| ESLint/consistentie | 🟢 8/10 | Prettier + ESLint actief, alle .js verwijderd |
| Type safety | 🟢 9/10 | Volledige TS-migratie, strict mode, alle componenten getyped |

## ✅ Gereed

### Fase 1 — Basis
- ✅ CI/CD: GitHub Actions (`npm test`, `npm run build`, PHPStan)
- ✅ API-integratietests: 30+ tests, edge cases, auth, validatie
- ✅ OpenAPI spec: 19 endpoints, 15 schemas (`openapi.yaml`)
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
- ✅ **142 tests**: alle onderdelen gedekt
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
- ✅ **Mappenstructuur tab**: directe mappaanmaak via File System Access API; Zakelijk/Particulier templates; live preview; klantnummer-check
- ✅ **Bugfixes**: multipart/form-data handling, `catch (\Throwable)`, TextRun extractie, `VALID_CATEGORIES` uitbreiding

---

## 🟡 Toekomstige verbeteringen

### Monitoring & healthcheck
- `GET /api/ping` → `{ ok: true, timestamp }`
- Request-logging met timing

### Automatische deploys
- GitHub Actions deploy naar staging bij merge naar `main`
- Database migraties in pipeline

### E2E tests
- Playwright of Cypress voor kritieke flows (inloggen, dossier aanmaken, planning bekijken)

### Performance
- Lazy loading voor tabellen met veel rijen
- Server-side paginering voor audit-log bij grote datasets
