# Kantoor-Dashboard — Historie

## Overzicht
Intern Dashboard voor een klein team (5–15 medewerkers).  
Single-page HTML/CSS/TS frontend, PHP REST backend, MySQL/MariaDB als datalaag.  
Gebouwd voor Windows Server + IIS + PHP.

## Werkboomstatus (2026-12-31)

De applicatieversie in `api/version.php` en `package.json` blijft **1.15.0**.
Migraties tot `db_version = 76` (75 bestanden, `001`-`076`; `018` ontbreekt),
958 Vitest-tests (49 bestanden), 1030 HTTP-integratiechecks en 64 Playwright-tests.

Op 2026-12-28 toegevoegd/aangepast (nog niet als release vastgesteld):

- **Klantdetail herbouwd** (`assets/components/client-detail.ts`, `assets/style.css`,
  `assets/components/ui/KcIcon.ts`): compacte hero met klantnaam, pills voor
  klantnummer en rechtsvorm en acties voor planningitem toevoegen/bewerken; alle
  lege velden worden verborgen (geen streepjes of leeg infoblok). Het
  info-overzicht toont gevulde items met iconen: e-mail (`mailto:`), telefoon
  (3CX `data-on="call-customer"`), adres, relatiebeheerder, assistent en
  contactpersonen als aparte rijen. Bestaande design-tokens, dark mode, escaping
  en `data-on`-links zijn behouden. `KcIcon` kreeg eigen shadow-DOM-sizing
  (`size="sm"`/`md`/`lg`) en het icoon `mapPin`; de CSS kreeg `p-client-*`-klassen.
- **Accountancyvelden uit Simplicate** (migratie
  `074_client_accountant_fields.sql`): `clients.accountant` en
  `clients.assistant_accountant` (VARCHAR(100), nullable). De Simplicate-client
  vraagt geen `select` meer mee zodat `custom_fields` in de respons zitten;
  `simplicateCustomFieldValue()` leest `accountant`/`assistant_accountant` uit
  personen en organisaties en `syncPerson()`/`syncOrganization()` slaan ze op.
  `api/clients.php` en `Client` in de frontend leveren deze velden; het
  klantdetail toont ze als "Relatiebeheerder" en "Assistent".
- **Gedeactiveerde klanten verborgen in operationele weergaven**:
  `api/clients.php` levert nu `is_active` (int) mee en de frontend houdt de
  volledige klantenlijst in `store.planningClients` voor historie.
  `isClientActive()` (store) wordt gebruikt in de klantenkaartenlijst, recente
  klanten, verjaardagsbanner (planning), klantfilter, dashboard-verjaardagen en
  CSV-klantenexport. Nieuwe taken (`KcTaskModal`) en nieuwe planningitems tonen
  alleen actieve klanten; bij bewerken blijft de bestaande (mogelijk inmiddels
  gedeactiveerde) klant zichtbaar en geselecteerd. Serverkant: `api/planning.php`
  weigert een nieuw planningitem voor een gedeactiveerde klant (409; onbekende
  klant 404) en de batch-planning selecteert alleen `is_active = 1`.
  Historische planningitems van gedeactiveerde klanten blijven zichtbaar en
  herleidbaar; er worden geen taken of planningitems automatisch verwijderd of
  afgesloten.
- **Syncwaarschuwing voor open taken van gedeactiveerde klanten**:
  `api/sync-functions.php` kreeg `normalizeTaskClientName()`,
  `legacyTaskClientName()`, `taskClientNameFromNotes()` en
  `inactiveClientsWithOpenTasks()`. Taken hebben geen `client_id`; matching
  gebeurt op genormaliseerde klantnaam uit `[[DOSSIER_META]]` of legacy
  notities/titel, alleen voor taken met status niet in `Afgerond`/`gereed` en
  zonder medewerkersrelaties. `api/sync.php` retourneert
  `inactive_clients_with_open_tasks` (klantnaam + open taken met titel, status
  en deadline) en vermeldt de waarschuwing in het auditlog. De instellingen
  tonen na een handmatige sync een waarschuwing in `settings-sync-status` en een
  aparte `warning`-toast; `api/sync-cron.php` print dezelfde waarschuwing naar
  de console. `assets/render.ts` ondersteunt het toasttype `warning` (8 seconden)
  met `.toast-warning` (gebruikt `var(--warning)`).
- **Annuleren/× in planningsmodal vanuit klantdetails**: de vooraf gekozen klant
  wordt nu vóór `showModal()` gezet via `openPlanningModal(undefined, clientId)`,
  zodat een nieuw item niet direct als gewijzigd geldt en Annuleren/× zonder
  bevestiging sluit. Bevestigingsdialogen (`KcConfirm`) krijgen een z-index boven
  de hoogste open gestapelde modal, zodat een eventuele waarschuwing bij
  onopgeslagen wijzigingen altijd zichtbaar en klikbaar is.

- **BTW maand/jaar + regime per klant** (migratie `076_btw_types_and_regime.sql`): planningtypes uitgebreid met `btw_m01..m12` (BTW januari t/m december) en `btw_jaar` (BTW jaaraangifte, deadline 31 maart volgend jaar); bestaande `btw_q1..q4` behouden. Per klant `btw_regime` (`none|month|quarter|year`, default `quarter`, bewerkbaar in klantmodal/detail). Batchplanning gebruikt een BTW-regimekeuze (“Per klant (standaard)”/Kwartaal/Maand/Jaar/Geen) en genereert de bijbehorende BTW-set automatisch; server-side deadlines/batch-planning bijgewerkt.
- **Modal-wijzigingscontrole verfijnd**: `openUsersModal()` reset nu ook de bewerken/verwijderen selecten en velden vóór `showModal()`, zodat de async selectopvulling de snapshot niet als onopgeslagen wijziging markeert; `template-edit-modal` (met bewerkbaar naamveld) krijgt ook de bevestiging bij onopgeslagen wijzigingen bij sluiten; bij het vastleggen van een kantoordocument wordt de snapshot alleen voor de documentvelden bijgewerkt, en na het opslaan van de complianceinstellingen wordt de wijzigingsstatus gewist voordat het paneel sluit.
- **MFA-hardening (migratie `075_mfa_login_tokens.sql`)**: eenmalige MFA-login-tokens;
  `mfaCreateToken()`/`mfaPeekToken()`/`mfaConsumeToken()` in `api/totp.php`, token wordt pas
  na succesvolle TOTP-verificatie geconsumeerd (anti-replay). `mfa.php action=generate`
  vereist bij een al ingeschakelde 2FA een geldige code. `TRUSTED_PROXY_IPS`-vergelijking
  is case-insensitief.
- **Tests**: `tests/client-detail.test.ts` bijgewerkt voor het nieuwe ontwerp en
  de accountancyvelden; nieuw `tests/task-modal.test.ts` voor actieve versus
  bestaande/gedeactiveerde klantkeuze; `tests/clients-list.test.ts`,
  `tests/planning.test.ts`, `tests/rendering.test.ts`, `tests/actions.test.ts`
  en `tests/export.test.ts` uitgebreid met filtering, historie, warning-toast en
  syncwaarschuwing. De datumafhankelijke verjaardagstest in
  `tests/planning.test.ts` gebruikt nu fake timers (14-08-2026). In totaal
  **953 Vitest-tests in 49 bestanden** groen; `npm run typecheck`, `npm run lint`
  en PHP-syntaxiscontrole (`php -l`) groen. Lokale database staat op
  `db_version = 76` (48 gedeactiveerde klanten, 0 openstaande taken).

Op 2026-12-29 toegevoegd/aangepast (nog niet als release vastgesteld):

- **Planningsoverzicht rechtsvormen** (`assets/components/planning-overview.ts`):
  `normalizeLegalForm()` herkent nu alle ondersteunde rechtsvormen expliciet en
  consistent (incl. afkortingen en coöperatie met/zonder umlaut); één
  `legalFormBucket()`-helper groepeert bekende rechtsvormen op label, personen
  zonder rechtsvorm als `Particulier` en overige ontbrekende waarden als
  `Onbekend / niet ingevuld`. Uitgebreid in `tests/planning-overview.test.ts`.
- **Jaarselecties en klantdetail-jaarfilter gesynchroniseerd**
  (`assets/planning.ts`, `assets/planning-clients.ts`,
  `assets/components/client-detail.ts`): het wijzigen van één van de drie
  jaarselecties (Planning, Jaarrooster, Overzicht) werkt ze allemaal bij;
  `viewClient()` filtert op `store.planningYear` in plaats van op de eventueel
  verborgen/achterlopende `#planning-year-select`. Klantdetails tonen expliciet
  "Planning {jaar}" en "Geen planningitems voor {jaar}.". Tests toegevoegd in
  `tests/planning.test.ts` en `tests/client-detail.test.ts`.
- **Dashboard "Nieuw voor jou" compact en scrollbaar** (`index.html`,
  `assets/dashboard.ts`, `assets/style.css`, `assets/actions.ts`):
  `#dashboard-panel` kreeg `view-scroll` zodat het dashboard niet wordt
  afgesneden; de nieuwsrijen staan in `.news-list` met begrenste hoogte en
  interne scroll, zodat een eenmalige grote batch de overige kaarten niet
  oprekt. Bij meer dan 20 items verschijnt "Toon alles (N)" / "Toon minder"
  (`data-on="toggle-news"`); na "Gezien" valt de lijst terug op compact.
  Tests toegevoegd in `tests/dashboard.test.ts` en `tests/actions.test.ts`.

- **Fiscale standaarddeadlines, BTW-reeks per klant en alle jaren in klantdetails**
  (`assets/planning-deadlines.ts`, `assets/planning-items.ts`,
  `assets/planning-btw-series.ts`, `assets/components/client-detail.ts`,
  `api/planning.php`, `openapi.yaml`): de planningmodal vult bij een nieuw item
  automatisch de wettelijke deadline op basis van type en jaar (vinkje
  "Standaard fiscale deadline"; handmatige invoer schakelt dit uit en blijft
  behouden); de server gebruikt dezelfde standaard wanneer `deadline` ontbreekt.
  Vanuit klantdetails opent "+ BTW-reeks" een modal met voorvertoning om op basis
  van `clients.btw_regime` de ontbrekende kwartaal-/maand-/jaaraangiften voor een
  gekozen jaar aan te maken met de canonieke deadlines (Q1→30-04, Q2→31-07,
  Q3→31-10, Q4→31-01 volgend jaar; maand→laatste dag volgende maand; jaar→31-03
  volgend jaar), met een optioneel vinkje om bestaande BTW-deadlines naar de
  standaard terug te zetten. `api/planning.php` ondersteunt `client_id` en
  `update_btw_deadlines` in de batchacties en `action=list&client_id=...` zonder
  `year` (alle jaren); klantdetails hebben een schakelaar "Alle jaren".
  Tests: nieuw `tests/planning-deadlines.test.ts` en
  `tests/planning-btw-series.test.ts`, uitbreidingen in `tests/planning.test.ts`,
  `tests/client-detail.test.ts`, `tests/actions.test.ts` en
  `scripts/api-integration-sections-crm.php`. Daarnaast een TypeScript-syntaxfout
  in `assets/planning-btw-series.ts` hersteld (`''btw-series-year''` →
  `'btw-series-year'`), die `tsc`, `eslint` en `npm run build` blokkeerde.
- **Reviewfixes (senior code review)**: (1) `KcPlanningYearGrid._clients` filtert nu
  met `isClientActive()`, zodat een gedeactiveerde klant met historische
  planningitems (bv. een dubbele Simplicate-relatie) niet twee keer in het
  jaarrooster staat — de documentatie beloofde dit al; (2) `POST api/clients.php`
  valideert `contacts` (moet een lijst van objecten zijn) vóór de insert en voert
  klant + contacten in één transactie uit, zodat een ongeldig e-mailadres geen
  half-aangemaakte klant achterlaat. Tests uitgebreid: jaarrooster
  (`tests/planning.test.ts`) en HTTP-integratie
  (`scripts/api-integration-sections-crm.php`, +5 checks).
- **2FA-reset voor nieuwe telefoon (beheerder + CLI)**: `POST /api/mfa.php`
  met `action=reset` en `user_id` (alleen `beheerder`) en de gelijknamige
  CLI `scripts/reset-mfa.php <naam>` delen `api/mfa-reset-lib.php`
  (`resetUserMfa()`); wist `totp_secret`/`totp_enabled`, `mfa_login_tokens`,
  `active_sessions` en `login_attempts` van de doelgebruiker in één transactie
  en schrijft `mfa_reset` in het auditlog (zonder geheim). In **Medewerkers
  beheren** staat een aparte sectie "2FA resetten (nieuwe telefoon)" met
  bevestiging; bij reset van het eigen account wordt de sessie beëindigd en
  het loginmodal getoond. De medewerker enrolt daarna zelf bij de volgende
  login via de bestaande QR-flow. Tests: `tests/users-admin.test.ts`,
  `tests/actions.test.ts`, OpenAPI (`openapi.yaml`) en HTTP-integratie
  (`scripts/api-integration-sections-auth.php`, +21 checks).

## Werkboomstatus (2026-11-12)

De applicatieversie in `api/version.php` en `package.json` is **1.15.0**.
Migraties tot `db_version = 71` (70 bestanden, `001`-`071`; `018` ontbreekt),
895 Vitest-tests (46 bestanden), 985 HTTP-integratiechecks en 64 Playwright-tests.

Sinds 2026-10-23 is vastgesteld en uitgebracht:

- **Design-system migratie afgerond**: KcModal, KcConfirm, KcTaskModal, KcSpinner, KcButton, KcInput, KcSelect, KcTextarea, KcIcon, KcPill, KcToastProvider/Container. Legacy `showModal`/`hideModal` bridge verwijderd; modals gebruiken nu een uniforme sluitflow via `closeModalById`.
- **Modal/confirm refactor**: Escape sluit modals in z-volgorde (niet lijstvolgorde); KcConfirm heeft document-level keydown-listener en Tab-focus-trap; KcModal dispatcht `kc-close`-event en herstelt focus; `hideModal` synchroniseert component-state.
- **AI-promptbibliotheek**: prompts verplaatst naar `assets/ai-prompts.ts` (data-module); zoek/filter op categorie; eigen prompts toevoegen, importeren (JSON) en verwijderen; 8 prompts (fiscaal, review, procesrecht, accountancy, communicatie, meta).
- **Opdrachtpalet (Ctrl+K)**: zoekbaar palet met snelle acties (modals openen/sluiten, modusschakeling, taak opslaan).
- **Klantensortering**: Planning → Klanten kan nu sorteren op naam, klantnummer of recent bekeken; numerieke prefix-sortering, ontbrekende nummers achteraan.
- **Mappenstructuur directory-check**: na DB-check ook client-side directory-traversal (waarschuwing als map al bestaat in de juiste submap); submapnamen configureerbaar in Instellingen.
- **Health-status**: Simplicate-check met 5 s timeout + 60 s cache; CSS voor KcModal/KcConfirm (gecentreerd i.p.v. linksonder).
- **Security/robustheid**: XSS-escaping in users-admin, mfa, mappenstructuur, shortcuts; guarded JSON.parse op localStorage.
- **Codekwaliteit**: 3 dode Lit-componenten verwijderd; bundle splitting (main 1.1 MB → 243 kB); lint 0 warnings.
- **Documentatie**: testaantallen bijgewerkt (862 → 895); README/HISTORIE/PLAN gesynchroniseerd.

## Werkboomstatus (2026-10-23)

De applicatieversie in `api/version.php` en `package.json` is **1.15.0**.
Migraties tot `db_version = 71` (70 bestanden, `001`-`071`; `018` ontbreekt),
895 Vitest-tests (46 bestanden), 985 HTTP-integratiechecks en 64 Playwright-tests.

Sinds 2026-10-08 is vastgesteld en uitgebracht:
- **WWFT fasen 0–3** (voorstel `WWFT-IMPLEMENTATIEVOORSTEL.md`): refactor van vijf
  grote bestanden zonder gedragswijziging; risicoklasse `standaard`→`normaal`;
  kantoorcompliance-instellingen (0.1); volledige entiteitsgegevens met bron (1.2);
  KRA/risicobeleid-versies (1.1); UBO-registercontrole met terugmelding (1.3); vorm
  van onderzoek met acceptatiebeslissing (1.4); actualisatie met reden en
  monitoringsignalen (2.1); meldplicht met aanleiding en koppeling (2.2);
  gecontroleerd wissen met dry-run en purge-logboek (2.3, migratie 062);
  derden-onderzoek (3.1, migratie 064); identificatiewijze met risico-interplay
  (3.2, migratie 065); cliëntinformatie art. 34a als soft requirement (3.3,
  migratie 066). Fase 4 (kantoor-governance) schuift door naar migratie 068.
- **Simplicate-prefill Algemene gegevens**: statutaire/handelsnaam, adres, postcode,
  plaats en land uit sync-data met geverifieerde verificatie bij aanmaak; migratie 063
  bewaart de ISO-landcode op `clients.country`. Eenmalige backfill
  (`scripts/backfill-wwft-prefill.php`, dry-run default) voor bestaande dossiers.
- **Simplicate-sync hersteld**: credentials in `.env`, `.simplicate.app`-hosts in de
  client, bewezen met een incrementele run. Taakplanner-taken via
  `scripts/register-scheduled-tasks.ps1` (`KantoorDashboard_SimplicateSync` 19:00,
  `KantoorDashboard_AlertCheck` elke 10 min, `KantoorDashboard_Backup` 23:00,
  `KantoorDashboard_RestoreTest` zo 06:00).
- **Nieuw voor jou** (`api/news.php`, migratie 067 `users.last_seen_at`): kaart met
  badge op het dashboard met toegewezen/gewijzigd werk sinds het vorige bezoek
  (lezen markeert als gezien; eerste bezoek kijkt 7 dagen terug), live-verversing
  elke 30 seconden bij zichtbaar dashboard, Gezien-knop, klikbare rijen.
  Dashboard-grid past zes kaarten naast elkaar (`minmax(min(280px, 100%), 1fr)`).
- **Migratie 070** (`070_wwft_risk_indicators_reviewed.sql`): kolom `risk_indicators_reviewed` op `wwft_dossiers` — bevestiging dat risico-indicatoren nagelopen zijn.
- **Migratie 071** (`071_task_reject_return.sql`): taakweigering/teruggeven-workflow — `created_by`, `rejected_at`, `rejected_by`, `rejection_reason`, `original_assignee` op `tasks`; API-acties `reject`/`reassign`; notificatie naar maker.
- **OSR-zoekregistratie met uitkomst**: per voorgedefinieerde zoekopdracht kiest de
  medewerker bij het registreren het resultaat (`NO_HIT` geen bevinding of
  `HIT_PENDING` bevinding volgt, daarna uit te werken in het bevindingformulier);
  een ontbrekende keuze blokkeert de registratie. De server valideert de uitkomst
  (400 bij onbekende waarde) en verrijkt elke logregel met de uitvoerdersnaam
  (`byName`; null bij een verwijderde gebruiker). De UI toont per zoekopdracht de
  jongste registratie (wie, wanneer, welke uitkomst; "Nog niet uitgevoerd" als er
  geen is), zodat "niet gezocht" te onderscheiden is van "gezocht, niets
  gevonden". Het zoeklogboek staat ook in de PDF/DOCX-export. Oudere regels
  zonder uitkomst blijven geldig en tonen een terugvaltekst.
- **OSR-OpenSanctions-registratie**: ook de subject-brede OpenSanctions-zoekopdracht
  krijgt een resultaatkeuze met registreerknop en een jongste-registratieregel per
  subject. Elke logregel vermeldt de zoekmachine (`engine`: `google` of
  `opensanctions`; oudere regels zonder engine tellen als Google), zodat beide
  zoekstromen in de UI, de export en de tests uit elkaar blijven. Onbekende
  engines worden geweigerd (400).
- **OSR-tweedeling praktisch toepasbaar**: de eindresultaat van een bevinding mag
  niet door de vastlegger zelf worden vastgelegd (409), maar elke andere
  bevoegde persoon (reviewer of beheerder) kan die direct mee — de reviewer hoeft
  dus niet per subject naast de medewerker te zitten. De 422-grens voor onbeslist
  is verplaatst van het dossier naar de bevinding: alleen een toelichting op de
  bevinding is vereist; de heronderzoek-datum telt pas mee zodra hit een
  eindresultaat krijgt. De beoordelingsknoppen zijn hernoemd naar "Geen risico" en
  "Onbeslist" met een duidelijke uitlegregel.
- **Wachtrij voor te bevestigen bevindingen**: de tweedeling werkte, maar de reviewer
  of beheerder hoorde nergens dat er iets lag. De lijst-actie levert nu per dossier
  `osr_pending` (aantal bevindingen met `confirmed_at IS NULL`) en het WWFT-overzicht
  toont bovenin een "Wacht op jou" met de dossiers waarvan de ingelogde gebruiker
  reviewer is, plus een teller in een nieuwe kolom Aandacht. Een beheerder ziet alle
  dossiers; bevindingen in dossiers van collega's worden apart benoemd zodat duidelijk
  is dat het werk bestaat maar niet van jou is. Let op de andere voorwaarde dan de al
  bestaande `open_osr_hits`: die telt `outcome IN ('PENDING','INCONCLUSIVE')`, een
  inhoudelijke conclusie, geen openstaande handeling.
- **Toegankelijkheid**: alle 122 labels in de WWFT-formulieren zijn nu aan een veld
  gekoppeld. Waar het veld als zusterelement na het label stond, kreeg het een `for`
  plus een `id`; per stap loopt het stapnummer in de id mee, anders zou elke stap
  dezelfde id krijgen. Ook kregen de overige formuliervelden een `id` of `name` zodat
  de browser ze kan autofillen. Verder is een losse puntkomma buiten een Lit-template
  opgeruimd en is het contrast van de wachtrij hersteld (1:1 → 12:1).
- **Wijzigingslogboek met namen**: de audit trail levert per regel de uitvoerdersnaam
  mee (`user_name`-JOIN); de UI en de PDF/DOCX-export tonen de naam in plaats van
  een kaal gebruikersnummer. Systeemacties zonder ingelogde gebruiker (user_id 0,
  zoals CLI-backfills) tonen "Systeem"; verwijderde gebruikers houden een
  terugval met id.
- **UBO-determinatie juridisch gecorrigeerd** (`assets/wwft-ubo-engine.ts`): drie
  fouten hersteld. (1) Zeggenschap verzwakt nu net als eigendom door de keten —
  elke schakel telt mee, een `CONTRACT`-relatie geeft volledige zeggenschap op die
  schakel, en de drempel blijft > 50%. Voorheen besmette één 100%-controle-edge
  alle nakomelingen. (2) Een daadwerkelijk gevonden UBO levert de nieuwe status
  `IDENTIFIED` (Art. 51-53) op; voorheen werd dan ten onrechte
  `SENIOR_OFFICIAL_DESIGNATED` (Art. 57) gezet. (3) "Geen UBO gevonden" is
  gescheiden van "onderzoek nog niet compleet": zijn er wél natuurlijke personen in
  kaart maar kwalificeert geen van hen, dan volgt `CANNOT_BE_ESTABLISHED` (Art. 57)
  in plaats van `INFORMATION_MISSING`; `MISSING_UBO` blijft gereserveerd voor een
  structuur waarin de keten nog niet tot personen is opgehelderd. De nieuwe status
  is toegevoegd aan `UboDeterminationStatus`, `WWFT_UBO_STATUS_LABELS` en de
  API-whitelist; vijf nieuwe engine-tests dekken dit af.
- **UBO-structuur vanaf nul vast te leggen** (`assets/components/wwft-detail-ubo.ts`):
  de structuureditor was alleen zichtbaar als er al een opgeslagen structuur was —
  `renderUbo` toonde zonder structuur uitsluitend de registercontrole, terwijl niets
  in de UI die eerste structuur aanmaakte. De UBO-determinatie was daardoor voor
  nieuwe dossiers onbereikbaar (de "Registercontrole opslaan"-knop hoort bij een
  aparte module). Voor een rechtspersoon toont stap 4 nu ook zonder opgeslagen
  structuur de editor met de determinatieregel ("Niet onderzocht") en de
  node-/relatieformulieren; een lege structuur mag worden opgeslagen. De eerst
  toegevoegde node wordt als wortel (`rootNodeId`) vastgelegd, zodat de engine de
  keten ook na herladen kan volgen. Twee componenttests dekken dit af.
- **UBO-stap 4 herontworpen voor niet-ontwikkelaars** (`assets/components/wwft-detail-ubo.ts`):
  de editor las als een datastructuur ("node", `root->p1`) in plaats van als een
  keten van personen en organisaties. De sectie is opnieuw opgebouwd in vier
  blokken — **Beoordeling → 1. Wie zijn er betrokken? → 2. Wie houdt belang in wie?
  → UBO-registerontrole** — met de kop "UBO's (uiteindelijk belanghebbenden)".
  "Node" heet nu overal "persoon of organisatie"; eigendomspercentages en
  "zeggenschap via" zitten achter een uitklapbaar **Geavanceerd**. Relaties zijn
  leesbare zinnen ("Jan Jansen houdt 60% van de aandelen in Test BV") waarin de
  houder (`to`) en de organisatie (`from`) in de juiste volgorde staan; de
  bewijsnotitie hoort nu bij het relatieformulier in plaats van bij de node.
  Doorgerekende redenen tonen namen (`Test BV → Jan Jansen`) in plaats van id's.
- **Juridische basis en drempel regime-afhankelijk** (`assets/wwft-ubo-engine.ts`,
  `assets/wwft-catalog.ts`): de engine kreeg een expliciet `UboRegime`
  (`UboGraphEngine(clientId, regime)` / `UboGraphEngine.import(data, regime)`).
  Onder de Wwft geldt de drempel **> 25%** met als juridische basis "Wwft
  (uiteindelijk belanghebbende, > 25%)"; onder de AMLR **≥ 25%** met "AMLR Art.
  51-53, Art. 57". De determiniatieregel en de tekst kiezen de juiste basis op
  grond van het regime van het dossier. Een engine-test dekt de 25%-grens per
  regime af, een componenttest de AMLR-basis.
- **UBO-model belang-gedreven i.p.v. structuur-gedreven** (`assets/wwft-ubo-engine.ts`,
  `assets/wwft-domain.ts`, `assets/wwft-types.ts`, `assets/wwft-catalog.ts`): de
  UBO-bepaling volgt nu het KvK-belangsmodel in plaats van een vaste eigendom- of
  zeggenschapsroute. Elke relatie draagt een **belangtype**
  (`UboInterestType`: `SHAREHOLDING`, `VOTING`, `ECONOMIC`, `ENTITLEMENT`,
  `FACTUAL`) en een **rol** op de persoon (`UboPersonRole`: `DIRECTOR`, `PARTNER`,
  `OTHER`). De **rechtsvorm bepaalt de rangorde** (`uboLegalFormGroup`: bv/nv→G1,
  stichting→G2, vof/cv/maatschap/eenmanszaak→G3, vereniging/coöperatie→G4) en
  `WWFT_UBO_INTEREST_RANK` geeft per groep de volgorde waarin het **eerst geldende
  belang** wordt gekozen (> 25% aandeelhouder → stemrecht → economisch belang →
  feitelijke zeggenschap; G3 valt direct op stemrecht). Alleen het eerst geldende
  belang kwalificeert als UBO-grond, zodat iemand met meerdere belangen niet
  dubbel telt. **Feitelijke zeggenschap** vereist > 50% (door de keten
  vermenigvuldigd), de overige belangen de WWFT-drempel > 25%. De uitkomst is een
  **bandbreedte** (`> 25–50%`, `> 50–75%`, `> 75–100%`) — nooit een schijnprecies
  percentage. Voldoet niemand, dan is de **bestuurder/vennoot de pseudo-UBO**
  (sluitpost; `WWFT_UBO_PSEUDO_ROLE`: G1/G2/G4→bestuurder, G3→vennoot), maar
  alleen bij een expliciet toegekende rol — niet bij een lege rol. Zonder ingevuld
  belang is er géén UBO en blijft de status `NOT_INVESTIGATED`/`INFORMATION_MISSING`.
  De **cliënt is expliciet de wortel** (`setRoot`); een persoon wordt nooit
  automatisch wortel. `addNode` zet de wortel niet meer zelf; de UI levert het
  belangtype per relatie mee. 32 engine-tests dekken de rangorde per rechtsvorm,
  de strikte > 25%-grens, de pseudo-UBO-sluitpost, "geen belang → geen UBO",
  wortel=clients en de bandbreedte af.
- **UBO-editor op het belang-gedreven model** (`assets/components/wwft-detail-ubo.ts`,
  `assets/components/wwft-detail-shared.ts`, `assets/components/wwft-detail.ts`): de
  structuureditor volgt nu hetzelfde belangmodel als de engine. Het relatieformulier
  begint met de **keuze van het belangtype** (aandeelhouderschap, stemrecht,
  economisch belang, gerechtigdheid tot het vermogen of feitelijke zeggenschap) met
  daarnaast het percentage; alleen bij feitelijke zeggenschap verschijnen de
  zeggenschap-velden. Elke bestaande relatie is **inline te bewerken** (belangtype,
  percentage, bewijsnotitie) en te verwijderen, en wordt als leesbare zin met een
  **bandbreedte** getoond ("Jan Jansen houdt Aandeelhouderschap (meer dan 50% tot
  75%) in Test BV") in plaats van een schijnprecies percentage. Personen en
  organisaties zijn inline te bewerken (naam, soort, en voor personen de
  **sluitpost-rol** bestuurder/vennoot/overige). De **cliënt is expliciet de
  wortel**: de editor markeert die node als "de cliënt" en biedt per andere node
  "Dit is de cliënt" (`setUboRoot`); de eerste-node-terugval is vervallen en de
  opslag valt zo nodig terug op de eerste organisatie, nooit op een persoon.
  Drie componenttests dekken het aanwijzen van de wortel, het bijwerken/verwijderen
  van een relatie en de sluitpost-rol af.
- **UBO-editor: cliënt als vaste wortel** (`assets/components/wwft-detail-ubo.ts`,
  `assets/components/wwft-detail-shared.ts`, `assets/components/wwft-detail.ts`,
  `assets/style.css`): de cliënt staat nu automatisch als vaste, niet-verwijderbare
  wortelnode bovenaan de betrokkenen en kan niet meer als losse node worden
  toegevoegd; de knop "Dit is de cliënt" is vervallen. De **rolkeuze is uit het
  betrokkenen-formulier gehaald** (belang ≠ rol): een rol bestaat alleen nog als
  **sluitpost-rol** in de inline bewerking, en de sluitpost geldt uitsluitend als
  geen belang geldt én de persoon een expliciete rol heeft. De dropdowns zijn
  strikt gesplitst: "In welke organisatie?" toont alleen entiteiten (cliënt +
  organisaties), "Wie houdt het belang?" alleen personen en entiteiten behalve de
  cliënt. Percentage-invoervelden tonen nu een **%**-teken. De cliënt wordt
  virtueel geïnjecteerd zolang er een onderzoek loopt, zodat een leeg dossier
  `Niet onderzocht` blijft. Verificatie: 856 Vitest-tests groen (45 bestanden),
  `tsc --noEmit` schoon, eslint schoon; de UI is in een headless browser
  nagelopen (cliënt als wortel met badge "de cliënt", gescheiden dropdowns,
  %-teken).
- **UBO-detailtekst opgeschoond** (`assets/wwft-ubo-engine.ts`,
  `assets/components/wwft-detail-ubo.ts`): de bandbreedte is nu aan de
  bovengrens **inclusief** (`tot en met 25%`, `> 25% tot en met 50%`,
  `> 50% tot en met 75%`, `> 75% tot en met 100%`). In de **determinatie** werd
  het groter-dan-teken `>` per abuis als padpijl weergegeven; de reden toont nu
  alleen nog het belang met de bandbreedte ("Aandeelhouderschap > 25% tot en met
  50%") zonder de onduidelijke "via ... houdt belang in ..."-toevoeging.
- **Dubbele cliëntrij gefixt** (`assets/components/wwft-detail-ubo.ts`): zodra een
  belang werd vastgelegd, werd de cliëntnode bewaard en verscheen de cliënt
  tweemaal in "Wie zijn er betrokken?" — éénmaal als vaste wortelrij en éénmaal
  in de bewaarde nodelijst. De bewaarde cliëntnode wordt nu uit de lijst
  gefilterd, zodat de cliënt altijd exact één keer verschijnt.
- **Som-controle op aandeelhoudersbelangen** (`assets/wwft-ubo-engine.ts`,
  `assets/components/wwft-detail-ubo.ts`, `assets/style.css`): per organisatie
  worden de inkomende eigendoms-/stemrechtbelangen opgeteld
  (`ownershipSums()` / `ownershipSumErrors()`). Feitelijke zeggenschap
  (`FACTUAL`) telt niet mee, want dat is geen percentage van het kapitaal. Komt de
  som **boven 100%**, dan is dat onmogelijk: de UI weigert zo'n relatie meteen toe
  te voegen én blokkeert opslaan met een rode melding. Blijft de som **onder 100%**,
  dan verschijnt een amberkleurige waarschuwing dat nog niet het volledige belang
  aan een houder is toegerekend. Een bestaande relatie tussen hetzelfde tweetal
  wordt nu bijgewerkt (niet dubbel opgeteld). Acht nieuwe tests (engine + component)
  dekken de onvolledige som, de > 100%-blokkade en het uitsluiten van feitelijke
  zeggenschap af.
- Eerdere details hieronder blijven staan als historie; bij tegenspraak is deze
  status leidend.

## Werkboomstatus (2026-10-07, historie)

- Migraties 047-050 blokkeren hard-delete via klant/dossier, voegen expliciete
  relatie-einde-/relatieweigeringsankers en versiegebonden seniorbesluiten toe,
  en weigeren directe audittrail-`UPDATE`/`DELETE` met database-triggers.
- Dossier en acht onderzoekstappen worden atomair aangemaakt; een fout tijdens de
  stapinvoer rolt ook het dossierrecord terug.
- Eenmanszaak-UBO-regels zijn server-side afgedwongen op dossier- en klantrechtsvorm;
  een legacy-graaf kan expliciet en met old/new-audit worden leeggemaakt.
- Identiteitsverificatie staat in stapdata; UBO-gegevens en bewijsnotities zijn
  invoerbaar. De audittrail bewaart old/new-snapshots en is zichtbaar/pagineerbaar.
- `senior_goedkeurder` is een aparte MFA-rol. De server leidt PEP-verplichtingen
  canoniek af en voorkomt dat clientvervanging ze verwijdert of afzwakt.
- PDF/DOCX bevat uitgebreidere dossier- en auditgegevens; verdenkingen worden
  alleen als metadata geëxporteerd, zonder meldingsbeschrijving.
- **Mappenstructuur/WWFT-map** (2026-10-08, nog niet vastgesteld als release): de
  WWFT-map is één eigen permanente map `P0 - WWFT` geworden (vóór
  `P1 - Basisgegevens`), zonder T1–T8-submappen, voor zowel zakelijke als
  particuliere klanten. Bewijsstukken worden in die ene map opgeslagen met de
  vaste naamgeving `<stapnummer> - <onderwerp> - <subject> - <datum>`; het
  dossierdetail toont per stap de voorgeschreven bestandsnaam. Het veld
  `reference_folder` blijft bestaan met de vaste waarde `P0 - WWFT`.
- **Mappenstructuur-telling gecorrigeerd** (2026-10-08): `getExpandedPaths()` telde
  de permanente `Permanent dossier/…`-mappen één keer per jaar mee, waardoor de
  teller "Preview (N mappen)" te hoog was en afweek van de preview-boom. De
  expansie is nu gededupliceerd (jaarmappen per jaar, permanente mappen één keer)
  en afgesplitst als pure functie `expandFolderPaths()`. De teller telt nu álle
  mappen in de preview — inclusief tussenmappen en de bovenste klantmap — zodat
  het getal exact overeenkomt met de getoonde boom en met wat er op schijf wordt
  aangemaakt (`countFolderNodes()`; zakelijk 2 jaar = 46, particulier = 24). Zowel
  de expansie als de telling is met regressietests vastgelegd. De ZIP- en
  genereerstatus gebruiken dezelfde telling: de generator houdt bij welke mappen
  daadwerkelijk zijn aangemaakt (`Set`, incl. tussenmappen en de klantmap) en dat
  aantal komt overeen met de preview; ook de foutenlijst is gededupliceerd.
- Auditcorrecties van 3 oktober 2026 (F1–F8), alle met regressietests:
  - **F1** inhouds-gate: een dossier zonder volledige stappen, openstaande
    verplichte maatregelen, openstaande CDD-fouten of een openstaande reviewdatum
    kan niet senior-goedgekeurd of afgerond worden.
  - **F3** `logAudit()` en `wwftAudit()` draaien binnen de mutatietransactie; een
    auditfout rolt de mutatie terug. Het regime wordt per mutatie meegestuurd, zodat
    herclassificatie naar AMLR geen eerdere regels herlabelt.
  - **F4** actorvelden (`assessed_by`, `completed_by`, `screened_by`, `detected_by`,
    senior-goedkeurder) worden server-side uit de sessie afgeleid; een clientwaarde
    wordt genegeerd.
  - **F5** expliciete WWFT-autorisatie: elke ingelogde medewerker mag dossiers
    lezen, aanmaken en wijzigen; senior-goedkeuren alleen voor `senior_goedkeurder`;
    kantoorcompliance, bewaartermijn-overzicht en `DELETE` alleen voor `beheerder`.
  - **F6** scheiding van functies: de senior-goedkeurder mag nooit de behandelaar
    zijn, ook niet na een latere teamwijziging.
  - **F2** volledige server-side invoervalidatie van verdenkingen vóór elke
    DB-mutatie (unieke id, enums, lengtes, geen objecten, geen dubbele id's).
  - **F7** bewaartermijn als kantoorbrede instelling (`retentionYears`, standaard 5,
    rol `beheerder`) met per dossier een berekende `retention_until` uit
    `relationship_ended_at`/`relationship_refused_at`, zichtbaar in het snapshot,
    het dossierdetail en het read-only overzicht `GET action=retention_overview`;
    er wordt niets verwijderd of geanonimiseerd.
  - **F8** `assets/wwft-domain.ts` opgeschoond: geen `DocumentReference-` of
    `powerOfAttorney`-velden meer, `UboEdge.evidence` is `{ note?: string }`.
  - **Reviewtermijnen** in `ReviewEngine` gekoppeld aan de risicoklasse volgens
    kantoorbeleid: hoog risico 1 jaar, standaard 2 jaar, laag 5 jaar, onbepaald
    1 jaar. De termijnberekening loopt in UTC zodat de datum niet met de
    lokale tijdzone schuift; de termijnen zijn in tests vastgepind. De datum
    blijft een vrij invulbaar veld en wordt nog niet server-side afgedwongen.
- **DOM-dekking mappenstructuur** (2026-10-08): `tests/mappenstructuur-dom.test.ts`
  dekt de interactieflus van `assets/mappenstructuur.ts` (templates laden, preview,
  IB-uitsluiting, klantnummercontrole, Directory-Picker, ZIP-download en het
  aanmaken van mappen, inclusief foutpaden). Branch-dekking van dat bestand steeg
  van 11% naar 73% en de globale branch-dekking van 67,1% naar 70,6%, zodat de
  CI-drempel (70% branches) weer gehaald wordt. Aanvullend: `registerGlobalShortcuts`
  in `tests/kb-nav.test.ts` en `exportClients` in `tests/export.test.ts`.
- Laatste verificatie: 760 Vitest-tests (43 bestanden) en 697 HTTP-integratiechecks
  tegen een echte MySQL-testdatabase (lokaal gedraaid op 2026-10-08). Playwright: 64 tests totaal;
  laatste volledige run 64 geslaagd. PHPStan, eslint, typecheck en het API-contract
  zijn groen. Dit is technische verificatie, geen complianceverklaring.
- **Identificatie en verificatie als eigen dossieronderdeel** (2026-10-06, nog niet
  vastgesteld als release): migratie 052 voegt `wwft_identity_verifications` toe
  (rol, personalia, woon- en contactgegevens, verificatiewijze, bewijsgegevens,
  geldigheidsdatum, identificatiedatum); `source_form`/`source_form_version`
  (formulier P1-02, 1 februari 2022) en `identified_by` zijn server-canoniek en
  worden niet uit de request overgenomen. De server vereist per persoon
  `role`, `fullName`, `documentType`, `documentNumber`, `documentValidUntil` en
  `identifiedAt`; een al verlopen bewijs wordt geweigerd. De goedkeuringsgate eist
  minimaal één vastgelegde identificatie. De client toont het onderdeel als aparte
  sectie in het dossierdetail (niet meer als veld in stapdata); PDF/DOCX bevatten
  het onderdeel en de DOCX-tabel-stapdata is ontsmet van oude identityvelden. Geen
BSN in het CDD-dossier (dataminimalisatie AVG art. 5 lid 1 sub c, Wwft art. 46).
   Test-DB met 52 migraties; frontend- en OpenAPI-contract bijgewerkt.
- **Toepasselijke onderzoeksstappen per cliëntcategorie** (2026-10-06, nog niet vastgesteld
  als release): de server leidt uit de cliëntgegevens af welke van de acht stappen van
  toepassing zijn — particulier (natuurlijke persoon zonder onderneming, bijv. alleen een
  IB-aangifte) → kernstappen 5–8 (`WWFT_STEPS_CORE`); eenmanszaak → 1 + 5–8; rechtspersoon /
  overige organisaties → alle 1–8 (conservatief bij ontbrekende kenmerken, uit
  `wwftDossierClientCategory()`/`wwftDossierApplicableSteps()` in `api/wwft.php`, op basis van
  de effectieve rechtsvorm `wwftEffectiveDossierLegalForm()` en `clients.type`). De
  goedkeuringsgate en de werkstroom-snapshot toetsen alleen de toepasselijke stappen
  (melding "Alle toepasselijke stappen dienen gereed te zijn (nog open: …)"); het snapshot
  levert `client_category` en `applicable_steps`. De detail-UI toont alleen de toepasselijke
  stappen met een note "Niet van toepassing voor deze cliënt: …" en de voortgang telt tegen
  dat aantal; PDF/DOCX noemen hetzelfde. OpenAPI-`PUT`-beschrijving en workflow-schema
  bijgewerkt. Unit: 2 nieuwe tests in `tests/wwft-detail.test.ts`; integratie: nieuwe sectie
  "WWFT/AMLR - Toepasselijke stappen per categorie" (25 asserts) → 701 checks.

## Huidige architectuur

### Frontend (SPA)
| Bestand | Functie |
|---|---|
| `index.html` | Hoofdpagina — header, navigatie (Dashboard/Planning/Taken/Mappenstructuur/Modellenbank/Toegang), filterbalk, modals |
| `assets/config.ts` | Laadt config via `api/app-config.php` (statuses, types, prioriteiten) |
| `assets/store.ts` | Globale state management |
| `assets/api.ts` | API-laag met centrale fetch-wrapper |
| `assets/validate.ts` | Frontend validatie (haalt regels op via API) |
| `assets/auth.ts` | Login/logout/sessieherstel, button disable tijdens authenticatie |
| `assets/app.ts` | Bootstrapping, init van delegator + acties, refreshAll |
| `assets/delegator.ts` | Gecentraliseerde event-delegatie (registry + click-handler voor `data-on`/`data-action`/modals) |
| `assets/navigation.ts` | Tab/mode switching, hash-routing, refreshViews |
| `assets/actions.ts` | ACTIONS-registry (50+ handlers) gekoppeld via `data-action`, window-bridge |
| `assets/kb-nav.ts` | Toetsenbordnavigatie-logica (puur): `moveKbFocus` gridbeweging, `isEditableTarget`-guard |
| `assets/shortcuts.ts` | Snelkoppelingshulp: snelkoppelingenlijst, help-modal open/sluiten, `?`-toets |
| `assets/dom.ts` | DOM-helpers: modal, confirm, audit, selects |
| `assets/style.css` | Volledige styling met CSS custom properties (light/dark mode) |
| `assets/components/task-modal.ts` | Lit component — taak-modal CRUD met loading-state |
| `assets/components/kanban-board.ts` | Lit component — kanban columns + drag-and-drop + touch fallback + toetsenbordnavigatie (pijlen/Home/End/Enter/Delete, Ctrl+Alt+pijlen voor status) |
| `assets/components/calendar-list.ts` | Lit component — kalenderlijst |
| `assets/components/summary-panel.ts` | Lit component — managementoverzicht |
| `assets/components/clients-list.ts` | Lit component — klantenlijst met zoeken; verbergt gedeactiveerde klanten |
| `assets/components/client-detail.ts` | Lit component — klantdetail modal met hero/acties, info-overzicht (incl. relatiebeheerder/assistent en contactpersonen) en historie; verbergt lege velden |
| `assets/components/planning-list.ts` | Lit component — planninglijst |
| `assets/components/planning-year-grid.ts` | Lit component — jaaroverzicht per medewerker met scroll-indicator |
| `assets/components/planning-overview.ts` | Lit component — planningoverzicht per type/status |
| `assets/components/audit-log.ts` | Lit component — auditlogboek raadplegen |
| `assets/components/select-options.ts` | Lit component — dynamische select-options |
| `assets/wwft-domain.ts` | Domeintypen WWFT/AMLR (RiskProfile, MandatoryMeasure, ScreeningFinding, CDDFailure, Suspicion, RegulatoryContext, UBO) |
| `assets/wwft-workflow-engine.ts` | WorkflowEngine (state machine), RiskAssessmentEngine (geen auto-HIGH voor PEP/adverse), ReviewEngine, `validateCddFailure` (Art. 21/57) |
| `assets/wwft-ruleset-engine.ts` | RulesetEngine: toepasselijk wettelijk regime per datum (WWFT nu, AMLR vanaf 10-07-2027) + PENDING_LEGAL_REVIEW |
| `assets/wwft-registries.ts` | Risicofactor-, maatregel-, screening-, CDD-failure-, verdenkings- en sanctieregistry (één bron van waarheid) |
| `assets/wwft-ubo-engine.ts` | UboGraphEngine: eigendom en controle apart beoordeeld (Art. 51-60) |
| `assets/wwft.ts` | WWFT/AMLR-module: dossiers, registry-backed risicofactoren, `suggestRiskClass` via RiskAssessmentEngine, `regulatoryContextFor` (RulesetEngine), API-wrappers incl. subentiteiten |
| `assets/wwft-export.ts` | PDF (pdf-lib) en DOCX (docx) export van een WWFT-dossier; bundelt de dossierdata tot één document |
| `assets/components/wwft-overview.ts` | Lit component — WWFT-dossiersoverzicht met klantfilter (Ondernemingen/Personen) |
| `assets/components/wwft-detail.ts` | Lit component — WWFT-dossierdetail: 8 TIKL-stappen, identiteitsverificatie, UBO-gegevens/evidence, team- en seniorbesluiten, auditfeed en PDF/DOCX-export |
| `assets/dashboard.ts` | Plain HTML renderer voor dashboard-overzicht |
| `assets/credentials.ts` | Toegang tab: CRUD inloggegevens, categoriefilter, gegroepeerde weergave |
| `assets/mappenstructuur.ts` | Mappenstructuur tab: File System Access API, live preview, IB-dossier uitsluiten checkbox |
| `assets/templates.ts` | Modellenbank tab: sjablonen beheren, uploaden, downloaden, bewerken, verwijderen |
| `assets/error-boundary.ts` | Globale error handlers + renderErrorFallback per component |
| `assets/notifications.ts` | Deadline-notificaties bij inloggen |
| `assets/export.ts` | CSV-export voor planning en klanten |
| `assets/health.ts` | Status-scherm: haalt `api/health.php` op en rendert de status (alleen beheerder) |

### Backend (REST API)
| Bestand | Functie |
|---|---|
| `api/config.php` | `.env` laden, DB-constanten definiëren |
| `api/db.php` | PDO singleton connector (MySQL) |
| `api/auth.php` | Sessiebeheer (8u), rate limiting (30 req/min per gebruiker), CSRF-tokens, account lockout (10 pogingen/30 min), trusted proxy support |
| `api/apiRequest.php` | Centrale request handler met JSON body parsing, CSRF-controle, CSP headers |
| `api/validate.php` | Centrale validatieconstanten en -functies |
| `api/app-config.php` | Serveert config aan frontend (één bron van waarheid) |
| `api/login.php` | Inloggen met bcrypt-verificatie, rate limiting, login attempt logging |
| `api/logout.php` | Uitloggen + sessie vernietigen |
| `api/me.php` | Sessieherstel (wie ben ik?) |
| `api/health.php` | Statusoverzicht (alleen beheerder): DB/migratiestatus, credentials-key, fouten 24u/7d + recente, actieve sessies |
| `api/health-collect.php` | Verzamelt de health-data (gedeeld door `api/health.php` en `api/alert-cron.php`, zodat CLI en web hetzelfde zien) |
| `api/health-alerts.php` | Drempel-alerting op de health-data (trage responses, veel fouten, omgeving, back-ups) |
| `api/alert-notify.php` | Push-alerting: statusdiff, berichtopbouw, webhook/e-mail versturen, configuratiestatus |
| `api/alert-cron.php` | CLI: geplande alert-controle (in te plannen via Task Scheduler); meldt alleen statusveranderingen via `alert_state` |
| `api/health-alert-test.php` | Testmelding via de geconfigureerde kanalen (POST, alleen beheerder) |
| `api/users.php` | CRUD gebruikers (alleen beheerder) |
| `api/tasks.php` | CRUD dossiers met paginering (max 500) |
| `api/clients.php` | CRUD klanten met contactpersonen (KVK-validatie, uniek klantnummer); GET levert `is_active`, `accountant` en `assistant_accountant` (volledige lijst voor historie) |
| `api/planning.php` | CRUD planningitems met jaar/user/client/status filters; weigert nieuw item voor gedeactiveerde klant (409); batch alleen actieve klanten |
| `api/log.php` | Foutenlogging (`logAppError()` → `app_log`) met trusted proxy support |
| `api/audit.php` | Auditlogboek raadplegen/wissen |
| `api/reassign.php` | Bulk herkoppelen dossiers + planning (admin-only, met validatie) |
| `api/migrate.php` | Database migratie-engine; voert statements één voor één uit en tolereert uitsluitend DDL-fouten die "kolom/tabel bestaat al" betekenen (1050, 1060, 1061, 1091, 1826) |
| `api/setpassword.php` | CLI: wachtwoord resetten |
| `api/import.php` | CLI-only: import uit JSON (migratie-hulp) |
| `api/update.php` | Web-updater met CSRF, backup via temp `.cnf` bestand |
| `api/call.php` | 3CX bellen: POST om te bellen, GET voor belhistorie |
| `api/ThreeCX.php` | 3CX Call Control API client (makeCall, hangUp, getActiveCalls) |
| `api/Simplicate.php` | Simplicate API client (persons, organizations, paginering; volledige respons incl. `custom_fields`) |
| `api/sync.php` | Simplicate synchronisatie (handmatig via Instellingen); retourneert `inactive_clients_with_open_tasks` en logt waarschuwing |
| `api/sync-cron.php` | CLI: automatische Simplicate sync (in te plannen via Task Scheduler); print waarschuwing voor gedeactiveerde klanten met open taken |
| `api/sync-functions.php` | Gedeelde sync-functies (API + cron), accountancyvelden en matching van open taken op klantnaam |
| `api/credentials.php` | CRUD inloggegevens (versleuteld met AES-256-GCM) |
| `api/crypto.php` | AES-256-GCM encryptie/decryptie voor wachtwoorden |
| `api/parse-document.php` | Upload + parse PDF/Word documenten (PdfParser, PhpWord) |
| `api/folder-templates.php` | Serveert mappenstructuur templates (Zakelijk/Particulier) |
| `api/check-client-number.php` | Controleert of een klantnummer al bestaat |
| `api/templates.php` | CRUD sjablonen: upload, lijst, download (direct), bewerken (PUT), verwijderen |
| `api/wwft.php` | WWFT/AMLR-dossiers: CRUD + 8 stappen, dossierteam, senior approvals, retentieankers + gecontroleerde purge, risicofactoren, maatregelen, screening, CDD, verdenkingen (met aanleiding), UBO + registercontrole, regulatory context, entiteitsgegevens + Simplicate-prefill, derden-onderzoek, identificatiewijze, cliëntinformatie; gedeelde state-/approval-gate en old/new-audittrail |
| `api/news.php` | "Nieuw voor jou": toegewezen/gewijzigd werk sinds vorig bezoek (lezen markeert als gezien) |

### Database (MySQL/MariaDB)
Tabellen omvatten onder meer: `users`, `tasks`, `audit_log`, `clients`, `planning_items`, `credentials`, `templates`, `app_log`, `usage_log`, `request_log`, `alert_state`, `deadline_email_state` en `db_version`.

WWFT/AMLR-tabellen (migraties 036–069): `wwft_dossiers` (+ regime/team/retentie/entiteits/acceptatie/monitoring/derden/informatievelden), `wwft_steps`, `wwft_risk_factors`, `wwft_mandatory_measures`, `wwft_screening_findings`, `wwft_cdd_failures`, `wwft_suspicions` (+ aanleiding), `wwft_ubo_structure` + nodes/edges, `wwft_ubo_register_checks`, `wwft_monitoring_signals`, `wwft_audit_trail` (append-only triggers), `wwft_senior_approvals`, `wwft_identity_verifications` (+ identificatiewijze), `wwft_purge_log`, `wwft_office_documents`, `wwft_open_source_research` + `wwft_osr_hits`, `office_compliance_settings`
Extra kolommen op `clients`: `relation_label` (employee filtering), `type` (person/organization), `legal_form`, `kvk_number`, `country` (ISO-landcode voor de WWFT-prefill), `accountant` en `assistant_accountant` (Simplicate-accountancyvelden, migratie 074)

Een verse installatie staat op `db_version = 76`: `schema.sql` zet versie 1, daarna draait de runner de resterende migraties. Er zijn 75 migratiebestanden (001-076; migratie 018 is in 1.13.0 verwijderd nadat de tabel `task_comments` verviel, zie migratie 033).

### Overige
| Bestand | Functie |
|---|---|
| `install.php` | Web-installer: DB aanmaken, schema laden, admin-account, `.env` schrijven; hernoemt naar `.bak` na installatie |
| `update.php` | Web-updater: DB backup + migraties draaien |
| `scripts/migrate.php` | CLI-migratierunner: idempotent, `--dry-run`/`--backup`/`--env`, exit-codes (pipeline + lokaal) |
| `scripts/api-integration.php` | HTTP-integratietests (985 checks) tegen echte MySQL, incl. WWFT-fasen (entiteit, register, vorm/acceptatie, monitoring, aanleiding, purge, derden, identificatiewijze, cliëntinformatie, prefill), verdenkinginvoer, audit, actorvelden, senior approvals, de P1-02-identificatieketen, toepasselijke stappen per cliëntcategorie en dashboard-nieuws |
| `scripts/api-integration-setup.php` | Idempotente test-DB-opbouw voor CI en lokaal |
| `.github/workflows/test.yml` | CI: frontend (lint/typecheck/contract/unit/build), PHPStan, backup-scripts, API-integratietests |
| `.github/workflows/deploy.yml` | Deploy-template: handmatige start, gate op groene CI, build → tarball (incl. vendor) → self-hosted runner op kantoor-LAN → `migrate.php --backup` |
| `backup.ps1` | Geplande backup via mysqldump (max 30, auto opschonen, buiten webroot) |
| `scripts/register-scheduled-tasks.ps1` | Registreert de vier `KantoorDashboard_*`-taken (sync 19:00, alerts elke 10 min, backup 23:00, restore-test zo 06:00) |
| `scripts/backfill-wwft-prefill.php` | Eenmalige WWFT-prefill-backfill (dry-run default, `--apply`/`--live`) |
| `test.ps1` | Smoke tests voor API-endpoints |
| `tests/` | 953 Vitest unit tests (49 bestanden) + 64 Playwright E2E tests |
| `scripts/validate_api_contract.py` | Valideert `openapi.yaml` tegen de PHP-endpoints per pad/methode/action; herkent body- en query-actions, `in_array`, vroege method-guards, `oneOf`/`allOf`/`anyOf` en lokale `$ref` |
| `.htaccess` | Bescherming voor .env, .bak, .sql, .log bestanden |
| `web.config` | IIS request filtering voor gevoelige bestanden |

## Wat is gerealiseerd

### Dossiermodule
- Volledige CRUD voor dossiers met metadata (klant, dossiernummer, type, prioriteit, status, deadline, notities)
- Kanban-bord met drag & drop + touch fallback (status dropdown op mobiel)
- Kalenderweergave met verstreken en aankomende termijnen
- Managementoverzicht met metrics (open, te laat, bij klant, gemiddelde voortgang, per medewerker, per type)
- Filteren op medewerker, status, type, prioriteit + vrije tekstzoeker (met diakritiekstripping)
- Debounced search (200ms)
- Collapsibele filterbalk op mobiel met wis-filters knop

### Planningmodule
- Planninglijst filterbaar op jaar, medewerker, status
- Jaaroverzicht per medewerker (12-maanden grid per klant) met scroll-indicator
- Klantbeheer met contactpersonen (uniek klantnummer)
- Overzicht per type/status met totalen
- CRUD voor planningitems met validatie
- BTW-type codes: Q1/Q2/Q3/Q4
- Gedeactiveerde klanten (`is_active = 0`) worden verborgen in klantenkaarten, recente klanten, verjaardagen, klantfilter, batch-planning en keuzelijsten voor nieuwe taken/planningitems; historische planningitems en bestaande klantkeuzes bij bewerken blijven behouden
- Klantdetail met info-overzicht (e-mail, 3CX-telefoon, adres, relatiebeheerder/assistent uit Simplicate, contactpersonen) en verborgen lege velden

### Authenticatie & Beveiliging
- Session-based auth met 8u timeout
- Bcrypt password hashing (min 10 tekens, hoofdletter, cijfer, common password blacklist)
- CSRF-tokens voor alle muterende requests
- Rate limiting: 30 muterende requests per gebruiker per minuut
- Account lockout: 10 mislukte pogingen in 30 min → geblokkeerd
- Login rate limiting per IP
- Administratierollen (medewerker / beheerder)
- Auditlogboek met paginering
- Content Security Policy headers (`default-src 'none'; frame-ancestors 'none'`)
- `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`
- Session cookie: `httponly`, `samesite=Strict`, `secure` bij HTTPS
- Automatische opschoning van oude loginpogingen, auditlogs en api_requests
- Trusted proxy support (`TRUSTED_PROXY_IPS` in `.env`)
- `.env`, `.bak`, `.sql`, `.log` geblokkeerd via `.htaccess` + `web.config`
- `install.php` hernoemt naar `.bak` na installatie
- `update.php` met CSRF token op formulieren
- Backup via temp `.cnf` bestand i.p.v. `putenv()`

### Migraties & Updates
- Database migratie-engine met versiebeheer
- Web-gebaseerde updater met backup-voor-migratie (mysqldump)
- Backups buiten webroot opgeslagen

### Gebruikersbeheer
- Gebruikers toevoegen, bewerken en verwijderen
- 3CX-extensie per medewerker
- Bulk herkoppelen van dossiers en planningitems naar andere medewerker
- Wachtwoord reset via CLI (`api/setpassword.php`)

### UI/UX
- Dark/light mode met localStorage-persistentie
- Dashboardkaart "Nieuw voor jou" met badge: toegewezen/gewijzigd werk sinds het vorige bezoek, live-verversing elke 30 seconden bij zichtbaar dashboard, Gezien-knop, klikbare rijen; grid past zes kaarten naast elkaar- Focus-visible outline voor keyboard-navigatie
- Focus trap in modals
- Toasts met slide-in animatie (error/success/warning; warning blijft 8 seconden)
- Responsive layout (2 breekpunten)
- Toetsenbordnavigatie: Escape (sluiten), Ctrl+F (zoeken), Ctrl+Alt+N (nieuw dossier)
- Laadindicator bij initiële data
- Dossiers/Planning modus-splitsing met eigen sub-tabs
- Filterbalk alleen zichtbaar in Dossiers-modus
- Loading-state bij opslaan (button disable + "Opslaan…")
- Login: `<form>` wrapper, `type="submit"`, button disable tijdens authenticatie
- Jaargrid: sticky gradient fade als scroll-indicator
- Verjaardagsoverzicht: gegroepeerd per dag in tabel-indeling
- Aria-labels op alle filter-elementen
- Dynamische jaar-selecties (automatisch gevuld)

### Simplicate Integratie
- Simplicate API client met paginering, SSL-fix, `.simplicate.nl`- en `.simplicate.app`-hosts
- Handmatige sync via Instellingen-modal
- Automatische sync via CLI (`api/sync-cron.php`) in te plannen via Windows Task Scheduler
- Klanttype classificatie (person/organization) op basis van Simplicate ID prefix
- Medewerker filtering met `relation_label` kolom en regex-patroon
- Klanttype filter op zowel Planning als Klanten tabs
- Fuzzy matching bij klant aanmaken (Levenshtein afstand)
- WWFT-prefill Algemene gegevens uit sync-data (naam, adres, land via ISO-code) met expliciete verificatie bij aanmaak; eenmalige backfill via `scripts/backfill-wwft-prefill.php`
- Accountancyvelden `accountant` en `assistant_accountant` uit Simplicate-`custom_fields` (migratie 074), getoond in klantdetail
- Soft-deactivatie blijft leidend: `is_active = 0` verbergt de klant in operationele weergaven zonder historie te verwijderen
- Syncwaarschuwing (instellingen, auditlog en cron) wanneer gedeactiveerde klanten nog openstaande taken hebben; matching op genormaliseerde klantnaam uit taakmetadata/legacy notities; taken worden niet automatisch aangepast

### UI Refactoring
- Instellingen-modal: centrale plek voor Sync en Medewerkers beheren
- Planning zoekfunctie: zoekt op klantnaam, taak-code en notities
- Taak-modal: klantselectie via dropdown (i.p.v. vrije tekst)

### Tests
- 932 Vitest tests (47 bestanden) — waaronder de juridische invarianten-suite `tests/wwft-engines.test.ts`, de componente-suites voor identiteitsverificatie, derden-onderzoek, identificatiewijze, cliëntinformatie en dashboard-nieuws, en de suites voor klantdetail, taakmodal-klantkeuze, gedeactiveerde klanten en syncwaarschuwing
- 985 HTTP-integratietests (scripts/api-integration.php) tegen echte MySQL (auth, CSRF, CRUD, healthcheck, alerts, WWFT/AMLR-keten incl. fasen 0–3 en prefill, P1-02-identificatie, toepasselijke stappen per categorie, bewaartermijn-purge, dashboard-nieuws)
- 8 PHP-unit-testscripts (`scripts/test_*.php`: TOTP, drempel-alerting, back-up-status, security-check, wachtwoord-rotatie, push-alerting, deadline-mail, mailer)
- 64 Playwright E2E tests (login, dashboard, dossiers, planning, credentials, CRUD flows, edge cases, status-alerting, agenda-export, WWFT-seniorapproval)
- TypeScript strict mode — 0 fouten; PHPStan level 5 — 0 fouten
- Frontend-dekkingsdrempel in CI: 75% voor statements/functions/lines en 70% voor branches; actueel 84.6 stmts / 71.3 branches / 85.4 funcs / 87.5 lines
- `npm run validate:api` vergelijkt `openapi.yaml` met de PHP-endpoints per pad/methode/action (method-scoped, geen globale `in_array`-scan); 5 mutatietests bewaken de validator zelf
- `npm audit`: 0 kwetsbaarheden; `composer audit` draait in CI

### Monitoring & Deploy
- Status-scherm (`api/health.php` + Status-knop in de header, alleen beheerder): DB/migratiestatus, credentials-key, fouten 24u/7d + recente, actieve sessies, request-timing + drempel-alerting (`api/health-alerts.php`); push-alerting via `api/alert-cron.php` (webhook + e-mail, alleen statusveranderingen)
- Foutenlogboek `app_log` (migratie 024): `logAppError()` op centrale API-catches en alle endpoint-foutpaden, met fallback naar `error_log`
- CLI-migratierunner `scripts/migrate.php`: idempotent, `--dry-run`/`--backup`/`--env`, exit-codes
- Deploy-pipeline template `.github/workflows/deploy.yml`: handmatige start, gate op groene CI, build → tarball (incl. vendor, excl. `.env`) → self-hosted runner op kantoor-LAN → `migrate.php --backup`
- Taakplanner-registratie `scripts/register-scheduled-tasks.ps1` voor de vier `KantoorDashboard_*`-taken

### Validatie
- Centrale validatieconstanten in `api/validate.php`
- Frontend haalt validatieregels op via API (geen dubbele config)
- Server-side: stringlengte, datumformaat, enum-waardes, e-mail, wachtwoord, bestaat-validatie (`validateExists`)
- Opruimen van dead code (ongebruikte endpoints, variabelen)

## Versie
Laatste vastgestelde applicatieversie: `1.15.0` (releasegeschiedenis hieronder).
Werkboomreview: 2026-10-14.

## Eerdere fases

### 1.15.0 - WWFT fasen 0–3, Simplicate-herstel, Taakplanner, prefill, Nieuw voor jou
- **WWFT fasen 0–3** (voorstel `WWFT-IMPLEMENTATIEVOORSTEL.md`, details in `WWFT-VASTLEGGING-COMPLIANCE.md` §10 en de gapnotitie): refactor van vijf grote bestanden zonder gedragswijziging; risicoklasse `standaard`→`normaal`; kantoorcompliance-instellingen (0.1, migratie 056–057); volledige entiteitsgegevens met bron (1.2); KRA/risicobeleid-versies (1.1); UBO-registercontrole met terugmelding (1.3); vorm van onderzoek met acceptatiebeslissing (1.4); actualisatie met reden en monitoringsignalen (2.1); meldplicht met aanleiding en koppeling (2.2); gecontroleerd wissen met dry-run en purge-logboek (2.3, migratie 062); derden-onderzoek uitbesteed/overgenomen (3.1, migratie 064); identificatiewijze in persoon/afstand/overgenomen met risico-interplay en signaal bij hoog risico (3.2, migratie 065); cliëntinformatie art. 34a als soft requirement (3.3, migratie 066). Migratie 063 bewaart de ISO-landcode op `clients.country`; 067 het laatste dashboardbezoek (`users.last_seen_at`). Fase 4 (kantoor-governance) schuift door naar 068.
- **Simplicate-prefill + herstel**: statutaire/handelsnaam, adres, postcode, plaats en land uit sync-data met expliciete verificatie bij aanmaak (`entity_data_source='Simplicate'`); eenmalige backfill `scripts/backfill-wwft-prefill.php` voor bestaande dossiers (alleen lege velden, met audit). Sync-verbinding hersteld (credentials, `.simplicate.app`-hosts).
- **Taakplanner**: `scripts/register-scheduled-tasks.ps1` registreert de vier `KantoorDashboard_*`-taken (sync 19:00, alerts elke 10 min, backup 23:00, restore-test zo 06:00); README beschrijft de kantooromgeving-route.
- **Nieuw voor jou**: `api/news.php` + dashboardkaart met badge (toegewezen/gewijzigd werk sinds vorig bezoek; lezen markeert als gezien; eerste bezoek 7 dagen terug), live-verversing elke 30 seconden, Gezien-knop, klikbare rijen naar taken/planning; grid `minmax(min(280px, 100%), 1fr)` voor zes kaarten naast elkaar.
- **Over-dialog**: toont de versie dynamisch uit `api/version.php` (nu `1.15.0`, ook `package.json` en `openapi.yaml` info-versie).
- **Gates**: 838 Vitest-tests (45 bestanden), 985 HTTP-integratiechecks, 64 E2E; tsc/lint/PHPStan/validate:api/build groen; branches 71,3% boven de 70%-drempel.

## Eerdere fases

### 1.14.1 - WWFT-dossierteam, export, canonicalisatie & bugfixes
- **Dossierteam**: `wwft_dossiers.handler_id` / `reviewer_id` (migratie 046) met selectvelden in stap 1. Server: `handler_id` verplicht, beoordelaar mag nooit gelijk zijn aan de behandelaar, `POST create` zet de aanmelder automatisch als behandelaar. `GET action=users` levert de select-opties. Frontend toont bij een laadfout een zichtbare melding en disabled velden i.p.v. stil te falen.
- **PDF/DOCX-export** (`assets/wwft-export.ts`, migratie 046 voegt `office_compliance_settings`): dossierdata wordt per onderdeel opgehaald, gebundeld en als document gedownload met de dossiernaam in de bestandsnaam.
- **Bugfix behandelerselectie**: `GET action=users` selecteerde `active`, een kolom die niet in `users` bestaat. Nu `SELECT id, name FROM users ORDER BY name`; 13 nieuwe integratiechecks dekken de users-actie, behandelbewaking, teamprojectie en dataminimalisatie.
- **Canonisatie van de WWFT-engines** (zie `CANONIEKE_ARCHITECTUUR.md`): `AuditTrailService` verwijderd, dubbele `calculateNextReviewDate()` in `RiskAssessmentEngine` verwijderd, `RiskAssessmentEngine.assess()` gebruikt nu de parameter `mandatoryMeasureTriggers`.
- **API-contractvalidator**: method-scoped scan in plaats van één globale `in_array`. Leest comments/strings en brace-diepte, onderscheidt body- en query-actions en accepteert `oneOf`/`allOf`/`anyOf` en lokale `$ref`. `openapi.yaml` aangevuld met `PlanningBatchRequest`/`PlanningBatchResult`, planning-batch POST-acties en het WWFT GET `office_compliance`-enum.
- **Migratierunner**: statements worden één voor één uitgevoerd; alleen DDL-fouten 1050/1060/1061/1091/1826 ("bestaat al") worden overgeslagen, zodat één al aanwezige kolom de rest van dezelfde migratie niet meer overslaat.
- **UI**: expliciete scoped veldhoogte van 40px in het algemene gegevensformulier, compactere risicogroepen, afzonderlijke checkbox-markering met focusstyling en niet-uppercase koppen.
- **Versiebron gerepareerd**: `api/version.php` stond nog op `1.13.0`, terwijl de release-commit `1.14.0` de versiebron nooit had bijgewerkt — het Over-scherm toonde dus een verouderde versie. `api/version.php`, `package.json` en `package-lock.json` staan nu alle drie op `1.14.1`.
- **Restwerk canonicalisatie afgerond**: de dubbele `AMLR_ART_69` (twee byte-voor-byte identieke blokken in het AMLR-ruleset) is verwijderd en de uniciteit van `getApplicableArticles` ligt nu vast in een test. De ongebruikte `MandatoryMeasureFactory` (153 regels, in zichzelf als deprecated gemarkeerd; alle zeven maatregeltypes zijn al gedekt door `MandatoryMeasureRegistry`) is geschrapt en de PHP-comment die ernaar verwees wijst nu naar de registry.
- **Dependency-veiligheid**: `npm audit` stond op 4 moderate kwetsbaarheden (een path-traversal in `vitest` en een DoS in `undici`). Opgelost met `npm audit fix` plus een vitest-patchupgrade naar 4.1.11 binnen de bestaande `^4.1.9`-range; nu 0 kwetsbaarheden.
- **Gates die stilletjes faalden gerepareerd** (alle drie zouden de release tegenhouden):
  - De productiebuild (`npm run build`) brak op een ongebalanceerde accolade in `assets/style.css` (`lightningcss: Invalid empty selector`).
  - PHPStan level 5 meldde 7 fouten in `api/wwft.php`: een redundante `&& ... !== null` na een `isset()` op vier plaatsen, en een `@param` voor een `$counts`-parameter die de functie niet heeft.
  - De CI-drempel voor branch-dekking stond op 69.73% tegen een vereiste 70%. Opgelost met 14 nieuwe tests (regimeartikel-selectie incl. uniciteit, en de PDF/DOCX-generatie voor verouderde dossiers, onbekende statussen en edges zonder naam); nu 71.4% zonder de drempel te verlagen.
- **CI geblokkeerd door MariaDB-only migratiesyntaxis**: de `api-integration`-job faalde in CI op MySQL 8, terwijl lokaal (MariaDB) alles groen was. Migratie 045 gebruikte `ADD COLUMN IF NOT EXISTS` - dat kent alleen MariaDB en gaf op MySQL een syntaxfout (1064). Vervangen door gewone `ADD COLUMN`-statements; de runner slaat een al aanwezige kolom sowieso over (1060). Zie ook de idempotentie-fix hieronder.
- **Idempotentie van de migratieketen hersteld** (twee echte bugs, lokaal onzichtbaar omdat de testdatabase nooit opnieuw gebootstrapt werd):
  - Meerdere kolommen in één `ALTER TABLE` maakte de "overgeslagen bij reeds aanwezige kolom"-tolerantie van de runner zinloos: één al aanwezige kolom liet de hele migratie falen, waarna geen enkele nieuwe kolom meer werd toegevoegd en elke volgende poging opnieuw vastliep. Opgelost door elke kolom in haar eigen `ALTER TABLE` te zetten (migraties 029, 031, 045, 046).
  - MariaDB meldt een dubbele foreign key als **1005 met errno 121** ("Duplicate key on write or update") in plaats van MySQLs **1826**. De runners (`api/migrate.php` en `scripts/sql-runner.php`) tolereerden alleen 1826, waardoor elke herhaalde uitvoering van migratie 046 op een MariaDB-host (XAMPP) faalde. Beide runners herkennen nu 1005/121.
  - Geverifieerd met de echte CI-bootstrap (`scripts/api-integration-setup.php`) op een verse database: 44 migraties zonder fouten, en drie identieke herhalingen plus een bewust half-toegepast gemaakte 045 (4 kolommen en 2 indexen verwijderd) die zichzelf volledig herstelt.
- **MySQL 8 weigerde waar MariaDB zwijgend accepteerde** (1.14.1): de `api-integration`-job bleef rood nadat de migratiesyntaxis was hersteld, dit keer op drie plekken in de WWFT- en usage-endpoints. Alle drie ontstonden doordat XAMPP (MariaDB) een ruimere `sql_mode` draait dan MySQL 8:
  - **PHP-booleans naar `tinyint`**: PDO stuurt een PHP-`false` als lege string; MySQL 8 met `STRICT_TRANS_TABLES` weigert dat in een NOT NULL-kolom met *Incorrect integer value* (1366), waardoor het opslaan van verplichte maatregelen faalde. De booleanvelden worden nu expliciet naar 0/1 gecast, zoals de aangrenzende codepaden al deden.
  - **ISO-8601-datetimes**: de frontend stuurt `2026-09-29T15:11:01+02:00`; MySQL 8 weigert dat in een `DATETIME` (1292). Nieuwe helper `wwftNormalizeDateTime()` zet clientwaarden om naar `Y-m-d H:i:s` in UTC en geeft `null` terug bij onleesbare invoer, in plaats van een foutwaarde op te slaan. Geldt voor `screenedAt`, `reviewedAt`, `completedAt`, `detectedAt`, `resolvedAt` en `strReportedAt`.
  - **`ONLY_FULL_GROUP_BY`**: het gebruiksoverzicht groepeerde op `user_id` terwijl `u.name` werd geselecteerd. Deze query-fout werd door een te brede `catch` stilzwijgend omgezet in een leeg overzicht. Opgelost door `u.name` mee te groeperen; de `catch` is nu beperkt tot een werkelijk ontbrekende tabel (1146) en laat echte fouten wél door.
  - De integratietest print nu de ruwe response bij een mislukte maatregel/finding. Zonder die regel faalden 24 assertions zonder dat de oorzaak ergens zichtbaar werd.
  - Geverifieerd door MySQL 8' `sql_mode` lokaal aan te zetten: 375/375 zowel met de strenge als met de XAMPP-luchtige standaardmodus, en zonder PHP-waarschuwingen in de serverlog.
- Totaal **664 Vitest-tests / 40 bestanden** en **375 integratiechecks**; `lint`, `typecheck`, `test`, `test:coverage`, `build`, `validate:api`, PHPStan, `php -l` en de 8 PHP-unit-testscripts groen.
- Openstaand: browseracceptatie van de formulier- en checkboxstyling (incl. de gewenste niet-dikke koppen) en Playwright-dekking van de WWFT-flow.

### 1.14.0 - WWFT/AMLR-module, Simplicate-prefill, klantfilter & juridisch gecorrigeerde workflow
- **WWFT/AMLR-module** (`assets/wwft.ts` + `api/wwft.php` + migratie 036): een dossier per bestaande klant met de 8 verplichte TIKL-stappen (identiteit, VO, herkomst, bestemmingswijze, CONTROL, risicoklasse, monitoring, review-intervallen). Risicoklasse-voorstel met override + reden; per stap één verwijzing naar Permanent dossier (`P12 - WWFT/T1..T8`). Navigatie via `assets/navigation.ts` + `assets/actions.ts` (`open-wwft`).
- **Simplicate KVK + rechtsvorm prefill via bestaande Sync**: de "Sync met Simplicate"-knop in Instellingen vult nu ook `clients.kvk_number` (uit `coc_code`) en verbetert `legal_form` via Simplicate-velden "Rechtsvorm1"/"Rechtsvorm" (label→korte code: BV/VOF/CV/Stichting/Coöperatie/...). WWFT-selectie leest eerst lokaal (geen live call); live fallback alleen bij leeg KVK en schrijft resultaat terug als cache. Migratie 037 voegt `kvk_number` terug toe aan `clients` (was in 005 verwijderd).
- **Klanttype-filter in WWFT-dropdown**: naast "Kies klant..." een filter (Alles / Ondernemingen / Personen) op `clients.type` (person/organization). Selectie reset bij filterwijziging. Nieuwe component-test `tests/wwft-overview.test.ts`.
- **Juridisch gecorrigeerde workflow**: volledige herstructurering naar feiten → risicofactoren → risicobeoordeling → CDD-maatregelen, met afzonderlijke PEP-maatregelen (Art. 42), sancties-compliance, CDD-failure (Art. 21), STR (Art. 69), adverse media (INTERNAL_POLICY), UBO-graafmodel (Art. 51-60). Gescheiden concepten: `RiskProfile ≠ MandatoryMeasure ≠ ScreeningFinding ≠ CDDFailure ≠ Suspicion`.
- **RegulatoryContext engine**: `RegulatoryContext` leidend voor toepasselijke regels; AMLR-regels pas na 10-07-2027. `RegulatoryContext` per dossier met `applicableArticles`. `PENDING_LEGAL_REVIEW` status voor onzekere regels.
- **UBO-graafmodel**: nodes/edges met ownership & control apart, `UboDeterminationStatus` (NOT_INVESTIGATED → INFORMATION_MISSING → IDENTIFIED (Art. 51-53) / CANNOT_BE_ESTABLISHED (Art. 57) / SENIOR_OFFICIAL_DESIGNATED (Art. 57)). Geen `ownershipPct >= 25` only.
- **Review engine**: Art. 26 lid 5-6, `ReviewPolicy` met `maxIntervalMonths` (wettelijk maximum), `eventDrivenTriggers`, `nextReviewDate`.
- **Audit-punten afgerond** (post-implementatie-review):
  - **State machine in de API**: `api/wwft.php` dwingt statusovergangen af (`wwftValidateStatusTransition`; `geweigerd` is terminal, `verlopen` → kan naar `herbeoordeling`). `goedgekeurd` vereist alle 8 stappen gereed **én** alle `blocks_completion`-verplichte maatregelen (status COMPLETED/WAIVED/NOT_APPLICABLE) afgerond.
  - **Audittrail in alle mutaties**: `wwftAudit()` schrijft naar `wwft_audit_trail` (regime, source USER/REGULATORY, workflow_version, IP/user-agent) bij create, update (incl. oude status), delete en alle subentiteit-actions (`mandatory_measures`, `screening_findings`, `cdd_failures`, `suspicions`, `ubo_structure`, `regulatory_context`).
  - **Nieuwe POST-actions** in `api/wwft.php` + frontend-wrappers in `assets/wwft.ts` en `openapi.yaml`; `regulatory_context` valideert framework op WWFT/AMLR.
  - **Juridische correctie PEP/adverse**: PEP verhoogt het risicoprofiel NIET automatisch (Art. 42 = verplichte maatregel `PEP_ENHANCED_CDD`); adverse media = `INTERNAL_POLICY` zonder AMLR-grondslag. `RiskAssessmentEngine.HIGH_RISK_FACTORS` is gecorrigeerd; `suggestRiskClass(['pep'])` → `standaard`.
  - **Negatieve juridische invarianten-tests**: nieuw `tests/wwft-engines.test.ts` (13 tests): geen auto-HIGH voor PEP/adverse, Art. 21-consequentie ≠ automatische STR, AMLR pas vanaf 10-07-2027 (`getApplicableFramework`), PENDING_LEGAL_REVIEW, staatmachine-terminaliteit, `validateCddFailure` (UBO_CANNOT_BE_ESTABLISHED vereist `investigationSteps`, Art. 57), UBO ≥25% of controle. Bestaande `wwft.test.ts`/`wwft-detail.test.ts`-asserties bijgesteld naar de gecorrigeerde semantiek.
- **PEP-keten end-to-end gedekt** (vervolg op de review): nieuw WWFT-segment in `scripts/api-integration.php` (27 asserts) bewijst dat PEP + een legitiem standaard-profiel het dossier NIET laat goedkeuren zolang de verplichte Art. 42-maatregel openstaat — eerst alle 8 stappen gereed, daarna blokkade door de openstaande blokkerende maatregel (status blijft `nieuw`, transactie teruggedraaid), en pas na het afronden van de maatregel (`COMPLETED`) gaat het dossier naar `goedgekeurd`. De wwft-audittrail wordt daarbij gecontroleerd (create + update-records incl. `from_status`). Als tegenhanger op engines-niveau is `tests/wwft-engines.test.ts` uitgebreid: `getApplicableMeasures('STANDARD')` omvat `PEP_ENHANCED_CDD` met `blocksCompletion`, `requiresSeniorApproval` en de acties SENIOR_APPROVAL/herkomst/bestemmingswijze/monitoring.
- **Testfixes & TypeScript-schoonmaak**: `client-detail`, `export`, `planning` tests bijgewerkt (`house_number` string, `Contact.role` verplicht, `URL.revokeObjectURL` mock via `defineProperty`). Totaal **636 Vitest-tests / 39 bestanden**; `lint`, `typecheck`, `validate:api`, `php -l` allemaal groen.
- **Database migraties**: 038-045 (risk_factors, mandatory_measures, screening_findings, cdd_failures, suspicions, ubo_structure, audit_trail, regulatory_context).
- Versie 1.14.0; HISTORIE bijgewerkt.

### 1.13.0 - API-contractvalidatie, event-delegation-refactor en mobiele planning
- **API-contract volledig afgedwongen** (`scripts/validate_api_contract.py`, via `npm run validate:api` + CI): `openapi.yaml` is uitgebreid van 8 naar **25 endpoints / 34 schemas** — alle PHP-endpoints (24 bestanden met `handleApiRequest` + `api/sse.php`) worden bidirectioneel gecontroleerd: elk geïmplementeerd pad+methode moet gedocumenteerd zijn én elk gedocumenteerd pad+methode moet daadwerkelijk bestaan (methode-detectie via `$method ===/!==`-guards met GET-fallthrough). Nieuwe schemas o.a. AppConfig, AuditEntry, BackupResult, CallLogEntry, Credential, HealthReport, ParseDocumentResult, SyncResult, TaskTemplate, DocumentTemplate, UsageReport.
- **Event-delegation-refactor**: het gigantische `assets/app.ts`-switch-blok is vervangen door een gecentraliseerde delegator (`assets/delegator.ts` met registry + `initDelegator()`), een aparte navigatiemodule (`assets/navigation.ts` voor tabs/hash/refreshViews) en een actie-registry (`assets/actions.ts` met 50+ handlers via `data-action` + window-bridge). Geen import-cycles; `refreshViews`/`refreshAll` blijven bestaan (mocks en dynamische imports in kanban/task-modal/sse/users-admin blijven werken). Nieuwe tests: `tests/delegator.test.ts` (12), `tests/actions.test.ts` (20, incl. data-on-contract met `login-form`-whitelist en smoke-test over alle handlers), `tests/navigation.test.ts` (11).
- **Mobiele leesweergave Planning**: jaar-overzicht-grid heeft op smalle schermen (`max-width: 640px`) een leesbare kaartweergave met maandlabels (via `data-month` op de jaar-grid-cellen) en full-width klantcel, zodat de planning op telefoon bruikbaar is zonder horizontaal scrollen.
- **Document bewerken zonder herupload** (`api/templates.php` PUT): naam en/of categorie wijzigen via een bewerkmodal (edit-knop op elke kaart, `assets/templates.ts` `openEditModal`/`saveTemplateEdit`), met dezelfde validatie als upload (naam ≤200, categorie ≤50, geen duplicaatnaam) en audit-regel `template_update`; gedocumenteerd in `openapi.yaml` en met integratietests (hernoemen, zoeken op nieuwe naam, duplicaat geweigerd, lege naam geweigerd, onbekend id geweigerd).
- **Confirm-consistentie**: native `confirm()` vervangen door de eigen `askConfirm()` uit `assets/confirm.ts` in zowel `templates.ts` (verwijderen) als `credentials.ts` (verwijderen).
- **Klant-gecentreerd overzicht**: het klantdetail (`KcClientDetail`) toont naast de planningitems ook de taken (dossiers) van die klant — koppeling op klantnaam via `normalizeClientName` (hoofdletters/tekens ongevoelig), gesorteerd op deadline (zonder datum laatst), met teller en lege-melding; de knop "Naar Taken" sluit de modal, schakelt naar de Taken-module en vult de zoekbalk met de klantnaam (`actions.ts` `open-client-tasks`).
- **Automatische deploy via self-hosted runner**: `deploy.yml` deployt automatisch bij merges naar `main` (én handmatig); de deploy-job draait op een self-hosted runner met label `kantoor-lan` op de productieserver (gate wacht op groene CI → build → archief in `DEPLOY_PATH` + `migrate.php --backup`). Fix: `dist/` wordt nu in de webroot-root gebundeld i.p.v. los meegeleverd.
- **Taakopmerkingen verwijderd**: de Opmerkingen-thread in de taakmodal, `api/task-comments.php`, het `TaskComment`-schema en de `task_comments`-tabel zijn verwijderd (tabel wordt op bestaande installaties via migratie 033 opgeruimd; de verborgen "Sjabloon"-knop en `_saveAsTemplate` zijn eveneens uit de taakmodal gehaald).
- **Tests**: nieuw `tests/templates.test.ts` (34 tests: laden/filter/empty-states, edit-modal, PUT-flow incl. foutpaden, upload, preview, download, pin, delete, netwerkfouten) → **514 Vitest-tests / 32 bestanden**; dekking 93.22/77.99/94.71/95.92 (≥75%).
- Versie 1.13.0; README/HISTORIE/PLAN bijgewerkt.

### 1.12.0 - Toetsenbordnavigatie
- **Snelkoppelingshulp** (`?` of Shift+/, plus een `?`-knop in de header): nieuw `assets/shortcuts.ts` met `KEYBOARD_SHORTCUTS` (enkele bron), een help-modal (`#help-modal`, rijen dynamisch gevuld) en `initKeyboardHelp()` die de toets luisterend afhandelt — niet vanuit invoervelden/contenteditable. De modal gebruikt het bestaande modal-systeem (focus-trap, Escape, ×, klik-buiten) en is aan `closeModalById` gekoppeld.
- **Tab-door-bord** (`assets/components/kanban-board.ts`): kaarten zijn focusbaar (`tabindex=0`, `data-task-id`, aria-label). Pijltoetsen navigeren binnen/between kolommen (buren-geclamped, lege kolommen worden overgeslagen), Home/End naar eerste/laatste kaart, Enter opent de bewerkmodal, Delete activeert verwijderen (met bevestiging), Ctrl+Alt+←/→ verplaatst de kaart naar vorige/volgende status. Bij re-render (bijv. na statuswijziging) blijft de focus op dezelfde kaart staan.
- **Puur testbare logica** in `assets/kb-nav.ts`: `moveKbFocus` (gridbeweging met clamping), `isKbMoveKey`, `isEditableTarget`.
- **Tests**: nieuw `tests/kb-nav.test.ts` (11), `tests/shortcuts.test.ts` (9), `tests/kanban-board.test.ts` +9 toetsenbordnavigatie (totaal 21) → **430 Vitest-tests / 28 bestanden**; dekking 93.35/78.81/94.13/96.12 (≥75%).
- Versie 1.12.0; README/HISTORIE/PLAN bijgewerkt.

### 1.11.0 - Push-alerting (webhook + e-mail)
- **Push-alerting** vervangt het pull-only karakter van het Status-scherm: een geplande controle (`php api/alert-cron.php`, in te plannen via Windows Task Scheduler, elke 10 min) verzamelt exact dezelfde health-data als het Status-scherm en stuurt bij statusverandering (nieuw of hersteld) een melding via webhook (`ALERT_WEBHOOK_URL`, bv. Teams/Slack/Discord/ntfy) en/of e-mail (`ALERT_EMAIL_TO`, `ALERT_EMAIL_FROM`, herstelmeldingen via `ALERT_NOTIFY_RECOVERY`).
- **Antispam** via nieuwe tabel `alert_state` (migratie 032): per alertcode wordt actief/hersteld en de laatste melding bijgehouden, zodat alleen echte overgangen worden gemeld; herstelde codes worden gedeactiveerd en `last_change_at` blijft behouden bij een onveranderde alert. Bij een niet-bereikbare database stuurt de controle direct een kritieke melding (herhaalt zich tot de DB weer werkt).
- **Status-scherm**: nieuwe "Meldingen"-kaart toont kanalen, herstel-meldingen aan/uit, actieve alerts en de laatste melding, met een "Testmelding sturen"-knop (`api/health-alert-test.php`, alleen beheerder, via `logAudit` gelogd).
- **Refactor**: `api/health-collect.php` extraheert de health-datacollectie uit `api/health.php`; CLI-context zet de request-velden (https/loopback/proxy) neutraal zodat geplande runs geen onechte alerts geven.
- **Tests**: nieuw `scripts/test_alert_notify.php` (24 checks: statusdiff nieuw/hersteld/ongewijzigd, onderwerp/body, webhook-payload, e-mail-maskering, mislukte webhook), toegevoegd aan de CI php-job; `scripts/api-integration.php` +8 asserts (notify-contract + alert-test-endpoint: 401/403/net melding zonder kanalen) → 228 checks; `tests/health.test.ts` 18 → 22 (Meldingen-kaart, geen kanaal, testknop success/fout).
- `.env.example`/README uitgebreid met de alert-variabelen en de Taakplanner-instructie.
- Versie 1.11.0; README/HISTORIE/PLAN bijgewerkt.

### 1.10.9 - Unit-testdekkingsdrempel
- **Frontend-unit-testdekkingsdrempel 75%** in `vitest.config.js` (stmts/branch/funcs/lines) + `npm run test:coverage`-script; CI-stap in `.github/workflows/test.yml` laat de pipeline falen zodra een metric onder 75% zakt.
- **Nieuwe tests** (359 Vitest-tests, 22 bestanden): `tests/config.test.ts` nieuw (configReady succes/fout/netwerk + `CREDENTIAL_ROTATION_MONTHS`-default); `tests/auth.test.ts` 9 → 15 (checkAuth early-return/foutpaden, logout niet-ok, dropdown toggle/close); `tests/audit.test.ts` 8 → 11 (prev/next-disabled, entity_id-null, ip `::1`, fetch-fout, clearAuditLog niet-admin/decline, loadAudit zonder container); `tests/planning.test.ts` 16 → 60 (initPlanning, refreshPlanningViews, renderBirthdayBanner, viewClient/recente klanten, client/planning-modals incl. similar-clients en confirm-flows, batch preview-paden, kc-planning-list-filters, kc-planning-year-grid-statussen).
- **Resultaat**: dekking All files 54.8/40.5/55.6/57.5 → **93.04/78.46/93.27/95.66** (alle vier ≥75%).
- Versie 1.10.9; README/HISTORIE/PLAN bijgewerkt.

### 1.10.8 - Dependency-veiligheid
- **Composer-pinning** `composer.json`: wildcards vervangen door concrete ranges (`phpoffice/phpword: ^1.1`, `smalot/pdfparser: ^2.12` — waren `*`) zodat installs reproduceerbaar zijn; `license: proprietary` toegevoegd; lockfile-content-hash bijgewerkt (versies ongewijzigd). `composer audit`: geen advisories.
- **npm-audit** `package-lock.json`: `npm audit fix` loste 4 high-severity advisories op in `undici` (transitieve dep van `jsdom`, 7.28.0 → 7.29.0); `npm audit` nu 0 kwetsbaarheden.
- **Dependabot** nieuw `.github/dependabot.yml`: wekelijks updates voor npm, Composer en GitHub Actions (PR's met label `dependencies`).
- **CI** `.github/workflows/test.yml`: `npm audit --audit-level=high` (frontend-job) en `composer audit` (php-job) zodat kwetsbaarheden de pipeline laten falen.
- Versie 1.10.8; README/HISTORIE/PLAN bijgewerkt.

### 1.10.7 - Vaste documenten in de Modellenbank
- **Migratie** `031_template_types.sql`: `templates` krijgt `type` (`template`/`document`, terugval `template`), `is_pinned` (Belangrijk) en `updated_at` (bijwerkdatum); `file_type` uitgebreid met `pdf`.
- **API** `api/templates.php`: uploads kennen nu een type — sjablonen alleen `.docx`/`.xlsx` (variabele-detectie), vaste documenten ook `.pdf` (MIME-check via `finfo`, geen HTML/SVG). Lijst filterbaar op `type`, gesorteerd op pin + bijwerkdatum, levert `type`/`is_pinned`/`updated_at`. Vervangen: upload met dezelfde naam overschrijft het bestaande item (audit-log `template_replace` + `updated_at`). Bestandsserving: `GET ?id=X&action=view` (inline PDF met `frame-ancestors 'self'` + `SAMEORIGIN`, alleen pdf) en `?id=X&action=download` (attachment); `POST action=pin` zet/verwijdert de Belangrijk-markering.
- **Beveiliging** `uploads/.htaccess` (`Require all denied`) + `uploads/web.config`; `security-check.php` kreeg check #10 "uploads/ niet direct bereikbaar" (unit-tests 18 → 20).
- **Frontend** `assets/templates.ts`: filter "Alle / Sjablonen / Vaste documenten", type-badge (Sjabloon / Vast document), ander icoon, géén variabele-hint bij documenten, bijwerkdatum op de kaart, 📌-pin, PDF-preview-modal met iframe ("Bekijken"), upload-modal met type-keuze + hint. `index.html` + `app.ts` + `assets/style.css` bijgewerkt.
- **Tests**: `scripts/api-integration.php` +35 Modellenbank-asserts (upload docx/pdf, nep-PDF afgewezen, PDF-als-sjabloon afgewezen, type-filter, pin/unpin, inline-view, vervangen, verwijderen) → totaal 220; nieuw `e2e/templates.spec.ts` (3 tests: document-upload + badge/filter/preview, sjabloon-upload + variabelen-hint, pin bovenaan) → 63 e2e.
- Versie 1.10.7; README/HISTORIE/PLAN bijgewerkt.

### 1.10.6 - Wachtwoord-rotatie in de Toegang-module
- **Migratie** `030_credential_rotation.sql`: `credentials` krijgt `password_changed_at` (moment van laatste wachtwoord-wijziging); bestaande rijen krijgen `created_at` als terugvalwaarde.
- **API** `api/credentials.php`: bij aanmaken en bij een bewerking met nieuw wachtwoord wordt `password_changed_at = NOW()` gezet; de lijst levert per regel een `rotation`-object: `password_age_days`, `password_age_months` (afgerond op 1 decimaal), `rotation_due` en `rotation_due_at` (datum waarop de drempel is overschreden).
- **Zuivere logica** `api/credential-rotation.php`: `credential_password_age_months()`, `credential_rotation_due_at()`, `credential_rotation_status()` — geen DB/session-afhankelijkheid, direct unit-testbaar.
- **Drempel** via `.env` (`CREDENTIAL_ROTATION_MONTHS`, standaard 6); wordt via `api/app-config.php` als `credentialRotationMonths` aan de frontend geleverd.
- **Frontend**: `assets/credential-rotation.ts` (pure helpers `renderRotationBadge`/`renderRotationSummary`/`formatAgeMonthsNL`), badge op vervallen kaarten + samenvattingsbanner bovenaan de lijst; `assets/credentials.ts` en `assets/style.css` (`.cred-rotation-badge`, `.cred-rotation-summary`, `.cred-card-rotation`).
- **Tests**: `scripts/test_credential_rotation.php` (18 checks), `tests/credential-rotation.test.ts` (10 Vitest-tests), `scripts/api-integration.php` +5 rotatie-asserts (totaal 183).

### 1.10.5 - Productieserver-harden
- **Transportbeveiliging** `api/health-alerts.php`: nieuwe waarschuwing `https_disabled` — verkeer over onversleuteld HTTP (buiten loopback) wordt gemeld, zodat TLS-gebrek zichtbaar is in het Status-scherm; `proxy_untrusted` meldt forwarded-headers (X-Forwarded-For/X-Real-IP) waarvan het bron-IP niet in `TRUSTED_PROXY_IPS` staat.
- **Omgevingsdetectie** `api/health.php`: nieuwe velden `https` (via `isSecureRequest()`, incl. `X-Forwarded-Proto` achter reverse proxy), `loopback`, `proxy_headers` en `proxy_trusted` — de input voor bovenstaande alerts.
- **Secure-cookie + HSTS achter reverse proxy** `api/auth.php` + `api/config.php` + `api/apiRequest.php`: nieuwe helper `isSecureRequest()`; de session-cookie wordt nu ook `secure` als een reverse proxy TLS termineert (voorheen alleen bij `$_SERVER['HTTPS']`) en ook de HSTS-header wordt dan verzonden.
- **CLI-hardening-checklist** nieuw `scripts/security-check.php`: controleert PHP ≥ 8.2, `APP_DEBUG` uit, geldige `CREDENTIALS_KEY` (64 hex), `DB_PASS`, `install.php` geblokkeerd/hernieuwd, bescherming van `.env/.bak/.sql/.log` (`.htaccess` en/of `web.config`), back-upmap buiten de webroot, session-cookie-flags en toont `TRUSTED_PROXY_IPS`; exit-code 0 = alles ok, 1 = minimaal één controle gefaald.
- **Tests**:
  - `scripts/test_health_alerts.php` uitgebreid met de 2 transport-alerts (21 → 27 checks)
  - Nieuw `scripts/test_security_check.php`: unit-tests voor de checklist (17 checks, incl. negatieve gevallen via temp-mappen)
  - `scripts/api-integration.php` uitgebreid met 5 health-asserts (transportvelden + geen `https_disabled`-alert op loopback-CI) → totaal 172 checks
  - `assets/health.ts`: `HealthData`-interface uitgebreid met de transportvelden (de alerts zelf renderen al generiek)

### 1.10.4 - Back-up-alerting + periodieke restore-test
- **Nieuw** `api/backup-status.php`: leest alleen het bestandssysteem (geen DB) en rapporteert `exists`/`latest`/`latest_age_hours`/`size` van het nieuwste `kantoor_dashboard_*`-bestand plus het resultaat van de laatste restore-test (`restore-test.json`). Back-upmap configureerbaar via `BACKUP_DIR`, standaard buiten de webroot (`dirname(__DIR__, 3)/backups`, zelfde locatie als `backup.ps1`/`migrate.php`).
- **API** `api/health.php`: nieuw `backup`-object met ook `last_failed`/`last_failed_at` (laatste mislukte poging uit `app_log`, context `backup`).
- **Alerting** `api/health-alerts.php`: nieuwe drempels — kritiek `no_backup` (geen bestand aanwezig); waarschuwing `stale_backup` (≥ 48 uur oud), `backup_failed` (laatste poging mislukt), `restore_test_failed` / `restore_test_stale` / `restore_test_missing` (periodieke herstelcontrole).
- **Consistentie** `api/backup.php`: gebruikt nu `backupDir()` (back-ups buiten de webroot) i.p.v. een map in de projectroot.
- **Restore-test** `scripts/test_restore.ps1`: `-Schedule` registreert een wekelijkse Task Scheduler-taak (zondag 06:00, `KantoorDashboard_RestoreTest`), `-BackupDir` overschrijft de map, en de uitkomst wordt als `restore-test.json` in de back-upmap vastgelegd (zichtbaar in het Status-scherm). Falen → exit 1.
- **Frontend** `assets/health.ts`: nieuwe "Back-ups"-kaart in het Status-scherm (status, laatste back-up + leeftijd + grootte, laatste mislukte poging, restore-test met badge).
- **Tests**:
  - Nieuw `scripts/test_backup_status.php`: unit-tests voor mapscanning, nieuwste-bestand-selectie, leeftijd/grootte en `restore-test.json`-parsing (16 checks)
  - `scripts/test_health_alerts.php` uitgebreid met de 7 back-upalerts (14 → 21 checks)
  - `scripts/api-integration.php` + `api-integration-setup.php`: CI legt een dummy-back-up aan (temp-map via `BACKUP_DIR`) en controleert het `backup`-object en het uitblijven van `no_backup`
  - `e2e/status.spec.ts`: nieuwe test voor de Back-ups-kaart (5 → 6 tests)

### 1.10.3 - Agenda-export (.ics) van planning-deadlines
- **Nieuw** `assets/ics.ts`: pure RFC 5545-bouwer zonder imports — `buildIcs()` (all-day events via `DTSTART;VALUE=DATE`, stabiele UID `planning-{id}@fisc-account.nl`, CRLF-regels, UTF-8), `escapeIcsText()` (backslash/`;`/`, `/newlines) en `icsStatusFor()` (open/bezig → CONFIRMED, concept/wacht → TENTATIVE, gereed → CANCELLED).
- **Export** `assets/export.ts`: `exportPlanningICS()` bouwt het .ics-bestand uit de huidige (gefilterde) weergave van `store.planningItems`; door het medewerker-filter te kiezen krijg je de agenda per medewerker. Titel = type + klantnaam, beschrijving = notities.
- **UI**: knop "Agenda" in de Planning-toolbar naast "Export" (`index.html` + event-delegatie in `assets/app.ts`); downloadt `agenda-planning-{jaar}.ics`.
- **Tests**: unit-tests voor de ICS-bouwer (`tests/export.test.ts`, 11 tests) + e2e-downloadcheck (`e2e/export-ics.spec.ts` — maakt unieke testklant + item, vangt de download, controleert UID/summary/notities/status).
- **Bugfix in e2e-helper**: planningitem-create geeft `body.data.id` terug (de response van `api/planning.php` nest 'id' onder `data`); de CRUD-spec gebruikte `body.id` — daar ongebruikt, hier wél relevant.

### 1.10.2 - Drempel-alerting in het Status-scherm
- **Backend** `api/health-alerts.php`: nieuwe gedeelde module die op basis van de health-data alerts berekent (constantes in dezelfde file, geen DB-afhankelijkheid → eenvoudig unit-testbaar):
  - Kritiek: database niet bereikbaar, `CREDENTIALS_KEY` ontbreekt
  - Waarschuwing: `APP_DEBUG` aan, openstaande migraties, gemiddelde response-tijd ≥ 1000 ms, traagste verzoek ≥ 5000 ms, per-endpoint gemiddelde ≥ 1000 ms, ≥ 5 openstaande fouten in 24u
- **API** `api/health.php`: levert de berekende `alerts`-array mee (severity `warning`/`critical` + code/title/detail); geen nieuwe tabel of migratie nodig.
- **Frontend** `assets/health.ts`: alerts-sectie bovenaan de Status-modal — kritieke meldingen rood, waarschuwingen amber, bij een gezonde omgeving "Geen waarschuwingen."; styling in `assets/style.css` (`.health-alerts`/`.health-alert`).
- **Tests**:
  - Nieuw `scripts/test_health_alerts.php`: unit-tests voor alle drempels + alert-vorm (12 checks, exit-code zoals `test_totp.php`)
  - `scripts/api-integration.php` uitgebreid met alerts-shape-checks → totaal 163 checks
  - `e2e/status.spec.ts`: nieuwe test dat de alert-sectie rendert en consistent is met de API → totaal 58 e2e-tests

### 1.10.1 - Datumweergave altijd Europees (dd-mm-jjjj)
- **Probleem**: een aantal datumaanduidingen toonde nog het ISO/Amerikaanse formaat (`jjjj-mm-dd` of `jjjj-mm-dd uu:mm:ss`) in plaats van het Nederlandse dd-mm-jjjj.
- **Oplossing**: nieuwe helper `formatDateTimeNL()` in `assets/utils.ts` (dd-mm-jjjj uu:mm); toegepast op alle resterende plekken:
  - Dashboard takenlijst (`assets/dashboard.ts` + `kc-dashboard-panel`): deadline nu dd-mm-jjjj
  - Auditlogboek (`assets/audit.ts` + `kc-audit-log`): datum+tijd nu dd-mm-jjjj uu:mm
  - Status-scherm "Recente fouten" (`assets/health.ts`): datum+tijd nu dd-mm-jjjj uu:mm
  - Status-scherm "Laatste activiteit" (`assets/health.ts`): datum+tijd nu dd-mm-jjjj uu:mm
  - Taakopmerkingen (`assets/components/task-modal.ts`): datum+tijd nu dd-mm-jjjj uu:mm
- **Tests**: unit-tests voor `formatDateTimeNL()` toegevoegd (172 Vitest-tests totaal).

### 1.10.0 - MFA (2FA/TOTP) voor beheerdersaccounts
- **Migratie** `029_mfa.sql`: `users` krijgt `totp_secret` + `totp_enabled`.
- **TOTP-engine** `api/totp.php`: `totpGenerateSecret()`, `totpCurrentCode()`, `totpVerify()` (SHA1, 6 cijfers, 30s-venster met ±1 tolerantie), `totpUri()` (issuer "Fisc-Account").
- **Login-flow** `api/login.php`: beheerders met 2FA aan krijgen `mfaRequired` + `mfaToken`; stap 2 valideert de code en start pas daarna de sessie. Nieuwe beheerders zonder 2FA kunnen eenmalig enrol (stap 1 → secret, stap 2 → activeren) tijdens het eerste inloggen.
- **Self-service** `api/mfa.php` (alleen beheerder): GET status, POST `generate`/`enable`/`disable` — altijd met geldige TOTP-code voor mutaties, audit-logging via `logAudit()`.
- **Frontend**: `assets/mfa.ts` — instellingen-modal met status, QR-code (qrcode), handmatige sleutel, in-/uitschakelen; `assets/auth.ts` — MFA-stap in het loginmodal.
- **E2E**: `e2e/totp.ts` (TOTP-generator voor tests), `e2e/login.spec.ts` uitgebreid met MFA-login en enroll-flow (unieke testbeheerders + cleanup).
- **Bugs opgelost in deze fase**: CSP blokkeerde de inline `onsubmit="return false"` (index.html) — form-submit wordt nu via `e.preventDefault()` in de click-delegatie van `assets/app.ts` onderschept; de frontend las `data.enabled` i.p.v. de geneste `data`-wrapper van `ok()` → de instellingen-modal toonde "niet ingeschakeld" ondanks `totp_enabled=1`.
- **Tests**: 169 Vitest-tests + 57 Playwright-e2e-tests groen.

### 1.9.21 - Request-logging met timing in de healthcheck
- **Migratie** `028_request_log.sql` voegt `request_log` toe: elke API-request wordt vastgelegd met `user_id`, `method`, `endpoint`, HTTP-status en duur.
- **Logging**: `api/apiRequest.php` registreert een shutdown-handler (`logRequestTiming()`) die direct na `require` start — zo worden ook vroegtijdige exits (rate limit, CSRF, ongeldige JSON) vastgelegd; een ontbrekende tabel breekt de response niet. `request_log` is opgenomen in `cleanupOldRecords()` (90 dagen).
- **Healthcheck**: gedeelde aggregatie `api/request-summary.php`; `api/health.php` levert `requests` mee — totaal 24u, gemiddelde/max duur, per-endpoint (count/gem/max) en de 5 traagste verzoeken.
- **Status-scherm**: nieuwe metriek "API-verzoeken (24u)" en de kaart "Verzoeken (1d)" met response-tijden per endpoint en de traagste verzoeken.
- **Tests**: integratiesectie uitgebreid met request-shape-checks; E2E-status-spec controleert de nieuwe metriek én de kaart op data.

### 1.9.20 - Dubbele deadline-melding + E2E voor Status
- **Probleem**: "1 taak verlopen!" verscheen twee keer bij inloggen. `checkDeadlines()` toont de melding bij login én de SSE-verbinding stuurt direct daarna dezelfde notificatie (de server deed de eerste deadline-check op `$lastDeadlineCheck = 0` direct bij verbinden).
- **Oplossing**: `showNotice()` de-dupliceert identieke toasts — een bestaande toast met dezelfde boodschap wordt vervangen (en de timer gereset) i.p.v. er een tweede naast te zetten. Dit dekt ook andere broncombinaties af.
- **504 in F12**: dev-only artefact van de Vite-proxy ("Outdated Request" tijdens dependency-optimalisatie); treedt niet op in productie (dist).
- **Tests**: nieuwe E2E-suite `e2e/status.spec.ts` (4 tests) — Status-modal-inhoud, actieve-sessies-teller ≥ 1 na login, modulebezoeken stijgen na tab-wissel, en fouten opgelost-markeren/filteren/heropenen via de UI (seed via ongeldige JSON, id via health-API opgezocht). Aangevuld met unit-tests voor de toast-de-duplicatie.

### 1.9.19 - Fouten als opgelost markeren
- **Probleem**: verholpen fouten bleven tot de opschoning zichtbaar in "Recente fouten" onder Status; er was geen onderscheid tussen openstaande en opgeloste fouten.
- **Migratie** `026_app_log_resolved.sql`: `app_log` krijgt `resolved_at` + `resolved_by` en een index op `resolved_at`.
- **API**: nieuw `api/errors.php` (alleen beheerders) — POST `action=resolve|reopen` markeert een foutmelding als opgelost/heropend en legt een audit-entry vast (`error_resolve`/`error_reopen`).
- **Healthcheck**: `api/health.php` levert `resolved_at`/`resolved_by` mee; de tellers Fouten (24u/7d) tellen alleen nog openstaande fouten.
- **Status-scherm**: "Recente fouten" toont per regel een Status-badge (Open/Opgelost) en actieknoppen "Markeer opgelost"/"Heropen" voor beheerders; opgeloste regels worden uitgegrijsd en er is een filter (Alle/Openstaand/Opgelost).
- **Opschoning**: `app_log` opgenomen in `cleanupOldRecords()` (90 dagen bewaartermijn, zoals de rest van het logboek).
- **Actieve sessies kloppend**: de teller "Actieve sessies" groeide op localhost oneindig — elke inlogbeurt voegde een `active_sessions`-rij toe en de opruimstap werd voor localhost overgeslagen (1279 rijen, waarvan 1278 verlopen). Migratie `027_active_sessions_last_activity.sql` voegt `last_activity` toe; `getSessionUser()` registreert nu per request een hartslag, verlopen sessies (> 8 uur) worden bij inloggen opgeruimd (`pruneStaleUserSessions()`), en de Status-teller telt alleen sessies die binnen 8 uur zijn gezien.
- **Tests**: integratiesectie "Fouten markeren" — maakt via een ongeldige-JSON-request een `app_log`-regel aan, markeert als opgelost (200 admin, status-badge zichtbaar), heropent, en controleert 403/401 voor niet-beheerders.

### 1.9.18 - Gebruiksstatistieken (usage metrics)
- **Tracking**: migratie `025_usage_log.sql` voegt `usage_log` toe; `assets/usage.ts` logt elke module- en tabwisseling fire-and-forget naar `POST /api/usage.php` (met 5s-dedupe voor de initiële switchMode→switchTab-cascade en zonder de per-gebruiker rate limit te verbruiken).
- **API**: `api/usage.php` (POST loggen voor elke ingelogde gebruiker, GET-overzicht alleen beheerders) + gedeelde aggregatie `api/usage-summary.php`; `api/health.php` geeft `usage` (7d) mee.
- **Status-scherm**: nieuwe kaart "Gebruik" — modulebezoeken, per module en per medewerker.
- **Opschoning**: `usage_log` opgenomen in `cleanupOldRecords()` (steekproefsgewijs aangeroepen vanuit de POST).
- **Tests**: unit-test `tests/usage.test.ts` + integratiesectie "Usage metrics" (anon → 403 CSRF, 200 medewerker, 403 medewerker-overzicht, 200 beheerder + datashape).
- **Bugfix back-ups**: `mysqldump`-back-ups faalden op Windows/MariaDB met "unknown variable 'defaults-extra-file=…'". Nieuwe gedeelde helper `api/mysqldump.php` gebruikt `--defaults-file` als allereerste optie via `proc_open` (geen cmd.exe-quoting) en controleert de exit-code vóór het migreren. `scripts/migrate.php --backup`, `update.php` en `api/backup.php` gebruiken nu alle drie de helper; een mislukte back-up stopt voortaan de migratie (exit 1).

### 1.9.17 - CLI-migratierunner + deploy-pipeline template
- **CLI-migratierunner** `scripts/migrate.php`: idempotent, werkt zonder webserver. Opties `--dry-run` (alleen tonen), `--backup` (mysqldump buiten webroot via temp `.cnf`), `--env=<pad>` en `--backup-dir`. Exit-code 0 = niets pending / alles gelukt, 1 = fout. Duidelijke melding bij ontbrekende `db_version` (eerst install.php/schema.sql).
- **Deploy-pipeline template** `.github/workflows/deploy.yml`: bouwt de frontend, installeert Composer-runtime-deps en maakt een tarball (incl. `vendor/`, exclusief `.env`/tests). Via SSH worden de bestanden geplaatst en draait daarna automatisch `php scripts/migrate.php --backup` op de server. Gekoppeld aan `workflow_dispatch`; secrets `DEPLOY_HOST`/`DEPLOY_USER`/`DEPLOY_PORT`/`DEPLOY_PATH`/`DEPLOY_SSH_KEY` bepalen het target (nog niet geconfigureerd).
- **Lokaal getest**: v23 → v24 met back-up (exit 0), opnieuw draaien → "up-to-date", lege DB → foutmelding + exit 1.
- **Documentatie**: README en PLAN aangevuld met deploy-richtlijnen en de keuze SSH-route vs. kantoor-LAN.

### 1.9.16 - Healthcheck + foutenlogboek
- **Status-scherm**: nieuwe `api/health.php` (alleen beheerder) geeft een statusoverzicht — DB bereikbaarheid + versie, migratiestatus (schema vs. beschikbare migraties), `CREDENTIALS_KEY` geldig, `APP_DEBUG`-status, fouten 24u/7d + 10 recente uit `app_log`, actieve sessies, laatste audit-activiteit.
- **Foutenlogboek**: migratie `024_app_log.sql` voegt `app_log` toe; `api/log.php` krijgt `logAppError()` (INSERT met fallback, daarna altijd `error_log`). Alle API-endpoint-catches en de centrale handlers in `api/apiRequest.php` (JSON/Throwable) loggen nu naar `app_log`.
- **Frontend**: Status-knop in de header (alleen zichtbaar voor beheerders), Status-modal met statuskaarten, migratiewaarschuwing en recente-fouten-tabel (`assets/health.ts`, `index.html`, `app.ts`, `auth.ts`).
- **Tests**: `scripts/api-integration.php` uitgebreid met health-sectie (401 anon, 403 medewerker, 200 admin + datashape) → totaal 104 checks.

### 1.9.15 - UX: ×-sluitknop in modals + toolbar-actieknoppen gegroepeerd
- **×-knop rechtsboven in elke modal** (behalve login): absolute `.modal-close` in `.modal-content` (CSS) met `data-on="modal-close"` + `data-modal-id`. Centrale afhandeling in `app.ts` via `closeModalById()` — één map voor ×-knop, Escape en klik buiten de modal. Escape sluit nu ook het sjabloon-uploadvenster (was vergeten in de Escape-map).
- **Toolbar overvol**: actieknoppen (Nieuw item / Jaarlijkse generatie / Export, etc.) zitten nu in een eigen `.toolbar-actions`-groep rechts (margin-left:auto) i.p.v. door elkaar tussen zoekveld en filters — toegepast op Planning, Klanten, Toegang en Modellenbank toolbars.

### 1.9.14 - Versie centraal in plaats van hardcoded
- **Enige bron van waarheid**: nieuwe `api/version.php` definieert `APP_VERSION` (1.9.14).
- **API**: `api/app-config.php` serveert `version` aan de frontend.
- **Frontend**: `assets/config.ts` leest `version` en exporteert `APP_VERSION`; de Over-dialog in `index.html` toont de versie dynamisch (was hardcoded "1.9.5" en liep al vanaf 1.9.6 achter).
- **Geen hardcoded versie meer** in de HTML — bij een release alleen `APP_VERSION` in `api/version.php` verhogen.

### 1.9.13 - Rechtsvorm voor organisaties ingevuld + betere herkenning
- **Bulk-update** (migratie `023_fill_legal_form_eenmanszaak.sql`): de 182 organisaties zonder rechtsvorm bleken vrijwel allemaal eenmanszaken (handelsnamen zoals "Beautysalon Krissy", "Stucadoorsbedrijf D. Joosten"). Ze zijn nu op `eenmanszaak` gezet (IB + BTW bij bulkgeneratie); `Stg. Santa Fe Events` is gecorrigeerd naar `stichting`.
- **Resultaat**: 419 organisaties verdeeld als bv 203, eenmanszaak 169, vof 23, maatschap 8, stichting 2, cv 1, cooperatie 1; resterend 12 zonder naam (nog leeg, geen klantnaam in Simplicate).
- **Herkenning uitgebreid** (`api/legal-form.php`): ook `Stg.` → stichting en `Vng.` → vereniging herkend bij nieuwe/gesynchroniseerde klanten.
- **Live preview jaar 2028**: 2434 items voor 407 organisaties (12 naamloze overgeslagen) — IB 201, BTW 405, Jaarrekening 206, Deponering 203 (alleen B.V.), VPB 204.

### 1.9.12 - Beheerdersrol blijft behouden bij gebruikers-import
- `api/import.php` bewaarde bij een herimport de rollen niet: gebruikers werden getruncted en opnieuw ingevoegd met standaardrol 'medewerker', waardoor een handmatig ingestelde beheerder zijn rechten verloor.
- Nu worden bestaande rollen vóór de TRUNCATE opgeslagen en bij het herimporteren hersteld. Handmatige rolkeuzes (beheerder) overleven dus elke sync; de JSON-rol geldt alleen voor gebruikers die nog niet in de database staan.

### 1.9.11 - Rechtsvorm per klant: types in bulkgeneratie kloppend
- **Probleem**: de bulkgeneratie maakte alle aangevinkte types voor élke klant in de groep aan (bijv. aangifte VPB + deponering ook voor niet-BV's). De voorvertoning toonde daardoor onrealistische aantallen.
- **Rechtsvorm-veld**: nieuwe kolom `clients.legal_form` (migratie `022_client_legal_form.sql`). Automatisch gevuld op basis van de klantnaam (B.V., N.V., V.O.F., C.V., Maatschap/Mts., Stichting, Vereniging, Coöperatie/U.A.); onherkenbare organisaties blijven leeg en worden handmatig ingesteld via "Bewerken" bij de klant.
- **Type-regels per rechtsvorm** (`api/legal-form.php`): B.V./N.V. → jaarrekening + deponering + VPB + BTW; eenmanszaak/V.O.F./C.V./maatschap → IB + BTW; stichting/vereniging → alleen jaarrekening; coöperatie → jaarrekening + VPB + BTW. Personen krijgen de aangevinkte types (standaard alleen IB).
- **Generatie & preview**: organisaties zonder bekende rechtsvorm worden overgeslagen, met een duidelijke teller in preview en resultaat ("N organisaties zonder rechtsvorm overgeslagen"). VPB/deponering ontstaan nu alleen bij BV/NV; IB bij VOF/maatschap/CV.
- **Sync**: bij Simplicate-import wordt de rechtsvorm meegenomen (bij bestaande klanten alleen als deze nog leeg is, zodat handmatige keuzes niet overschreven worden).
- **UI**: rechtsvorm-select in de klantmodal (bewerken), badge in de klantenlijst ("rechtsvorm onbekend" als waarschuwing), weergave in klantdetails, en help-tekst van de bulkgeneratie uitgebreid.
- **OpenAPI**: `legal_form` toegevoegd aan Client-schema en create/update.
- **Verificatie**: live preview jaar 2028 → 1588 items voor 237 organisaties (182 zonder rechtsvorm overgeslagen); VPB 204 (= 203 B.V. + 1 coöperatie), deponering 203 (alleen B.V.), IB 32 (V.O.F./maatschap/C.V.).

### 1.9.10 - Bulkgeneratie: toewijzing per klant, voorvertoning en help
- **Toewijzing per klant**: nieuw `assign`-veld op `batch_create` (`client` / `none` / `all`). Standaard (`client`) krijgt elk item de medewerker van zijn klant via `clients.relation_manager` (voornaam-match op `users.name`, met woordgrens). "Niet toegewezen" (`none`) en "alles aan &eacute;&eacute;n medewerker" (`all` + `user_id`) blijven mogelijk. Zo wordt een jaarpakket van honderden items automatisch verdeeld over de accountmanagers i.p.v. aan &eacute;&eacute;n persoon toegewezen.
- **Voorvertoning**: nieuw `batch_preview`-actie in `api/planning.php` (zelfde logica, geen schrijfactie). De modal toont live (debounce 250 ms, bij openen en bij elke wijziging) het aantal items, per type en de toewijzing per medewerker - inclusief het aantal reeds bestaande (over te slaan) items.
- **Help-functie**: "?"-knop naast de modaltitel opent/sluit een uitlegpaneel over toewijzing, standaard-deadlines als "uiterste datum" en het veilig herhaald draaien van de generatie. Nieuw `data-on="toggle-planning-batch-help"` in `app.ts`.
- **Frontend**: `planning.ts` - `batchAssignFromSelect()`, `refreshBatchPreview()`, `scheduleBatchPreview()`, `renderBatchPreview()`; jaarwijziging herberekent nu ook de standaard-deadlines. CSS: `.modal-head`, `.batch-help-toggle`, `.batch-help`, `.batch-preview`.
- **E2E**: cleanup in `e2e/planning-batch.spec.ts` hercheckt nu per id (max 3 passes) zodat een sporadisch falende DELETE geen testdata achterlaat.

### 1.9.9 - Bulkgeneratie jaarpakket
- **Knop "Jaarlijkse generatie"** in de planning-toolbar opent een modal om in een keer het jaarplanningpakket voor alle klanten aan te maken.
- **Modal**: jaar, klantsoort (person/organization), medewerker (optioneel), per type aan/uit + deadline per type (standaard ingevuld). Wisselen van klantsoort herberekent de standaardset (person: IB + BTW; organization: alle 8 types).
- **Backend**: `api/planning.php` POST `action=batch_create` -> `batchCreatePlanning()`: valideert jaar/klantsoort/types/deadlines, skipt bestaande items (client_id + type + jaar), draait in een transactie, logt via `logAudit()`. `planningDefaultDeadline()` centraal voor de standaard-deadlines (jaarrekening 31-05, deponering 31-12, ib 01-05, vpb 01-06, btw-kwartalen 30-04/31-07/31-10/31-01).
- **E2E**: nieuw `e2e/planning-batch.spec.ts` (alleen type 'ib' voor klantsoort person, jaar 2029, eigen cleanup via `page.evaluate` + me.php CSRF-token, skip als er geen klanten zijn).
- **Test count**: 154 -> 156 Vitest tests.

### 1.9.8 - Timeline-groepering in planninglijst
- **Oorzaak**: de lijstview toonde alle planningitems chronologisch door elkaar zonder onderscheid tussen verlopen, komende weken en later.
- **Groepering**: `kc-planning-list` groepeert nu op tijdlijn: Verlopen, Deze week, Deze maand, Later. Grenzen relatief aan vandaag (week = +7 dagen, maand = einde kalendermaand).
- **Weergave**: groepsheader met titel + aantal items (`.p-group-header`, `.p-group-count`) en kleuraccenten per groep; `renderCard` per item binnen de groep; infinite scroll behouden.
- **Tests**: test met relatieve datums toegevoegd aan `tests/planning.test.ts`.

### 1.9.7 - Planningstatus "Wacht op klant"
- **Nieuwe status**: `wacht` toegevoegd na `concept` (op verzoek testers). Volgorde: Open -> Bezig -> Concept -> Wacht op klant -> Gereed.
- **Backend**: `VALID_PLANNING_STATUSES` + `PLANNING_STATUS_LABELS` (label "Wacht op klant", class `p-status-wacht`) in `api/validate.php`.
- **ENUM-migratie**: `api/migrations/021_planning_status_wacht.sql` breidt de ENUM uit naar `('open','bezig','concept','wacht','gereed')`; `schema.sql` bijgewerkt voor nieuwe installaties.
- **CSS**: nieuwe `--wacht` kleur (licht `#319795`, donker `#4fd1c5`); `.p-status-wacht`, `.p-cell-wacht`, `.p-tag-wacht`, `.planning-stat-count.wacht`.
- **Overzichten**: dashboard + dashboard-panel tonen Wacht-teller; planningoverzicht per type/status en jaaroverzicht worst-status chain + type-detail modal hebben Wacht-kolom.
- **Tests**: mock config in `tests/planning.test.ts` uitgebreid.

### 1.9.6 — CI-fixes: phpstan + contract validator
- **phpstan-bug `api/task-templates.php`**: `array_key_exists($body, $f)` stond omgedraaid (moest `array_key_exists($f, $body)` zijn) — geïntroduceerd in 1.9.2. De PUT-update van taaksjablonen zou op runtime een TypeError geven; CI faalde.
- **`scripts/validate_api_contract.py`**: leest bestanden nu expliciet als UTF-8, zodat de contract-validatie ook op Windows (cp1252) lokaal draait. Geen CI-impact (Ubuntu default was al UTF-8), maar lokale `npm run validate:api` werkt nu.

### 1.9.5 — Concept-status: ENUM-migratie fix
- **Bug**: de `status` kolom van `planning_items` was nog `ENUM('open','bezig','gereed')`. Bij het opslaan van "Concept" valideerde de PHP het wél (validate.php was al uitgebreid), maar MySQL truncate de ongeldige ENUM-waarde naar `''` (lege string) → de kaart toonde "· Paul" zonder status.
- **Fix**: migratie `020_planning_status_concept.sql` breidt de ENUM uit naar `('open','bezig','concept','gereed')` en herstelt getrunceerde waarden naar `'open'`. `schema.sql` bijgewerkt voor nieuwe installaties.
- **Data-herstel**: het getroffen item (id 23) is teruggezet naar `concept`.

### 1.9.4 — Nieuwe planningstatus Concept
- **Nieuwe status**: `concept` toegevoegd tussen `bezig` en `gereed` (op verzoek testers). Volgorde: Open → Bezig → Concept → Gereed.
- **Backend**: `VALID_PLANNING_STATUSES` + `PLANNING_STATUS_LABELS` in `api/validate.php`; status-selects (modal + filter) vullen automatisch via app-config.
- **CSS**: nieuwe `--concept` kleur (paars) in licht/donker thema; `.p-status-concept`, `.p-cell-concept`, `.p-tag-concept`, `.planning-stat-count.concept`.
- **Overzichten**: dashboard + dashboard-panel tonen Concept-teller; jaaroverzicht worst-status chain + "Per medewerker" tabel (type-detail modal) hebben Concept-kolom.
- **Tests**: mock config in `tests/planning.test.ts` uitgebreid.

### 1.9.3 — Scroll-fix Klanten- en Planning-tab
- **Oorzaak**: `switchTab()` en `switchMode()` zetten `style.display='block'`, wat de CSS `.view{display:flex}` overschreef. Zonder flex-column kreeg `.view-scroll` (flex:1) geen begrensde hoogte en groeide mee met de inhoud → geen scroll.
- **Fix**: alle views tonen nu als `display:flex` (6 locaties in `assets/app.ts`).
- **Ondersteuning**: `kc-clients-list` en `kc-planning-list` staan nu expliciet op `display:block` (custom elements zijn standaard inline); `.view-scroll > *` ook. `flex-basis:0%` + `min-height:0` geeft een definite hoogte.
- **Structuur**: toolbar, birthday-banner en "Recent bekeken" blijven vast; alleen de kaarten scrollen via `.view-scroll` (overflow-y:auto).
- **customElements guards**: alle 13 Lit components registreren zich alleen als de naam nog niet bestaat (beschermt tegen HMR/dubbele registratie).

### 1.9.2 — Data-integriteit, beveiliging en Modellenbank
- **E2E test dataverlies opgelost**: oorzaak was `cards.first()` in CRUD tests die echte data verwijderde. Nu alle tests eigen `E2E-` prefixede data aanmaken + `afterEach` cleanup via API.
- **Binary logging aangezet**: MySQL `log-bin=mysql-bin`, `binlog_format=ROW`, `expire_logs_days=30` in `C:\xampp\mysql\bin\my.ini`.
- **#3 User ID in audit_log**: migratie 017, `logAudit()` met optionele `userId` parameter, 27 call sites in 13 bestanden bijgewerkt, audit endpoint JOIN met users tabel, frontend "Gebruiker" kolom.
- **#2 Taakopmerkingen**: migratie 018 (`task_comments` tabel), `api/task-comments.php` (GET/POST/DELETE), opmerkingen-thread in taak modal, eigen opmerkingen verwijderen + admin alles.
- **#1 Terugkerende taken**: migratie 019 (`task_templates` tabel), `api/task-templates.php` (CRUD + `clone_year`), "Sjabloon" knop in taak modal, jaarklonering.
- **#8 Deadline-notificaties**: SSE `notifications` event, badge op `#user-dropdown-trigger`, toast bij verlopen/vandaag deadlines.
- **Modellenbank vereenvoudigd**: "Genereren" met variabele substitutie vervangen door directe "Downloaden". Variabelen-badges en generate-modal verwijderd. Upload-flow gesimplificeerd.
- **Bugfix SSE**: `getLastModifier()` referenceerde niet-bestaande `updated_by` kolom → nu correct `user_id`.
- **Templates tabel aangemaakt**: migratie 015 was nooit uitgevoerd, `db_version` bijgewerkt met versies 14-19.

### 1.9.1 — E2E stabiliteit, sessies en localhost hardening
- **SSE sessie-lock fix**: `api/sse.php` geeft na authenticatie direct `session_write_close()` vrij, zodat open SSE-streams andere API-calls niet blokkeren.
- **Local test stabiliteit**: loopback-verkeer (`127.0.0.1` / `::1`) slaat login/API/IP/upload rate-limits over om lokale E2E-runs niet kunstmatig te blokkeren.
- **Parallel login gedrag**: op loopback wordt `removeAllUserSessions()` bij login niet afgedwongen, zodat parallel Playwright workers elkaar niet uitloggen.
- **E2E robuustheid**:
	- `e2e/fixtures.ts`: login helper met retry + expliciete foutmelding.
	- `e2e/crud-credentials.spec.ts`: unieke testdata voor credential-create scenario.
	- `e2e/crud-tasks.spec.ts`: betere selector-scope en skip wanneer klantselectie leeg is.
- **Resultaat**: E2E-suite gestabiliseerd (49 passed, 1 skipped, 0 failed in laatste run).

### 1.9 — Performance, Modellenbank & E2E tests
- **Performance**: lazy loading voor clients-list en planning-list (50 items, load-more bij scroll); debounce 200ms op alle zoekvelden
- **Modellenbank tab**: sjablonen beheren (upload, genereren met variabele substitutie, verwijderen); categorieën; backend API `api/templates.php`; `templates` tabel
- **Composer**: `smalot/pdfparser`, `phpoffice/phpword`, `phpoffice/phpspreadsheet`, `jszip`
- **E2E tests**: 50 Playwright tests (CRUD flows, edge cases, netwerkfouten, langzame connectie)
- **Error boundaries**: globale `window.onerror`/`unhandledrejection` + try/catch in alle Lit component render()
- **Deadline-notificaties**: automatische meldingen bij inloggen
- **CSV-export**: planning en klantenlijst
- **Accessibility**: 38 labels met `for` attributes, keyboard-navigatie
- **UI**: tab volgorde aangepast, h2 uitlijning, filter bar verborgen in templates-modus, IB-dossier uitsluiten checkbox
- **Bugfixes**: klantnummer label, website URL `https://` prepend

### 1.8 — Dashboard, Toegang & Mappenstructuur
- **Dashboard homepage**: standaard startview met "Mijn taken vandaag", verlopen deadlines, aankomende deadlines (7 dagen), verjaardagen, jaarkalender
- **Toegang tab**: beheer van inloggegevens met AES-256-GCM versleuteling; categorieën (Accountancy, Fiscaal, Juridisch, Hosting, Overheid, Software, Overig); gegroepeerde weergave; zoeken; wachtwoord tonen/kopiëren
- **Mappenstructuur tab**: directe mapaanmaak via File System Access API (Chrome/Edge); Zakelijk/Particulier templates; live preview met boomweergave; klantnummer-check op bestaande klanten
- **Document import**: PDF/Word parsing met Smalot PdfParser en PhpOffice PhpWord (verborgen knop, code behouden)
- **Bugfixes**: vendor-pad correctie, multipart/form-data handling in `handleApiRequest`, `catch (\Throwable)` i.p.v. `catch (\Exception)`, TextRun tekst-extractie, `VALID_CATEGORIES` aangevuld

### 1.7 — 3CX Telefonie & API stabiliteit
- **3CX integratie**: `ThreeCX.php` klasse (makeCall, hangUp, getActiveCalls), `call.php` endpoint, bel-icoon in klantdetails + klantenlijst, `call_log` tabel
- **Gebruikersbeheer uitgebreid**: bewerken (naam, rol, 3CX-extensie), `PUT` endpoint in `users.php`
- **Klant contactpersonen**: telefoonveld, `mailto:` e-mail links, verticale weergave met iconen (✉/☎), contactvelden vooringevuld bij bewerken
- **API stabiliteit**: `apiRequest()` refactored — `text()` i.p.v. `json()`, `!res.ok` check, `noRetry` vlag; geen retry bij API-fouten, foutmelding 1× i.p.v. 3×
- **Bugfixes**: `currentUser()` → `requireAuth()` in call.php, deadline hint aangepast (dd-mm-jjj), dubbele type-label verwijderd
- **Test count**: 108 → 142 tests

### 1.6 — Volledige TS-migratie + Security hardening + UI/UX
- **TypeScript migratie**: Alle 15+ bestanden gemigreerd naar `.ts` (strict mode, 0 fouten)
- **Legacy .js verwijderd**: Geen JavaScript bestanden meer in de frontend
- **Security P0-P3**: install.php hernoemd, update.php CSRF, account lockout, API rate limiting, .htaccess bescherming, trusted proxies, backup veiligheid
- **UI/UX**: Focus-visible, touch fallback, loading-state, collapsibele filter bar, dark mode kleuren, scroll-indicator, login polish

### 1.5 — Planning Lit migratie + CSS spacing
- Planning Lit componenten: `kc-planning-list`, `kc-planning-year-grid`, `kc-planning-overview`, `kc-audit-log`, `kc-select-options`
- TypeScript opschoning: `@ts-nocheck` verwijderd, JSDoc types toegevoegd
- API-contract validatie: `scripts/validate_api_contract.py`
- CSS: `.view` kreeg `gap`, `.planning-toolbar` spacing
- Test count: 93 → 108 tests

### 1.4 — PHP opschonen + Lit componenten
- Response helpers (`ok()`/`error()`/`paginated()`) in `apiRequest.php`
- Centrale validatie uitgebreid: `validateEmail()`, `validatePassword()`, `validateExists()`
- Alle 10 endpoint-files gerefactored naar helpers
- Audit logging toegevoegd aan `planning.php`
- PHPStan level 2 → level 5
- Lit component-model (12 componenten)
- Test count: 31 → 108 tests

### 1.3 — Vite + ESM
Vite als dev-server en build tool.  
Alle frontend JS omgezet naar ES modules (`export`/`import`):
- Gedeelde state in `store.js`, API-laag in `api.js`, entry point in `main.js`
- Circulaire dependencies opgelost (auth gebruikt callback, planning gebruikt store)
- `npm run dev` (Vite dev server op poort 5173, proxy naar `/api`)
- `npm run build` (Vite build naar `dist/`, geschikt voor deploy)
- Tests aangepast op ESM-structuur (alle 31 passen)

### 1.2 — Config-consolidatie
Dubbele config verwijderd: frontend haalt validatieregels op via API.  
UI-splitsing: Dossiers/Planning modi met eigen tab-sets.

### 1.1 — Planningmodule
Planninglijst, jaaroverzicht per medewerker, klantbeheer met contactpersonen.

### 1.0 — PHP/MySQL + Auth
Complete rewrite met database, sessie-auth, CSRF, installatie via webformulier, migratiesysteem, API-wrapper, smoke tests.

### 0.9 — JSON-architectuur (initieel)
Oorspronkelijk gebouwd met JSON-bestanden als opslag (`data/tasks.json`, `data/users.json`), file-locking via `flock()`, geen authenticatie, `.htaccess`-beveiliging.  
Volledig herschreven in commit `cdeeff0` naar PHP/MySQL.




## Wijzigingen vandaag (design-system + infrastructuur 2026-10-24)
- Design-systeem Fase 0-3: tokens, primitives (KcButton/KcPill/KcInput/KcSelect/KcTextarea/KcIcon/KcSpinner), KcModal, KcTabs, KcConfirm, toast-service.
- npm audit 0 (vitest 5.0.5, tinypool/esbuild RCE opgelost).
- PHP 8.5.12 + pdo_mysql geverifieerd; DB 71.
- README.md server-sectie + update-server.md toegevoegd.
- planning-overview.ts syntax + formatDateNL toegepast.
