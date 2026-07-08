# Actieplan — Kantoor-Dashboard

Prioriteit: 🔴 hoog / 🟡 midden / 🟢 laag

## 🔴 Fase 1 — Basis op orde (week 1-2)

### 1.1 CI/CD
- Zet GitHub Actions op: `npm test` bij elke push + PR
- Voeg PHP lint (PHPStan level 1-2) toe
- Automatische deploy naar staging bij merge naar `main`

### 1.2 Code reviews verplichten
- Branch protection op `main`: geen direct pushes, min. 1 approval
- Schrijf een kleine `CONTRIBUTING.md` met pull request richtlijnen

### 1.3 Testdekking uitbreiden
- **Integratietests voor API**: haal `test.ps1` uit PowerShell en herschrijf naar Vitest met `fetch` mock — test niet alleen 200, maar ook response body, edge cases (ongeldige input, unauthorized)
- **Component-tests**: test de `render.js` functies (openModal, showModal, hideModal) met jsdom — laaghangend fruit, groot rendement
- Stel een minimale dekkingsdrempel in (bv. 40% lijnen)

## 🟡 Fase 2 — Stabiliteit & kwaliteit (week 3-6)

### 2.1 OpenAPI contract
- Schrijf een `openapi.yaml` voor de REST API
- Genereer TypeScript types uit het contract (via `openapi-typescript`)
- Valideer requests/responses tegen het contract in tests
- **Voordeel**: frontend en backend zijn ontkoppeld; wijzigingen in API zijn direct zichtbaar in de frontend types

### 2.2 PHP kwaliteit
- Vervang raw SQL door een query builder (gebruik `latte/language` of `doctrine/dbal` — minimale footprint)
- Voeg input validatie toe in een centrale laag i.p.v. per endpoint
- PHPStan level 5 als harde eis in CI

### 2.3 TypeScript migratie (frontend)
- Begin met `assets/store.js` en `assets/api.js` — die hebben de minste DOM-koppeling en zijn het makkelijkst te converteren
- Zet `strict: true` in tsconfig
- Gebruik JSDoc als tussenstap waar volledige TS-conversie te groot is

## 🟢 Fase 3 — Schaalbaarheid (week 7-12)

### 3.1 Dockerize
- `Dockerfile` voor de frontend (nginx + built assets)
- `Dockerfile` voor de backend (PHP-FPM + nginx)
- `docker-compose.yml` voor lokale ontwikkeling (app + mysql)
- **Voordeel**: iedereen draait dezelfde omgeving, geen "maar bij mij werkt het"

### 3.2 API contract server
- Optioneel: gebruik een library zoals `league/openapi-psr7-validator` om requests/responses te valideren op basis van OpenAPI spec
- Voeg response caching toe voor read-only endpoints (planning config, users)

### 3.3 Monitoring
- Error tracking (Sentry of soortgelijk)
- Request logging met timing per endpoint
- Eenvoudige healthcheck (`/api/ping`)

---

## Samenvatting per rol

| Rol | Actie |
|---|---|
| **Jij (ontwikkelaar)** | Fase 1 is laaghangend fruit — CI/CD + test.ps1 naar Vitest porten kost een dag |
| **Jij (architect)** | Fase 2 — OpenAPI en TypeScript bepalen de structuur voor alles wat nog komt |
| **Jij (beheerder)** | Fase 3 — Docker en monitoring maken de app onderhoudbaar door anderen |

## Quick wins (deze week)

1. Zet GitHub Actions aan → `npm test` en `composer lint` (PHPStan) op elke push
2. Port `test.ps1` naar Vitest → 14 extra tests die écht de response body checken
3. Schrijf OpenAPI spec voor 3 belangrijkste endpoints (`/api/tasks`, `/api/planning`, `/api/clients`)
4. Voeg `validate.js` toe aan frontend — centrale validatie i.p.v. inline checks
