# Canonieke Architectuur - Wwft/AMLR-module

**Versie:** 1.7
**Datum:** 2026-10-23
**Fase:** 5B - Canonicalisatie afgerond, op één naamkeuze na; fasen 0–3 uitgevoerd; migraties 070–071 toegevoegd
**Bijgewerkt 2026-12-29:** migraties 072-076 en actueel testaantal bijgewerkt; geen wijziging aan de canonieke WWFT-regels.

Dit document beschrijft welke implementatie per domein leidend is, zodat er geen twee
regelmotoren ontstaan. De server is de enige bron van waarheid; de frontend spiegelt en
leidt niets zelf af.

Van de twaalf beslissingen hieronder zijn er elf uitgevoerd. Wat nog open staat is
genoteerd als *Open* en betreft een bewuste naamkeuze, geen achterstand.

---

## Overzicht canonieke bronnen

| Domein | Canonieke implementatie | Persistentie | Handhaving op de server | Gebruik in de UI |
|--------|------------------------|--------------|-------------------------|------------------|
| **Workflowstatus** | `wwftStatusTransitions()` / `wwftValidateStatusTransition()` in `api/wwft-services.php` (routes via `api/wwft-routes.php`, façade `api/wwft.php`) | `wwft_dossiers.dossier_status` | PUT valideert via `wwftValidateStatusTransition`; de snapshot gebruikt dezelfde functie | Spiegelt `d.workflow.allowed_statuses`; geen eigen statemachine |
| **Dossierteam** | `wwftDecodeDossier()` (`api/wwft-services.php`) bouwt de projectie | `wwft_dossiers.handler_id`, `reviewer_id` | PUT accepteert `handler_id`/`reviewer_id`; `handler_id` is verplicht. Bij een hoog-risicodossier waarvoor een tweede beoordeling verplicht is (`requiresSecondReview`), mag de beoordelaar niet gelijk zijn aan de behandelaar. `POST create` zet de aanmelder automatisch als behandelaar | `<select>`-velden Behandelaar / Tweede beoordelaar, gevuld uit `GET action=users`. Bij een laadfout zijn de velden uitgeschakeld met een zichtbare melding in plaats van stil te falen |
| **RegulatoryContext** | `wwftApplicableFramework()` (`api/wwft-services.php`) voor de regime-afleiding; `RulesetEngine` (`wwft-ruleset-engine.ts`) voor de artikelspecificatie | `wwft_dossiers.regime`, `regime_effective_date`, `applicable_ruleset_version`, `transition_rule_version`, `applicable_articles_json`, `regulatory_context_json` | **De server leidt het regime af** uit `assessmentDate` (grensdatum `2027-07-10`); het clientveld `framework` wordt niet overgenomen. GET `regulatory_context` retourneert de afgeleide `framework` naast de opgeslagen kolom | `regulatoryContextFor()` levert artikelen + rulesetversie; stuurt alleen `assessmentDate` mee |
| **Risicofactoren** | `RiskFactorRegistry` (definities) + `wwft_risk_factors` tabel (records per dossier) | `wwft_risk_factors` (canoniek); `wwft_dossiers.risk_factors` (verouderd JSON-veld met alleen codes, voor achterwaartse compatibiliteit) | `POST risk_factors` is een volledige vervanger (DELETE + INSERT in één transactie) en schrijft de records; `GET risk_factors` levert camelCase volgens `WwftRiskFactorRecord`; `assessedBy` valt terug op de ingelogde gebruiker | De UI houdt een `string[]` van codes voor `suggestRiskClass()`; bij opslaan verrijkt `_factorRecords()` elke code met de registry-metadata (factorId/category/impact/legalBasis) en schrijft die naar de canonieke tabel, plus de codes in het verouderde JSON-veld |
| **Risicobeoordeling** | `RiskAssessmentEngine.assess()` | Geen persistente staat (berekend op basis van de factoren) | Geen directe handhaving; het resultaat bepaalt `risk_class` en `mandatory_measures` | `_suggested()` roept `suggestRiskClass()` aan; de UI toont een voorstel; overschrijven is mogelijk |
| **Herziening** | `ReviewEngine.calculateNextReviewDate()` + server-afleiding in `api/wwft-routes.php` | `wwft_dossiers.next_review_date`, `last_review_date` (migratie 051) | `review_due` in de snapshot = `next_review_date <= today`; de server leidt `next_review_date` uit `last_review_date` + risicoklasse (hoog 1 jaar, normaal 2 jaar, laag 5 jaar) en weigert afwijkende clientwaarden met HTTP 409 | `_calcNextReview()` roept `reviewEngine.calculateNextReviewDate()` aan; alleen-lezen in het dossier |
| **Bewaartermijn** | `wwftRetentionYears()` (`api/wwft-persistence.php`) + `wwftRetentionStatus()` (`api/wwft-services.php`) | `office_compliance_settings.retentionYears` (JSON, standaard 5, 1–50, alleen rol `beheerder`) + `retentionPolicyReference`; ankers `wwft_dossiers.relationship_ended_at` / `relationship_refused_at` (migratie 048) | De server bepaalt de termijn uit de expliciete levenscyclusdatum, nooit uit de dossierstatus. `wwftWorkflowSnapshot()` levert `retention` mee; `GET action=retention_overview` is beheerders-only. Na de termijn wist `POST action=retention_purge` (alleen beheerder, dry-run default, `confirm` + `retention_until`-echo vereist) rijen en PII-kolommen en schrijft `wwft_purge_log` + audit (alleen aantallen); audit trail en logboek blijven intact | `fetchWwftRetentionOverview()`; dossierdetail toont termijn, basis en resterende dagen; overzicht met Opschonen-knop, preview en bevestiging, alleen voor rol `beheerder` |
| **Verplichte maatregelen** | `wwftDerivedMeasures()` (`api/wwft-services.php`) voor serverbeleid + `wwftRequiredSeniorMeasures()` (`api/wwft-persistence.php`); `MandatoryMeasureRegistry` voor sjablonen | `wwft_mandatory_measures`; `wwft_senior_approvals` (migratie 049) | PUT `goedgekeurd` en workflow-snapshot delen `wwftApprovalBlockers()`. Blokkerende maatregelen moeten afgerond zijn; seniorbesluiten zijn gekoppeld aan een hash van de canonieke vereisten en worden alleen door de `senior_goedkeurder`-rol afgegeven. Lijstvervanging kan PEP-verplichtingen niet afzwakken | Seniorbesluit en toelichting zijn zichtbaar bij de maatregel; alleen de aparte rol ziet de goedkeuractie |
| **Screening** | `wwftDerivedMeasures()` (`api/wwft-services.php`) | `wwft_screening_findings` | De server leidt maatregelen af uit bevindingen. Alleen een **bevestigde** PEP-match levert `PEP_ENHANCED_CDD`; clientvervanging kan die canonieke maatregel niet verwijderen of afzwakken. Een potentiële sanctiematch of adverse media levert geen maatregel op | Geen tweede regelmotor in de UI |
| **Open Source Research** | `POST action=osr_hits` / `osr_review` (`api/wwft-routes.php`); `wwftOsrReconcileFactors()` (`api/wwft-persistence.php`) | `wwft_open_source_research` + `wwft_osr_hits` (migratie 054). Dient doorlopend CDD/monitoring (art. 3) en verscherpt onderzoek (art. 8); géén sanctiescreening (loopt via bevindingen) | Volledige enumvalidatie; onderzoeker kan eigen bevinding niet bevestigen (409), bevestigen alleen reviewer/beheerder (403); `INCONCLUSIVE` vereist toelichting + heronderzoek-datum (422). Bevestigde relevante integriteit-HIT wordt `RF_ADVERSE` (HIGHER, `INTERNAL_POLICY`); bij wegvallen grondslag verwijderd. Openstaande bevindingen en verstreken heronderzoek-datum als signaal in snapshot (`open_osr_hits`, `osr_review_due`), geen blokkade. De lijst-actie levert daarnaast per dossier `osr_pending` (aantal bevindingen met `confirmed_at IS NULL`; een andere voorwaarde dan `outcome IN ('PENDING','INCONCLUSIVE')`, want dat is een inhoudelijke conclusie en geen openstaande handeling) | Handmatig instrument met voorgedefinieerde zoekopdrachten; identiteitsmatch eerst; reviewknoppen alleen voor de reviewer; exportsectie in PDF/DOCX; per zoekopdracht een verplichte resultaatkeuze bij registratie (`NO_HIT`/`HIT_PENDING`) met jongste registratie zichtbaar in de UI en het zoeklogboek mee in de export; OpenSanctions-registratie per subject met `engine` in de logregel; wachtrij "Wacht op jou" in het overzicht voor de dossiers waarvan de ingelogde gebruiker reviewer is, met teller in de kolom Aandacht; een beheerder ziet alle dossiers |
| **CDD-fout** | `validateCddFailure()` (`api/wwft-services.php`) | `wwft_cdd_failures` | De server valideert dat `UBO_CANNOT_BE_ESTABLISHED` gedocumenteerde `investigationSteps` heeft **en** dat elke stap een `result` in `SUCCESS`/`FAILED`/`PARTIAL` draagt; `SENIOR_OFFICIAL_DESIGNATED` met `terminateRelation` is een tegenspraak (art. 57 is een uitweg, geen beëindiging). `detected_at`/`detected_by` vallen terug op het registratietijdstip en de ingelogde gebruiker | `_cddAddFailure()` / `_cddSave()`; GET levert camelCase met `investigationSteps` als array |
| **UBO** | `UboGraphEngine` + `UboDeterminationStatus` (domein) | `wwft_ubo_structure`, `wwft_ubo_nodes`, `wwft_ubo_edges` | Snapshot controleert open CDD-fouten; API blokkeert UBO-claims voor effectieve rechtsvorm `eenmanszaak` en blokkeert omzetting zolang claims bestaan | UBO-invoer verborgen voor eenmanszaak; een bestaande legacy-graaf kan via een expliciete, auditbare actie worden leeggemaakt |
| **Audit** | `wwftAudit()` (PHP) → `wwft_audit_trail` | `wwft_audit_trail` | Dossier-, stap- en subentiteitsmutaties schrijven old/new-snapshots **binnen dezelfde PDO-transactie als de mutatie**; een auditfout rolt de mutatie terug (geen write zonder spoor). Migratie 050-triggers weigeren gewone `UPDATE`/`DELETE`; seniorbesluiten schrijven actor, tijd, reden en vereistenhash. Het regime wordt per mutatie meegestuurd, zodat herclassificatie geen geschiedenis herlabelt | Gepagineerde auditfeed in detail; export haalt alle pagina's op. DDL-/TRIGGER-bevoegde principals kunnen triggers verwijderen; subentiteitsbronrijen worden nog vervangen |
| **Autorisatie WWFT** | `requireAuth()`, `requireSeniorApprover()`, `requireAdmin()` in `api/auth.php` | `users.role` | Vastgesteld beleid: elke ingelogde medewerker mag WWFT-dossiers lezen, aanmaken en wijzigen (de lijst is niet per gebruiker gefilterd). Senior-goedkeuring alleen voor `senior_goedkeurder`; `POST action=office_compliance`, `GET action=retention_overview` en `DELETE` alleen voor `beheerder`. De goedkeurder mag nooit de behandelaar zijn | De goedkeuractie en het bewaartermijn-overzicht zijn alleen zichtbaar voor de bijbehorende rol |
| **Verdenking (STR-melding)** | `POST action=suspicions` (`api/wwft-routes.php`) met de enumgrenzen en lengtegrenzen uit `api/validate.php` (`VALID_WWFT_SUSPICION_*`, `WWFT_MAX_SUSPICION_*`) | `wwft_suspicions` (art. 69); kolom `suspicion_trigger` (`trigger` is gereserveerd in MySQL), als `trigger`-alias in de GET | Volledige invoervalidatie vóór de eerste DB-mutatie: verplichte unieke `suspicionId` (max 100), enumcontrole op `type`/`status`/`legalBasis`/`trigger` (`unusual_transaction` default, `failed_cdd`, `relationship_ended`, `other`) met optionele `linkedFailureId`/`linkedFindingId`, `description` maximaal 10.000 tekens, `strReference` maximaal 255, geen objecten, geen dubbele id's in de batch. Een afgewezen batch wijzigt niets; `description` mag leeg blijven voor bestaande metadata-only meldingen | Lijst van meldingsmetadata; de vrije beschrijving wordt bewust niet geëxporteerd; vanuit een open CDD-punt direct te registreren met aanleiding en koppeling |
| **Export** | `assets/wwft-export.ts` (PDF via `pdf-lib`, DOCX via `docx`) | Geen (client-side rendering van opgeslagen dossierdata) | Geen: de server levert dossierdata, de browser rendert het document | `_exportData()` bundelt team/regime, stap- en identiteitsgegevens, UBO-details, screening/CDD, maatregelen, veilige verdenkingsmetadata en volledige audittrail; stapbronnen zijn tekstuele verwijzingen, geen uploads; meldingsbeschrijving blijft uitgesloten |
| **Herkomst en verificatie** | `SYNC ≠ VERIFIED`-model in `wwft-overview.ts`; `wwftEntityPrefillCandidates()` (`api/wwft-persistence.php`) gedeeld door actie en backfill | `clients` tabel (Simplicate-data, incl. ISO-landcode `country`); `wwft_dossiers.kvk_number`, `legal_form`, entiteitsvelden + `entity_data_source` | `_create()` blokkeert tot `_simplicateVerified === true`; `POST create` neemt alleen voor organisaties entiteitsvelden over met herkomst `Simplicate`. Eenmalige backfill (`scripts/backfill-wwft-prefill.php`, dry-run default) vult uitsluitend lege velden met audit | Verplichte checkbox "Ik verifieer..." om een dossier aan te maken; waarden blijven bewerkbaar, reviewer verantwoordelijk || **Derden-onderzoek** | `wwftValidateThirdPartyCdd()` (`api/wwft-services.php`) | `wwft_dossiers.cdd_third_party_json` (migratie 064; null = zelf uitgevoerd) | PUT valideert type (`outsourcing`/`reliance`), instelling, datum, motivering en bestaande verantwoordelijke; `null` wist. Audit met gedecodeerde oude waarde | Sectie bij de onderzoeksvorm; `_patchThirdParty()`; exportregels in PDF/DOCX |
| **Identificatiewijze** | `validateIdentityVerification()` (`api/wwft-services.php`) + risicoregel in `POST action=identity_verifications` (`api/wwft-routes.php`) | `wwft_identity_verifications.identification_mode`, `mode_reason` (migratie 065; null = niet vastgelegd) | Enumcontrole; reden verplicht bij `taken_over`; `remote` alleen bij risicoklasse laag/normaal (dossierrisico uit de rij). Snapshot levert `remote_identifications` als signaal bij hoog risico (geen blokkade) | Select in de identiteitsrij (redenveld alleen bij overname); hint bij hoog risico; exportregels in PDF/DOCX |
| **Cliëntinformatie** | PUT-validatie in `api/wwft-routes.php` (`VALID_WWFT_CLIENT_INFO_METHODS`) | `wwft_dossiers.client_informed_at`, `client_info_method` (migratie 066) | Datumformaat + methode-enum; soft requirement: signaal bij ontbreken, geen blokkade (bewezen: volledig dossier zonder info toch goedgekeurd) | Datum- en wijzevelden in Algemene gegevens met hint; exportregels in PDF/DOCX |

---

## Architectuurbeslissingen (Fase 5B)

Status: **Klaar** = gerealiseerd en gedekt door tests. **Open** = besluit genomen, nog
niet uitgevoerd. Alleen beslissing 3 is nog niet volledig af; dat is hieronder
expliciet gemarkeerd in plaats van de status vriendelijker te framen.

### 1. Consolidatie van de UBO-engine — *Klaar*
**Beslissing:** `UboGraphEngine` is de canonieke implementatie. `UboDeterminationStatus` in `wwft-domain.ts` is de canonieke typedefinitie. De engine retourneert stringliterals die **exact** overeenkomen met de waarden van de domeintypes.

### 2. Canonieke opslag van risicofactoren — *Klaar*
**Beslissing:** de tabel `wwft_risk_factors` is canoniek. `wwft_dossiers.risk_factors` (JSON) blijft voor achterwaartse compatibiliteit, maar wordt niet meer gebruikt voor de berekening. Nieuwe dossiers schrijven naar beide; oudere dossiers alleen naar het JSON-veld.

**Migratie:** alleen een veilige migratie waar codes 1-op-1 naar registry-entries mappen. Geen fictieve `legalBasis`, `impact`, `assessedAt`, `assessedBy`. (`038_wwft_risk_factors.sql`)

### 3. Risicobeoordeling - triggers activeren maatregelen, geen risicoprofiel — *Klaar (engine), naamgeving deels open*
**Beslissing:** `RiskAssessmentEngine.assess()` gebruikt de parameter `mandatoryMeasureTriggers`. Triggers activeren enhanced CDD en verplichte maatregelen, **niet** een hoger risicoprofiel.

> **Open:** de *domeintypes* in `wwft-domain.ts` noemen het resultaatveld nog `hardTriggers` (3x, enkel in dat bestand). Dat is de canonieke typedefinitie en wordt niet automatisch hernoemd, maar de term is niet meer consistent met de engine. Bij een schema-wijziging mee migreren.

### 4. Herzieningsengine - één implementatie — *Klaar*
**Beslissing:** `ReviewEngine.calculateNextReviewDate()` is de enige implementatie; de tweede kopie in `RiskAssessmentEngine` is verwijderd.

**Geverifieerd:** `calculateNextReviewDate` komt nog maar op één plek voor in de codebase (de definitie in `ReviewEngine`), en er is nog één aanroepende locatie.

### 5. Verplichte maatregelen - één registry — *Klaar*
**Beslissing:** `MandatoryMeasureRegistry` is canoniek. `MandatoryMeasureFactory` in `wwft-workflow-engine.ts` is verwijderd: de klasse was in zichzelf als verouderd gemarkeerd, werd door niets in de UI of API gebruikt, en alle zeven maatregeltypes die zij aanmaakte (`PEP_MEASURES`, `SANCTIONS_COMPLIANCE`, `CDD_IMPOSSIBLE`, `ENHANCED_CDD`, `THIRD_COUNTRY_MEASURES`, `CORRESPONDENT_BANKING`, `CRYPTO_ASSET_MEASURES`) staan al in de registry.

### 6. CDD-fout - validatie op de server — *Klaar*
**Beslissing:** `validateCddFailure()` staat in `api/wwft-services.php` (geladen via de façade `api/wwft.php`). De server valideert de failuretypes, de geldigheid van `investigationSteps` en de `consequence`-combinaties.

### 7. Regimeconsistentie — *Klaar*
**Beslissing:** de regime-afleiding gebeurt op de server (`wwftApplicableFramework()`). `wwft_dossiers.regime` wordt bij `regulatory_context` POST gesynchroniseerd op basis van `assessmentDate`. Geen twee losse bronnen; het clientveld `framework` wordt genegeerd.

### 8. Ruleset-engine - dubbele artikelen — *Klaar*
**Beslissing:** de `articles`-array bevat geen dubbele elementen meer, en een unittest legt de uniciteit van `getApplicableArticles` vast.

**Wat het was:** `AMLR_ART_69` (art. 69, melding van verdenkingen) stond tweemaal in het AMLR-ruleset als twee byte-voor-byte identieke blokken - een copy-paste-duplicaat, geen twee verschillende artikelen. Het tweede exemplaar is verwijderd. Het AMLR-regime telt nu 17 unieke artikelen, het WWFT-regime 2.

### 9. Sanctiescreening — *Klaar (als domeinmodel)*
**Beslissing:** `SanctionsScreeningRegistry` is een **domeinmodel** (geen dode code). Het blijft in de codebase als canonieke typedefinitie. UI- en API-integratie volgt in een toekomstige fase.

### 10. Workflow-engine — *Klaar (als domeinmodel)*
**Beslissing:** `WorkflowEngine` (17 Engelse states) is een **domeinmodel** voor een toekomstige statemachine. Niet verwijderen. De Nederlandse `dossier_status` blijft de bewaarde status.

### 11. Audittrail — *Klaar*
**Beslissing:** `wwftAudit()` + `wwft_audit_trail` is canoniek. `AuditTrailService` (in-memory, `wwft-workflow-engine.ts`) is verwijderd; er is geen auditservice meer in de frontend.

### 12. ProhibitsRelationship versus BlocksCompletion — *Klaar*
**Beslissing:** beide velden blijven bestaan met duidelijke semantiek:
- `blocksCompletion` → blokkeert de status `goedgekeurd`
- `prohibitsRelationship` → blokkeert dossiercreatie en het aangaan van de relatie (strikter)

Handhaving op de server: PUT `goedgekeurd` controleert `blocksCompletion`. De handhaving op `prohibitsRelationship` is een toekomstige uitbreiding.

---

## Codelocaties per domein

```
api/wwft.php                      → Dunne façade (exporteert de modules hieronder)
api/wwft-routes.php               → Handhaving op de server (dispatch per methode/actie)
api/wwft-services.php             → Domeinregels, workflow, validatie en normalisatie
api/wwft-persistence.php          → Snapshots, audit, bewaartermijn, prefill-builder
api/wwft-constants.php            → Canonieke WWFT/AMLR-constanten
api/validate.php                  → Centrale validatieconstanten en -functies (incl. WWFT-enums)
assets/wwft.ts                    → Frontendtypes, API-wrappers, registrykoppeling
assets/wwft-export.ts             → PDF/DOCX-rendering en bestandsnamen
assets/wwft-workflow-engine.ts    → ReviewEngine, RiskAssessmentEngine, validateCddFailure
assets/wwft-registries.ts         → RiskFactorRegistry, MandatoryMeasureRegistry, ScreeningFindingRegistry,
                                    CDDFailureRegistry, SuspicionRegistry, SanctionsScreeningRegistry
assets/wwft-ubo-engine.ts         → UboGraphEngine (canonieke UBO-determinatie)
assets/wwft-ruleset-engine.ts     → RulesetEngine (canonieke RegulatoryContext)
assets/wwft-domain.ts             → Canonieke TypeScript-types (interfaces, enums)
assets/components/wwft-detail.ts  → UI detail (gebruikt engines, registries, wrappers)
assets/components/wwft-overview.ts → UI overzicht (Simplicate SYNC/VERIFIED, bewaartermijn-overzicht met purge)
scripts/api-integration.php       → HTTP-integratietests (1030 checks, echte MySQL)
scripts/backfill-wwft-prefill.php → Eenmalige prefill-backfill (dry-run, alleen lege velden)
scripts/validate_api_contract.py  → openapi.yaml ↔ PHP, per pad, methode en actie
tests/wwft.test.ts                → API-wrapper- en canonicaliseringscontracten
tests/wwft-detail.test.ts         → Detailcomponent, risicofactoropslag, dossierteam
tests/wwft-engines.test.ts        → Risk-, review- en UBO-engines, plus de
                                    regimeartikelen (inclusief uniciteit)
tests/wwft-export.test.ts         → PDF/DOCX-export, ook verouderde dossiers
tests/wwft-overview.test.ts       → Overzicht en dossiercreatie
```

De suite telt 958 Vitest-tests in 49 bestanden. `wwft-workflow-engine.ts` bevat geen
`MandatoryMeasureFactory` meer; de maatregelen komen uitsluitend uit
`MandatoryMeasureRegistry`.

## Migraties

| Bestand | Onderwerp |
|---|---|
| `036_wwft.sql` | Basis: `wwft_dossiers`, workflowvelden, risk_class, volgende herziening |
| `037_client_kvk.sql` | KvK-nummer en rechtsvorm op klanten |
| `038_wwft_risk_factors.sql` | `wwft_risk_factors` (canonieke risicofactoren) |
| `039_wwft_mandatory_measures.sql` | `wwft_mandatory_measures` |
| `040_wwft_screening_findings.sql` | `wwft_screening_findings` |
| `041_wwft_cdd_failures.sql` | `wwft_cdd_failures` |
| `042_wwft_suspicions.sql` | `wwft_suspicions` (art. 69) |
| `043_wwft_ubo_structure.sql` | `wwft_ubo_structure` + nodes/edges |
| `044_wwft_audit_trail.sql` | `wwft_audit_trail` |
| `045_wwft_regulatory_context.sql` | Regimekolommen op `wwft_dossiers` (geen eigen tabel) |
| `046_wwft_dossier_team.sql` | `handler_id` / `reviewer_id` op het dossier |
| `047_wwft_dossier_delete_restrict.sql` | Blokkeert cascadeverwijdering van WWFT-dossiers via klanten |
| `048_wwft_retention_anchors.sql` | Relatie-einde en relatieweigering als retentieankers (geen automatische purge); de termijn zelf is een instelling en wordt berekend |
| `049_wwft_senior_approvals.sql` | Apart, versiegebonden seniorbesluit met actor, tijd en toelichting |
| `050_wwft_audit_append_only.sql` | Triggers die directe `UPDATE`/`DELETE` van WWFT-auditregels weigeren |
| `051_wwft_last_review_date.sql` | `last_review_date` als anker voor de afgeleide reviewtermijn (AMLR art. 26 lid 2) |
| `052_wwft_identity_verifications.sql` | `wwft_identity_verifications` — eigen dossieronderdeel "Identificatie en verificatie", géén BSN |
| `053_request_log_correlation_id.sql` | Correlatie-id voor request-logging |
| `054_wwft_open_source_research.sql` | `wwft_open_source_research` + `wwft_osr_hits` (open bronnenonderzoek) |
| `055_wwft_risk_class_normaal.sql` | Risicoklasse `standaard` → `normaal` |
| `056_wwft_entity_data.sql` | Entiteitskolommen + `entity_data_source` op het dossier |
| `057_wwft_office_documents.sql` | `wwft_office_documents` (KRA/risicobeleid-versies) |
| `058_wwft_ubo_register.sql` | `wwft_ubo_register_checks` (raadpleging + terugmelding) |
| `059_wwft_cdd_form_acceptance.sql` | `acceptance_decision`, `cdd_form`, `cdd_form_reason` |
| `060_wwft_monitoring.sql` | `wwft_monitoring_signals` + `last_review_reason` |
| `061_wwft_suspicion_trigger.sql` | `suspicion_trigger` + koppelingen (kolom heet zo omdat `trigger` gereserveerd is) |
| `062_wwft_purge_log.sql` | `wwft_purge_log` (gecontroleerd wissen) |
| `063_clients_country.sql` | ISO-landcode `country` op klanten (prefill) |
| `064_wwft_third_party_cdd.sql` | `cdd_third_party_json` (derden-onderzoek) |
| `065_wwft_identification_mode.sql` | `identification_mode` + `mode_reason` op identiteiten |
| `066_wwft_client_informed.sql` | `client_informed_at` + `client_info_method` (art. 34a, soft) |
| `067_users_last_seen.sql` | `last_seen_at` op gebruikers (Nieuw-voor-jou; fase 4 schuift naar 068) |
| `068_wwft_staff_compliance.sql` | `wwft_staff_compliance` tabel voor kantoor-governance (fase 4) |
| `069_osr_found_by_set_null.sql` | OSR `found_by` op `NULL` bij verwijdering gebruiker |
| `070_wwft_risk_indicators_reviewed.sql` | `risk_indicators_reviewed` op `wwft_dossiers` (bevestiging risico-indicatoren nagelopen) |
| `071_task_reject_return.sql` | Taakweigering/teruggeven: `created_by`, `rejected_at`, `rejected_by`, `rejection_reason`, `original_assignee` op `tasks` |
| `072_add_action_to_api_requests.sql` | `action` + index op `api_requests` voor upload-rate-limiting |
| `073_folder_subdir_settings.sql` | `app_settings` voor centrale submapinstellingen Mappenstructuur |
| `074_client_accountant_fields.sql` | `accountant` en `assistant_accountant` op `clients` (Simplicate-accountancyvelden) |
| `075_mfa_login_tokens.sql` | `mfa_login_tokens` voor eenmalige MFA-login-tokens (anti-replay) |

Er zijn 75 migratiebestanden (`001`–`075`; migratie `018` is in 1.13.0 verwijderd nadat
de tabel `task_comments` verviel, zie migratie `033`). Een verse installatie is `schema.sql`
(zet `db_version = 1`) plus de resterende migraties, en eindigt op `db_version = 76`.
