/**
 * Regulatory Context / Ruleset Engine
 * Beheert welke wettelijke regels gelden op basis van datum en regime
 */

import { LegalArticle, RegulatoryContextConfig } from './wwft-domain.js';

/**
 * Centrale ruleset engine voor juridische regime beheer
 */
export class RulesetEngine {
  private static instance: RulesetEngine;
  private config: RegulatoryContextConfig;
  private articlesCache: Map<string, LegalArticle[]> = new Map();

  private constructor() {
    this.config = this.initializeConfig();
  }

  static getInstance(): RulesetEngine {
    if (!RulesetEngine.instance) {
      RulesetEngine.instance = new RulesetEngine();
    }
    return RulesetEngine.instance;
  }

  private initializeConfig(): RegulatoryContextConfig {
    const articles: LegalArticle[] = [
      // CDD Basics
      {
        id: 'AMLR_ART_19',
        regime: 'AMLR',
        articleNumber: 'Art. 19',
        title: 'Application of customer due diligence measures',
        description: 'Bepaalt wanneer CDD-maatregelen moeten worden toegepast: bij aangaan zakelijke relatie, incidentele transacties ≥€10.000, verdenking ML/TF, twijfel over eerder verkregen gegevens, twijfel over identiteit/bevoegdheid',
        effectiveFrom: '2027-07-10',
        status: 'VERIFIED',
        sourceUrl: 'https://eur-lex.europa.eu/eli/reg/2024/1624/oj/eng',
        lastVerifiedAt: '2025-01-15',
        verifiedBy: 'Legal Review'
      },
      {
        id: 'AMLR_ART_20',
        regime: 'AMLR',
        articleNumber: 'Art. 20',
        title: 'Customer due diligence measures',
        description: 'De kern-CDD maatregelen: identificatie, verificatie, vertegenwoordiging, UBO, doel/aard relatie, voortdurende controle',
        effectiveFrom: '2027-07-10',
        status: 'VERIFIED',
        sourceUrl: 'https://eur-lex.europa.eu/eli/reg/2024/1624/oj/eng',
        lastVerifiedAt: '2025-01-15',
        verifiedBy: 'Legal Review'
      },
      {
        id: 'AMLR_ART_22',
        regime: 'AMLR',
        articleNumber: 'Art. 22',
        title: 'Identification and verification of the customer, the beneficial owner and the representative',
        description: 'Identificatie en verificatie van cliënt, vertegenwoordiger en UBO binnen CDD-context',
        effectiveFrom: '2027-07-10',
        status: 'VERIFIED',
        sourceUrl: 'https://eur-lex.europa.eu/eli/reg/2024/1624/oj/eng',
        lastVerifiedAt: '2025-01-15',
        verifiedBy: 'Legal Review'
      },
      {
        id: 'AMLR_ART_23',
        regime: 'AMLR',
        articleNumber: 'Art. 23',
        title: 'Timing of verification',
        description: 'Tijdstip van verificatie: onmiddellijk na vaststelling identiteit, uiterlijk voordat relatie wordt aangegaan/transactie uitgevoerd',
        effectiveFrom: '2027-07-10',
        status: 'VERIFIED',
        sourceUrl: 'https://eur-lex.europa.eu/eli/reg/2024/1624/oj/eng',
        lastVerifiedAt: '2025-01-15',
        verifiedBy: 'Legal Review'
      },
      {
        id: 'AMLR_ART_24',
        regime: 'AMLR',
        articleNumber: 'Art. 24',
        title: 'Discrepancies in beneficial ownership registers',
        description: 'Procedure bij discrepanties tussen UBO-register en eigen onderzoek',
        effectiveFrom: '2027-07-10',
        status: 'VERIFIED',
        sourceUrl: 'https://eur-lex.europa.eu/eli/reg/2024/1624/oj/eng',
        lastVerifiedAt: '2025-01-15',
        verifiedBy: 'Legal Review'
      },
      {
        id: 'AMLR_ART_25',
        regime: 'AMLR',
        articleNumber: 'Art. 25',
        title: 'Information on the purpose and intended nature of the business relationship or occasional transaction',
        description: 'Doel, aard, economische rationale, bron/bestemming middelen, verwachte activiteiten',
        effectiveFrom: '2027-07-10',
        status: 'VERIFIED',
        sourceUrl: 'https://eur-lex.europa.eu/eli/reg/2024/1624/oj/eng',
        lastVerifiedAt: '2025-01-15',
        verifiedBy: 'Legal Review'
      },
      {
        id: 'AMLR_ART_26',
        regime: 'AMLR',
        articleNumber: 'Art. 26',
        title: 'Ongoing monitoring of the business relationship and monitoring of transactions',
        description: 'Voortdurende monitoring, periodieke actualisering (max 1 jaar hoog risico, 5 jaar overige), event-driven updates',
        effectiveFrom: '2027-07-10',
        status: 'VERIFIED',
        sourceUrl: 'https://eur-lex.europa.eu/eli/reg/2024/1624/oj/eng',
        lastVerifiedAt: '2025-01-15',
        verifiedBy: 'Legal Review'
      },
      {
        id: 'AMLR_ART_27',
        regime: 'AMLR',
        articleNumber: 'Art. 27',
        title: 'Temporary measures for customers subject to UN financial sanctions',
        description: 'Tijdelijke maatregelen tussen VN-sanctie en EU-sanctie implementatie',
        effectiveFrom: '2027-07-10',
        status: 'VERIFIED',
        sourceUrl: 'https://eur-lex.europa.eu/eli/reg/2024/1624/oj/eng',
        lastVerifiedAt: '2025-01-15',
        verifiedBy: 'Legal Review'
      },
      {
        id: 'AMLR_ART_33',
        regime: 'AMLR',
        articleNumber: 'Art. 33',
        title: 'Simplified due diligence',
        description: 'Vereenvoudigde CDD bij aantoonbaar lager risico, met voorwaarden (geen twijfel over gegevens, geen verdenking ML/TF, etc.)',
        effectiveFrom: '2027-07-10',
        status: 'VERIFIED',
        sourceUrl: 'https://eur-lex.europa.eu/eli/reg/2024/1624/oj/eng',
        lastVerifiedAt: '2025-01-15',
        verifiedBy: 'Legal Review'
      },
      {
        id: 'AMLR_ART_34',
        regime: 'AMLR',
        articleNumber: 'Art. 34',
        title: 'Enhanced due diligence',
        description: 'Verscherpt cliëntenonderzoek bij hoger risico, dynamisch per trigger (PEP, geografisch, complexe structuur, etc.)',
        effectiveFrom: '2027-07-10',
        status: 'VERIFIED',
        sourceUrl: 'https://eur-lex.europa.eu/eli/reg/2024/1624/oj/eng',
        lastVerifiedAt: '2025-01-15',
        verifiedBy: 'Legal Review'
      },
      {
        id: 'AMLR_ART_42',
        regime: 'AMLR',
        articleNumber: 'Art. 42',
        title: 'Specific provisions regarding politically exposed persons',
        description: 'PEP: enhanced CDD verplicht, senior management approval, source of wealth/funds, verscherpte monitoring',
        effectiveFrom: '2027-07-10',
        status: 'VERIFIED',
        sourceUrl: 'https://eur-lex.europa.eu/eli/reg/2024/1624/oj/eng',
        lastVerifiedAt: '2025-01-15',
        verifiedBy: 'Legal Review'
      },
      {
        id: 'AMLR_ART_21',
        regime: 'AMLR',
        articleNumber: 'Art. 21',
        title: 'Cases where customer due diligence cannot be carried out',
        description: 'Geen relatie aangaan, bestaande relatie beëindigen, STR overwegen (Art. 69)',
        effectiveFrom: '2027-07-10',
        status: 'VERIFIED',
        sourceUrl: 'https://eur-lex.europa.eu/eli/reg/2024/1624/oj/eng',
        lastVerifiedAt: '2025-01-15',
        verifiedBy: 'Legal Review'
      },
      {
        id: 'AMLR_ART_69',
        regime: 'AMLR',
        articleNumber: 'Art. 69',
        title: 'Reporting of suspicions',
        description: 'Melding van ongebruikelijke transacties / vermoeden van witwassen/terrorismefinanciering',
        effectiveFrom: '2027-07-10',
        status: 'VERIFIED',
        sourceUrl: 'https://eur-lex.europa.eu/eli/reg/2024/1624/oj/eng',
        lastVerifiedAt: '2025-01-15',
        verifiedBy: 'Legal Review'
      },
      {
        id: 'AMLR_ART_51',
        regime: 'AMLR',
        articleNumber: 'Art. 51',
        title: 'Beneficial ownership transparency - scope and definitions',
        description: 'UBO definitie: natuurlijke persoon met uiteindelijk eigendomsbelang of zeggenschap (25%+ of controle)',
        effectiveFrom: '2027-07-10',
        status: 'VERIFIED',
        sourceUrl: 'https://eur-lex.europa.eu/eli/reg/2024/1624/oj/eng',
        lastVerifiedAt: '2025-01-15',
        verifiedBy: 'Legal Review'
      },
      {
        id: 'AMLR_ART_52',
        regime: 'AMLR',
        articleNumber: 'Art. 52',
        title: 'Ownership interest',
        description: 'Eigendomsbelang ≥ 25% direct of indirect; aandeelhouding, stemrechten, ander eigendomsrecht',
        effectiveFrom: '2027-07-10',
        status: 'VERIFIED',
        sourceUrl: 'https://eur-lex.europa.eu/eli/reg/2024/1624/oj/eng',
        lastVerifiedAt: '2025-01-15',
        verifiedBy: 'Legal Review'
      },
      {
        id: 'AMLR_ART_53',
        regime: 'AMLR',
        articleNumber: 'Art. 53',
        title: 'Control',
        description: 'Controle via stemrechten, machtiging tot benoeming/ontslag bestuur, bevoegdheid om beslissingen te beïnvloeden',
        effectiveFrom: '2027-07-10',
        status: 'VERIFIED',
        sourceUrl: 'https://eur-lex.europa.eu/eli/reg/2024/1624/oj/eng',
        lastVerifiedAt: '2025-01-15',
        verifiedBy: 'Legal Review'
      },
      {
        id: 'AMLR_ART_57',
        regime: 'AMLR',
        articleNumber: 'Art. 57',
        title: 'Senior managing official',
        description: 'Wanneer UBO na alle inspanningen niet vast te stellen: senior managing official benoemen',
        effectiveFrom: '2027-07-10',
        status: 'VERIFIED',
        sourceUrl: 'https://eur-lex.europa.eu/eli/reg/2024/1624/oj/eng',
        lastVerifiedAt: '2025-01-15',
        verifiedBy: 'Legal Review'
      },
      // WWFT artikelen (blijven gelden voorlopig)
      {
        id: 'WWFT_ART_3',
        regime: 'WWFT',
        articleNumber: 'Art. 3',
        title: 'CDD verplichting',
        description: 'CDD verplicht bij nieuwe relatie, incidentele transactie, verdenking, twijfel',
        effectiveFrom: '2023-01-01',
        status: 'VERIFIED',
        sourceUrl: 'https://wetten.overheid.nl/BWBR0024282',
        lastVerifiedAt: '2025-01-15',
        verifiedBy: 'Legal Review'
      },
      {
        id: 'WWFT_ART_8',
        regime: 'WWFT',
        articleNumber: 'Art. 8',
        title: 'Onmogelijk CDD uitvoeren',
        description: 'Geen relatie aangaan, beëindigen, STR overwegen',
        effectiveFrom: '2023-01-01',
        status: 'VERIFIED',
        sourceUrl: 'https://wetten.overheid.nl/BWBR0024282',
        lastVerifiedAt: '2025-01-15',
        verifiedBy: 'Legal Review'
      }
    ];

    // Bouw cache per regime
    const rulesets = new Map<string, LegalArticle[]>();
    const amlrArticles = articles.filter(a => a.regime === 'AMLR');
    const wwftArticles = articles.filter(a => a.regime === 'WWFT');
    rulesets.set('AMLR-2024.1', amlrArticles);
    rulesets.set('WWFT-2023', wwftArticles);

    const pendingLegalReviews = [
      'exacte Nederlandse implementatie Art. 33 (vereenvoudigde CDD criteria)',
      'exacte toepassing Art. 23 (timing verificatie)',
      'procedure Art. 24 (UBO-register discrepanties)',
      'overgangsrecht Wwft → AMLR (lopende dossiers op 10-07-2027)',
      'toepassing reviewtermijnen op bestaande dossiers na 10-07-2027',
      'Nederlandse FIN/FID uitwerking (Art. 22)',
      'exacte implementatie Art. 21 (CDD onmogelijk)',
      'exacte criteria senior managing official Art. 57'
    ];

    return {
      currentFramework: 'WWFT',
      amlrEffectiveDate: '2027-07-10',
      rulesets,
      pendingLegalReviews
    };
  }

  /**
   * Bepaal het toepasselijke regime op basis van beoordelingsdatum
   */
  getApplicableFramework(assessmentDate: string): 'WWFT' | 'AMLR' {
    const amlrDate = new Date(this.config.amlrEffectiveDate);
    const assessment = new Date(assessmentDate);
    return assessment >= amlrDate ? 'AMLR' : 'WWFT';
  }

  /**
   * Haal alle toepasselijke artikelen op voor een gegeven datum
   */
  getApplicableArticles(assessmentDate: string): LegalArticle[] {
    const framework = this.getApplicableFramework(assessmentDate);
    const rulesetKey = `${framework}-${framework === 'AMLR' ? '2024.1' : '2023'}`;
    return this.config.rulesets.get(rulesetKey) || [];
  }

  /**
   * Controleer of een artikel van toepassing is op een gegeven datum
   */
  isArticleApplicable(articleId: string, assessmentDate: string): boolean {
    const article = this.findArticle(articleId);
    if (!article) return false;
    
    const assessment = new Date(assessmentDate);
    const effectiveFrom = new Date(article.effectiveFrom);
    if (assessment < effectiveFrom) return false;
    
    if (article.effectiveUntil) {
      const effectiveUntil = new Date(article.effectiveUntil);
      if (assessment > effectiveUntil) return false;
    }
    
    return article.status === 'VERIFIED';
  }

  /**
   * Haal een specifiek artikel op
   */
  findArticle(articleId: string): LegalArticle | undefined {
    for (const articles of this.config.rulesets.values()) {
      const found = articles.find(a => a.id === articleId);
      if (found) return found;
    }
    return undefined;
  }

  /**
   * Haal alle artikelen voor een regime
   */
  getArticlesByRegime(regime: 'WWFT' | 'AMLR'): LegalArticle[] {
    const key = `${regime}-${regime === 'AMLR' ? '2024.1' : '2023'}`;
    return this.config.rulesets.get(key) || [];
  }

  /**
   * Controleer of een regel onder PENDING_LEGAL_REVIEW valt
   */
  isPendingLegalReview(topic: string): boolean {
    return this.config.pendingLegalReviews.some(p => 
      topic.toLowerCase().includes(p.toLowerCase()) || p.toLowerCase().includes(topic.toLowerCase())
    );
  }

  /**
   * Genereer een RegulatoryContext voor een bepaalde beoordelingsdatum
   */
  createRegulatoryContext(assessmentDate: string = new Date().toISOString().split('T')[0]): {
    context: {
      assessmentDate: string;
      framework: 'WWFT' | 'AMLR';
      applicableRulesetVersion: string;
      transitionRuleVersion?: string;
      applicableArticles: string[];
    };
    pendingReviews: string[];
  } {
    const framework = this.getApplicableFramework(assessmentDate);
    const articles = this.getApplicableArticles(assessmentDate);
    
    return {
      context: {
        assessmentDate,
        framework: this.getApplicableFramework(assessmentDate),
        applicableRulesetVersion: framework === 'AMLR' ? 'AMLR-2024.1' : 'WWFT-2023',
        applicableArticles: articles.map(a => a.id)
      },
      pendingReviews: this.config.pendingLegalReviews
    };
  }

  /**
   * Check of AMLR van toepassing is op een datum
   */
  isAmlrApplicable(date: string): boolean {
    return this.getApplicableFramework(date) === 'AMLR';
  }

  /**
   * Haal de AMLR effective date op
   */
  getAmlrEffectiveDate(): string {
    return this.config.amlrEffectiveDate;
  }
}

export const rulesetEngine = RulesetEngine.getInstance();
export default RulesetEngine;