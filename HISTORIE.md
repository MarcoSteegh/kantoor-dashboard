# Kantoor-Dashboard — Historie

## Overzicht
Intern Fiscaal Juridisch Dashboard. Single-page HTML/CSS/JS frontend, PHP REST backend, JSON-bestanden als datalaag. Ontworpen voor ~10 gelijktijdige gebruikers.

## Technische keuzes
- **Geen authenticatie** — bewust, want interne tool zonder externe exposure.
- **JSON-bestanden** als opslag (geen database), beveiligd via `.htaccess` + file-locking.
- **File-locking**: `lockedReadJson` / `lockedModifyJson` via apart `.tasks.json.lock`-bestand met `flock()`, atomic write via `temp + rename()`.
- **Batch reassign**: één POST i.p.v. N PUTs voor herkoppelen medewerker.
- **Focus trap** in modals (Tab blijft binnen modal).
- **Dark mode** via CSS-klasse + localStorage.
- **`prefers-reduced-motion`** voor toast-animatie.

## Architectuur
| Bestand | Functie |
|---|---|
| `index.html` | Hoofdpagina |
| `assets/style.css` | Alle styling |
| `assets/app.js` | Alle frontend-logica (858 regels) |
| `api/apiRequest.php` | API handler wrapper |
| `api/helpers.php` | `lockedReadJson()` / `lockedModifyJson()` |
| `api/tasks.php` | CRUD + batch reassign voor taken |
| `api/users.php` | GET/POST/DELETE voor gebruikers |
| `data/tasks.json` | Taken |
| `data/users.json` | Gebruikers |
| `data/.htaccess` | Blokkeert directe toegang |
| `test.ps1` | Smoke tests (12 tests) |

## Wat is gerealiseerd
- Volledige CRUD voor taken en gebruikers
- Kanban-bord (drag & drop), kalenderweergave, samenvattingstab
- Modals met focus trap, dark mode, toast-meldingen
- File-locking tegen race conditions bij multi-user
- Statusvalidatie backend
- Batch herkoppelen medewerker
- Over-modal met versie/datum/maker
- Dead code opgeruimd (ongebruikte endpoints, `countBy`)
- Alle user-selects gebruiken ID's i.p.v. namen (geen dubbele namen)
- Smoke tests voor alle endpoints + edge cases

## Nog te doen (niet gepland)
- SQLite/MySQL migratie voor productie (zie elders besproken)
- Zoekfunctie met debounce
- Export / backup functie

## Versie
1.0.0 — Juni 2026
