# WWFT/AMLR - gapnotitie voor de toetsing

**Doel**: destilleren wat dit kantoor **absoluut** moet overnemen of aanpassen om een
BFT-toetsing zonder bevinding/boete te doorstaan. Dit is de korte, prioritaire variant van
[`WWFT-VASTLEGGING-COMPLIANCE.md`](WWFT-VASTLEGGING-COMPLIANCE.md) (daar staat de volledige
technische onderbouwing).

**Status**: opgesteld 9 oktober 2026. **Niet-juridisch**: technische vergelijking, geen
advies en geen complianceverklaring. De Wwft-compliancefunctionaris/het kantoor stelt vast
welke verplichtingen gelden en hoe ze worden ingevuld.

**Implementatiestand 2026-11-12**: P0-2 (incl. vertegenwoordigers-verplichtstelling bij
afronding), P0-2b, P0-3, P1-1, P1-2, P1-3, P2-1, P2-2 en P2-3 zijn vastgelegd (fasen 0-3);
open blijven P0-1 (KRA/risicobeleid als documenten), het intern meldpunt/klokkenluiders
(art. 20a) en de kantoorpunten uit §4. Per item staat de stand erbij.

**Peildatum wetgeving**: AMLR (EU) 2024/1624 is van toepassing vanaf **10 juli 2027**; uitstel
is alleen via een wijzigingsverordening en die is er niet. Tot die datum geldt de **Wwft**.
Het wetsvoorstel Implementatiewet (vervangt de Wwft) is in behandeling (internetconsultatie
gesloten 29-08-2025, Ministerraad akkoord 24-04-2026, RvS-advies 13-08-2026). Plan op
10-07-2027.

---

## 1. Waar BFT in de praktijk op beboet (2024-2026)

Dit is het beste signaal voor prioriteit. De terugkerende overtredingen in gepubliceerde
BFT-besluiten zijn:

| Overtreding | Voorbeelden (gepubliceerd) |
| --- | --- |
| Niet voldaan aan de **monitoringsverplichting** | Cijferadvies Tilburg € 6.500 (18-06-2026); Tepe Consultancy € 4.900 (18-02-2026) |
| **Onvoldoende (verscherpt) cliëntenonderzoek** | idem + SB & Partners € 2.000 (06-02-2025); Administratiekantoor Laak € 1.385 (15-11-2024) |
| Niet (tijdig) voldaan aan de **meldplicht** | Cijferadvies Tilburg; Tepe Consultancy |
| Niet aanleveren van gevorderde **documenten/gegevens** | meerdere lasten onder dwangsom (o.a. SHJ Controlling 18-12-2025) |

Conclusie voor prioriteit: de drie die het vaakst worden opgelegd zijn **monitoring**,
**(verscherpt) cliëntenonderzoek** en **meldplicht**. Daarnaast is de **reconstrueerbaarheid
van het dossier** (kunnen overleggen wat BFT opvraagt) de rode draad: een last onder dwangsom
krijg je al door niet te kunnen laten zien wat je doet.

Nieuwe kaders: BFT-handhavingsbeleid vastgesteld 27-06-2025 (in werking juli 2025); per
01-01-2026 zijn BTWwft en BEH voor de Belastingdienst-sectoren samengegaan in **DFEI** (BFT
blijft toezichthouder voor de vrije beroepsbeoefenaren: accountants, belastingadviseurs,
(salaris)administratiekantoren).

---

## 2. Bronnen (gecontroleerd 9 oktober 2026)

| Bron | Relevantie |
| --- | --- |
| Wwft (wetten.overheid.nl, BWBR0024282) | Bindend nu. Art. 2a-2d (risicobeleid, functies), 3 (cliëntenonderzoek, actueel houden), 4 lid 2 (UBO-uittreksel), 5/10 (derden/overnemen), 6 (vereenvoudigd), 8 en 9 (verscherpt, voorafgaande goedkeuring), 10a-10c (UBO-register, terugmeldplicht), 20a (intern melden), 33 (vastleggen/bewaren), 34a (doelbinding/cliëntinformatie) |
| Algemene leidraad Wwft (Min. Fin./JenV) | Uitleg wetgever |
| Specifieke leidraad BFT 24-10-2024, letter a/b (bureauft.nl, fiu-nederland.nl) | Wat BFT verwacht aan vastlegging en dossiervorming voor belastingadviseurs/administratiekantoren |
| Bijlage 3 Specifieke leidraad BFT | Wetswijzigingen: terugmeldplicht (28-01-2022), art. 4 lid 2 UBO-uittreksel, art. 3 lid 11 actueel houden, art. 9 goedkeuring |
| BFT Handhavingsbeleid 27-06-2025 | Boetetoemeting en instrumenten |
| BFT "Veelgestelde vragen" (bureauft.nl) | Drie vormen cliëntenonderzoek (art. 3/6/8); UBO-register sinds HvJ-EU 22-11-2022 niet zelf raadpleegbaar, sinds 01-08-2024 gewaarmerkt uittreksel via cliënt, terugmeldplicht sinds 01-10-2024 ook op ontvangen uittreksels |
| Verordening (EU) 2024/1624 (AMLR) + 2024/1640 (AMLD6); AMLA-monitor | Vanaf 10-07-2027. Art. 26 lid 2 (actualisatie), 63 lid 3 (UBO-pogingen), 77 (bewaren/ongewijzigd) |
| Wetsvoorstel Implementatiewet (wetgevingskalender WGK027204) | Tijdlijn vervanging Wwft |

---

## 3. Wat absoluut moet (prioritair)

Prioriteit: **P0 = blokkerend** (letterlijke wetsplicht, BFT constateert het direct) /
**P1 = hoog** (terugkerend in boetes) / **P2 = midden** (versterkt aantoonbaarheid).

### P0-1. Kantoorbrede risicoanalyse (KRA) en schriftelijk risicobeleid
- **Eis**: art. 2b en 2c Wwft. BFT: "Een schriftelijk risicobeleid is dus **altijd**
  verplicht"; de risicoanalyse moet aantoonbaar en actueel zijn en op verzoek worden getoond.
- **Nu**: de app heeft alleen de instelling `require_second_review_for_high`. Geen plek voor
  KRA, risicobeleid, versie of actualisatiedatum.
- **Aanpassen**: een (beheerder-only) kantooronderdeel waarin de **KRA**, het **risicobeleid**
  en de **risicobereidheid** worden vastgelegd, met versie, vaststeller, goedkeuringsdatum en
  reviewtermijn. Exporteerbaar/toonbaar als document.
- **Bewijs bij toetsing**: het actuele risicobeleid + KRA, gekoppeld aan de cliëntrisico's in
  de app.

### P0-2. Wettelijke minimumgegevens compleet (art. 33 lid 2)
- **Eis**: voor rechtspersonen: rechtsvorm, **statutaire naam, handelsnaam, adres met
  huisnummer, postcode, plaats van vestiging, land van statutaire zetel**, KvK-nummer en de
  wijze van verificatie. Voor natuurlijke personen: naam, geboortedatum, adres/woonplaats van
  cliënt **én van de vertegenwoordiger**, plus aard/nummer/datum/plaats van het
  identificatiedocument.
- **Nu**: KvK-nummer en rechtsvorm wel; statutaire naam, handelsnaam en volledige
  vestigingsgegevens **niet** (dossier verwijst alleen naar `client_id`). Identificatie is
  goed gedekt in `wwft_identity_verifications`.
- **Aanpassen**: entiteitsgegevens compleet vastleggen (met bron), en de
  identificatie-/verificatiegegevens van cliënt én vertegenwoordiger verplicht stellen voor
  afronding.
- **Aanvullend**: `applicable_articles_json`/`regulatory_context` server-side afleiden
  i.p.v. client-echo (art. 2a/2c-toetsbaarheid).
- **Stand 2026-10-14: vastgelegd** (fasen 0.2, 1.2, 3.2): entiteitsgegevens met bron en gate
  bij rechtspersoon; Simplicate-prefill met verificatie; artikelen server-afgeleid;
  identificatiewijze met risico-interplay. Open restant: vertegenwoordigersgegevens
  verplicht stellen bij afronding.

### P0-2b. UBO-register: uittreksel en terugmelding
- **Eis**: art. 4 lid 2 Wwft (vóór aangaan nieuwe relatie vaststellen of UBO in UBO-register
  staat) en art. 10c (terugmeldplicht bij discrepantie; sancties op niet-nakoming). Sinds
  01-08-2024: gewaarmerkt uittreksel via de cliënt; sinds 01-10-2024 geldt de terugmeldplicht
  ook voor zo ontvangen uittreksels.
- **Nu**: UBO-structuur wordt vastgelegd, maar **niet** of het UBO-register is geraadpleegd,
  of er een discrepantie is en of er is teruggemeld.
- **Aanpassen**: per dossier vastleggen: raadplegings-/uittrekseldatum, bron, uitkomst
  (match/geen registratie/discrepantie), en bij discrepantie de terugmelding (datum, aan KvK).
  Onderdeel van het goedkeuringsgate bij rechtspersonen.
- **Let op**: de UBO-check is een hulpmiddel; eigen onderzoek blijft leidend (uitkomst eigen
  onderzoek vastleggen naast het register).
- **Stand 2026-10-14: vastgelegd** (fase 1.3).

### P0-3. Vorm van het cliëntenonderzoek expliciet vastleggen
- **Eis**: er zijn drie vormen (art. 3 standaard, art. 6 vereenvoudigd, art. 8 verscherpt).
  Het cliëntenonderzoek mag nooit achterwege blijven; alleen de diepgang verschilt.
  Vereenvoudigd mag **alleen bij aantoonbaar laag risico**; verscherpt is verplicht bij o.a.
  hoog-risicoland, PEP en complexe/ongebruikelijk grote transacties, met **voorafgaande
  goedkeuring van het hoger leidinggevend personeel** (art. 8/9).
- **Nu**: de app kent alleen `laag/normaal/hoog` en de risicofactoren; er is geen expliciete
  registratie "vorm cliëntenonderzoek + motivering", geen "vrijstelling Wwft" en geen
  "zeer/sterk verhoogd". PEP-maatregel en senior-goedkeuringsgate bestaan wel.
- **Aanpassen**:
  - Veld **vorm cliëntenonderzoek** met motivering (standaard/vereenvoudigd/verscherpt),
    gekoppeld aan de risicoklasse; vereenvoudigd blokkeren zonder lage risico onderbouwing.
  - Risicoprofiel uitbreiden/koppelen aan de Wwft-categorieën incl. onderscheid
    "vrijstelling/n.v.t." en "sterk verhoogd".
  - Afdwingen dat hoog-risicoland en PEP altijd een **blokkerende maatregel met
    senior-goedkeuring** activeren (nu hoofdzakelijk PEP).
- **Bewijs**: BFT-boetereeks "onvoldoende (verscherpt) cliëntenonderzoek" - dit is de
  belangrijkste dossierinhoudelijke bevinding.
- **Stand 2026-10-14: vastgelegd** (fase 1.4): onderzoeksvorm met motivering, acceptatiebeslissing,
  vereenvoudigd-blokkade zonder lage onderbouwing, verscherpt-verplichting met voorafgaande
  goedkeuring.

### P1-1. Actueel houden en monitoring
- **Eis**: art. 3 lid 10/11 Wwft (gegevens actueel houden; in de genoemde gevallen in elk
  geval) en de **monitoringsverplichting** (voortdurend volgen van het risicoprofiel). Vanaf
  2027: AMLR art. 26 lid 2 (max. 1 jaar hoog risico, max. 5 jaar overig).
- **Nu**: stap 8 + `last_review_date` + afgeleide termijn (1/2/5 jaar). Er is geen expliciete
  "monitoring"/transactieprofielregistratie en geen trigger bij nieuwe indicaties.
- **Aanpassen**: actualisatiemoment én -reden vastleggen, reviewtermijn server-side
  afdwingen, en een plek voor signalen/transactiemonitoring per dossier. Dit is BFT-boete #1.
- **Buiten de app**: het daadwerkelijke transactiemonitoringsproces moet kantoorbeleid hebben.
- **Stand 2026-10-14: vastgelegd** (fase 2.1): actualisatiedatum + reden, monitoringsignalen
  (wat/actie/door wie) met teller, server-afgeleide termijn met HTTP 409 bij afwijking.

### P1-2. Meldplicht compleet vastleggen
- **Eis**: melden van (voorgenomen) ongebruikelijke transacties, **ook bij mislukt
  cliëntenonderzoek of beëindiging van de relatie** (subjectieve indicator); intern anoniem
  melden (art. 20a); vastlegging van de melding zonder meldingsinhoud.
- **Nu**: `wwft_suspicions` legt meldmoment/referentie vast; geen koppeling naar het
  onderliggende feit, en "melding bij mislukt CDD/beëindiging" is geen expliciete route.
- **Aanpassen**: verdenking koppelen aan CDD-fout/bevinding/stap; expliciete vastlegging
  "mislukt cliëntenonderzoek → melding/beëindiging"; intern meldpunt/klokkenluiders
  vastleggen (art. 20a).
- **Stand 2026-10-14: grotendeels vastgelegd** (fase 2.2): aanleiding (`trigger`) met
  koppeling naar CDD-fout/bevinding en directe registratie vanuit een open CDD-punt.
  Open restant: intern meldpunt/klokkenluiders (art. 20a, fase 4).

### P1-3. Bewaarplicht 5 jaar mét wissen
- **Eis**: art. 33 lid 3 (5 jaar, opvraagbaar, toegankelijk) en vanaf 2027 AMLR art. 77
  (ongewijzigd bewaren, daarna persoonsgegevens wissen). BFT vraagt: "voldoen aan de Wwft".
- **Nu**: de termijn is berekenbaar/instelbaar en er is een read-only overzicht; er wordt
  **niets gewist** en bron-subentiteiten worden vervangen (geen onveranderlijke versies).
- **Aanpassen**: gecontroleerde wis-/anonimiseerworkflow na afloop van de termijn,
  vastgesteld archief/purgebeleid, en immutable koppeling van de bewaarde stukken.
- **Stand 2026-10-14: vastgelegd** (fase 2.3): `retention_purge` (dry-run default,
  expliciete bevestiging), `wwft_purge_log` + audit met alleen aantallen; audit trail
  blijft intact. Volledige onveranderlijkheid (art. 77) uitgesteld en gedocumenteerd.

### P2-1. Cliëntenonderzoek door derden / overnemen
- **Eis**: art. 5 lid 1 en art. 10 Wwft - als je steunt op het onderzoek van een andere
  Wwft-instelling of het uitbesteedt, leg je vast waarom dat mag en wie verantwoordelijk is.
- **Nu**: geen veld. **Aanpassen**: registratie derde/overname + onderbouwing.
- **Stand 2026-10-14: vastgelegd** (fase 3.1): type, instelling, datum, motivering
  (verplicht) en verantwoordelijke (optioneel) in `cdd_third_party_json`; `null` = zelf
  uitgevoerd.

### P2-2. Wijze van identificatie en overige bijzonderheden
- **Eis**: identificatie van de cliënt in beginsel **in persoon**; "op afstand" is
  uitzondering bij laag/normaal risico en moet worden onderbouwd. Vastlegging van
  afwijkende verificatie (o.a. hergebruik van een andere professional) met reden.
- **Nu**: vrij tekstveld "Wijze van verificatie". **Aanpassen**: expliciete keuze
  in persoon / op afstand / overgenomen + reden; resterende bijzonderheden (checklist 9)
  als veld.
- **Stand 2026-10-14: vastgelegd** (fase 3.2): `identification_mode` + `mode_reason`;
  afstand alleen bij laag/normaal (server, met dossierrisico), overname vereist een reden;
  bij latere risicoverhoging een signaal in snapshot en UI, geen retro-blokkade.

### P2-3. Cliëntinformatie (art. 34a)
- **Eis**: cliënt informeren over de Wwft-gegevensverzameling. **Nu**: niets vastgelegd.
  **Aanpassen**: datum/tekst dat de informatieverstrekking is gedaan.
- **Stand 2026-10-14: vastgelegd** (fase 3.3): `client_informed_at` + `client_info_method`
  (brief/e-mail/mondeling/anders) met signaal bij ontbreken (soft requirement, bewezen
  niet-blokkerend).

---

## 4. Buiten de applicatie, maar wél toetsbaar

Deze punten kan de app ondersteunen/registreren, maar het bestaan ervan is een
kantoorverplichting. Zonder bewijs hierop zakt een toetsing ook met een perfecte applicatie.

1. **Schriftelijk Wwft-risicobeleid** (art. 2c) en **kantoorbrede risicoanalyse** (art. 2b) -
   altijd verplicht, actueel. (P0-1 raakt dit.)
2. **Aanwijzen verantwoordelijk dagelijks beleidsbepaler** (art. 2d lid 1) als het dagelijks
   beleid door 2+ personen wordt bepaald.
3. **Compliance-/auditfunctie** (art. 2d lid 2/4): alleen "voor zover passend"; praktisch
   verplicht vanaf 50 medewerkers (WOR) of >75% hoogrisicocliënten. Leg vast of, en zo nee
   waarom niet, plus wie de Wwft-taken belegt.
4. **Opleiding/doorlichting** van medewerkers; **klokkenluiders/meldpunt** (art. 20a);
   **VOG** van medewerkers.
5. **Transactiemonitoring** als proces, met vastgelegde afwegingen (ook als niet gemeld -
   "indien van melding wordt afgezien, overwegingen schriftelijk vastleggen").
6. **Sanctiescreening**: BFT krijgt/ heeft toezicht op de Sanctiewet; screening aantoonbaar
   uitvoeren en dateren.

---

## 5. Minimale acceptatiecriteria voor een toetsing

Een dossier is "toetsbaar" als BFT zonder hulp van het kantoor kan vaststellen dat:

- [ ] de KRA en het risicobeleid bestaan, gedateerd en actueel zijn (P0-1);
- [x] van de cliënt de **complete** art. 33-gegevens aanwezig zijn (P0-2: vastgelegd met bron en gate; vertegenwoordigers-verplichtstelling bij afronding geïmplementeerd);
- [x] UBO-registerraadpleging/-uittreksel en een eventuele terugmelding vastliggen (P0-2b);
- [x] de vorm van het cliëntenonderzoek met motivering vastligt, en verscherpt waar vereist
  (hoog-risicoland/PEP), inclusief voorafgaande goedkeuring hoger leidinggevende (P0-3);
- [x] het dossier een datum/reden van laatste actualisatie en de monitoring bevat (P1-1);
- [x] meldingen (incl. mislukt CDD/beëindiging) met metadata vastliggen (P1-2; intern meldpunt art. 20a blijft kantoorwerk);
- [x] de bewaartermijn berekend is en er een wissen/archiveren-workflow is (P1-3: purge met log);
- [ ] het dossier **op te vragen en te reconstrueren** is (audit + export) zonder
  post-hoc invulwerk.

**Wat al goed staat** en als basis mag blijven: de goedkeuringsgate met scheiding van
functies, de vastlegging van CDD-onderzoeksstappen bij een niet-identificeerbare UBO
(art. 3 lid 2 / AMLR art. 63 lid 3), de identificatie-/verificatiemodule, PEP-als-maatregel,
doelbinding rond meldingsinhoud, per-dossier vastlegging van het regime en de toetsbare
audittrail.

---

## 6. Voorgestelde volgorde (stand 2026-10-14: 1–3 uitgevoerd, 4 open)

1. **P0**: KRA + risicobeleid opslaan (P0-1, open: documenten zelf zijn kantoorwerk);
   entiteitsgegevens compleet (P0-2, vastgelegd);
   UBO-register/terugmelding (P0-2b, vastgelegd); vorm-cliëntenonderzoek + hoog-risico/PEP-goedkeuring
   (P0-3, vastgelegd).
2. **P1**: actualisatie/monitoring (P1-1, vastgelegd); meldplicht-compleet (P1-2, vastgelegd
   m.u.v. intern meldpunt); wissen na bewaartermijn
   (P1-3, vastgelegd).
3. **P2**: derden/overname, identificatiewijze, cliëntinformatie (vastgelegd).
4. **Kantoor**: beleid, functies, opleiding, klokkenluiders, VOG, sanctiescreening (§4, open).

## 7. Interpretatievragen - beantwoord

Beantwoord door het kantoor op 10 oktober 2026. Alle vier de vragen zijn af.

1. **Reikwijdte: valt al het werk onder de Wwft?** - **Ja**, het gehele werk valt onder de
   Wwft; de vrijstelling rechtsbijstand speelt hier geen rol. Gevolg: voor
   `rechtspersoon` gelden alle acht onderzoeksstappen, en de volledige reikwijdte van
   art. 9 (voorafgaande goedkeuring) geldt zonder inhoudelijke uitsluiting.
2. **Cliëntdossier wordt apart bijgehouden.** De verplichte gegevens van art. 33 lid 2
   staan in het fysieke dossier. **Besluit: ze worden alsnog in deze app vastgelegd**, in
   gestructureerde velden met een bronverwijzing. **Uitdrukkelijk geen documentupload** in
   deze app: geen gescande uittreksels, geen bijlagen. De app bevat de *gegevens*, niet de
   *documenten*.
3. **Compliance-/auditfunctie (art. 2d): klein kantoor, thans 10 medewerkers. Besluit: de
   directeur vervult de compliancefunctie.** Dat is binnen de evenredigheidsruimte van
   "voor zover passend" (ruim onder de 50- medewerkerdrempel). Te documenteren in het
   kantoorrisicobeleid: wie, hoeveel tijd, welke bevoegdheid, en welke onafhankelijke
   controlemomenten (auditfunctie) er zijn. Zie fase 4.
4. **Risicoklassen: `laag` / `normaal` / `hoog`.** Dit is de standaard in de Nederlandse
   accountancypraktijk en volgt de NBA-richtsnoeren WWFT ("in de praktijk werken
   instellingen vaak met drie categorieën risicoprofielen voor hun cliënten: laag, normaal en
   hoog") en de NOB-handreiking ("standaard cliëntenonderzoek (normaal risico)"). **Besluit:
   de risicoklasse heet `normaal`, niet `standaard`.** Het woord *standaard* hoort
   uitsluitend bij de **vorm** van het cliëntenonderzoek (vereenvoudigd / standaard /
   verscherpt), niet bij het risiconiveau. De intern gebruikte engine-identifiers
   `LOW`/`STANDARD`/`HIGH` blijven ongewijzigd; die zijn taalneutraal en geen dossierwaarde.

> Bij wijziging van Wwft/AMLR-teksten, richtsnoeren of BFT-leidraden moet deze notitie
> opnieuw worden getoetst. De AMLR-eisen gelden pas vanaf 10 juli 2027.
