/**
 * Risk Factors & Mandatory Measures — Implementatie
 * Gescheiden juridische concepten conform gecorrigeerde matrix
 */

import { 
  RiskFactor, 
  MandatoryMeasure, 
  ScreeningFinding, 
  CDDFailure, 
  Suspicion,
  InvestigationStep,
  SanctionsScreeningResult,
  SanctionsMatch
} from './wwft-domain.js';

/**
 * Risk Factor Registry — Beheer van risicofactoren met juridische basis
 */
export class RiskFactorRegistry {
  private static factors: Map<string, RiskFactor> = new Map();

  static {
    // Integriteit
    this.register({
      factorId: 'RF_PEP',
      category: 'CUSTOMER',
      code: 'pep',
      label: 'Klant of UBO is een Politiek Prominent Persoon (PEP)',
      description: 'Klant of UBO is een Politiek Prominent Persoon (PEP) of directe familie/geassocieerde',
      impact: 'HIGHER',
      value: true,
      source: 'SCREENING',
      assessedAt: new Date().toISOString(),
      assessedBy: 0,
      legalBasis: 'AMLR Art. 42',
      version: '1.0'
    });
    this.register({
      factorId: 'RF_SANCTION',
      category: 'CUSTOMER',
      code: 'sanctie',
      label: 'Klant of UBO staat op een sanctielijst',
      description: 'Klant of UBO staat op een sanctielijst (EU, UN, OFAC, NL)',
      impact: 'HIGHER',
      value: true,
      source: 'SCREENING',
      assessedAt: new Date().toISOString(),
      assessedBy: 0,
      legalBasis: 'Sanctiewetten + AMLR Art. 26',
      version: '1.0'
    });
    this.register({
      factorId: 'RF_ADVERSE',
      category: 'CUSTOMER',
      code: 'adverse',
      label: 'Negatieve berichtgeving over klant of betrokken personen',
      description: 'Negatieve berichtgeving over klant of betrokken personen in betrouwbare media',
      impact: 'HIGHER',
      value: true,
      source: 'SCREENING',
      assessedAt: new Date().toISOString(),
      assessedBy: 0,
      legalBasis: 'INTERNAL_POLICY', // Geen AMLR artikel
      version: '1.0'
    });
    this.register({
      factorId: 'RF_TOEZICHT',
      category: 'CUSTOMER',
      code: 'toezichthouder',
      label: 'Eerdere maatregelen van toezichthouder of opsporingsinstanties',
      description: 'Eerdere maatregelen van toezichthouder of opsporingsinstanties tegen klant',
      impact: 'HIGHER',
      value: true,
      source: 'SCREENING',
      assessedAt: new Date().toISOString(),
      assessedBy: 0,
      legalBasis: 'AMLR Art. 26 lid 3',
      version: '1.0'
    });

    // Organisatie
    this.register({
      factorId: 'RF_SECTOR',
      category: 'ORGANIZATION',
      code: 'sector',
      label: 'Activiteit in een hoog-risicosector',
      description: 'Activiteit in een hoog-risicosector (bijv. crypto, kansspelen, contant vastgoed)',
      impact: 'HIGHER',
      value: true,
      source: 'USER',
      assessedAt: new Date().toISOString(),
      assessedBy: 0,
      legalBasis: 'AMLR Art. 34 lid 2',
      version: '1.0'
    });
    this.register({
      factorId: 'RF_COMPLEX',
      category: 'ORGANIZATION',
      code: 'complex',
      label: 'Complexe eigendoms- of zeggenschapsstructuur zonder economische grond',
      description: 'Complexe eigendoms- of zeggenschapsstructuur zonder duidelijke economische grond',
      impact: 'HIGHER',
      value: true,
      source: 'USER',
      assessedAt: new Date().toISOString(),
      assessedBy: 0,
      legalBasis: 'AMLR Art. 34 lid 2',
      version: '1.0'
    });
    this.register({
      factorId: 'RF_OFFSHORE',
      category: 'ORGANIZATION',
      code: 'offshore',
      label: 'Betrokkenheid van offshore of niet-transparante jurisdicties',
      description: 'Betrokkenheid van offshore of niet-transparante jurisdicties in eigendomsstructuur',
      impact: 'HIGHER',
      value: true,
      source: 'USER',
      assessedAt: new Date().toISOString(),
      assessedBy: 0,
      legalBasis: 'AMLR Art. 34 lid 2',
      version: '1.0'
    });
    this.register({
      factorId: 'RF_GELDINTENSIEF',
      category: 'ORGANIZATION',
      code: 'geldintensief',
      label: 'Contant- of geldintensieve bedrijfsvoering',
      description: 'Contant- of geldintensieve bedrijfsvoering met veel contante transacties',
      impact: 'NEUTRAL',
      value: true,
      source: 'USER',
      assessedAt: new Date().toISOString(),
      assessedBy: 0,
      legalBasis: 'AMLR Art. 34 lid 2',
      version: '1.0'
    });
    this.register({
      factorId: 'RF_GRENS',
      category: 'ORGANIZATION',
      code: 'grensoverschrijdend',
      label: 'Veel grensoverschrijdende transacties',
      description: 'Veel grensoverschrijdende transacties zonder duidelijke economische grond',
      impact: 'NEUTRAL',
      value: true,
      source: 'USER',
      assessedAt: new Date().toISOString(),
      assessedBy: 0,
      legalBasis: 'AMLR Art. 34 lid 2',
      version: '1.0'
    });

    // Geografisch
    this.register({
      factorId: 'RF_HOGRISICOLAND',
      category: 'GEOGRAPHY',
      code: 'hoogrisicoland',
      label: 'Betrokkenheid bij een hoog-risicoland of -gebied (FATF-lijst)',
      description: 'Betrokkenheid bij een hoog-risicoland of -gebied volgens FATF-lijst of EU-lijst',
      impact: 'HIGHER',
      value: true,
      source: 'SCREENING',
      assessedAt: new Date().toISOString(),
      assessedBy: 0,
      legalBasis: 'AMLR Art. 30/31',
      version: '1.0'
    });
    this.register({
      factorId: 'RF_NIET_EU',
      category: 'GEOGRAPHY',
      code: 'niet-eu',
      label: 'Eigenaar of UBO woonachtig buiten de EER',
      description: 'Eigenaar of UBO woonachtig buiten de Europese Economische Ruimte',
      impact: 'NEUTRAL',
      value: true,
      source: 'USER',
      assessedAt: new Date().toISOString(),
      assessedBy: 0,
      legalBasis: 'AMLR Art. 31',
      version: '1.0'
    });

    // Verlagend
    this.register({
      factorId: 'RF_BEURS',
      category: 'CUSTOMER',
      code: 'beursgenoteerd',
      label: 'Beursgenoteerde onderneming met verplichte openbaarmaking',
      description: 'Beursgenoteerde onderneming met verplichte openbaarmaking en transparantievereisten',
      impact: 'LOWER',
      value: true,
      source: 'USER',
      assessedAt: new Date().toISOString(),
      assessedBy: 0,
      legalBasis: 'AMLR Art. 33 lid 2',
      version: '1.0'
    });
    this.register({
      factorId: 'RF_OVERHEID',
      category: 'CUSTOMER',
      code: 'overheidsinstantie',
      label: 'Overheidsinstantie in een EU/EER-lidstaat',
      description: 'Overheidsinstantie in een EU/EER-lidstaat met transparante structuur',
      impact: 'LOWER',
      value: true,
      source: 'USER',
      assessedAt: new Date().toISOString(),
      assessedBy: 0,
      legalBasis: 'AMLR Art. 33 lid 2',
      version: '1.0'
    });
    this.register({
      factorId: 'RF_EENVOUDIG',
      category: 'CUSTOMER',
      code: 'eenvoudige_structuur',
      label: 'Eenvoudige structuur: directe eigendom zonder indicatoren',
      description: 'Eenvoudige structuur: directe eigendom zonder indicatoren voor verborgen zeggenschap',
      impact: 'LOWER',
      value: true,
      source: 'USER',
      assessedAt: new Date().toISOString(),
      assessedBy: 0,
      legalBasis: 'AMLR Art. 33 lid 2',
      version: '1.0'
    });
  }

  static register(factor: import('./wwft-domain.js').RiskFactor): void {
    this.factors.set(factor.factorId, factor);
  }

  static get(factorId: string): import('./wwft-domain.js').RiskFactor | undefined {
    return this.factors.get(factorId);
  }

  static getAll(): import('./wwft-domain.js').RiskFactor[] {
    return Array.from(this.factors.values());
  }

  static getByCategory(category: string): import('./wwft-domain.js').RiskFactor[] {
    return Array.from(this.factors.values()).filter(f => f.category === category);
  }

  static getByCode(code: string): import('./wwft-domain.js').RiskFactor | undefined {
    return Array.from(this.factors.values()).find(f => f.code === code);
  }

  static getHighRiskFactors(): import('./wwft-domain.js').RiskFactor[] {
    return Array.from(this.factors.values()).filter(f => f.impact === 'HIGHER');
  }

  static getLowerRiskFactors(): import('./wwft-domain.js').RiskFactor[] {
    return Array.from(this.factors.values()).filter(f => f.impact === 'LOWER');
  }

  static getMediumRiskFactors(): import('./wwft-domain.js').RiskFactor[] {
    return Array.from(this.factors.values()).filter(f => f.impact === 'HIGHER');
  }
}

/**
 * Mandatory Measure Registry — Beheer van wettelijk verplichte maatregelen
 */
export class MandatoryMeasureRegistry {
  private static measures: Map<string, MandatoryMeasure> = new Map();

  static {
    // PEP Measures (Art. 42)
    this.register({
      measureId: 'PEP_ENHANCED_CDD',
      type: 'PEP_MEASURES',
      legalBasis: 'AMLR Art. 42',
      label: 'PEP Enhanced Due Diligence',
      description: 'Senior management approval, source of wealth/funds verification, enhanced ongoing monitoring',
      blocksCompletion: true,
      prohibitsRelationship: false,
      requiresSeniorApproval: true,
      appliesToProfiles: ['LOW', 'STANDARD', 'HIGH', 'UNDETERMINED'],
      requiredActions: [
        'SENIOR_APPROVAL',
        'SOURCE_OF_WEALTH_VERIFICATION',
        'SOURCE_OF_FUNDS_VERIFICATION',
        'ENHANCED_MONITORING',
        'INCREASED_REVIEW_FREQUENCY'
      ],
      completed: false,
      status: 'PENDING'
    });

    // Sancties Compliance
    this.register({
      measureId: 'SANCTIONS_COMPLIANCE',
      type: 'SANCTIONS_COMPLIANCE',
      legalBasis: 'Sanctiewetten + AMLR Art. 26',
      label: 'Sancties Compliance',
      description: 'Sancties screening, compliance procedures, blocking procedures',
      blocksCompletion: true,
      prohibitsRelationship: true,
      requiresSeniorApproval: true,
      appliesToProfiles: ['LOW', 'STANDARD', 'HIGH', 'UNDETERMINED'],
      requiredActions: [
        'SANCTIONS_SCREENING',
        'BLOCKING_PROCEDURES',
        'ESCALATION_TO_COMPLIANCE'
      ],
      completed: false,
      status: 'PENDING'
    });

    // CDD Onmogelijk
    this.register({
      measureId: 'CDD_IMPOSSIBLE',
      type: 'CDD_IMPOSSIBLE',
      legalBasis: 'AMLR Art. 21',
      label: 'CDD Onmogelijk',
      description: 'CDD niet mogelijk uit te voeren: geen relatie, beëindigen, STR overwegen',
      blocksCompletion: true,
      prohibitsRelationship: true,
      requiresSeniorApproval: true,
      appliesToProfiles: ['LOW', 'STANDARD', 'HIGH', 'UNDETERMINED'],
      requiredActions: [
        'BLOCK_RELATIONSHIP',
        'TERMINATE_RELATIONSHIP',
        'CONSIDER_STR'
      ],
      completed: false,
      status: 'PENDING'
    });

    // Enhanced CDD (dynamisch)
    this.register({
      measureId: 'ENHANCED_CDD_GENERIC',
      type: 'ENHANCED_CDD',
      legalBasis: 'AMLR Art. 34',
      label: 'Enhanced CDD (Algemeen)',
      description: 'Verscherpt cliëntenonderzoek bij hoger risico',
      blocksCompletion: true,
      prohibitsRelationship: false,
      requiresSeniorApproval: true,
      appliesToProfiles: ['HIGH'],
      requiredActions: [
        'ADDITIONAL_INFO_CLIENT',
        'SOURCE_OF_WEALTH_VERIFICATION',
        'SOURCE_OF_FUNDS_VERIFICATION',
        'ENHANCED_MONITORING',
        'SENIOR_APPROVAL'
      ],
      completed: false,
      status: 'PENDING'
    });

    // Third Country Measures
    this.register({
      measureId: 'THIRD_COUNTRY_MEASURES',
      type: 'THIRD_COUNTRY_MEASURES',
      legalBasis: 'AMLR Art. 30/31',
      label: 'Derde Landen Maatregelen',
      description: 'Enhanced CDD voor derde landen met tekortkomingen',
      blocksCompletion: true,
      prohibitsRelationship: false,
      requiresSeniorApproval: true,
      appliesToProfiles: ['HIGH'],
      requiredActions: [
        'ADDITIONAL_VERIFICATION',
        'SOURCE_OF_FUNDS_VERIFICATION',
        'ENHANCED_MONITORING'
      ],
      completed: false,
      status: 'PENDING'
    });

    // Correspondent Banking
    this.register({
      measureId: 'CORRESPONDENT_BANKING',
      type: 'CORRESPONDENT_BANKING',
      legalBasis: 'AMLR Art. 36',
      label: 'Correspondent Banking Enhanced CDD',
      description: 'Enhanced CDD voor correspondent banking relaties',
      blocksCompletion: true,
      prohibitsRelationship: false,
      requiresSeniorApproval: true,
      appliesToProfiles: ['HIGH'],
      requiredActions: [
        'ASSESS_RESPONDENT_INSTITUTION',
        'SENIOR_APPROVAL',
        'ENHANCED_MONITORING',
        'DOCUMENT_RESPONSIBILITIES'
      ],
      completed: false,
      status: 'PENDING'
    });

    // Crypto Asset Measures
    this.register({
      measureId: 'CRYPTO_ASSET_MEASURES',
      type: 'CRYPTO_ASSET_MEASURES',
      legalBasis: 'AMLR Art. 37',
      label: 'Crypto-asset Service Provider Enhanced CDD',
      description: 'Enhanced CDD voor crypto-asset dienstverleners',
      blocksCompletion: true,
      prohibitsRelationship: false,
      requiresSeniorApproval: true,
      appliesToProfiles: ['HIGH'],
      requiredActions: [
        'ASSESS_CRYPTO_PROVIDER',
        'SENIOR_APPROVAL',
        'ENHANCED_MONITORING'
      ],
      completed: false,
      status: 'PENDING'
    });
  }

  static register(measure: MandatoryMeasure): void {
    this.measures.set(measure.measureId, measure);
  }

  static get(measureId: string): MandatoryMeasure | undefined {
    return this.measures.get(measureId);
  }

  static getAll(): MandatoryMeasure[] {
    return Array.from(this.measures.values());
  }

  static getByType(type: string): MandatoryMeasure[] {
    return Array.from(this.measures.values()).filter(m => m.type === type);
  }

  static getApplicableMeasures(profile: MandatoryMeasure['appliesToProfiles'][number]): MandatoryMeasure[] {
    return Array.from(this.measures.values()).filter(m => m.appliesToProfiles.includes(profile));
  }
}

/**
 * Screening Finding Registry
 */
export class ScreeningFindingRegistry {
  static createPEPMatch(findingId: string, details: string): ScreeningFinding {
    return {
      findingId,
      type: 'PEP_MATCH',
      screenedAt: new Date().toISOString(),
      screenedBy: 'SYSTEM',
      status: 'CONFIRMED_MATCH',
      details,
      source: 'PEP Database / Screening Provider',
      regulatorySource: 'AMLR',
      legalBasis: 'AMLR Art. 42',
      linkedMandatoryMeasures: ['PEP_ENHANCED_CDD']
    };
  }

  static createPotentialSanctionsMatch(findingId: string, details: string): ScreeningFinding {
    return {
      findingId,
      type: 'POTENTIAL_SANCTIONS_MATCH',
      screenedAt: new Date().toISOString(),
      screenedBy: 'SYSTEM',
      status: 'POTENTIAL_MATCH',
      details,
      source: 'Sanctions Screening Provider',
      regulatorySource: 'WET',
      legalBasis: 'Sanctiewetten + AMLR Art. 26',
      linkedMandatoryMeasures: []
    };
  }

  static createConfirmedSanctionsMatch(findingId: string, details: string): ScreeningFinding {
    return {
      findingId,
      type: 'CONFIRMED_SANCTIONS_MATCH',
      screenedAt: new Date().toISOString(),
      screenedBy: 'SYSTEM',
      status: 'CONFIRMED_MATCH',
      details,
      source: 'Sanctions Screening Provider',
      regulatorySource: 'WET',
      legalBasis: 'Sanctiewetten + AMLR Art. 26',
      linkedMandatoryMeasures: ['SANCTIONS_COMPLIANCE']
    };
  }

  static createFalsePositiveSanctions(findingId: string, details: string): ScreeningFinding {
    return {
      findingId,
      type: 'FALSE_POSITIVE_SANCTIONS',
      screenedAt: new Date().toISOString(),
      screenedBy: 'MANUAL',
      status: 'FALSE_POSITIVE',
      details,
      source: 'Manual Review',
      regulatorySource: 'WET',
      legalBasis: 'Sanctiewetten',
      linkedMandatoryMeasures: []
    };
  }

  static createAdverseMedia(findingId: string, details: string): ScreeningFinding {
    return {
      findingId,
      type: 'ADVERSE_MEDIA',
      screenedAt: new Date().toISOString(),
      screenedBy: 'SYSTEM',
      status: 'REVIEW_REQUIRED',
      details,
      source: 'Adverse Media Database / LexisNexis / Dow Jones',
      regulatorySource: 'INTERNAL_POLICY',  // GEEN AMLR artikel
      legalBasis: undefined,
      linkedMandatoryMeasures: []
    };
  }

  static createWatchlistMatch(findingId: string, details: string): ScreeningFinding {
    return {
      findingId,
      type: 'WATCHLIST_MATCH',
      screenedAt: new Date().toISOString(),
      screenedBy: 'SYSTEM',
      status: 'POTENTIAL_MATCH',
      details,
      source: 'Watchlist Provider',
      regulatorySource: 'GUIDANCE',
      linkedMandatoryMeasures: []
    };
  }

  static createNegativeNews(findingId: string, details: string): ScreeningFinding {
    return {
      findingId,
      type: 'NEGATIVE_NEWS',
      screenedAt: new Date().toISOString(),
      screenedBy: 'SYSTEM',
      status: 'REVIEW_REQUIRED',
      details,
      source: 'News Monitoring',
      regulatorySource: 'INTERNAL_POLICY',
      linkedMandatoryMeasures: []
    };
  }
}

/**
 * CDD Failure Registry (Art. 21)
 */
export class CDDFailureRegistry {
  static createUBONotInvestigated(): CDDFailure {
    return {
      failureId: `CDD_${Date.now()}`,
      type: 'UBO_NOT_INVESTIGATED',
      details: 'UBO-onderzoek nog niet gestart of niet voltooid',
      detectedAt: new Date().toISOString(),
      detectedBy: 0,
      status: 'OPEN',
      investigationSteps: [],
      consequence: 'REQUEST_ADDITIONAL_INFO'
    };
  }

  static createUBOInformationMissing(): CDDFailure {
    return {
      failureId: `CDD_${Date.now()}`,
      type: 'UBO_INFORMATION_MISSING',
      details: 'Informatie over UBO ontbreekt of is onvolledig',
      detectedAt: new Date().toISOString(),
      detectedBy: 0,
      status: 'OPEN',
      investigationSteps: [],
      consequence: 'REQUEST_ADDITIONAL_INFO'
    };
  }

  static createUBOConflictingInformation(): CDDFailure {
    return {
      failureId: `CDD_${Date.now()}`,
      type: 'UBO_CONFLICTING_INFORMATION',
      details: 'Tegenstrijdige informatie over UBO in verschillende bronnen',
      detectedAt: new Date().toISOString(),
      detectedBy: 0,
      status: 'OPEN',
      investigationSteps: [],
      consequence: 'REQUEST_ADDITIONAL_INFO'
    };
  }

  static createUBOCannotBeEstablished(investigationSteps: InvestigationStep[]): CDDFailure {
    return {
      failureId: `CDD_${Date.now()}`,
      type: 'UBO_CANNOT_BE_ESTABLISHED',
      details: 'UBO kan na uitputting van alle redelijke identificatiemiddelen niet worden vastgesteld',
      detectedAt: new Date().toISOString(),
      detectedBy: 0,
      status: 'OPEN',
      investigationSteps,
      consequence: 'BLOCK_RELATIONSHIP' // Art. 21: geen relatie, beëindigen, STR overwegen
    };
  }

  static createSeniorOfficialDesignated(): CDDFailure {
    return {
      failureId: `CDD_${Date.now()}`,
      type: 'SENIOR_OFFICIAL_DESIGNATED',
      details: 'Senior managing official aangewezen conform Art. 57 na uitputting identificatiemiddelen',
      detectedAt: new Date().toISOString(),
      detectedBy: 0,
      status: 'RESOLVED',
      investigationSteps: [],
      consequence: 'REQUEST_ADDITIONAL_INFO',
      resolution: 'Senior managing official aangewezen volgens Art. 57'
    };
  }

  static createIdentityUnverifiable(): CDDFailure {
    return {
      failureId: `CDD_${Date.now()}`,
      type: 'IDENTITY_UNVERIFIABLE',
      details: 'Identiteit van cliënt kan niet worden geverifieerd',
      detectedAt: new Date().toISOString(),
      detectedBy: 0,
      status: 'OPEN',
      investigationSteps: [],
      consequence: 'BLOCK_RELATIONSHIP'
    };
  }

  static createPurposeUnclear(): CDDFailure {
    return {
      failureId: `CDD_${Date.now()}`,
      type: 'PURPOSE_UNCLEAR',
      details: 'Doel en aard van de zakelijke relatie is onduidelijk of onvoldoende gespecificeerd',
      detectedAt: new Date().toISOString(),
      detectedBy: 0,
      status: 'OPEN',
      investigationSteps: [],
      consequence: 'REQUEST_ADDITIONAL_INFO'
    };
  }

  static createDocumentsMissing(): CDDFailure {
    return {
      failureId: `CDD_${Date.now()}`,
      type: 'DOCUMENTS_MISSING',
      details: 'Vereiste identificatiedocumenten of bewijsstukken ontbreken',
      detectedAt: new Date().toISOString(),
      detectedBy: 0,
      status: 'OPEN',
      investigationSteps: [],
      consequence: 'REQUEST_ADDITIONAL_INFO'
    };
  }

  static createClientUncooperative(): CDDFailure {
    return {
      failureId: `CDD_${Date.now()}`,
      type: 'CLIENT_UNCOOPERATIVE',
      details: 'Cliënt weigert medewerking aan CDD-onderzoek',
      detectedAt: new Date().toISOString(),
      detectedBy: 0,
      status: 'OPEN',
      investigationSteps: [],
      consequence: 'BLOCK_RELATIONSHIP'
    };
  }
}

/**
 * Suspicion Registry (STR - Art. 69)
 */
export class SuspicionRegistry {
  static createMLSuspicion(details: string, detectedBy: number): Suspicion {
    return {
      suspicionId: `STR_${Date.now()}`,
      type: 'ML_SUSPICION',
      description: details,
      detectedAt: new Date().toISOString(),
      detectedBy,
      status: 'REPORTED',
      strReportedAt: new Date().toISOString(),
      strReference: `STR-${Date.now()}`,
      legalBasis: 'AMLR Art. 69'
    };
  }

  static createTFSuspicion(details: string, detectedBy: number): Suspicion {
    return {
      suspicionId: `STR_${Date.now()}`,
      type: 'TF_SUSPICION',
      description: details,
      detectedAt: new Date().toISOString(),
      detectedBy,
      status: 'REPORTED',
      strReportedAt: new Date().toISOString(),
      strReference: `STR-${Date.now()}`,
      legalBasis: 'AMLR Art. 69'
    };
  }

  static createUnusualTransaction(details: string, detectedBy: number): Suspicion {
    return {
      suspicionId: `STR_${Date.now()}`,
      type: 'UNUSUAL_TRANSACTION',
      description: details,
      detectedAt: new Date().toISOString(),
      detectedBy,
      status: 'REPORTED',
      strReportedAt: new Date().toISOString(),
      strReference: `STR-${Date.now()}`,
      legalBasis: 'AMLR Art. 69'
    };
  }

  static createStructuring(details: string, detectedBy: number): Suspicion {
    return {
      suspicionId: `STR_${Date.now()}`,
      type: 'STRUCTURING',
      description: details,
      detectedAt: new Date().toISOString(),
      detectedBy,
      status: 'REPORTED',
      strReportedAt: new Date().toISOString(),
      strReference: `STR-${Date.now()}`,
      legalBasis: 'AMLR Art. 69'
    };
  }
}

/**
 * Sanctions Screening Registry
 */
export class SanctionsScreeningRegistry {
  static createNoMatch(screeningId: string): SanctionsScreeningResult {
    return {
      screeningId,
      screenedAt: new Date().toISOString(),
      screenedBy: 'SYSTEM',
      status: 'NO_MATCH',
      matches: [],
      listSources: ['EU', 'UN', 'OFAC', 'NL'],
      reviewedAt: new Date().toISOString(),
      reviewedBy: 0,
    };
  }

  static createPotentialMatch(screeningId: string, matches: SanctionsMatch[]): SanctionsScreeningResult {
    return {
      screeningId,
      screenedAt: new Date().toISOString(),
      screenedBy: 'SYSTEM',
      status: 'POTENTIAL_MATCH',
      matches,
      listSources: ['EU', 'UN', 'OFAC', 'NL'],
      reviewedAt: undefined,
      reviewedBy: undefined,
      resolution: undefined
    };
  }

  static createConfirmedMatch(screeningId: string, matches: SanctionsMatch[]): SanctionsScreeningResult {
    return {
      screeningId,
      screenedAt: new Date().toISOString(),
      screenedBy: 'SYSTEM',
      status: 'CONFIRMED_MATCH',
      matches,
      listSources: ['EU', 'UN', 'OFAC', 'NL'],
      reviewedAt: new Date().toISOString(),
      reviewedBy: 0,
      resolution: 'CONFIRMED_MATCH'
    };
  }

  static createFalsePositive(screeningId: string): SanctionsScreeningResult {
    return {
      screeningId,
      screenedAt: new Date().toISOString(),
      screenedBy: 'MANUAL',
      status: 'FALSE_POSITIVE',
      matches: [],
      listSources: ['EU', 'UN', 'OFAC', 'NL'],
      reviewedAt: new Date().toISOString(),
      reviewedBy: 0,
      resolution: 'FALSE_POSITIVE'
    };
  }
}

export const riskFactorRegistry = {
  get: (id: string) => RiskFactorRegistry.get(id),
  getAll: () => RiskFactorRegistry.getAll(),
  getByCategory: (cat: string) => RiskFactorRegistry.getByCategory(cat),
  getByCode: (code: string) => RiskFactorRegistry.getByCode(code)
};

export const mandatoryMeasureRegistry = MandatoryMeasureRegistry;
export const screeningFindingRegistry = ScreeningFindingRegistry;
export const cddFailureRegistry = CDDFailureRegistry;
export const suspicionRegistry = SuspicionRegistry;
export const sanctionsScreeningRegistry = SanctionsScreeningRegistry;