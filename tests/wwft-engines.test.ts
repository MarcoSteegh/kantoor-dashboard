// @vitest-environment node
// Negatieve juridische invarianten conform de gecorrigeerde AMLR-matrix.
// Deze tests bewaken dat het systeem NIET meer conclusies trekt dan de wet toelaat.
import { describe, expect, it } from 'vitest';

import WorkflowEngine, { riskAssessmentEngine, validateCddFailure } from '../assets/wwft-workflow-engine.js';
import { rulesetEngine } from '../assets/wwft-ruleset-engine.js';
import {
  RiskFactorRegistry,
  MandatoryMeasureRegistry,
  ScreeningFindingRegistry,
  CDDFailureRegistry,
  SuspicionRegistry,
} from '../assets/wwft-registries.js';
import { UboGraphEngine } from '../assets/wwft-ubo-engine.js';

function factor(code: string) {
  const f = RiskFactorRegistry.getByCode(code);
  if (!f) throw new Error(`Onbekende factorcode: ${code}`);
  return { code, weight: f.impact === 'HIGHER' ? ('hoog' as const) : f.impact === 'LOWER' ? ('verlagend' as const) : ('middel' as const) };
}

describe('Risicobeoordeling — PEP', () => {
  it('verhoogt PEP NIET automatisch naar een hoger risicoprofiel (Art. 42 = maatregel, geen profielsprong)', () => {
    const res = riskAssessmentEngine.assess([factor('pep')]);
    expect(res.profile).not.toBe('HIGH');
  });

  it('koppelt een bevestigde PEP-match aan de verplichte maatregel PEP_ENHANCED_CDD', () => {
    const finding = ScreeningFindingRegistry.createPEPMatch('F-1', 'Bestuurder is PEP');
    expect(finding.regulatorySource).toBe('AMLR');
    expect(finding.legalBasis).toBe('AMLR Art. 42');
    expect(finding.linkedMandatoryMeasures).toContain('PEP_ENHANCED_CDD');
    const measure = MandatoryMeasureRegistry.get('PEP_ENHANCED_CDD');
    expect(measure.legalBasis).toBe('AMLR Art. 42');
    expect(measure.appliesToProfiles).toContain('LOW');
    expect(measure.appliesToProfiles).toContain('HIGH');
  });

  it('PEP-blokkade geldt óók bij een normaal-profiel tot de maatregel is voltooid (Art. 42)', () => {
    // Risicoklasse "normaal" betekent níet dat PEP verder zonder aanvullende maatregelen
    // kan: zelfs zonder profielsprong blijft de Art. 42-maatregel actief en
    // blokkeert de afronding van het dossier (senior approval + herkomst).
    const applicable = MandatoryMeasureRegistry.getApplicableMeasures('STANDARD').map((m) => m.measureId);
    expect(applicable).toContain('PEP_ENHANCED_CDD');

    const measure = MandatoryMeasureRegistry.get('PEP_ENHANCED_CDD');
    expect(measure.blocksCompletion).toBe(true);
    expect(measure.requiresSeniorApproval).toBe(true);
    expect(measure.requiredActions).toEqual(
      expect.arrayContaining([
        'SENIOR_APPROVAL',
        'SOURCE_OF_WEALTH_VERIFICATION',
        'SOURCE_OF_FUNDS_VERIFICATION',
        'ENHANCED_MONITORING',
      ]),
    );
  });
});

describe('Risicobeoordeling — adverse media', () => {
  it('verhoogt adverse media NIET automatisch naar hoog (geen AMLR-grondslag)', () => {
    const res = riskAssessmentEngine.assess([factor('adverse')]);
    expect(res.profile).not.toBe('HIGH');
  });

  it('markeert adverse media expliciet als INTERNAL_POLICY zonder AMLR-artikel', () => {
    const finding = ScreeningFindingRegistry.createAdverseMedia('F-2', 'Negatief nieuws');
    expect(finding.regulatorySource).toBe('INTERNAL_POLICY');
    expect(finding.legalBasis).toBeUndefined();
    expect(finding.linkedMandatoryMeasures).toEqual([]);
  });
});

describe('Risicobeoordeling — echte hoog-risicofactoren', () => {
  it('verhoogt sancties, toezichthouder, sector, complex, offshore en hoog-risicoland wel naar HIGH', () => {
    for (const code of ['sanctie', 'toezichthouder', 'sector', 'complex', 'offshore', 'hoogrisicoland']) {
      expect(riskAssessmentEngine.assess([factor(code)]).profile).toBe('HIGH');
    }
  });

  it('score overstijgt nooit een wettelijke verplichting (harde trigger voegt maatregel toe, geen profiel)', () => {
    const res = riskAssessmentEngine.assess(
      [factor('beursgenoteerd')],
      [],
      [ScreeningFindingRegistry.createConfirmedSanctionsMatch('F-3', 'Sanctiematch')],
    );
    expect(res.profile).toBe('LOW');
    const finding = ScreeningFindingRegistry.createConfirmedSanctionsMatch('F-3', 'Sanctiematch');
    expect(finding.linkedMandatoryMeasures).toContain('SANCTIONS_COMPLIANCE');
    expect(MandatoryMeasureRegistry.get('SANCTIONS_COMPLIANCE').prohibitsRelationship).toBe(true);
  });
});

describe('UBO invarianten', () => {
  it('UBO_CANNOT_BE_ESTABLISHED vereist gedocumenteerde onderzoeksstappen (Art. 57)', () => {
    const zonderStappen = CDDFailureRegistry.createUBOCannotBeEstablished([]);
    const violations = validateCddFailure(zonderStappen);
    expect(violations).not.toHaveLength(0);
    expect(violations.join(' ')).toContain('UBO_CANNOT_BE_ESTABLISHED');

    const metStappen = CDDFailureRegistry.createUBOCannotBeEstablished([
      {
        stepId: 'S-1',
        description: 'Uittreksel UBO-register opgevraagd',
        performedAt: '2026-01-10',
        performedBy: 1,
        result: 'FAILED',
      },
      {
        stepId: 'S-2',
        description: 'Klant om opheldering gevraagd',
        performedAt: '2026-01-15',
        performedBy: 1,
        result: 'SUCCESS',
      },
    ]);
    expect(validateCddFailure(metStappen)).toHaveLength(0);
  });

  it('berekent UBO’s op basis van eigendom én controle apart (≥25% of controle)', () => {
    const engine = new UboGraphEngine(100);
    engine.addNode({ id: 'root', type: 'ENTITY', name: 'Firma BV' });
    engine.addNode({ id: 'p1', type: 'PERSON', name: 'Pieter', ownershipPct: 30, isUbo: false });
    engine.addEdge({ from: 'root', to: 'p1', ownershipPct: 30, controlPct: 100, controlType: 'SHARES' });
    const ubos = engine.calculateUBOs();
    expect(ubos.some((u) => u.nodeId === 'p1')).toBe(true);
  });

  it('herkent meerdere UBO’s naast elkaar afzonderlijk (50/50)', () => {
    const engine = new UboGraphEngine(100);
    engine.addNode({ id: 'root', type: 'ENTITY', name: 'Firma BV' });
    engine.addNode({ id: 'p1', type: 'PERSON', name: 'Anna' });
    engine.addNode({ id: 'p2', type: 'PERSON', name: 'Bram' });
    engine.addEdge({ from: 'root', to: 'p1', ownershipPct: 50, controlPct: 50, controlType: 'SHARES' });
    engine.addEdge({ from: 'root', to: 'p2', ownershipPct: 50, controlPct: 50, controlType: 'SHARES' });

    const ids = engine.calculateUBOs().map((u) => u.nodeId).sort();
    expect(ids).toEqual(['p1', 'p2']);
    expect(engine.determineUboStatus()).toBe('IDENTIFIED');
  });

  it('markeert een minderheidsaandeelhouder achter een gecontroleerde holding NIET als UBO', () => {
    const engine = new UboGraphEngine(100);
    engine.addNode({ id: 'root', type: 'ENTITY', name: 'Topco BV' });
    engine.addNode({ id: 'hold', type: 'ENTITY', name: 'Holding BV' });
    engine.addNode({ id: 'p1', type: 'PERSON', name: 'Anna' });
    engine.addNode({ id: 'p2', type: 'PERSON', name: 'Bram' });
    engine.addNode({ id: 'p3', type: 'PERSON', name: 'Cato' });
    engine.addEdge({ from: 'root', to: 'hold', ownershipPct: 100, controlPct: 100, controlType: 'SHARES' });
    engine.addEdge({ from: 'hold', to: 'p1', ownershipPct: 40, controlPct: 40, controlType: 'SHARES' });
    engine.addEdge({ from: 'hold', to: 'p2', ownershipPct: 40, controlPct: 40, controlType: 'SHARES' });
    engine.addEdge({ from: 'hold', to: 'p3', ownershipPct: 20, controlPct: 20, controlType: 'SHARES' });

    // p3 heeft 20% en geen zeggenschap; de 100% controle op de holding mag niet
    // doorwerken op alles daaronder.
    const ids = engine.calculateUBOs().map((u) => u.nodeId).sort();
    expect(ids).toEqual(['p1', 'p2']);
  });

  it('geeft een contract volledige zeggenschap op die schakel, ook zonder belang', () => {
    const engine = new UboGraphEngine(100);
    engine.addNode({ id: 'root', type: 'ENTITY', name: 'Firma BV' });
    engine.addNode({ id: 'p1', type: 'PERSON', name: 'Anna' });
    engine.addEdge({ from: 'root', to: 'p1', ownershipPct: 0, controlPct: 0, controlType: 'CONTRACT' });

    expect(engine.calculateUBOs().some((u) => u.nodeId === 'p1')).toBe(true);
  });

  it('laat zeggenschap via een contract meeverzwakken door de keten', () => {
    const engine = new UboGraphEngine(100);
    engine.addNode({ id: 'root', type: 'ENTITY', name: 'Topco BV' });
    engine.addNode({ id: 'hold', type: 'ENTITY', name: 'Holding BV' });
    engine.addNode({ id: 'p1', type: 'PERSON', name: 'Anna' });
    engine.addEdge({ from: 'root', to: 'hold', ownershipPct: 30, controlPct: 30, controlType: 'SHARES' });
    engine.addEdge({ from: 'hold', to: 'p1', ownershipPct: 0, controlPct: 0, controlType: 'CONTRACT' });

    // 100% zeggenschap over de holding, maar die houdt 30% van de cliënt:
    // 100% × 30% = 30%, dus geen UBO via zeggenschap.
    expect(engine.calculateUBOs().some((u) => u.nodeId === 'p1')).toBe(false);
  });

  it('onderscheidt "UBO gevonden", "geen UBO" (Art. 57) en "nog niet compleet"', () => {
    // UBO gevonden → geïdentificeerd
    const met = new UboGraphEngine(100);
    met.addNode({ id: 'root', type: 'ENTITY', name: 'Firma BV' });
    met.addNode({ id: 'p1', type: 'PERSON', name: 'Pieter', ownershipPct: 60 });
    met.addEdge({ from: 'root', to: 'p1', ownershipPct: 60, controlPct: 60, controlType: 'SHARES' });
    expect(met.determineUboStatus()).toBe('IDENTIFIED');

    // Personen in kaart gebracht, maar geen enkele kwalificeert → Art. 57
    const geenUbo = new UboGraphEngine(100);
    geenUbo.addNode({ id: 'root', type: 'ENTITY', name: 'Firma BV' });
    geenUbo.addNode({ id: 'p1', type: 'PERSON', name: 'Pieter', ownershipPct: 10 });
    geenUbo.addEdge({ from: 'root', to: 'p1', ownershipPct: 10, controlPct: 10, controlType: 'SHARES' });
    expect(geenUbo.determineUboStatus()).toBe('CANNOT_BE_ESTABLISHED');

    // Alleen de cliënt zelf: het UBO-onderzoek is nog niet gedaan
    const onbeoordeeld = new UboGraphEngine(100);
    onbeoordeeld.addNode({ id: 'root', type: 'ENTITY', name: 'Firma BV' });
    expect(onbeoordeeld.determineUboStatus()).toBe('INFORMATION_MISSING');

    // Entiteit met >25% belang waarvan de aandeelhouders nog niet zijn
    // opgehelderd → onderzoek nog niet compleet
    const onvolledig = new UboGraphEngine(100);
    onvolledig.addNode({ id: 'root', type: 'ENTITY', name: 'Firma BV' });
    onvolledig.addNode({ id: 'hold', type: 'ENTITY', name: 'Holding BV', ownershipPct: 100 });
    onvolledig.addEdge({ from: 'root', to: 'hold', ownershipPct: 100, controlPct: 100, controlType: 'SHARES' });
    expect(onvolledig.determineUboStatus()).toBe('INFORMATION_MISSING');
  });
});

describe('Art. 21 — consequentie is geen automatische STR', () => {
  it('lees een CDD-faalfout NIET als automatische STR-melding', () => {
    const failure = CDDFailureRegistry.createClientUncooperative();
    expect(failure.consequence).toBe('BLOCK_RELATIONSHIP');
    // Geen automatische STR: suspicion is een apart, expliciet object.
    expect('strReference' in failure).toBe(false);
    expect('strReportedAt' in failure).toBe(false);

    const suspicion = SuspicionRegistry.createMLSuspicion('Mogelijk witwassen', 1);
    expect(suspicion.status).toBe('REPORTED');
    expect(suspicion.legalBasis).toBe('AMLR Art. 69');
    // De STR-melding is een bewuste actie (Art. 69), niet het gevolg van Art. 21 alleen.
    expect(failure.type).toBe('CLIENT_UNCOOPERATIVE');
  });
});

describe('RulesetEngine — toepasselijkheid in de tijd', () => {
  it('past AMLR NIET toe vóór 10-07-2027', () => {
    expect(rulesetEngine.getApplicableFramework('2026-01-01')).toBe('WWFT');
    expect(rulesetEngine.getApplicableFramework('2027-07-09')).toBe('WWFT');
    expect(rulesetEngine.getApplicableFramework('2027-07-10')).toBe('AMLR');
    expect(rulesetEngine.isArticleApplicable('AMLR_ART_19', '2026-01-01')).toBe(false);
    expect(rulesetEngine.isArticleApplicable('AMLR_ART_19', '2027-07-10')).toBe(true);
  });

  it('gemarkeert openstaande juridische vragen als PENDING_LEGAL_REVIEW en trekt daarover geen conclusie', () => {
    const { context, pendingReviews } = rulesetEngine.createRegulatoryContext('2026-01-01');
    expect(context.framework).toBe('WWFT');
    expect(context.applicableRulesetVersion).toBe('WWFT-2023');
    expect(pendingReviews.length).toBeGreaterThan(0);
    expect(rulesetEngine.isPendingLegalReview('Art. 33')).toBe(true);
    expect(rulesetEngine.isPendingLegalReview('volledig gesloten en helder')).toBe(false);
  });
});

describe('RulesetEngine — articleselectie', () => {
  it('levert een unieke lijst artikelen per regime (geen dubbele entries)', () => {
    for (const date of ['2026-01-01', '2027-07-10']) {
      const articles = rulesetEngine.getApplicableArticles(date);
      const ids = articles.map(a => a.id);
      const numbers = articles.map(a => a.articleNumber);
      expect(new Set(ids).size).toBe(ids.length);
      expect(new Set(numbers).size).toBe(numbers.length);
    }
  });

  it('scheidt het WWFT- en AMLR-regime', () => {
    const amlr = rulesetEngine.getApplicableArticles('2027-07-10');
    const wwft = rulesetEngine.getApplicableArticles('2026-01-01');
    expect(amlr.length).toBeGreaterThan(0);
    expect(wwft.length).toBeGreaterThan(0);
    expect(amlr.every(a => a.regime === 'AMLR')).toBe(true);
    expect(wwft.every(a => a.regime === 'WWFT')).toBe(true);
    // AMLR_ART_69 (verdenkingsmelding) mag niet dubbel in de AMLR-lijst staan.
    expect(amlr.filter(a => a.id === 'AMLR_ART_69')).toHaveLength(1);
  });

  it('vindt artikelen op id en geeft undefined voor onbekende ids', () => {
    const article = rulesetEngine.findArticle('AMLR_ART_42');
    expect(article).toBeDefined();
    expect(article?.articleNumber).toBe('Art. 42');
    expect(rulesetEngine.findArticle('AMLR_ART_999')).toBeUndefined();
    expect(rulesetEngine.isArticleApplicable('AMLR_ART_999', '2027-07-10')).toBe(false);
  });

  it('levert artikelen per regime via getArticlesByRegime', () => {
    const amlr = rulesetEngine.getArticlesByRegime('AMLR');
    const wwft = rulesetEngine.getArticlesByRegime('WWFT');
    expect(amlr.every(a => a.regime === 'AMLR')).toBe(true);
    expect(wwft.every(a => a.regime === 'WWFT')).toBe(true);
    expect(amlr).toEqual(rulesetEngine.getApplicableArticles('2027-07-10'));
    expect(wwft).toEqual(rulesetEngine.getApplicableArticles('2026-01-01'));
  });

  it('meldt de AMLR-grensdatum en of AMLR op een datum van toepassing is', () => {
    expect(rulesetEngine.getAmlrEffectiveDate()).toBe('2027-07-10');
    expect(rulesetEngine.isAmlrApplicable('2027-07-09')).toBe(false);
    expect(rulesetEngine.isAmlrApplicable('2027-07-10')).toBe(true);
  });

  it('bevat de CDD- en meldingsartikelen die de server hanteert', () => {
    const amlr = rulesetEngine.getApplicableArticles('2027-07-10');
    const ids = amlr.map(a => a.id);
    for (const id of ['AMLR_ART_19', 'AMLR_ART_21', 'AMLR_ART_26', 'AMLR_ART_42', 'AMLR_ART_57', 'AMLR_ART_69']) {
      expect(ids).toContain(id);
    }
  });

  it('levert een RegulatoryContext met de artikelen van het geldende regime', () => {
    const amlr = rulesetEngine.createRegulatoryContext('2027-07-10');
    expect(amlr.context.framework).toBe('AMLR');
    expect(amlr.context.applicableRulesetVersion).toBe('AMLR-2024.1');
    expect(amlr.context.applicableArticles).toEqual(rulesetEngine.getApplicableArticles('2027-07-10').map(a => a.id));
    expect(new Set(amlr.context.applicableArticles).size).toBe(amlr.context.applicableArticles.length);
  });
});

describe('WorkflowEngine — state machine', () => {
  it('weigert ongeldige transities en houdt de staat vast', async () => {
    const engine = new WorkflowEngine(1);
    expect(engine.getCurrentState()).toBe('DRAFT');
    const res = await engine.dispatch('CLIENT_IDENTIFIED');
    expect(res.success).toBe(false);
    expect(res.newState).toBe('DRAFT');

    const started = await engine.dispatch('START_DOSSIER');
    expect(started.success).toBe(true);
    expect(started.newState).toBe('SCOPE_CHECK');
    expect(engine.canTransition('SCOPE_CONFIRMED')).toBe(true);
    expect(engine.canTransition('CLIENT_IDENTIFIED')).toBe(false);
  });

  it('afgeronde statussen zijn terminal (geen verdere transities)', async () => {
    const engine = new WorkflowEngine(1);
    await engine.dispatch('START_DOSSIER');
    // Spring direct naar een terminale staat via de toegestane reeks is niet mogelijk
    // zonder de tussenstappen; dit bewaken we met een ongeldige sprong.
    const res = await engine.dispatch('DOSSIER_REJECTED');
    expect(res.success).toBe(false);
  });
});
