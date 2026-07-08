# Kantoor-Dashboard — Historie

## Overzicht
Intern Dashboard voor een klein team (5–15 medewerkers).  
Single-page HTML/CSS/JS frontend, PHP REST backend, MySQL/MariaDB als datalaag.  
Gebouwd voor Windows Server + IIS + PHP.

## Huidige architectuur

### Frontend (SPA)
| Bestand | Functie |
|---|---|
| `index.html` | Hoofdpagina — header, navigatie (Dossiers/Planning), filterbalk, 8 modals |
| `assets/config.js` | Laadt config via `api/app-config.php` (statuses, types, prioriteiten) |
| `assets/utils.js` | Helpers: XSS-escape, datumnotatie, meta-parsing, sorteren |
| `assets/render.js` | Kanban (drag & drop), kalender, managementoverzicht, modals |
| `assets/planning.js` | Planninglijst, jaaroverzicht per medewerker, klantbeheer |
| `assets/auth.js` | Login/logout/sessieherstel |
| `assets/app.js` | State management, tab/mode switching, event delegation, keyboard shortcuts |
| `assets/style.css` | Volledige styling met CSS custom properties (light/dark mode) |

### Backend (REST API)
| Bestand | Functie |
|---|---|
| `api/config.php` | `.env` laden, DB-constanten definiëren |
| `api/db.php` | PDO singleton connector (MySQL) |
| `api/auth.php` | Sessiebeheer (8u), rate limiting (5×/15min per IP), CSRF-tokens |
| `api/apiRequest.php` | Centrale request handler met JSON body parsing, CSRF-controle |
| `api/validate.php` | Centrale validatieconstanten en -functies |
| `api/app-config.php` | Serveert config aan frontend (één bron van waarheid) |
| `api/login.php` | Inloggen met bcrypt-verificatie |
| `api/logout.php` | Uitloggen + sessie vernietigen |
| `api/me.php` | Sessieherstel (wie ben ik?) |
| `api/users.php` | CRUD gebruikers (alleen beheerder) |
| `api/tasks.php` | CRUD dossiers met paginering (max 500) |
| `api/clients.php` | CRUD klanten met contactpersonen (KVK-validatie, uniek klantnummer) |
| `api/planning.php` | CRUD planningitems met jaar/user/client/status filters |
| `api/log.php` | Auditlogging |
| `api/audit.php` | Auditlogboek raadplegen/wissen |
| `api/reassign.php` | Bulk herkoppelen dossiers + planning (admin-only) |
| `api/migrate.php` | Database migratie-engine |
| `api/setpassword.php` | CLI: wachtwoord resetten |
| `api/import.php` | CLI/HTTP: import uit JSON (migratie-hulp) |

### Database (MySQL/MariaDB)
7 tabellen: `users`, `tasks`, `login_attempts`, `audit_log`, `clients`, `client_contacts`, `planning_items`, `db_version`

### Overige
| Bestand | Functie |
|---|---|
| `install.php` | Web-installer: DB aanmaken, schema laden, admin-account, `.env` schrijven |
| `update.php` | Web-updater: DB backup + migraties draaien |
| `backup.ps1` | Geplande backup via mysqldump (max 30, auto opschonen) |
| `test.ps1` | 14 smoke tests voor API-endpoints |
| `tests/app.test.js` | 23 Vitest unit tests voor util-functies |

## Wat is gerealiseerd

### Dossiermodule
- Volledige CRUD voor dossiers met metadata (klant, dossiernummer, type, prioriteit, status, deadline, notities)
- Kanban-bord met drag & drop (statussen: In voorbereiding / Uitvoeren / Bij klant / Afgerond)
- Kalenderweergave met verstreken en aankomende termijnen
- Managementoverzicht met metrics (open, te laat, bij klant, gemiddelde voortgang, per medewerker, per type)
- Filteren op medewerker, status, type, prioriteit + vrije tekstzoeker (met diakritiekstripping)
- Debounced search (200ms)

### Planningmodule
- Planninglijst filterbaar op jaar, medewerker, status
- Jaaroverzicht per medewerker (12-maanden grid per klant)
- Klantbeheer met contactpersonen (KVK-validatie, uniek klantnummer)
- Overzicht per type/status met totalen
- CRUD voor planningitems met validatie

### Authenticatie & Beveiliging
- Session-based auth met 8u timeout
- Bcrypt password hashing (min 8 karakters)
- CSRF-tokens voor alle muterende requests
- Rate limiting: 5 mislukte pogingen per 15 minuten per IP
- Administratierollen (medewerker / beheerder)
- Auditlogboek met paginering
- Content Security Policy headers
- Automatische opschoning van oude loginpogingen en auditlogs

### Migraties & Updates
- Database migratie-engine met versiebeheer
- Web-gebaseerde updater met backup-voor-migratie (mysqldump)
- 3 migraties uitgevoerd: initieel schema, planningtabellen, klantnummer

### Gebruikersbeheer
- Gebruikers toevoegen/verwijderen
- Bulk herkoppelen van dossiers en planningitems naar andere medewerker
- Wachtwoord reset via CLI (`api/setpassword.php`)

### UI/UX
- Dark/light mode met localStorage-persistentie
- Focus trap in modals
- Toasts met slide-in animatie (error/success)
- Responsive layout (2 breekpunten)
- Toetsenbordnavigatie: Escape (sluiten), Ctrl+F (zoeken), Ctrl+Alt+N (nieuw dossier)
- Laadindicator bij initiële data
- Dossiers/Planning modus-splitsing met eigen sub-tabs
- Filterbalk alleen zichtbaar in Dossiers-modus

### Tests
- 14 PowerShell smoke tests (API endpoints + edge cases)
- 23 Vitest unit tests (util-functies: escape, datum, meta-parsing, sorteren)

### Validatie
- Centrale validatieconstanten in `api/validate.php`
- Frontend haalt validatieregels op via API (geen dubbele config)
- Server-side: stringlengte, datumformaat, enum-waardes, client-formaat (KVK, e-mail)
- Opruimen van dead code (ongebruikte endpoints, variabelen)

## Versie
1.3.0 — Juli 2026

## Eerdere fases

### 0.9 — JSON-architectuur (initieel)
Oorspronkelijk gebouwd met JSON-bestanden als opslag (`data/tasks.json`, `data/users.json`), file-locking via `flock()`, geen authenticatie, `.htaccess`-beveiliging.  
Volledig herschreven in commit `cdeeff0` naar PHP/MySQL.

### 1.0 — PHP/MySQL + Auth
Complete rewrite met database, sessie-auth, CSRF, installatie via webformulier, migratiesysteem, API-wrapper, smoke tests.

### 1.1 — Planningmodule
Planninglijst, jaaroverzicht per medewerker, klantbeheer met contactpersonen.

### 1.2 — Config-consolidatie
Dubbele config verwijderd: frontend haalt validatieregels op via API.  
UI-splitsing: Dossiers/Planning modi met eigen tab-sets.

### 1.3 — Vite + ESM
Vite als dev-server en build tool.  
Alle frontend JS omgezet naar ES modules (`export`/`import`):
- Gedeelde state in `store.js`, API-laag in `api.js`, entry point in `main.js`
- Circulaire dependencies opgelost (auth gebruikt callback, planning gebruikt store)
- `npm run dev` (Vite dev server op poort 5173, proxy naar `/api`)
- `npm run build` (Vite build naar `dist/`, geschikt voor deploy)
- Tests aangepast op ESM-structuur (alle 31 passen)
