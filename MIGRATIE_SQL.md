# Migratieplan: JSON → MySQL

## Waarom SQL?
- **Transacties** ipv handmatige file-locking — geen race conditions.
- **Query's** voor filteren/sorteren/joins — hele JSON-bestanden inlezen is verleden tijd.
- **Betrouwbaar** — geen corruptie bij half-weggeschreven bestanden.
- **Altijd beschikbaar** — MySQL/MariaDB draait in XAMPP én op elke hosting.

---

## Stap 1 — Database & gebruiker aanmaken

Eenmalig uit te voeren via phpMyAdmin of de CLI:

```sql
CREATE DATABASE kantoor_dashboard
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE USER 'kantoor'@'localhost' IDENTIFIED BY 'een-wachtwoord';
GRANT ALL PRIVILEGES ON kantoor_dashboard.* TO 'kantoor'@'localhost';
```

**Let op**: wachtwoord en host (`localhost` vs `%`) worden anders op productie.

---

## Stap 2 — Tabellen

### `users`
| Kolom | Type | Opmerking |
|---|---|---|
| id | INT AUTO_INCREMENT PRIMARY KEY | |
| name | VARCHAR(100) NOT NULL UNIQUE | |

### `tasks`
| Kolom | Type | Opmerking |
|---|---|---|
| id | INT AUTO_INCREMENT PRIMARY KEY | |
| title | VARCHAR(200) NOT NULL | |
| status | VARCHAR(50) NOT NULL | CHECK of ENUM voor 'In voorbereiding','Uitvoeren','Bij klant','Afgerond' |
| deadline | DATE NOT NULL | |
| user_id | INT NULL | FOREIGN KEY → users(id) ON DELETE SET NULL |
| notes | TEXT | Bevat de `[[DOSSIER_META]]` JSON-regel + notitie |
| dossier_id | VARCHAR(50) NULL | Optioneel, niet meer gebruikt door frontend |
| created_at | DATETIME DEFAULT CURRENT_TIMESTAMP | |
| updated_at | DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE | |

### Indexen
- `tasks(user_id)` — voor join/samenvoegen gebruikers
- `tasks(status)` — voor filteren
- `tasks(deadline)` — voor kalenderweergave

---

## Stap 3 — Migratievolgorde (code)

Fase 1 — **Basis leggen** (½ dag)
1. `api/db.php` — PDO-connectie met `try/catch`, single point of truth.
2. `schema.sql` — bovenstaande CREATE-tabellen + seed-data.
3. Test: PHP connectie via XAMPP.

Fase 2 — **Users omzetten** (½ dag)
1. `api/users.php` herschrijven: `SELECT/INSERT/DELETE` i.p.v. `lockedReadJson/lockedModifyJson`.
2. `api/helpers.php` — `lockedReadJson`/`lockedModifyJson` blijven voor tasks tot fase 3.
3. Test: users CRUD werkt via API.

Fase 3 — **Tasks omzetten** (1 dag)
1. `api/tasks.php` herschrijven naar SQL:
   - `GET` → `SELECT ... JOIN users`
   - `POST` → `INSERT INTO tasks`
   - `PUT` → `UPDATE tasks SET ... WHERE id = ?`
   - `DELETE` → `DELETE FROM tasks WHERE id = ?`
   - Batch reassign → `UPDATE tasks SET user_id = ? WHERE user_id = ?`
2. Test: alle 12 smoke tests slagen.

Fase 4 — **Frontend check** (½ dag)
1. Test of frontend nog werkt — de API-responses moeten identiek blijven (zelfde veldnamen).
2. Eventueel `t.user` toevoegen aan GET-response via SQL JOIN (nu al via `userMap` in PHP).

Fase 5 — **Opruimen** (½ dag)
1. Verwijderen: `api/helpers.php`, `data/` map.
2. `.gitignore` updaten: niets meer onder `data/`.
3. Laatste testronde.

---

## Risico's & aandachtspunten

| Risico | Mitigatie |
|---|---|
| Productie-database heeft andere inloggegevens | `db.php` leest uit `.env` of omgevingsvariabele |
| Bestaande JSON-data moet worden geïmporteerd | Schrijf `import.php` dat JSON inleest en INSERT doet |
| ENUM uitbreiden bij nieuwe statussen | Gebruik VARCHAR + CHECK i.p.v. ENUM, of voeg `statuses`-tabel toe |
| `[[DOSSIER_META]]` moet parsboot blijven | Notes-veld in DB blijft hetzelfde formaat |

---

## Schatting totaal

| Fase | Tijd |
|---|---|
| 1. DB + connectie | ½ dag |
| 2. Users | ½ dag |
| 3. Tasks | 1 dag |
| 4. Frontend check | ½ dag |
| 5. Opruimen | ½ dag |
| **Totaal** | **3 dagen** |

---

## Akkoord / start

Zodra je groen licht geeft, begin ik met Fase 1: `api/db.php` en `schema.sql`.
