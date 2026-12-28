# WWFT/AMLR - vastlegging: bronnen en gap-analyse

**Status**: gap-analyse, opgesteld 29 september 2026 tegen commit `dd287e8`. Bijgewerkt 7 oktober 2026.
**Niet-juridisch**: dit document is een technische vergelijking tussen gepubliceerde
eisen en wat deze codebase daadwerkelijk vastlegt. Het is geen juridisch advies en geen
verklaring van compliance. De finale beoordeling hoort bij de Wwft-compliancefunctionaris
van het kantoor (en zo nodig externe counsel) om vast te stellen welke verplichtingen
voor dit kantoor gelden en hoe ze worden ingevuld.

**Implementatiestatus bijgewerkt op 7 oktober 2026**: §4–7 zijn oorspronkelijk
opgesteld tegen commit `dd287e8` (29 september 2026). De codecorrecties hieronder
zijn nagekeken in `wwft-layout-experiment` en in `main` geïntegreerd; ze vervangen
de genoemde implementatiestatus, niet de juridische bronanalyse. De
resterende tekortkomingen betekenen dat dit document geen complianceverklaring is.

Nieuw op 7 oktober 2026: server-afgeleide toepasselijke stappen per cliëntcategorie
(particulier 5–8, eenmanszaak 1+5–8, rechtspersoon 1–8) in `wwftDossierClientCategory()`/
`wwftDossierApplicableSteps()` (`api/wwft-persistence.php`; routes in `api/wwft-routes.php`), met UI/PDF/DOCX/OpenAPI updates.
Deze verbetering is **niet** in de gap-analyse (hieronder) meegenomen; de status
van "Reikwijdte cliëntonderzoek per categorie" (5.1) is **voldoet**.

## 1. Wie bedoeld is met RB, NOB en NOAB

| Afkorting | Organisatie | Positie |
| --- | --- | --- |
| **RB** | Register Belastingadviseurs | Beroepsvereniging voor belastingadviseurs, gevormd per 1 januari 2011 uit College Belastingadviseurs en Nederlandse Federatie van Belastingadviseurs. Praktijkgericht, MKB. |
| **NOB** | Nederlandse Orde van Belastingadviseurs | Beroepsorganisatie voor (universitair geschoolde) belastingadviseurs. |
| **NOAB** | Nederlandse Orde van Administratie- en Belastingdeskundigen | Branchevereniging voor administratie- en belastingadvieskantoren, MKB. Eigen Wwft-opleidingen en ondersteuning. |
| **NBA** | Koninklijke Nederlandse Beroepsorganisatie van Accountants | Accountants. |

Belangrijk: de **Richtsnoeren Wwft zijn geschreven door NOB, RB en NBA samen**, niet door
NOAB. De publicatie van 5 december 2023 is als NBA-handreiking 1124 uitgegeven en wordt met
identieke inhoud op de sites van de betrokken organisaties gezet. NOAB publiceert eigen
Wwft-materiaal, maar is geen auteur van deze richtsnoeren. De toezichthouder BFT
verwijst in zijn leidraad van 24 oktober 2024 nog eveneens naar de NOB- en RB-richtsnoeren.

**Toezichthouder** voor belastingadviseurs, accountants en (salaris)administratiekantoren is
het Bureau Financieel Toezicht (BFT), niet de FIU. De FIU-Nederland ontvangt de meldingen.

## 2. Bronnen

| Bron | Wat het is | Relevantie |
| --- | --- | --- |
| Wet ter voorkoming van witwassen en financieren van terrorisme (Wwft) | Wet in formele sfeer | Bindend. Art. 33 (vastleggen en bewaren), art. 34a (doelbinding), art. 1a/1b (reikwijdte en vrijstellingen), art. 3 lid 11 (actueel houden), art. 9 (hoog risico: voorafgaande goedkeuring), art. 10a/10c (UBO-register en terugmeldplicht) |
| Richtlijnen 2024-04-23, `tweedekamer.nl/downloads/document?id=2024D16658` | Algemene leidraad Wwft, Ministerie van Financiën en Justitie en Veiligheid | Uitleg van de wetgever; o.a. hoofdstuk 8 "Gegevensbescherming en bewaarplicht" |
| Specifieke leidraad voor de naleving van de Wwft, BFT, 24-10-2024 (`bureauft.nl`) | Toezichthoudersleidraad voor accountants, belastingadviseurs, administratiekantoren e.a. | Beschrijft wat het BFT in de praktijk verwacht aan dossiervorming en controleert |
| Richtsnoeren Wwft, NOB/RB/NBA, 5-12-2023 (NBA-handreiking 1124) | Gedeeltelijke interpretatierichtsnoeren voor belastingadviseurs en accountants | Hfd. 6.13 "Vastleggingseisen en bewaartermijn", 6.14 AVG, hfd. 5 risicomanagement, 8.5 "Dossiers inzien" |
| Handreiking voor een risicobeleid Wwft, NOB, 12-2024 | Praktijkhandreiking risicobeleid | Ondersteunt eisen aan risicoanalyse en vastlegging |
| Verordening (EU) 2024/1624 (AMLR), EUR-Lex `CELEX:32024R1624` | EU-verordening, van toepassing **10 juli 2027** | Bindend vanaf die datum. Art. 77 (bewaren), art. 26 lid 2 (actualiseren), art. 63 lid 3 (UBO-pogingen vastleggen) |
| Verordening (EU) 2024/1640 (AMLD6) |richtlijn die het AMLR omzet naar nationaal recht | Implementatietraject; nog niet in Nederlandse wet omgezet op moment van opstelling |

De ingangsdatum 10 juli 2027 is geverifieerd bij EUR-Lex ("Date of effect: 10/07/2027").
De code hanteert dezelfde grensdatum in `wwftApplicableFramework()` (`api/wwft-services.php`) en
`assets/wwft-ruleset-engine.ts`.

## 3. Wat de bronnen voorschrijven

### 3.1 Wat moet er worden vastgelegd (Wwft art. 33)

De Wwft somt de gegevens die in elk geval moeten worden vastgelegd **expliciet** op, per
categorie cliënt:

- **Natuurlijke personen (geen UBO)**: geslachtsnaam, voornamen, geboortedatum, adres en
  woonplaats dan wel plaats van vestiging van de cliënt *én van degene die namens die
  persoon optreedt*; of een afschrift van een document met een persoonsidentificerend nummer
  waarmee is geverifieerd. Daarnaast: de **aard, het nummer en de datum en plaats van
  uitgifte** van het document waarmee de identiteit is geverifieerd.
- **Natuurlijke personen die wél UBO zijn**: de identiteit, waaronder ten minste
  geslachtsnaam en voornamen; plus **de gegevens en documenten die zijn vergaard op basis
  van de redelijke maatregelen die zijn genomen om de identiteit te verifiëren**.
- **Vennootschappen en andere juridische entiteiten**: rechtsvorm, statutaire naam,
  handelsnaam, adres met huisnummer, postcode, plaats van vestiging en land van statutaire
  zetel; indien ingeschreven bij de KvK: het **registratienummer én de wijze waarop de
  identiteit is geverifieerd**. Bovendien moet het UBO-register worden geraadpleegd
  (art. 10a) en discrepanties worden teruggemeld aan de KvK (art. 10c).
- **Trusts en andere juridische constructies**: doel en aard van de trust/constructie, en het
  recht waaronder die wordt beheerd.

Vorm van de vastlegging is **"op opvraagbare wijze"** (art. 33 lid 1) en de gegevens moeten
**op toegankelijke wijze gedurende vijf jaar** worden bewaard na het beëindigen van de
zakelijke relatie of na het uitvoeren van de transactie (art. 33 lid 3).

Art. 34a: de op grond van de Wwft verzamelde gegevens mogen **alleen** worden gebruikt voor
naleving van de Wwft en niet voor commerciële doeleinden; de cliënt moet worden geïnformeerd
over de gegevensverzameling op grond van de Wwft.

### 3.2 Wat de toezichthouder in de praktijk verwacht (BFT-leidraad, 24-10-2024)

Het cliëntenonderzoek mag **nooit** achterwege blijven; alleen de *intensiteit* verschilt
(vereenvoudigd, normaal, verscherpt). Het standaardonderzoek omvat minimaal:

1. de cliënt identificeren en zijn identiteit verifiëren aan de hand van een daartoe bestemd document;
2. de **eigendoms- en zeggenschapsstructuur in kaart brengen én begrijpen**;
3. bij een niet-natuurlijke persoon: de **UBO identificeren** en redelijke maatregelen nemen om zijn identiteit te verifiëren;
4. **doel en beoogde aard** van de zakelijke relatie vaststellen;
5. **monitoring** (voortdurend volgen) van het risicoprofiel op basis van een eigen risicobeleid;
6. de hiermee samenhangende gegevens **vastleggen en bewaren in een dossier gedurende vijf jaar** na de transactie of het beëindigen van de cliëntrelatie.

Het BFT merkt expliciet op dat een kopie van het identiteitsbewijs *niet* noodzakelijk is,
mits de instelling de noodzakelijke gegevens heeft. En: waar de gegevens niet in een CRM of
urenregistratie staan, moeten ze "**op andere consistente wijze**, bijvoorbeeld in het
(elektronische) cliëntdossier" worden vastgelegd.

Het cliëntenonderzoek geldt niet alleen bij onboarding: ook bij twijfel in de betrouwbaarheid
van eerder verkregen gegevens, bij aanwijzingen van betrokkenheid, en bij verhoogd risico.

De NOB/NBA-richtsnoeren kennen daarnaast een hoofdstuk over **"Dossiers inzien"** (8.5) - het
BFT kan dossiers inzien. Dat maakt de *reconstructeerbaarheid* van een dossier tot een
toezichtseis, niet tot een aardigheid.

### 3.3 Wat de AMLR vanaf 10 juli 2027 aanvullend vraagt

- **Art. 77 - Bewaren van informatie.** Kopie van alle documenten en informatie die bij het
  cliëntenonderzoek zijn verkregen. De bewaarde documenten, informatie en registers
  **mogen niet worden bewerkt**. Bewaartermijn **vijf jaar** ingaand op de datum van
  beëindiging van de zakelijke relatie, de datum van de occasionele transactie, **of de datum
  van weigering** om een relatie aan te gaan. Daarna: persoonsgegevens wissen. De toezichthouder
  kan per geval een aanvullende termijn van maximaal vijf jaar eisen.
- **Art. 26 lid 2 - Doorlopende monitoring.** De cliëntinformatie wordt geactualiseerd; de
  termijn tussen actualisaties hangt af van het risico en is **maximaal één jaar** voor
  cliënten met een hoger risico waarop verscherpte maatregelen van toepassing zijn, en
  **maximaal vijf jaar** voor alle andere cliënten.
- **Art. 63 lid 3 - Juridische entiteiten.** Zijn alle identificatiemiddelen uitgeput en
  zijn nog steeds geen natuurlijke personen als UBO geïdentificeerd, of bestaat er
  aanzienlijke en gerechtvaardigde onzekerheid, dan **bewaart de juridische entiteit de gegevens
  over de maatregelen die zij heeft genomen** om de UBO's te identificeren.

## 4. Wat deze codebase vastlegt

Overzicht van de werkelijke opslag (kolomnamen zijn letterlijk uit de migraties):

| Onderdeel | Tabel | Belangrijkste velden |
| --- | --- | --- |
| Dossier | `wwft_dossiers` | `client_id`, `dossier_status`, `risk_class`, `risk_override`, `risk_reason`, `kvk_number`, `legal_form`, `purpose`, `conclusion`, `decision`, `next_review_date`, `relationship_ended_at`, `relationship_refused_at`, `created_by`, `regime`, `regime_effective_date`, `applicable_ruleset_version`, `handler_id`, `reviewer_id` |
| Stappen (8) | `wwft_steps` | `step_number`, `status`, `completed_by`, `completed_at`, `reference_folder`, `reference_detail` (VARCHAR 255), `notes`, `data`; stap 1 bevat géén identiteitsgegevens meer |
| Risicofactoren | `wwft_risk_factors` | `factor_id`, `category`, `code`, `label`, `impact`, `source`, `assessed_at`, `assessed_by`, `legal_basis`, `version` |
| Identificatie en verificatie | `wwft_identity_verifications` | `person_key`, `role` (CLIENT/REPRESENTATIVE/UBO/CONTACT), `full_name`, `address_line`, `postal_code`, `city`, `phone_fixed`, `phone_mobile`, `email`, `verification_method`, `document_type`, `document_number`, `document_issue_date`, `document_issue_place`, `document_valid_until`, `birth_date`, `birth_place`, `gender`, `nationality`, `evidence_reference`, `source_form`, `source_form_version` (server-canoniek), `identified_at`, `identified_by` (server-canoniek); opgeslagen via formulier P1-02 (versie 1 februari 2022), géén BSN |
| Verplichte maatregelen | `wwft_mandatory_measures` | `measure_id`, `legal_basis`, `blocks_completion`, `prohibits_relationship`, `requires_senior_approval`, `required_actions`, `completed`, `status`, `completed_at`, `completed_by`, `evidence_doc_id` |
| Screeningbevindingen | `wwft_screening_findings` | `type`, `screened_at`, `screened_by`, `status`, `details`, `source`, `reference_id`, `reviewed_at`, `reviewed_by`, `resolution`, `regulatory_source`, `legal_basis` |
| CDD-fouten | `wwft_cdd_failures` | `type`, `details`, `detected_at`, `detected_by`, `status`, `investigation_steps` (JSON), `consequence`, `resolved_at`, `resolved_by`, `resolution` |
| Verdenkingen/STR | `wwft_suspicions` | `type`, `description`, `detected_at`, `detected_by`, `status`, `str_reported_at`, `str_reference`, `legal_basis` |
| UBO-structuur | `wwft_ubo_structure` + `_nodes` + `_edges` | `determination_status`, `ubo_identified`, `gaps_json`, `complex_structure`, `legal_basis_json`, `last_assessed_at`, `assessed_by`; per node `identifiers_json`, `address_json`, `nationality`, `fin`, `date_of_birth`, `data_quality`, `legal_basis`; per edge `evidence_json`, `legal_basis` |
| Audit trail | `wwft_audit_trail` | `dossier_id`, `timestamp`, `user_id`, `action`, `entity`, `entity_id`, `field`, `old_value_json`, `new_value_json`, `source`, `regime`, `workflow_version`, `calculation_version`, `ip_address`, `user_agent` |
| Seniorbesluiten | `wwft_senior_approvals` | `dossier_id`, `measure_id`, `requirements_hash`, `approved_by`, `approved_at`, `approval_note` |
| Kantoorcompliance | `office_compliance_settings` | instelling `compliance` als JSON: `requireSecondReviewForHigh`, `defaultReviewerId` en `retentionYears` (bewaartermijn in jaren, standaard 5, alleen rol `beheerder`) |

Sterke punten, expliciet:

- **Aanmaak is transactioneel per entiteit** voor alle sub-entiteiten (delete + insert in één
  transactie), dus geen halve dossiers bij een fout.
- **CDD-falen op UBO is goed geregeld**: type `UBO_CANNOT_BE_ESTABLISHED` vereist
  niet-lege `investigationSteps` en elke stap moet een `result` in SUCCESS/FAILED/PARTIAL
  hebben (validatie bij `POST action=cdd_failures` in `api/wwft-routes.php`). Dit sluit aan op
  **AMLR art. 63 lid 3** en op de BFT-eis
  om de onderzochte stappen te bewaren.
- **Goedkeuringsgate** (`wwftApprovalBlockers()` in `api/wwft-persistence.php`) blokkeert
  goedkeuren als niet alle *toepasselijke* stappen `gereed` zijn, er een blokkerende
  maatregel openstaat,
  een openstaande CDD-fout is, of er geen identificatie is vastgelegd
  (`wwft_identity_verifications`, minimum één persoon). De gate zit ín dezelfde transactie als
  de mutatie, dus een geweigerde goedkeuring laat geen halve write achter.
  De toepasselijke stappen worden per cliëntcategorie door de server afgeleid
  (particulier 5–8, eenmanszaak 1 + 5–8, rechtspersoon 1–8), zodat een dossier
  van een natuurlijke persoon goedkeurbaar is zonder onnodige structuurstappen.
- **Juridische basis wordt per dossier vastgelegd** (`regime`, `regime_effective_date`,
  `applicable_ruleset_version`), met de grensdatum 10-07-2027. Daarmee kan worden aangetoond
  welk regime ten tijde van de beslissing gold. Dit is een eis die de BFT-leidraad en de
  richtsnoeren niet letterlijk voorschrijven, maar die de toetsbaarheid sterk verbetert.
- **Herleidbare PEP-regelgeving**: een bevestigde PEP-match leidt automatisch tot een
  blokkerende maatregel; een potentiële match of een adverse-media-melding leidt bewust
  *niet* automatisch tot een verplichte maatregel en verhoogt het risico niet automatisch.
- **Dataminimalisatie in audit/export**: vrije verdenkingsbeschrijving wordt niet
  gekopieerd naar de audittrail of PDF/DOCX; daar staan alleen noodzakelijke
  registratiemetadata. De opslagtabel `wwft_suspicions` heeft wél een `description`
  kolom en de API kan die ontvangen. Beoordeel toegang, doelbinding en bewaartermijn
  voor die bronwaarde afzonderlijk; claim niet dat de applicatie nooit meldingsinhoud
  opslaat.

## 5. Gap-analyse

Status: **voldoet** / **gedeeltelijk** / **voldoet niet** / **niet aantoonbaar**.

### 5.1 Wwft art. 33 lid 2 - de verplichte gegevens

| Eis | Status | Bewijs in code |
| --- | --- | --- |
| Rechtsvorm en KvK-nummer cliënt | **voldoet** | `wwft_dossiers.legal_form`, `kvk_number` |
| **Statutaire naam, handelsnaam, adres + huisnummer, postcode, plaats van vestiging, land van statutaire zetel** | **voldoet** | `wwft_dossiers.statutory_name`, `trade_name`, `entity_address_line`, `entity_postal_code`, `entity_city`, `entity_country`, `seat_country` plus `entity_data_source` (herkomst, o.a. `Simplicate` bij geverifieerde prefill); de gate eist ze bij rechtspersoon (`wwftMissingEntityData()`), vastlegging via Algemene gegevens en PDF/DOCX-export. Status bijgewerkt 2026-10-14 (fase 1.2/3) |
| **De wijze waarop de identiteit is geverifieerd** | **voldoet** | `wwft_identity_verifications` (`verification_method`, `document_type`, `document_number`, `document_issue_date`, `document_issue_place`, `document_valid_until`, `identified_at`, plus `identification_mode` in persoon/afstand/overgenomen met `mode_reason`). Vastgelegd als eigen dossieronderdeel via formulier P1-02 (versie 1 februari 2022). De server eist per persoon `role`, `fullName`, `documentType`, `documentNumber`, `documentValidUntil` en `identifiedAt`; een bewijs dat op identificatiedatum al verlopen was wordt geweigerd; afstand mag alleen bij laag/normaal risico, overname vereist een reden. `identified_by` en `source_form(Version)` zijn server-canoniek en worden niet uit de request overgenomen. De goedkeuringsgate blokkeert `goedkeuren` zolang niet minimaal één identificatie is vastgelegd |
| UBO: identiteit (geslachtsnaam + voornamen) | **voldoet** | `wwft_ubo_nodes` via UI-veld `name` (`assets/components/wwft-detail.ts:47-59`) |
| UBO: **gegevens en documenten vergaard ter verificatie** | **gedeeltelijk** | De UI kan identifiers, adres, nationaliteit, FIN, geboortedatum en datakwaliteit opslaan; UBO-relaties hebben een bewijsnotitie. Dat is geen documentupload of gevalideerd verificatiedossier en vereist nog inhoudelijke beoordeling van de verzamelde velden |
| Eenmanszaak zonder UBO-structuur | **technisch afgedwongen** | De API weigert UBO-claims voor effectieve rechtsvorm `eenmanszaak` en blokkeert omzetting via dossier- of klant-`PUT` zolang claims bestaan. Een legacy-graaf moet expliciet leeg worden vastgelegd; de old/new-snapshot blijft in de audittrail. Dit is een systeeminvariant, geen zelfstandige juridische beoordeling van iedere cliëntrelatie |
| **Reikwijdte cliëntonderzoek per categorie** | **voldoet** | De server leidt per dossier af welke van de acht stappen van toepassing zijn (`wwftDossierClientCategory()`/`wwftDossierApplicableSteps()` in `api/wwft-persistence.php`): particulier = kernstappen 5–8, eenmanszaak = 1 + 5–8, rechtspersoon/organisatie = alle 8 (conservatief bij ontbrekende gegevens). De goedkeuringsgate en de werkstroom-snapshot toetsen alleen de toepasselijke stappen en de UI/PDF/DOCX tonen de niet-toepasselijke stappen niet meer, met vermelding waarom (`client_category`, `applicable_steps`). Integratietest: sectie "WWFT/AMLR - Toepasselijke stappen per categorie" |
| **Raadpleging UBO-register (art. 10a) vastgelegd** | **voldoet** | `wwft_ubo_register_checks` (methode raadpleging/uittreksel, uitkomst match/geen registratie/discrepantie, terugmelddatum en kenmerk); voor een rechtspersoon blokkeert ontbreken de goedkeuring. Status bijgewerkt 2026-10-14 (fase 1.3) |
| **Terugmeldplicht discrepantie (art. 10c)** | **voldoet** | Zelfde entiteit: bij een discrepantie worden terugmelding aan de KvK (`reported_to_kvk_at`, `kvk_reference`) vastgelegd. Status bijgewerkt 2026-10-14 (fase 1.3) |
| Trust/juridische constructie: doel, aard, toepasselijk recht | **gedeeltelijk** | `wwft_ubo_structure.legal_basis_json` bestaat; doel/aard van de constructie wordt niet apart vastgelegd |
| **Cliënt geïnformeerd over Wwft-gegevensverzameling (art. 34a)** | **voldoet** | `wwft_dossiers.client_informed_at` + `client_info_method` (brief/e-mail/mondeling/anders), vastgelegd in Algemene gegevens met signaal bij ontbreken (soft requirement, geen blokkade) en opgenomen in PDF/DOCX. Status bijgewerkt 2026-10-14 (fase 3.3) |

### 5.2 Vorm van de vastlegging: "opvraagbare wijze" en toegankelijk (art. 33)

| Eis | Status | Bewijs |
| --- | --- | --- |
| Dossier reproduceerbaar op verzoek | **gedeeltelijk** | PDF/DOCX bevat nu de stappen, een apart onderdeel "Identificatie en verificatie" (`wwft_identity_verifications`), UBO-details, screening/CDD, maatregelen, team/regime, verdenkingsmetadata en alle gepagineerde audit-snapshots. De export bevat geen verdenkingsbeschrijving (bewuste dataminimalisatie) en is nog niet aantoonbaar een volledige kopie van ieder permanent dossierdocument of alle risicofactor-metadata |
| Audit trail inzichtelijk voor de gebruiker | **gedeeltelijk** | `fetchWwftAuditTrail()` voedt een gepagineerde/lazy geladen auditfeed in dossierdetail; `_exportData()` haalt alle auditpagina's op voor PDF/DOCX. Dit blijft afhankelijk van de beschikbare applicatie-auditrecords |
| Vervangen bewaart geen historie | **gedeeltelijk** | Subentiteiten en UBO-graaf blijven via delete+insert vervangen. Voor/na-snapshots worden nu in `wwft_audit_trail` geschreven, zodat applicatiewijzigingen reconstrueerbaar zijn; de originele subentiteitsrijen zijn zelf geen immutable versies |
| **Geschiedenis reconstrueerbaar** | **gedeeltelijk** | Dossier, stappen (incl. `reference_detail`/`data`/team), risicofactoren en subentiteiten schrijven old/new-snapshots. De audit wordt binnen **dezelfde** transactie als de mutatie geschreven: `logAudit()` en `wwftAudit()` zitten in de mutatietransactie, dus een auditfout draait de mutatie volledig terug in plaats van een wijziging zonder spoor achter te laten (regressietest in `scripts/api-integration.php`). Seniorbesluiten hebben afzonderlijke actor-, tijd-, reden- en requirements-hashregistratie. Migratie 050 blokkeert directe audittrail-UPDATE/DELETE zolang de triggers bestaan; subentiteitsbronrijen blijven vervangbaar |
| **Ongewijzigdheid records (AMLR art. 77)** | **voldoet niet** | Migratie 050-triggers weigeren gewone UPDATE/DELETE op `wwft_audit_trail`, maar een principal met DDL/TRIGGER-rechten kan ze verwijderen of aanpassen. Daarnaast worden bron-subentiteiten nog vervangen en externe documenten/bronnen zijn niet immutabel gekoppeld. Art. 77 is hiermee niet aangetoond |
| Vastlegging wie wat deed is betrouwbaar | **voldoet** | `assessed_by`, `completed_by` (maatregelen), `screened_by`, `detected_by` en de senior-goedkeurder worden server-side uit de sessie afgeleid en niet uit de request overgenomen; een clientwaarde wordt genegeerd (`scripts/api-integration.php`, sectie "Actorvelden server-side (F4)"). De kolommen hebben nog geen foreign key naar `users` |

### 5.3 Bewaren: vijf jaar

| Eis | Status | Bewijs |
| --- | --- | --- |
| **Vijf jaar bewaartermijn voor CDD-gegevens** | **voldoet** | De termijn is een centrale, per kantoor instelbare policy: `retentionYears` in `office_compliance_settings` (standaard 5, toegestaan 1–50, alleen rol `beheerder`, plus `retentionPolicyReference`). Voor elk dossier leidt de server uit `relationship_ended_at` of, bij ontbreken daarvan, `relationship_refused_at` een `retention_until`-datum af (`wwftRetentionStatus()`); die staat in het dossiersnapshot, in het dossierdetail en in het beheerdersoverzicht `GET action=retention_overview`. Na de termijn wist `POST action=retention_purge` (dry-run default, expliciete bevestiging) rijen en PII-kolommen en schrijft `wwft_purge_log` + audit (alleen aantallen); `wwft_audit_trail` wordt niet automatisch opgeschoond. Status bijgewerkt 2026-10-14 (fase 2.3) |
| **Aanvangstermijn: einde relatie / transactie** | **gedeeltelijk** | `relationship_ended_at` is een expliciet dossieranker en de basis van de berekende bewaartermijn (`policy_years`, `base_date`, `basis`, `retention_until`). Zolang die datum ontbreekt, loopt de termijn niet (`eligible = false`) en meldt het systeem dat expliciet. Incidentele transactiedatums worden volgens het kantoorbeleid extern bijgehouden en vallen dus buiten deze berekening |
| **Aanvangstermijn: datum van weigering (AMLR art. 77)** | **gedeeltelijk** | `relationship_refused_at` is een expliciet veld, wordt niet uit de dossierstatus afgeleid en dient als basis wanneer er geen beëindigingsdatum is; het snapshot meldt welke van beide de basis is. Nog niet afgerond: de termijn wordt niet vanuit de dossierstatus `geweigerd` vastgesteld en een algemene transactieweigeringsdatum ontbreekt |
| **Geen ongecontroleerde verwijdering** | **voldoet** | Migratie 047, API-guards en FK `RESTRICT` blokkeren hard-delete van klant/dossier met WWFT-gegevens. Wissen na de termijn loopt uitsluitend via de gecontroleerde purge (transactie, logboek, audit); algemene `audit_log`-opschoning (90 dagen) staat los van `wwft_audit_trail`. Status bijgewerkt 2026-10-14 (fase 2.3) |
| AVG versus bewaarplicht | **gedeeltelijk** | Er is geen AVG-verwerkingsregistratie, bewaarwijzer of verwijderverzoek-afhandeling. De algemene `audit_log` heeft een 90-dagenopruiming; bevestig beleidsmatig welke gegevens daar staan en dat de wettelijke CDD-bewaargegevens in de afzonderlijke `wwft_audit_trail`/dossieropslag behouden blijven |

### 5.4 Risicomanagement, actueel houden, governance

| Eis | Status | Bewijs |
| --- | --- | --- |
| Risicomanagement: analyse, beleid, compliancefunctie, opleiding (hfd. 5 richtsnoeren) | **niet aantoonbaar** | Er zijn kantoorinstellingen (`require_second_review_for_high`, `retentionYears` + beleidsverwijzing) en KRA/risicobeleid zijn als versies vastlegbaar (`wwft_office_documents`). Nog geen compliancefunctie- of opleidingsregistratie, geen klokkenluidersregeling, geen VOG-status (fase 4) |
| **Actueel houden (Wwft art. 3 lid 11)** | **voldoet** | Stap 8 ("Actueel houden") en `next_review_date` bestaan; actualisaties worden vastgelegd met datum én reden (`last_review_date`, `last_review_reason`) en monitoringsignalen (`wwft_monitoring_signals`: wat, actie, door wie) zijn vastlegbaar met teller in het snapshot. De herzieningstermijn wordt server-side uit de risicoklasse afgeleid (1/2/5 jaar). Status bijgewerkt 2026-10-14 (fase 2.1) |
| **Actualisatietermijn risicogebaseerd (AMLR art. 26 lid 2)** | **gedeeltelijk** | ReviewEngine.RISK_PROFILE_INTERVALS koppelt de termijn aan de risicoklasse: hoog 1 jaar, normaal 2 jaar, laag 5 jaar, onbepaald 1 jaar (ssets/wwft-workflow-engine.ts, getest in 	ests/wwft-detail.test.ts). De server leidt de datum af (migratie 051 voegt `last_review_date` toe als anker) en weigert een clientdatum die daarvan afwijkt met HTTP 409; het veld is in de UI alleen-lezen. Vanaf 2027 vereist |
| **Voorafgaande goedkeuring hoger management bij hoog risico (Wwft art. 9)** | **gedeeltelijk** | Voor maatregelen met `requires_senior_approval` is er een aparte `senior_goedkeurder`-rol met MFA en een server-side gate. Bevestigde PEP-maatregelen worden canoniek afgedwongen en besluiten zijn hash-gebonden/audited. De kantoorbrede reikwijdte van art. 9 en de beleidsmatige invulling moeten nog door de compliancefunctie worden vastgesteld |
| Tweede beoordeling bij hoog risico | **voldoet** | `wwftApprovalBlockers()` vereist een reviewer die verschilt van de handler, als het kantoor de instelling aan heeft (`wwftApprovalBlockers()` in `api/wwft-persistence.php`, functie `wwftRequiresSecondReview()`) |
| Stappen mogen niet leeg worden goedgekeurd | **gedeeltelijk** | Een stap zonder notitie, `reference_detail` of `data` kan nog worden **opgeslagen** (`PUT action=steps` valideert alleen `status` en `reference_folder`), maar blokkeert daarna de goedkeuringscheck: `wwftApprovalBlockers()` telt zulke stappen als openstaand punt en de inhouds-gate weigert senior-goedkeuring en afronding (`scripts/api-integration.php`, secties "Inhouds-gate goedgekeurd" en "Snapshot vs Save Invariant"). Voor een dossierinzage door het BFT blijft het wenselijk de eis ook bij opslaan af te dwingen |
| Dossieraanmaak is transactioneel | **voldoet** | `POST action=create` schrijft dossier en acht stappen binnen één PDO-transactie; bij een exception wordt teruggedraaid |
| **Autorisatie WWFT-dossiers (vastgesteld beleid)** | **voldoet** | Elke ingelogde medewerker mag WWFT-dossiers **lezen, aanmaken en wijzigen**; de dossierlijst wordt niet per gebruiker gefilterd. Daar staat tegenover: senior-goedkeuringen alleen voor de rol `senior_goedkeurder` (`requireSeniorApprover()`), kantoorcompliance-instellingen, bewaartermijn-overzicht en purge alleen voor `beheerder` (`requireAdmin()`), en `DELETE` alleen voor `beheerder`. De rollen zijn met regressietests vastgelegd (`scripts/api-integration.php`, sectie "Autorisatie WWFT (F5)"). **Besloten (2026-10-15):** iedere medewerker heeft toegang tot alle klantendossiers; afschermen per behandelaar of klantgroep is bewust niet ingevoerd omdat het kantoor daarmee niet werkbaar is. Gevolg voor art. 35: doorlichting en opleiding gelden voor alle medewerkers. Een VOG is daarbij het geijkte bewijs, maar geen letterlijke wetseis: per medewerker mag een ander screeningsinstrument zijn vastgelegd (uitslag in het personeelsoverzicht). |
| **Scheiding van functies bij senior-goedkeuring** | **voldoet** | `wwftApprovalBlockers()` weigert de senior-goedkeuring als de goedkeurder dezelfde persoon is als de behandelaar, ook wanneer die rol later in het dossierteam is toegewezen (`scripts/api-integration.php`, F6-regressietest) |

### 5.5 Verdenkingen en meldplicht

| Eis | Status | Bewijs |
| --- | --- | --- |
| Meldmoment en referentie vastgelegd, **zonder** meldingsinhoud | **voldoet** | `wwft_suspicions` bevat `str_reported_at`, `str_reference`, `legal_basis`; geen inhoud, geen attachment, geen FIU-ontvangstbewijs. Dat is correct met oog op de geheimhoudingsplicht |
| Verdenking herleidbaar tot het dossier | **voldoet** | `suspicion_trigger` (ongebruikelijke transactie, mislukt CDD-onderzoek, beëindigde relatie, anders) met `linked_failure_id`/`linked_finding_id` naar het onderliggende feit; vanuit een open CDD-punt direct te registreren. Status bijgewerkt 2026-10-14 (fase 2.2) |
| Melding opgenomen in het dossierdocument | **gedeeltelijk** | PDF/DOCX bevat type, status, meldmoment, referentie, juridische basis en aanleiding (`trigger`). De vrije verdenkingsbeschrijving blijft bewust uitgesloten; exportmetadata is geen kopie van een FIU-melding of ontvangstbericht |
| Verdenkinginvoer wordt gevalideerd voordat er iets wordt opgeslagen | **voldoet** | `POST action=suspicions` valideert volledig vóór de eerste DB-mutatie: verplichte unieke `suspicionId` (max 100 tekens), enumcontrole op `type`, `status`, `legalBasis` en `trigger` (met optionele `linkedFailureId`/`linkedFindingId`), `description` als tekst van maximaal 10.000 tekens, `strReference` maximaal 255 tekens, geen objecten in plaats van strings en geen dubbele `suspicionId` binnen de batch. Een afgewezen batch laat bestaande verdenkingen ongemoeid (`scripts/api-integration.php`, sectie "Verdenkingen: invoervalidatie (F2)") |

### 5.6 Juridische basis per dossier

| Eis | Status | Bewijs |
| --- | --- | --- |
| Vastgelegd welk regime gold ten tijde van de beslissing | **voldoet** | `regime`, `regime_effective_date`, `applicable_ruleset_version` per dossier; server-side afgeleid op basis van de beoordelingsdatum (`wwftApplicableFramework()` in `api/wwft-services.php`) |
| **Toepasselijke artikelen server-side afgeleid** | **voldoet** | `framework`, `regime` én `applicable_articles_json` worden server-side afgeleid uit de beoordelingsdatum; client-artikelen worden genegeerd. Status bijgewerkt 2026-10-14 (fase 0.2) |
| Regimewijziging herlabelt geen geschiedenis | **voldoet** | `wwftAudit()` neemt het regime van de betreffende mutatie mee (`$opts['regime']`), zodat een latere herclassificatie naar AMLR geen eerdere regels als AMLR labelt; de old/new-snapshot bevat het regime van toen |
| `GET regulatory_context` consistent met opslag | **voldoet** | `regime` en `framework` worden bij schrijven uit dezelfde server-afleiding op de beoordelingsdatum gezet, en de GET herberekent `framework` uit dezelfde opgeslagen datum; beide komen dus uit één bron |

## 6. Conclusie

**Deze technische beoordeling stelt geen Wwft- of AMLR-compliance vast.** Op
3 oktober 2026 zijn de bevindingen F1–F8 uit de baseline van 29 september
aangepakt (inhouds-gate, audit in dezelfde transactie, server-side actorvelden,
scheiding van functies, expliciete WWFT-autorisatie, domeintypes, verdenkinginvoer
en de bewaartermijn). Op 14 oktober 2026 zijn daar de WWFT-fasen 0–3 bij gekomen
(zie §10 en de fasetabel in §7); de punten hieronder zijn daarop bijgewerkt, maar
de volledige bewaarplicht en voorgeschreven vastlegging zijn nog niet aantoonbaar
ingevuld. Samengevat:

1. **De bewaartermijn is berekenbaar, zichtbaar én afdwingbaar gewist.**
   De termijn is een centrale instelling (`retentionYears`, standaard 5 jaar, plus
   `retentionPolicyReference`) en wordt per dossier afgeleid uit
   `relationship_ended_at` of `relationship_refused_at`; het snapshot,
   het dossierdetail en het beheerdersoverzicht tonen datum, basis en resterende dagen.
   Na de termijn wist `POST action=retention_purge` (dry-run default, expliciete
   bevestiging) rijen en PII-kolommen en schrijft `wwft_purge_log` + audit; de audit
   trail blijft intact. Het vastgestelde archief- en purgebeleid zelf is kantoorwerk;
   transactiedatums blijven extern.
2. **De wettelijke minimumgegevens zijn vastgelegd.** Entiteitsgegevens met bron,
   UBO-registerraadpleging met terugmelding, cliëntinformatiedatum (art. 34a),
   onderzoeksvorm met acceptatiebeslissing en identificatiewijze staan in het dossier
   met gates waar voorgeschreven. Aanvullende UBO-velden en bewijsnotities zijn invoerbaar.
3. **Reconstructeerbaarheid is verbeterd, niet volledig onveranderlijk.** Old/new-snapshots,
   zichtbare auditfeed, export en triggers tegen gewone audittrail-`UPDATE`/`DELETE` bestaan;
   subentiteitswrites blijven vervangbaar en DDL-/TRIGGER-bevoegde accounts kunnen triggers
   verwijderen.
4. **Senior approval wordt voor gemarkeerde maatregelen afgedwongen.** De aparte rol en
   PEP-gate bestaan; actualisatie met reden en monitoring zijn vastlegbaar. Bredere
   kantoor-governance (fase 4) moet nog worden vastgesteld.
5. **Toegankelijkheid is gedeeltelijk ingevuld.** Export bevat audittrail en veilige
   verdenkingsmetadata (incl. aanleiding), maar geen vrije meldingsinhoud en niet aantoonbaar ieder permanent
   dossierdocument of alle externe bronnen.

Wat wél voldoet, is het moeten waarderen: de goedkeuringsgate, de vastlegging van
CDD-onderzoeksstappen bij een niet-identificeerbare UBO, de doelbinding rond
meldingsinhoud, de risicogebaseerde regelgeving rond PEP en de per-dossier vastlegging van
het regime. Dat is een goede basis om op voort te bouwen.

## 7. Voorgestelde herstelvolgorde

Niet alles heeft evenveel prioriteit. Deze volgorde volgt uit risico voor de toetsbaarheid.

Actuele status van de oorspronkelijke punten, bijgewerkt 2026-10-14:

| Punten | Status |
| --- | --- |
| 1–4 Bewaren/vernietiging | 1–2 ingevuld (centrale retentiepolicy met berekende `retention_until`, overzicht met purge, hard-delete geblokkeerd; purge-logboek en audit blijven intact); 3–4 open (geen wijziging aan algemene `audit_log`-opschoning; vastgesteld archiefbeleid is kantoorwerk) |
| 5–8 Reconstructie | 5, 7 en 8 vastgelegd met old/new-snapshots; 6 gedeeltelijk (triggers blokkeren directe audittrail-DML, maar bronrijen blijven vervangbaar en DDL/TRIGGER-bevoegde accounts kunnen de triggers wijzigen); de audit wordt binnen dezelfde transactie als de mutatie geschreven (F3) |
| 9–13 Verplichte gegevens | 9–13 ingevuld (identiteitsvelden + identificatiewijze met risico-interplay; UBO-gegevens/evidence; UBO-register met terugmelding; cliëntinformatie art. 34a als soft requirement; volledige entiteitsgegevens met bron en gate); UBO-regel voor eenmanszaak technisch afgedwongen |
| 14–19 Governance/toegankelijkheid | 14 ingevuld (gate voor gemarkeerde maatregelen, met scheiding van functies); 16 ingevuld (auditfeed, export incl. aanleiding, derden-onderzoek, identificatiewijze, cliëntinfo); 17 ingevuld (actualisatiedatum + reden, monitoringsignalen, server-afgeleide termijn); 19 transactionele dossieraanmaak gerealiseerd; 15, 18 open (minimumvelden per stap, KRA/compliancefunctie/opleiding/klokkenluiders) |
| 20–21 AMLR 2027 | Gedeeltelijk: retentie inclusief weigeringsdatum met wisbeweging; server-afleiding van alle toepasselijke artikelen ingevuld; wettelijke actualisatietermijnen als server-afgeleide reviewtermijn; volledige onveranderlijkheid (art. 77) uitgesteld en gedocumenteerd |

De onderstaande genummerde acties zijn de oorspronkelijke herstelomschrijving;
lees ze samen met deze statuskaart en §5, die de actuele beoordeling bevat.

**Fase 1 - bewaarplicht en vernieling (blokkerend)**
1. ~~Bewaartermijn van vijf jaar invoeren als expliciete, centrale retentiepolicy, met een
   retentie-anker per dossier (datum einde relatie, en vanaf 2027 de datum van weigering).~~
   **Ingevuld (F7 + fase 2.3):** de policy is de instelling `retentionYears`
   (standaard 5, alleen rol `beheerder`, plus `retentionPolicyReference`) en het anker is
   `relationship_ended_at` of `relationship_refused_at`; de server berekent `retention_until`
   en toont dat in het snapshot, het dossierdetail en het beheerdersoverzicht, met een
   gecontroleerde purge (dry-run, bevestiging, logboek) na de termijn. Open blijft het
   vastgestelde archiefbeleid (kantoorwerk).
2. Klantverwijdering die een WWFT-dossier vernietigt laten blokkeren of archiveren in plaats
   van verwijderen, of een verplichte bewaarplaatsing afdwingen.
3. `DELETE /api/audit.php` begrenzen met een datumgrens, of afschaffen.
4. `CLEANUP_RETENTION` niet op `audit_log` laten werken zolang de bewaarplicht geldt, of
   expliciet scheiden wat wel en niet onder de Wwft valt.

**Fase 2 - reconstrueerbaarheid (blokkerend voor toezicht)**
5. `old_value_json` vullen: de schrijver moet de vorige waarden lezen voordat er wordt
   overschreven.
6. Vervang-semantiek veranderen naar soft-delete of versiebeheer, zodat de eerdere inhoud
   bewaard blijft (ook een directe AMLR art. 77-eis).
7. Volledige payloads loggen in plaats van `{count}`, en `risk_factors` alsnog aan
   `wwftAudit()` koppelen.
8. Stapnotities, `reference_detail`, `data`, `handler_id` en `reviewer_id` in de trail
   opnemen.

**Fase 3 - de verplichte gegevens (wettelijke minimumnorm)** — **ingevuld (fasen 1.2–1.4, 3.2–3.3)**
9. ~~Veld voor de **wijze van identiteitsverificatie** (aard, nummer, datum en plaats van
   uitgifte van het gebruikte document).~~ Vastgelegd, plus identificatiewijze
   (in persoon/afstand/overgenomen) met risico-interplay.
10. ~~De al bestaande UBO-kolommen (`address_json`, `nationality`, `fin`, `date_of_birth`,
    `data_quality`, `evidence_json`) krijgen invulvelden in de UI.~~ Vastgelegd.
11. ~~Vastlegging UBO-registerraadpleging en terugmelding discrepantie (art. 10a/10c).~~
    Vastgelegd met gate bij rechtspersoon.
12. ~~Vastlegging cliëntinformatieplicht (art. 34a).~~ Vastgelegd als soft requirement.
13. ~~Statutaire naam, handelsnaam en vestigingsgegevens compleet maken.~~ Vastgelegd met
    bronverwijzing en gate bij rechtspersoon.

**Fase 4 - governance en toegankelijkheid**
14. `requires_senior_approval` afdwingen in `wwftApprovalBlockers()`.
15. Minimumvelden afdwingen om een stap `gereed` te zetten.
16. Audit trail en verdenkingen zichtbaar maken en in de export opnemen.
17. ~~Actueel-houden datum vastleggen, met risicogebaseerde herzieningstermijn.~~ **Ingevuld
    (fase 2.1):** actualisatiedatum + reden, monitoringsignalen en server-afgeleide termijn
    (1/2/5 jaar per risicoklasse, HTTP 409 bij afwijking).
18. Kantoorrisicoanalyse, compliancefunctie, opleiding en klokkenluiders vastleggen.
19. **Gerealiseerd:** dossier en acht stappen worden atomair aangemaakt; bij een exception rolt de transactie terug.

**Fase 5 - 2027**
20. ~~AMLR-conforme retentie inclusief weigeringsdatum, ongewijzigheid en actualisatietermijn.~~
    Gedeeltelijk ingevuld: retentie met weigeringsdatum én wisbeweging; actualisatietermijn
    server-afgeleid. Open blijft volledige onveranderlijkheid (art. 77, zie §10).
21. ~~`applicable_articles_json` server-side afleiden in plaats van client-echo.~~
    Ingevuld (fase 0.2).

## 8. Openstaande interpretatievragen

Deze punten zijn bewust *niet* als bevinding opgenomen, omdat het antwoord afhangt van het
beleid van het kantoor en niet uit de braken volgt:

- Geldt de Wwft voor **al** het werk van dit kantoor? De Wwft bevat een vrijstelling voor
  werkzaamheden die zien op het bepalen van de rechtspositie, de vertegenwoordiging en
  verdediging in rechte, en het adviseren in/om een rechtsgeding (zie richtsnoeren 4.6).
  Een "fiscaal juridisch kantoor" heeft beide soorten werk. De reikwijdte moet per
  werkstroom worden vastgesteld; de WWFT-dossierplicht geldt dan voor het fiscale deel.
- Wordt het cliëntdossier bijgehouden in een **CRM of urenregistratiesysteem**? De BFT en de
  richtsnoeren laten toe dat de verplichte gegevens daar staan. Als dat het geval is, is een
  deel van fase 3 in dit systeem niet nodig, maar dan moet wel vaststaan dat die gegevens er
  daadwerkelijk staan.
- Wat is de **beleidsmatige risico-inschatting van het kantoor** zelf? De beoordeling van
  cliënten hangt daarvan af; de indeling `standaard`/`hoog` in dit systeem zou daarop
  gebaseerd moeten zijn.
- Zijn de functies compliancefunctionaris, dagelijks beleidsbepaler en auditfunctie belegd,
  en is de VOG-status per medewerker vastgelegd? Zo niet, dan valt dat buiten deze
  applicatie maar is het wel een randvoorwaarde voor de naleving.

## 9. Herkomst van dit document

Gebaseerd op bronnen uit §2, gecontroleerd op 29 september 2026, tegen commit `dd287e8`.
De codeverwijzingen in §4 en §5 noemen functies en bestanden in plaats van `file:line`,
zodat ze niet vervallen bij verschuivende regelnummers; de bijbehorende regressietests staan
in `scripts/api-integration.php` en `tests/`. De implementatiestatus is op 3 oktober 2026
opnieuw gecontroleerd na integratie van `wwft-layout-experiment` in `main` en na de
correcties F1–F8 (inhouds-gate, audit in dezelfde transactie, server-side actorvelden,
scheiding van functies, WWFT-autorisatie, domeintypes, verdenkinginvoer en de bewaartermijn);
op 6 oktober 2026 zijn daar de server-afgeleide toepasselijke stappen per cliëntcategorie
(particulier/eenmanszaak) bij gekomen; op 7 oktober 2026 zijn HTTP-foutafhandeling,
bundle-splitting, toegankelijke navigatie, E2E-in-CI en npm-audit-fix toegevoegd;
de juridische bronanalyse is niet opnieuw beoordeeld.

## 10. Addendum 12 oktober 2026: gecontroleerd wissen (fase 2.3)

Sinds migratie `062_wwft_purge_log.sql` wist POST `action=retention_purge`
(alleen rol `beheerder`) persoons- en inhoudsgegevens van dossiers waarvan de
bewaartermijn is verstreken: rijen in de veertien dossiertabellen
(`WWFT_PURGE_DELETE_TABLES`, FK-veilig geordend), de beschrijving van
verdenkingen en veertien dossierkolommen (`WWFT_PURGE_DOSSIER_COLUMNS`).
Standaard dry-run met preview; een echte purge vereist `confirm: true` plus de
`retention_until` uit de preview. Het dossier zelf, de meldreferenties, de
audit trail (`wwft_audit_trail`) en het purge-logboek (`wwft_purge_log`, met
aantallen per tabel, nooit inhoud) blijven intact; de purge-audit bevat
uitsluitend metadata. Het CRM-cliëntrecord valt buiten de purge: dat is de
eigen relatieadministratie van het kantoor met een eigen bewaarregime. De
verwijzing naar het vastgestelde bewaarbeleid (`retentionPolicyReference`) is
als kantoorinstelling vastgelegd.

**Onveranderlijkheid (AMLR art. 77): uitgesteld, beslist.** Subentiteiten
blijven vervangbaar via delete+insert met behoud van de audit trail; volledige
onveranderlijkheid (append-only/soft-delete met `valid_from`/`valid_to`, te
beginnen bij de identiteitsverificaties) is nog niet aangetoond. Een latere
fase voert dat in; de geautoriseerde `retention_purge` moet daarbij mogelijk
blijven.
Bij een wijziging in de WWFT/AMLR-teksten of in de genoemde richtsnoeren moet dit document
opnieuw worden getoetst; de AMLR-eisen in §3.3 gelden pas vanaf 10 juli 2027.
