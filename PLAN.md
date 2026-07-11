# Actieplan — Kantoor-Dashboard

Prioriteit: 🔴 hoog / 🟡 midden / 🟢 laag — op basis van CTO-review Q3 2026.

## 📊 Huidige score: 7/10

| Dimensie | Score | Toelichting |
|---|---|---|
| CI/CD & tooling | 🟢 9/10 | GitHub Actions, Vite, PHPStan, 108 tests, ESLint, API-contract check |
| Security | 🟢 8/10 | bcrypt, prepared statements, CSRF, rate limiting, CSP |
| API-design | 🟢 8/10 | RESTful, contract-validatie (Python), response helpers |
| Backend-architectuur | 🟢 7/10 | PHPStan level 5, centrale validatie, response format |
| Testdekking | 🟡 7/10 | 108 tests (frontend rendering + API mocks), geen E2E |
| Frontend-architectuur | 🟡 7/10 | 12 Lit componenten, planning gemigreerd |
| ESLint/consistentie | 🟡 7/10 | Prettier + ESLint actief, legacy .js heeft nog warnings |
| Type safety | 🔴 3/10 | store/config/api naar .ts, validate.js JSDoc, rest @ts-nocheck |

## ✅ Gereed

### Fase 1 — Basis
- ✅ CI/CD: GitHub Actions (`npm test`, `npm run build`, PHPStan)
- ✅ API-integratietests: 30 tests, edge cases, auth, validatie
- ✅ OpenAPI spec: 19 endpoints, 15 schemas (`openapi.yaml`)
- ✅ Centrale frontend validatie: `validate.js`
- ✅ KVK-nummer verwijderd, geboortedatum toegevoegd
- ✅ UI polish: dark toggle, loading spinner, modal fade-in
- ✅ ESLint + Prettier config + CI check
- ✅ Centrale error wrapper: `apiCall(fn, context, successMsg)`
- ✅ `tsconfig.json` — basis voor TS-migratie
- ✅ Frontend-rendering tests: 32 tests (Kanban, calendar, summary, modals)
- ✅ API-contract validatie: Python script + CI

### Fase 2 — Stabiliteit & kwaliteit
- ✅ **PHP laag opschonen**: response helpers, centrale validatie, PHPStan level 5, audit logging
- ✅ **Lit componenten (6)**: `kc-task-modal`, `kc-kanban-board`, `kc-calendar-list`, `kc-summary-panel`, `kc-clients-list`, `kc-client-detail`
- ✅ **TS opschoning**: `store.ts`, `config.ts`, `api.ts` gemigreerd; `@ts-nocheck` verwijderd uit `validate.js` en `kanban-card.js`
- ✅ **Planning Lit migratie (4)**: `kc-planning-list`, `kc-planning-year-grid`, `kc-planning-overview`, `kc-audit-log`
- ✅ **108 tests**: planning tests toegevoegd (3 componenten + grid wrapper)
- ✅ **Backup restore-test**: `scripts/test_restore.ps1`, CI syntax check

---

## 🔴 Fase 3 — Korte termijn (week 1-2)

### 3.1 Planning .js → .ts
- `planning.js` omzetten naar TypeScript (grootste bestand, meeste winst)
- `app.js` event delegation types
- `render.js` overgebleven functies

### 3.2 Disaster recovery
- ✅ Backup restore-test script (`scripts/test_restore.ps1`)
- Herstelt laatste backup naar test-DB, valideert tabellen
- Aanroep: `pwsh scripts\test_restore.ps1`

### 3.3 Dockerize
- `Dockerfile` frontend (nginx + built assets)
- `Dockerfile` backend (PHP-FPM + nginx)
- `docker-compose.yml` voor lokale dev

---

## 🟡 Fase 4 — Midden termijn (week 3-6)

### 4.1 Overgebleven .js naar .ts
- `auth.js`, `utils.js`
- Planning/view-specifieke Lit componenten

### 4.2 Monitoring & healthcheck
- `GET /api/ping` → `{ ok: true, timestamp }`
- Request-logging met timing

### 4.3 Automatische deploys
- GitHub Actions deploy naar staging bij merge naar `main`
- Database migraties in pipeline

### 4.4 E2E tests
- Playwright of Cypress voor kritieke flows (inloggen, dossier aanmaken, planning bekijken)

---

## 🟢 Fase 5 — Lange termijn (week 7-12)

### 5.1 Restore-test in Taakplanner
- `scripts\test_restore.ps1` wekelijks na backup

### 5.2 Performance
- Lazy loading voor tabellen met veel rijen
- Server-side paginering voor audit-log bij grote datasets
