# WWFT/AMLR - implementatievoorstel

**Doel**: concreet voorstel hoe de must-fix punten uit
[`WWFT-GAPNOTITIE-TOETSING.md`](WWFT-GAPNOTITIE-TOETSING.md) in de **huidige** app worden
ingebouwd. Dit is een ontwerp/plan, nog geen uitvoering. Technisch, geen juridisch advies.

**Stand 2026-10-23**: fasen 0–3 zijn uitgevoerd (zie de fasetabel); alleen fase 4
(kantoor-governance) is open. Migraties 070 en 071 zijn toegevoegd voor risico-indicatoren
en taakweigering/teruggeven. De planbeschrijving hieronder blijft staan als
ontwerpverantwoording.

**Uitgangspunt**: volg de bestaande architectuur en conventies in plaats van nieuwe
patronen te introduceren:

- **Server is de enige waarheid** voor de werkstroom: `wwftWorkflowSnapshot()`,
  `wwftApprovalBlockers()`, `wwftDossierClientCategory()`/`wwftDossierApplicableSteps()` en
  `wwftRetentionStatus()` in `api/wwft-services.php`/`api/wwft-persistence.php` (routes in
  `api/wwft-routes.php`, façade `api/wwft.php`). De UI spiegelt alleen.
- **Migrations** in `api/migrations/NNN_snake_case.sql`; hoogste is **071**. Uitgevoerd:
  **055** (risicoklasse `normaal`), **056** (entiteitsgegevens), **057**
  (kantoordocumenten), **058–059**, **060–062**, **063** (landcode klanten),
  **064–066** (fase 3), **067** (users.last_seen_at), **068–069** (kantoor-governance/OSR),
  **070** (risk_indicators_reviewed), **071** (task reject/return workflow).
  Resterend werk (fase 4) start op **068**. Uitgerold via
  `scripts/migrate.php` (met back-up) en in CI via
  `scripts/api-integration-setup.php`.
- **Nieuwe actie toevoegen** = één `if ($action === '…')` in het juiste
  `$method ===`-blok van `api/wwft.php` (GET 38 / POST 517 / PUT 1730 / DELETE 2038)
  **én** het `action`-enum in `openapi.yaml` (GET **L469-474**, POST **L535**). De validator
  `scripts/validate_api_contract.py` controleert dit **bidirectioneel** (`npm run validate:api`).
- **Audit in dezelfde transactie** (`wwftAudit()`), **actorvelden server-side** (niet uit
  request), **canonieke regelgeving** (PEP-patroon) = het sjabloon voor nieuwe afdwinging.
- **Tests**: HTTP-secties in `scripts/api-integration.php` (hergebruik de `$freshDossier`-closure
  vanaf L2014 en `saveIdentityVerification()` L237), Vitest in `tests/wwft*.test.ts`, één
  Playwright-doorloop. CI draait alles (`.github/workflows/test.yml`). PHPStan level 5,
  coveredrempels 75/70 niet verlagen.

> Let op: `assets/wwft-domain.ts` is een **parallel spec-model** (o.a. `WwftDossier`/`CddDossier`)
> dat de componenten níet gebruiken. Nieuwe canonieke types horen in `assets/wwft.ts`; raak
> `wwft-domain.ts` niet aan tenzij we het bewust opruimen.

---

## Faseringsvoorstel

| Fase | Inhoud | Migraties | Omvang | Status |
| --- | --- | --- | --- | --- |
| 0 | Fundament: kantoorinstellingen-UI + server-afgeleide artikelen | — (geen schema) | M | **klaar** |
| 1 | P0: entiteitsgegevens, UBO-register, vorm cliëntenonderzoek | 056-059 | L | **klaar** |
| 2 | P1: actualisatie/monitoring, meldplicht compleet, bewaar-/wisbeweging | 060-062 | L | **klaar** |
| 3 | P2: derden/overname, identificatiewijze, cliëntinformatie | 064-066 | M | **klaar** (+ 063 landcode als voorwerk) |
| 4 | Kantoor-governance buiten de app (documentatie/beleid) | 068 (optioneel) | S | open |
| — | Risico-indicatoren bevestiging | 070 | S | **klaar** |
| — | Taakweigering/teruggeven workflow | 071 | S | **klaar** |

Per fase: migratie → API + gate → snapshot → `assets/wwft.ts` types/wrappers → UI →
export → openapi → tests → docs.

---

## Fase 0 - Fundament

### 0.1 Kantoorinstellingen (`office_compliance`) zichtbaar maken
Er is nu **geen UI** voor `office_compliance`; de instelling is alleen via
`POST action=office_compliance` (admin) bereikbaar en `OfficeComplianceSettings` is een
dode type in `wwft-domain.ts`.

- **API**: GET `action=office_compliance` bestaat al (`api/wwft.php:L400`).
- **UI**: nieuw beheerpaneel (bijv. in Instellingen of de WWFT-overview voor rol `beheerder`,
  naast `_renderRetentionOverview()` in `assets/components/wwft-overview.ts`).
- **Type**: verplaats/actualiseer `OfficeComplianceSettings` naar `assets/wwft.ts` en breid uit
  (zie 0.2 en fase 4).
- **Wrapper**: `fetchWwftOfficeCompliance()` / `saveWwftOfficeCompliance()` toevoegen aan
  `assets/wwft.ts` (nu ontbrekend).
- **openapi**: `OfficeComplianceSettings` (L1790) aanvullen; `retentionYears` is nu zelfs
  ongedocumenteerd (validator klaagt daar niet over, maar we maken het kloppend).

### 0.2 Server-afgeleide `applicable_articles_json`
Nu wordt `applicable_articles_json` **client-echo** zonder validatie; alleen `regime`/
`framework` zijn server-afgeleid (`wwftApplicableFramework()`).

- **API**: `regulatory_context` POST negeert client-artikelen en stelt ze server-side samen uit
  een catalogus per `applicable_ruleset_version` (het WWFT-regime heeft weinig artikelen, AMLR
  17). De frontend `RulesetEngine` bestaat al; port het relevante deel naar een PHP-map.
- **Effect**: toetsbaarheid van art. 2a/2c zonder de request te vertrouwen.

**Definition of done fase 0**: `office_compliance` rond te schrijven via de UI; artikelen
server-afgeleid; `npm run validate:api` PASS; integratiesectie "Kantoorinstellingen (WWFT)".

---

## Fase 1 - P0 (blokkerend)

### 1.1 P0-1 Kantoorbrede risicoanalyse (KRA) + risicobeleid
KRA (art. 2b) en schriftelijk risicobeleid (art. 2c) zijn **altijd** verplicht.

- **Migratie 057** (uitgevoerd): nieuwe tabel `wwft_office_documents`
  (`id`, `doc_type` `'risk_assessment'|'policy'`, `version`, `title`, `summary`,
  `approved_by`, `approved_at`, `effective_date`, `review_due_date`, `evidence_reference`,
  `created_at`). Versieerbaar en met reviewdatum.
- **API**: GET `action=office_documents`, POST `action=office_documents` (admin), gekoppeld aan
  dezelfde `office_compliance`-schrijfrechten (`requireAdmin()`).
- **UI**: in het beheerpaneel (0.1): KRA + beleid toevoegen/actualiseren, met reviewdatum en
  status "actueel/verlopen".
- **Signalering**: een kantoorstatus-banner (niet per dossier blokkerend) als KRA/beleid
  ontbreekt of de reviewdatum is verstreken.
- **Tests**: integratie + Vitest voor het paneel.

### 1.2 P0-2 Volledige entiteitsgegevens (art. 33 lid 2)
**Besluit 10-10-2026**: de gegevens staan ook in het fysieke dossier, maar worden **alsnog
hier vastgelegd**, als gestructureerde velden met bronverwijzing. **Geen documentupload in
deze app** - dus geen gescande uittreksels of bijlagen; de app bevat de gegevens, niet de
documenten. Zo blijft het dossier zelf-contained en is de export volledig.

- **Migratie 056** (uitgevoerd): kolommen op `wwft_dossiers`:
  `statutory_name`, `trade_name`, `entity_address_line`, `entity_postal_code`,
  `entity_city`, `entity_country`, `seat_country`, `entity_data_source`.
- **API**:
  - PUT-validatie uitbreiden (alleen verplicht wanneer `client_category = rechtspersoon`).
  - `wwftWorkflowSnapshot()` levert de velden (of ze staan al in het dossierdetail).
  - Server-afgeleide compleetheidscheck; niet-clientvertrouwd.
- **Gate**: `wwftApprovalBlockers()` blokkeert `goedgekeurd` voor rechtspersonen zonder de
  verplichte entiteitsgegevens (net als de identiteits-eis).
- **UI**: in `Algemene gegevens` van `assets/components/wwft-detail.ts` (naast KvK/rechtsvorm,
  L2655-2710), disabled voor particulier/eenmanszaak conform `_isParticulier`.
- **Export**: nieuwe regels in sectie "Algemene gegevens" (`assets/wwft-export.ts` L206/445).
- **openapi**: `WwftDossier`/`WwftDossierDetail` + PUT-body.

### 1.3 P0-2b UBO-register: raadpleging/uittreksel + terugmelding
- **Migratie 058**: `wwft_ubo_register_checks`
  (`id`, `dossier_id`, `checked_at`, `checked_by`, `method` `'raadpleging'|'uittreksel'|'bevestigingsbrief'`,
  `source`, `outcome` `'match'|'no_registration'|'discrepancy'`, `discrepancy_details`,
  `reported_to_kvk_at`, `kvk_reference`, `notes`).
- **API**: POST/GET `action=ubo_register_check` (in de bestaande subentiteit-stijl, delete+insert
  in één transactie + `wwftAudit()`).
- **Gate**: voor `rechtspersoon` verplicht een check-record vóór `goedgekeurd`; bij
  `outcome=discrepancy` verplicht `reported_to_kvk_at` (de terugmeldplicht is gesanctioneerd).
- **UI**: sectie in stap 4/UBO-module (`_renderUbo()`), met "Uittreksel ontvangen op",
  uitkomst en terugmeldvelden.
- **Export**: nieuwe sectie "UBO-register" in `wwft-export.ts`.
- **Snapshot**: `ubo_register` toevoegen aan `WwftWorkflowSnapshot` + `approval_blocked_reasons`.

### 1.4 P0-3 Vorm cliëntenonderzoek + hoog-risico-goedkeuring

**Risicoclassificatie (beslist)**: we houden de **3 klassen** laag/normaal/hoog, omdat die
1-op-1 op de wet mappen (art. 9 vereenvoudigd / art. 8 standaard / art. 11 verscherpt). We voegen
**geen** "vrijstelling/n.v.t." of "sterk verhoogd" toe. De CDD-intensiteit wordt **expliciet**
opgeslagen als `cdd_form`, niet alleen afgeleid.

**Acceptatiebeslissing (beslist)**: "onacceptabel" is geen risicoklasse maar een
acceptatie-/risicobereidheidsbesluit. Dat leggen we **apart** vast, niet in `risk_class`:
- **Migratie 059 (deel A)**: op `wwft_dossiers` een gestructureerd
  `acceptance_decision` enum `'accepteren'|'accepteren_met_maatregelen'|'weigeren'|'beeindigen'`.
  Het bestaande vrije-tekstveld `decision` (nu ongestructureerd,
  `wwft-detail.ts:1116-1123`) blijft de **schriftelijke motivering**.
- **Serverregels**: `weigeren`/`beeindigen` zet/valideert `relationship_refused_at` /
  `relationship_ended_at` (die kolommen bestaan al, `api/wwft.php:2011`), consistent met de
  meldplicht- en bewaarlogica.
- **UI**: in stap 7 naast de bestaande "Beslissing"-textarea een keuzelijst voor
  `acceptance_decision`.

- **Migratie 059 (deel B)**: op `wwft_dossiers`: `cdd_form` `'standaard'|'vereenvoudigd'|'verscherpt'`,
  `cdd_form_reason` (text).
- **Serverregels** (`wwftApprovalBlockers()`):
  - `vereenvoudigd` alleen toestaan bij `risk_class = laag` én geen `HIGHER`-factoren; anders 409.
  - `verscherpt` **verplicht** (en anders blokkerend) bij aanwezigheid van een `HIGHER`-factor,
    `hoogrisicoland`, `pep`, `sanctie` of `complex`.
  - `hoogrisicoland` activeert canoniek een **blokkerende maatregel met senior-goedkeuring**
    (`THIRD_COUNTRY_MEASURES`, registry `assets/wwft-registries.ts:L355`), net als PEP nu
    `PEP_ENHANCED_CDD` afdwingt. Uitbreiden in de trigger-mapping (`RiskAssessmentEngine.
    assess(..., mandatoryMeasureTriggers)`).
- **UI**: in `_renderRiskAssessment()` (stap 6): keuze `cdd_form` + motiveringsveld; toon de
  systeemverplichting ("verscherpt vereist: hoge factor X").
- **Export**: `cdd_form` + motivering in de export.

**Definition of done fase 1**: een rechtspersoon-dossier kan niet worden goedgekeurd zonder
entiteitsgegevens, UBO-registercheck (en terugmelding bij discrepantie) en een geldige
`cdd_form`; hoog-risicoland forceert verscherpt + senior-goedkeuring. Integratiesecties per
punt + één Vitest per component + `validate:api` PASS.

---

## Fase 2 - P1 (hoog)

### 2.1 P1-1 Actualisatie + monitoring
- **Migratie 060**: `wwft_monitoring_signals`
  (`id`, `dossier_id`, `signal_date`, `type`, `description`, `action`, `recorded_by`,
  `created_at`) voor het aantoonbaar "voortdurend volgen".
- Op `wwft_dossiers`: `last_review_reason` (waarom geactualiseerd).
- **API**: POST/GET `action=monitoring_signals`; snapshot krijgt
  `monitoring_signals_count` en houdt `review_due` (bestaat al).
- **UI**: sectie in stap 8 (`_renderStepSpecificContent` case 8) met de reviewdatum + signalen;
  reviewtermijn blijft server-afgeleid (`ReviewEngine`, 1/2/5 jaar).
- **Let op (buiten app)**: het daadwerkelijke transactiemonitoringsproces blijft kantoorbeleid;
  de app legt alleen de signalen/afwegingen vast.

### 2.2 P1-2 Meldplicht compleet
- **Migratie 061**: `wwft_suspicions` uitbreiden met `trigger`
  `'unusual_transaction'|'failed_cdd'|'relationship_ended'|'other'` en optionele
  `linked_failure_id`/`linked_finding_id` (koppeling naar CDD-fout/bevinding).
- **Geen in-app intern meldpunt (beslist)**: het klokkenluidersmeldpunt (art. 20a) is een
  organisatorische voorziening en wordt **buiten de app** belegd. De app registreert hooguit in
  de kantoor-governance (fase 4) **dát** er een voorziening is. Niet verwarren met de
  FIU-meldplicht (art. 16) hierboven.
- **API**: POST/GET `action=suspicions` valideert `trigger`/koppeling.
- **UI**: bij een CDD-fout of relatie-einde een "melding registreren"-route die direct een
  `wwft_suspicions`-record aanmaakt (geen apart meldpunt).
- **Export**: breidt sectie "Verdenkingsregistraties" uit met `trigger` (metadata-only, geen
  vrije inhoud - dataminimalisatie blijft).

### 2.3 P1-3 Bewaren + gecontroleerd wissen
- **Migratie 062**: op `office_compliance` extra `retentionPolicyReference`; nieuwe tabel
  `wwft_purge_log` (`dossier_id`, `purged_at`, `purged_by`, `scope_json`, `result`).
- **API**: POST `action=retention_purge` (admin) met **dry-run** en expliciete bevestiging;
  verwijdert/anonimiseert PII na `retention_until` (`wwftRetentionStatus()`), laat de
  compliance-metadata en het `wwft_audit_trail` intact, en schrijft `wwft_purge_log` +
  audit. GET `retention_overview` blijft read-only.
- **Onveranderlijkheid (AMLR art. 77)**: **uitgesteld (beslist)**. In deze iteratie blijven de
  subentiteiten vervangbaar via delete+insert, met behoud van de bestaande `wwft_audit_trail`.
  We **documenteren expliciet** in `WWFT-VASTLEGGING-COMPLIANCE.md` dat volledige
  onveranderlijkheid nog niet is aangetoond, met een plan. Een latere fase voert append-only /
  soft-delete met `valid_from`/`valid_to` in (te beginnen bij de identiteitsverificaties).
  De geautoriseerde `retention_purge` (2.3) moet daarbij mogelijk blijven.
- **UI**: "Opschonen"-actie in het bewaartermijn-overzicht met dry-run-preview.

**Definition of done fase 2**: actualisatie/monitoring vastlegbaar; meldplicht met trigger en
koppeling; wissen na bewaartermijn met log en dry-run. Boetethema's van BFT (monitoring,
meldplicht, bewaren) zijn dan aantoonbaar gedekt.

---

## Fase 3 - P2 (midden) — **uitgevoerd 2026-10-14**

### 3.1 P2-1 Cliëntenonderzoek door derden / overnemen
- **Migratie 064** (uitgevoerd): `wwft_dossiers.cdd_third_party_json`: `type`
  `'outsourcing'|'reliance'`, `institution`, `date`, `motivation`, `responsibleId`
  (null = zelf uitgevoerd).
- **API**: veld in PUT + validatie (`wwftValidateThirdPartyCdd`); UI-sectie bij de
  onderzoeksvorm; export.
- Volgorde-afwijking t.o.v. het voorstel: geen aparte tabel, maar een JSON-kolom
  (voldoende voor één verwijzing per dossier).

### 3.2 P2-2 Wijze van identificatie
- **Migratie 065** (uitgevoerd): `wwft_identity_verifications.identification_mode`
  `'in_person'|'remote'|'taken_over'` + `mode_reason`.
- **Servervalidering**: `remote` alleen bij `risk_class` laag/normaal (dossierrisico
  uit de rij); `taken_over` vereist reden. Alleen bij invoer afgedwongen; bij latere
  risicoverhoging volgt een signaal (`remote_identifications` in de snapshot + hint),
  geen retro-blokkade. UI-select in `renderIdentityRow()` (redenveld alleen bij
  overname); export bij de persoonsgegevens.

### 3.3 P2-3 Cliëntinformatie (art. 34a)
- **Migratie 066** (uitgevoerd): `wwft_dossiers.client_informed_at`, `client_info_method`
  (`brief`/`email`/`mondeling`/`anders`).
- **UI**: velden + datum in Algemene gegevens; **export**; soft requirement (signaal,
  geen blokkade — bewezen met een goedkeuring zonder info).

---

## Fase 4 - Kantoor-governance (buiten de app, wel registreerbaar)

Deze punten zijn kantoorverplichtingen; de app kan ze **registreren/documenteren**, niet
afdwingen:

- Verantwoordelijk dagelijks beleidsbepaler (art. 2d lid 1).
- Compliance-/auditfunctie (art. 2d lid 2/4) - **besluit 10-10-2026: klein kantoor (10
  medewerkers), de directeur vervult de compliancefunctie.** Dat zit binnen "voor zover
  passend"; vast te leggen zijn wie het is, de beschikbare tijd, de bevoegdheid en de
  onafhankelijke controlemomenten (auditfunctie). In `office_compliance`/`wwft_office_documents`
  als referentievelden vastleggen, zodat het toetsbaar is zonder in de app te worden afgedwongen.
- Opleiding/doorlichting van medewerkers; klokkenluiders/meldpunt; VOG-status.
- Sanctiescreening als gedateerd proces.

Voorstel: **migratie 068** breidt het `office_compliance`-JSON uit met deze velden en het
beheerpaneel toont de completeness. Geen per-dossier gate. (Nummer opgeschoven omdat
063–067 voor fase 3, prefill-landcode en dashboard-nieuws zijn gebruikt.)

---

## Overzicht nieuwe API-oppervlakken

| Method | Action | Doel | Rol |
| --- | --- | --- | --- |
| GET/POST | `office_documents` | KRA + risicobeleid (versie/review) | beheerder |
| GET/POST | `ubo_register_check` | raadpleging/uittreksel + terugmelding | medewerker |
| GET/POST | `monitoring_signals` | actualisatie/monitoring | medewerker |
| POST | `retention_purge` | gecontroleerd wissen (dry-run) | beheerder |
| PUT | (bestaand) | nieuwe dossiervelden + validatie | medewerker |

Elke nieuwe action: toevoegen aan `openapi.yaml` GET-enum (L469) en/of POST-enum (L535) en
`npm run validate:api` groen.

## Nieuwe/gewijzigde tabellen

| Tabel | Soort | Fase |
| --- | --- | --- |
| `wwft_office_documents` | nieuw | 1 |
| `wwft_ubo_register_checks` | nieuw | 1 |
| `wwft_monitoring_signals` | nieuw | 2 |
| `wwft_purge_log` | nieuw | 2 |
| `wwft_dossiers` | `+statutory_name, trade_name, entity_*, seat_country, entity_data_source, acceptance_decision, cdd_form, cdd_form_reason, last_review_reason, client_informed_at, client_info_method, cdd_third_party_json` | 1/2/3 |
| `wwft_identity_verifications` | `+identification_mode, mode_reason` | 3 |
| `wwft_suspicions` | `+suspicion_trigger (als trigger-alias in de GET), linked_failure_id, linked_finding_id` | 2 |
| `clients` | `+country` (ISO-landcode voor de prefill) | prefill |
| `office_compliance_settings` (JSON) | `+` KRA/beleid/governance-refs, `retentionPolicyReference` | 0/2/4 |

---

## Uitrol- en teststrategie per fase

1. Migratie lokaal: `php scripts/migrate.php` (met back-up); controleer `db_version`.
2. `api/wwft.php` + `openapi.yaml` + `npm run validate:api`.
3. Types/wrappers in `assets/wwft.ts`; UI in `assets/components/wwft-detail.ts`/`wwft-overview.ts`;
   export in `assets/wwft-export.ts`.
4. Integratiesectie in `scripts/api-integration.php` (nieuwe `$t->section('…')`, hergebruik
   `$freshDossier`/`saveIdentityVerification`).
5. Vitest per component (`tests/wwft-detail.test.ts`, `wwft-overview.test.ts`, `wwft.test.ts`),
   één e2e (`e2e/wwft-approval.spec.ts`).
6. `npm run lint`, `npm run typecheck`, `npm test`, `composer lint` (PHPStan); `dist` bouwen met
   `npm run deploy:local`.
7. Documentatie bijwerken: `WWFT-VASTLEGGING-COMPLIANCE.md`, `CANONIEKE_ARCHITECTUUR.md`,
   `PLAN.md`, `HISTORIE.md`.

## Backward compatibility

- De app is nog in ontwikkeling en er is via de app nog **geen enkel onderzoek uitgevoerd**.
  Er zijn dus geen bestaande (goedgekeurde) dossiers om te ontzien: de nieuwe gate-eisen
  gelden op **alle** dossiers. Geen grandfathering / `cdd_required_from` nodig.
- Alleen **seed-/testdata** kan tegen de nieuwe eisen aanlopen; werk de fixtures bij of ruim ze
  op (raakt `scripts/api-integration.php` en eventuele dev-seeds).
- Nieuwe snapshot-velden alsnog defensief optioneel houden in de types, zodat een oudere
  gecachte API-response de UI niet breekt.

## Risico's en keuzes

- **Onveranderlijkheid (AMLR art. 77)** is de grootste architectuurwijziging (versiebeheer/
  soft-delete i.p.v. vervangen). Voorstel: bewust faseren en expliciet als "niet volledig
  aangetoond" blijven documenteren tot het is opgelost.
- **`wwft-domain.ts`** blijft een parallel model; niet uitbreiden zonder opruimplan.
- **Koppeling KVK/UBO-register**: de app registreert; echte raadpleging blijft handmatig
  (uittreksel via cliënt, vanwege het HvJ-EU-arrest). Geen externe API beloven.
- **Client-vertrouwen**: alle nieuwe velden en artikelen server-side afleiden/valideren,
  consistent met het bestaande PEP- en actorveldpatroon.

## Open beslissingen

De vier ontwerpkeuzes hieronder zijn besloten. De vier interpretatievragen uit
[`WWFT-GAPNOTITIE-TOETSING.md` §7](WWFT-GAPNOTITIE-TOETSING.md#7-interpretatievragen--beantwoord) zijn
eveneens beantwoord (10 oktober 2026) en verwerkt in fase 0/1 en fase 4.

1. ~~Worden de gate-eisen ook op bestaande dossiers toegepast of alleen op nieuwe?~~
   **Beslist**: app is pre-productie, geen bestaande onderzoeken -> gate geldt op alle dossiers.
2. ~~Risicoclassificatie uitbreiden naar "vrijstelling/n.v.t." en "sterk verhoogd"?~~
   **Beslist**: 3 klassen `laag` / **`normaal`** / `hoog` (wettelijke 1-op-1-mapping), `cdd_form`
   expliciet opslaan, en "onacceptabel" als **aparte acceptatiebeslissing** (`acceptance_decision`),
   niet als risicoklasse. "Vrijstelling/n.v.t." en "sterk verhoogd" niet toevoegen.
3. ~~Onveranderlijkheid (art. 77) nu oplossen of uitstellen?~~
   **Beslist**: uitstellen. Nu alleen expliciet als "niet volledig aangetoond" documenteren;
   append-only/versiebeheer volgt in een latere fase (start bij identiteitsverificaties).
4. ~~Intern meldpunt (klokkenluiders, art. 20a) in deze app of elders?~~
   **Beslist**: niet in de app. Organisatorische voorziening buiten de app; app registreert
   (governance, fase 4) alleen dát er een voorziening is. FIU-meldplicht blijft wel in de app.

## Nog uit te voeren besluiten / technisch werk

- **Risicoklasse hernoemen `standaard` -> `normaal`** (besluit 4 hierboven). **Uitgevoerd**:
  opslagwaarde, labels, CSS-klasse, `VALID_WWFT_RISK_CLASSES`, reviewinterval-tak, INSERT-default,
  `openapi.yaml` en fixtures; migratie 055. De engine-identifiers `LOW`/`STANDARD`/`HIGH`
  zijn ongewijzigd.
- **P0-1**: het kantoorrisicobeleid en de KRA moeten bestaan voordat er een dossier kan
  lopen; de app legt beide vast inclusief de besluitvorming uit vraag 3 hierboven.
- **Fase 4**: de functie-invulling (directeur als compliancefunctionaris, 10 medewerkers)
  vastleggen; de nog ontbrekende velden daarvoor zijn `wwft_office_documents` plus
  governance-refs in `office_compliance`.
