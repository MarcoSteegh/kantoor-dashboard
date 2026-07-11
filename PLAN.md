# Actieplan — Kantoor-Dashboard

Prioriteit: 🔴 hoog / 🟡 midden / 🟢 laag — op basis van CTO-review Q3 2026.

## 📊 Huidige score: 6,5/10

| Dimensie | Score | Toelichting |
|---|---|---|
| CI/CD & tooling | 🟢 9/10 | GitHub Actions, Vite, PHPStan, 108 tests |
| Security | 🟢 8/10 | password_hash, prepared statements, sessions, CORS |
| API-design | 🟡 7/10 | RESTful, consistent, maar geen contract-validatie |
| ESLint/consistentie | 🟡 6/10 | Geen ESLint, geen Prettier, code-stijl is informeel |
| Backend-architectuur | 🟡 6/10 | PHPStan level 5, response helpers (`ok()`/`error()`/`paginated()`), centrale validatie |
| Testdekking | 🟡 7/10 | 93 tests (31 app + 32 rendering + 30 api) — frontend-rendering tests toegevoegd |
| Frontend-architectuur | 🟡 6/10 | Lit componenten (`kc-task-modal`, `kc-kanban-board`, `kc-calendar-list`, `kc-summary-panel`, `kc-clients-list`, `kc-client-detail`), `render.js` gereduceerd |
| Type safety | 🔴 2/10 | Geen TypeScript in 2026 — grootste risico bij teamgroei |

## ✅ Gereed — Fase 1 & 2

### Fase 1 — Korte termijn
- ✅ CI/CD: GitHub Actions (`npm test`, `npm run build`, PHPStan level 2 → level 5)
- ✅ API-integratietests: 30 tests, edge cases, auth, validatie
- ✅ OpenAPI spec: 19 endpoints, 15 schemas (`openapi.yaml`)
- ✅ Centrale frontend validatie: `validate.js` (required, maxLength, email, etc.)
- ✅ KVK-nummer verwijderd, geboortedatum toegevoegd
- ✅ UI polish: dark toggle, loading spinner, modal fade-in
- ✅ ESLint + Prettier config — `eslint.config.mjs`, `.prettierrc`, npm scripts, CI check
- ✅ Centrale error wrapper — `apiCall(fn, context, successMsg)`, 10+ try/catch vervangen
- ✅ `tsconfig.json` — `allowJs`, `strict: false`, `checkJs: true`, klaar voor TS-migratie
- ✅ Frontend-rendering tests — 32 tests voor Kanban, calendar, summary, modals, focus trap

### Fase 2 — Stabiliteit & kwaliteit
- ✅ **2.1 PHP laag opschonen** — response helpers (`ok()`/`error()`/`paginated()`) in `apiRequest.php`, centrale `validate.php` functies (`validateEmail`, `validatePassword`, `validateExists`), alle 10 endpoints gerefactored, audit logging toegevoegd aan `planning.php`, PHPStan level 5
- ✅ **2.2 Component-model (frontend)** — Lit geïnstalleerd, 6 componenten gebouwd:
  - `kc-task-modal` — vervangt task-modal CRUD logica
  - `kc-kanban-board` — vervangt kanban rendering met drag-and-drop
  - `kc-calendar-list` — vervangt calendar rendering
  - `kc-summary-panel` — vervangt managementoverzicht metrics
  - `kc-clients-list` — vervangt client list rendering
  - `kc-client-detail` — vervangt client detail modal rendering
  - Oude `render.js` functies gereduceerd tot delegatie-wrappers per component

---

## 🔴 Fase 1 — Korte termijn (week 1-2)

### 1.1 TypeScript migratie
Begin bij de laag met minste DOM-koppeling:
- `assets/store.js` — data types (Task, Client, PlanningItem, User)
- `assets/api.js` — response types, typed `apiRequest<T>()`
- `assets/config.js` — typed config object
- Gebruik JSDoc als tussenstap; `tsc --noEmit --allowJs --checkJs` in CI
- `tsconfig.json` met `strict: true`

### 1.2 Centrale error handler
- Vervang 8× `try { ... } catch (e) { showNotice('Fout bij ...', 'error') }`
- Door één `apiCall<T>(fn, contextLabel)` wrapper
- Optioneel: voeg Sentry/toast-error-logging toe
- Retry-logic hergebruiken uit `api.js` (bestaat al, maar zit verspreid)

### 1.3 Frontend-rendering tests
- `renderTasks()`, `openModal()`, `showModal()`, `hideModal()` testen met jsdom
- Modal stacking, toast-notices, calendar/summary/Kanban rendering
- Dekkingsdrempel: minimaal 40% regels (uitgezonderd `main.js`)

### 1.4 ESLint + Prettier
- `eslint.config.js` (flat config) met `@eslint/js` + `typescript-eslint`
- `prettierrc` — consistentie zonder discussie
- CI check: `npm run lint` faalt bij warnings

---

## 🟡 Fase 2 — Stabiliteit & kwaliteit (week 3-6)

### 2.1 PHP laag opschonen
- Vervang raw SQL door Doctrine DBAL (minimale footprint, prepared statements ingebouwd)
- Centrale input-validatie laag ipv per endpoint
- PHPStan level 5 als harde eis
- Response format afdwingen via trait/base class (`ok: bool`, `error?: string`)

### 2.2 Component-model (frontend)
Opties:
- **Aanbevolen:** Lit (web components, geen framework-lock-in, werkt met elk backend)
- **Alternatief:** Svelte (minder boilerplate, kleinere bundle)
- **Niet:** React (te zwaar voor deze schaal)
- Begin met 1 component (task-modal), evalueer, rol uit

### 2.3 API-contract validatie
- Genereer TypeScript types uit `openapi.yaml` via `openapi-typescript`
- Valideer responses in tests tegen schema (bv. `@serenity-js/assertions`)
- Optioneel: server-side validatie via `league/openapi-psr7-validator`

### 2.4 Planning view migreren
- `planning.js` functies migreren naar Lit componenten
- Planninglijst, jaaroverzicht, planning-modal

### 2.5 Oude render functies definitief opruimen
- `render.js` functies die nu pure delegatie zijn kunnen worden geïnlined in `app.js`

---

## 🟢 Fase 3 — Lange termijn (week 7-12)

### 3.1 Dockerize
- `Dockerfile` frontend (nginx + built assets)
- `Dockerfile` backend (PHP-FPM + nginx of Caddy)
- `docker-compose.yml` voor lokale dev (app + mysql)
- Herhaalbaar, geen "maar bij mij werkt het"

### 3.2 Monitoring & observability
- Healthcheck: `GET /api/ping` → `{ ok: true, timestamp }`
- Request-logging per endpoint met timing
- Sentry voor frontend + backend error tracking

### 3.3 Automatische deploys
- GitHub Actions deploy naar staging bij merge naar `main`
- Staging = preview-omgeving, productie = handmatige release
- Database migraties draaien automatisch in pipeline (via `update.php`)

---

## 🔍 Quick wins (voor morgen)

1. ✅ GitHub Actions — `npm test`, `npm run build`, PHPStan
2. ✅ API-integratietests — 30 tests i.p.v. PowerShell
3. ✅ OpenAPI spec — 19 endpoints, 15 schemas
4. ✅ Centrale validatie — `validate.js` met lazy rule evaluation
5. ✅ **ESLint + Prettier config** — `eslint.config.mjs`, `.prettierrc`, npm scripts, CI check
6. ✅ **Centrale error wrapper** — `apiCall(fn, context, successMsg)`, 10+ try/catch vervangen
7. ✅ **`tsconfig.json`** — `allowJs`, `strict: false`, `checkJs: false`, klaar voor TS-migratie
