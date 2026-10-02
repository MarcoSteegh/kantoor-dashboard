# Canonical Architecture - Wwft/AMLR Module

**Versie:** 1.4
**Datum:** 2026-10-02
**Fase:** 5B - Canonicalisatie afgerond, op één naamskeuze na

Dit document beschrijft welke implementatie per domein leidend is, zodat er geen twee
regelmotoren ontstaan. De server is enige bron van waarheid; de frontend spiegelt en
leidt niets zelf af.

Van de twaalf beslissingen hieronder zijn er elf uitgevoerd. Wat nog open staat is
genoteerd als *Open* en betreft een bewuste naamgeving-keuze, geen achterstand.

---

## Overzicht Canonical Bronnen

| Domein | Canonical Implementatie | Persistentie | Server Enforcement | UI Gebruik |
|--------|------------------------|--------------|-------------------|------------|
| **Workflow Status** | `wwftStatusTransitions()` / `wwftValidateStatusTransition()` in `api/wwft.php` | `wwft_dossiers.dossier_status` | PUT valideert via `wwftValidateStatusTransition`; snapshot gebruikt dezelfde functie | Spiegelt `d.workflow.allowed_statuses`; geen eigen state machine |
| **Dossier Team** | `wwftDecodeDossier()` (`api/wwft.php`) bouwt de projectie | `wwft_dossiers.handler_id`, `reviewer_id` | PUT accepteert `handler_id`/`reviewer_id`; `handler_id` is verplicht en een beoordelaar mag nooit gelijk zijn aan de behandelaar. `POST create` zet de aanmelder automatisch als behandelaar | `<select>`-velden Behandelaar / Tweede beoordelaar, gevuld uit `GET action=users`. Bij een laadfout zijn de velden disabled met een zichtbare melding i.p.v. stil te falen |
| **RegulatoryContext** | `wwftApplicableFramework()` (`api/wwft.php`) voor de regime-afleiding; `RulesetEngine` (`wwft-ruleset-engine.ts`) voor de artikelspecificatie | `wwft_dossiers.regime`, `regime_effective_date`, `applicable_ruleset_version`, `transition_rule_version`, `applicable_articles_json`, `regulatory_context_json` | **Server leidt het regime af** uit `assessmentDate` (grensdatum `2027-07-10`); het clientveld `framework` wordt niet overgenomen. GET `regulatory_context` retourneert de afgeleide `framework` naast de opgeslagen kolom | `regulatoryContextFor()` levert artikelen + rulesetversie; stuurt alleen `assessmentDate` mee |
| **Risk Factors** | `RiskFactorRegistry` (definities) + `wwft_risk_factors` tabel (per-dossier records) | `wwft_risk_factors` (canonical); `wwft_dossiers.risk_factors` (legacy JSON met alleen codes, backward compat) | `POST risk_factors` is een volledige vervanger (DELETE + INSERT in één transactie) en schrijft records; `GET risk_factors` levert camelCase volgens `WwftRiskFactorRecord`; `assessedBy` valt terug op de ingelogde gebruiker | De UI houdt een `string[]` van codes voor `suggestRiskClass()`; bij opslaan verrijkt `_factorRecords()` elke code met de registry-metadata (factorId/category/impact/legalBasis) en schrijft die naar de canonical tabel, plus de codes in het legacy JSON-veld |
| **Risk Assessment** | `RiskAssessmentEngine.assess()` | Geen persistente staat (berekend op basis van factoren) | Geen directe enforcement; resultaat informeert `risk_class` en `mandatory_measures` | `_suggested()` roept `suggestRiskClass()` aan; UI toont voorstel; override mogelijk |
| **Review** | `ReviewEngine.calculateNextReviewDate()` | `wwft_dossiers.next_review_date` | Snapshot `review_due` = `next_review_date <= today`; geen enforcement van interval | `_calcNextReview()` roept `reviewEngine.calculateNextReviewDate()` aan; read-only in detail |
| **Mandatory Measures** | `wwftDerivedMeasures()` + `wwftRequiredSeniorMeasures()` (`api/wwft.php`) voor serverbeleid; `MandatoryMeasureRegistry` voor templates | `wwft_mandatory_measures`; `wwft_senior_approvals` (migratie 049) | PUT `goedgekeurd` en workflow-snapshot delen `wwftApprovalBlockers()`. Blokkerende measures moeten afgerond zijn; seniorbesluiten worden apart vastgelegd, gekoppeld aan SHA-256 van canonieke maatregelvereisten en alleen door de `senior_goedkeurder`-rol afgegeven. Lijstvervanging kan PEP-verplichtingen niet afzwakken | Seniorbesluit en toelichting zijn zichtbaar bij de maatregel; alleen de aparte rol ziet de goedkeuractie |
| **Screening** | `wwftDerivedMeasures()` (`api/wwft.php`) | `wwft_screening_findings` | De server leidt maatregelen af uit bevindingen. Alleen een **bevestigde** PEP-match levert `PEP_ENHANCED_CDD`; clientvervanging kan die canonieke maatregel niet verwijderen of afzwakken. Een potentiële sanctiematch of adverse media levert geen maatregel op | Geen tweede regelmotor in de UI |
| **CDD Failure** | `validateCddFailure()` (`api/wwft.php`) | `wwft_cdd_failures` | Server valideert dat `UBO_CANNOT_BE_ESTABLISHED` gedocumenteerde `investigationSteps` heeft **en** dat elke stap een `result` in `SUCCESS`/`FAILED`/`PARTIAL` draagt; `SENIOR_OFFICIAL_DESIGNATED` met `terminateRelation` is een tegenspraak (Art. 57 is een uitweg, geen beëindiging). `detected_at`/`detected_by` vallen terug op het registratietijdstip en de ingelogde gebruiker | `_cddAddFailure()` / `_cddSave()`; GET levert camelCase met `investigationSteps` als array |
| **UBO** | `UboGraphEngine` + `UboDeterminationStatus` (domain) | `wwft_ubo_structure`, `wwft_ubo_nodes`, `wwft_ubo_edges` | Snapshot checkt `open_cdd_failures`; API blokkeert UBO-claims voor effectieve rechtsvorm `eenmanszaak` en blokkeert omzetting zolang claims bestaan | UBO-invoer verborgen voor eenmanszaak; legacy-graaf toont een expliciete auditbare leegmaakactie |
| **Audit** | `wwftAudit()` (PHP) → `wwft_audit_trail` | `wwft_audit_trail` | Dossier-, stap- en subentiteitsmutaties schrijven old/new-snapshots; migratie 050-triggers weigeren gewone `UPDATE`/`DELETE`; seniorbesluiten schrijven actor, tijd, rationale en requirements-hash | Gepagineerde auditfeed in detail; export haalt alle pagina's op. DDL-/TRIGGER-bevoegde principals kunnen triggers verwijderen; subentiteitsbronrijen worden nog vervangen |
| **Export** | `assets/wwft-export.ts` (PDF via `pdf-lib`, DOCX via `docx`) | Geen (client-side rendering uit opgeslagen dossierdata) | Geen: de server levert dossierdata, de browser rendert het document | `_exportData()` bundelt team/regime, stap- en identiteitsgegevens, UBO-details, screening/CDD, maatregelen, veilige verdenkingsmetadata en de volledige audittrail; meldingsbeschrijving blijft uitgesloten |
| **Provenance/Verification** | `SYNC ≠ VERIFIED` model in `wwft-overview.ts` | `clients` tabel (Simplicate data); `wwft_dossiers.kvk_number`, `legal_form` | `_create()` blokkeert tot `_simplicateVerified === true` | Checkbox "Ik verifieer..." verplicht voor dossier aanmaken |

---

## Architectuurbeslissingen (Fase 5B)

Status: **Klaar** = gerealiseerd en gedekt door tests. **Open** = besluit genomen, nog
niet uitgevoerd. Alleen beslissing 3 is nog niet volledig af; dat is hieronder
expliciet gemarkeerd in plaats van de status vriendelijker te framen.

### 1. UBO Engine Consolidatie — *Klaar*
**Beslissing:** `UboGraphEngine` is de canonical implementatie. `UboDeterminationStatus` in `wwft-domain.ts` is de canonical type definitie. De engine retourneert string literals die **exact** overeenkomen met de domain type waarden.

### 2. Risk Factors Canonical Storage — *Klaar*
**Beslissing:** `wwft_risk_factors` tabel is canonical. `wwft_dossiers.risk_factors` (JSON) blijft voor backward compatibility maar wordt niet meer gebruikt voor berekening. Nieuwe dossiers schrijven naar beide; legacy dossiers alleen JSON.

**Migratie:** Alleen veilige migratie waar codes 1-op-1 mappen naar Registry entries. Geen fictieve `legalBasis`, `impact`, `assessedAt`, `assessedBy`. (`038_wwft_risk_factors.sql`)

### 3. Risk Assessment - triggers activeren maatregelen, geen risicoprofiel — *Klaar (engine), naamgeving deels open*
**Beslissing:** `RiskAssessmentEngine.assess()` gebruikt de parameter `mandatoryMeasureTriggers`. Triggers activeren enhanced CDD / verplichte maatregelen, **niet** een hoger risicoprofiel.

> **Open:** de *domeintypes* in `wwft-domain.ts` noemen het resultaatveld nog `hardTriggers` (3x, enkel in dat bestand). Dat is de canonieke typeshapevorm en wordt niet automatisch hernoemd, maar de term is niet meer consistent met de engine. Bij een schema-wijziging mee migreren.

### 4. Review Engine - Single Implementation — *Klaar*
**Beslissing:** `ReviewEngine.calculateNextReviewDate()` is de enige implementatie; de tweede kopie in `RiskAssessmentEngine` is verwijderd.

**Geverifieerd:** `calculateNextReviewDate` komt nog maar op één plek voor in de codebase (de definitie in `ReviewEngine`), en er is nog één aanroepende locatie.

### 5. Mandatory Measures - One Registry — *Klaar*
**Beslissing:** `MandatoryMeasureRegistry` is canonical. `MandatoryMeasureFactory` in `wwft-workflow-engine.ts` is verwijderd: de klasse was in zichzelf als deprecated gemarkeerd, werd door niets in UI of API gebruikt, en alle zeven maatregeltypes die zij aanmaakte (`PEP_MEASURES`, `SANCTIONS_COMPLIANCE`, `CDD_IMPOSSIBLE`, `ENHANCED_CDD`, `THIRD_COUNTRY_MEASURES`, `CORRESPONDENT_BANKING`, `CRYPTO_ASSET_MEASURES`) staan al in de registry.

### 6. CDD Failure - Server-side Validatie — *Klaar*
**Beslissing:** `validateCddFailure()` leeft in `api/wwft.php`. De server valideert de failure types, de geldigheid van `investigationSteps` en de `consequence`-combinaties.

### 7. Regulatory Context / Regime Consistency — *Klaar*
**Beslissing:** De regime-afleiding is server-side (`wwftApplicableFramework()`). `wwft_dossiers.regime` wordt bij `regulatory_context` POST gesynchroniseerd op basis van `assessmentDate`. Geen twee losse bronnen; het clientveld `framework` wordt genegeerd.

### 8. Ruleset Engine - Duplicate Articles — *Klaar*
**Beslissing:** De `articles` array bevat geen dubbele entries meer, en een unit-test legt de uniciteit van `getApplicableArticles` vast.

**Wat het was:** `AMLR_ART_69` (Art. 69, melding van verdenkingen) stond tweemaal in het AMLR-ruleset als twee byte-voor-byte identieke blokken — een copy-paste-duplicaat, geen twee verschillende artikelen. Het tweede exemplaar is verwijderd. Het AMLR-regime telt nu 17 unieke artikelen, het WWFT-regime 2.

### 9. Sanctions Screening — *Klaar (als domeinmodel)*
**Beslissing:** `SanctionsScreeningRegistry` is **domain model** (geen dead code). Blijft in de codebase als canonieke typedefinitie. UI/API-integratie volgt in een toekomstige fase.

### 10. Workflow Engine — *Klaar (als domeinmodel)*
**Beslissing:** `WorkflowEngine` (17 Engelse states) is **domain model** voor een toekomstige state machine. Niet verwijderen. De Nederlandse `dossier_status` blijft de gepersisteerde status.

### 11. Audit Trail — *Klaar*
**Beslissing:** `wwftAudit()` + `wwft_audit_trail` is canonical. `AuditTrailService` (in-memory, `wwft-workflow-engine.ts`) is verwijderd; er is geen audit-service meer in de frontend.

### 12. ProhibitsRelationship vs BlocksCompletion — *Klaar*
**Beslissing:** Beide velden blijven bestaan met duidelijke semantiek:
- `blocksCompletion` → blokkeert `goedgekeurd` status
- `prohibitsRelationship` → blokkeert dossier creatie/relatie aangaan (strikter)
Server enforcement: PUT `goedgekeurd` checkt `blocksCompletion`. `prohibitsRelationship` enforcement is een toekomstige uitbreiding.

---

## Code Locaties per Domein

```
api/wwft.php                      → Server enforcement, workflow, team, persistence
assets/wwft.ts                    → Frontend types, API wrappers, registry mapping
assets/wwft-export.ts             → PDF/DOCX-rendering en bestandsnamen
assets/wwft-workflow-engine.ts    → ReviewEngine, RiskAssessmentEngine, validateCddFailure
assets/wwft-registries.ts         → RiskFactorRegistry, MandatoryMeasureRegistry, ScreeningFindingRegistry,
                                    CDDFailureRegistry, SuspicionRegistry, SanctionsScreeningRegistry
assets/wwft-ubo-engine.ts         → UboGraphEngine (canonical UBO-determinatie)
assets/wwft-ruleset-engine.ts     → RulesetEngine (canonical RegulatoryContext)
assets/wwft-domain.ts             → Canonical TypeScript types (interfaces, enums)
assets/components/wwft-detail.ts  → UI detail (gebruikt engines, registries, wrappers)
assets/components/wwft-overview.ts → UI overzicht (Simplicate SYNC/VERIFIED)
scripts/api-integration.php       → HTTP-integratietests (453 checks, echte MySQL)
scripts/validate_api_contract.py  → openapi.yaml ↔ PHP, per pad/methode/action
tests/wwft.test.ts                → API-wrapper- en canonicaliseringscontracten
tests/wwft-detail.test.ts         → Detailcomponent, riskfactoropslag, team
tests/wwft-engines.test.ts        → Risk-, review- en UBO-engines, plus de
                                    regimeartikelen (inclusief uniciteit)
tests/wwft-export.test.ts         → PDF/DOCX-export, ook verouderde dossiers
tests/wwft-overview.test.ts       → Overzicht en dossiercreatie
```

De suite telt 673 Vitest-tests in 40 bestanden. `wwft-workflow-engine.ts` bevat geen
`MandatoryMeasureFactory` meer; de maatregelen komen uitsluitend uit
`MandatoryMeasureRegistry`.

## Migraties

| Bestand | Onderwerp |
|---|---|
| `036_wwft.sql` | Basis: `wwft_dossiers`, workflowvelden, risk_class, volgende review |
| `037_client_kvk.sql` | KvK-nummer en rechtsvorm op klanten |
| `038_wwft_risk_factors.sql` | `wwft_risk_factors` (canonical risicofactoren) |
| `039_wwft_mandatory_measures.sql` | `wwft_mandatory_measures` |
| `040_wwft_screening_findings.sql` | `wwft_screening_findings` |
| `041_wwft_cdd_failures.sql` | `wwft_cdd_failures` |
| `042_wwft_suspicions.sql` | `wwft_suspicions` (Art. 69) |
| `043_wwft_ubo_structure.sql` | `wwft_ubo_structure` + nodes/edges |
| `044_wwft_audit_trail.sql` | `wwft_audit_trail` |
| `045_wwft_regulatory_context.sql` | `wwft_regulatory_context` + regimekolommen |
| `046_wwft_dossier_team.sql` | `handler_id` / `reviewer_id` op het dossier |
| `047_wwft_dossier_delete_restrict.sql` | Blokkeert cascadeverwijdering van WWFT-dossiers via klanten |
| `048_wwft_retention_anchors.sql` | Expliciete relatie-einde- en relatieweigeringsdatums (geen automatische purge) |
| `049_wwft_senior_approvals.sql` | Apart, versiegebonden seniorbesluit met actor, tijd en toelichting |
| `050_wwft_audit_append_only.sql` | Triggers die directe UPDATE/DELETE van WWFT-auditregels weigeren |

Er zijn 49 migratiebestanden (`001`–`050`; `018` is nooit gebruikt). Een verse
installatie is `schema.sql` (zet `db_version = 1`) plus de resterende 48 migraties,
en eindigt op `db_version = 50`.

api/wwft.php                    → Server enforcement, workflow, persistence
assets/wwft.ts                  → Frontend types, API wrappers, registry mapping
assets/wwft-workflow-engine.ts  → ReviewEngine, RiskAssessmentEngine, validateCddFailure
assets/wwft-registries.ts       → RiskFactorRegistry, MandatoryMeasureRegistry, ScreeningFindingRegistry, CDDFailureRegistry, SuspicionRegistry, SanctionsScreeningRegistry
assets/wwft-ubo-engine.ts       → UboGraphEngine (canonical UBO determinatie)
assets/wwft-ruleset-engine.ts   → RulesetEngine (canonical RegulatoryContext)
assets/wwft-domain.ts           → Canonical TypeScript types (interfaces, enums)
assets/components/wwft-detail.ts → UI detail (gebruikt engines, registries, wrappers)
assets/components/wwft-overview.ts → UI overzicht (Simplicate SYNC/VERIFIED)
scripts/api-integration.php     → HTTP integratietests
tests/*.test.ts                 → Vitest unit tests
```
