/**
 * WWFT/AMLR Workflow Engine — State Machine
 * Implementeert de juridisch gecorrigeerde workflow conform de gecorrigeerde matrix
 */

import { CddDossier, RiskOverride, ScreeningFinding } from './wwft-domain.js';

/**
 * Workflow State Machine voor WWFT/AMLR Cliëntenonderzoek
 * Volgt de juridisch gecorrigeerde workflow uit de gecorrigeerde matrix
 */

export type WorkflowState = 
  | 'DRAFT'
  | 'SCOPE_CHECK'
  | 'CLIENT_IDENTIFICATION'
  | 'REPRESENTATION'
  | 'UBO_STRUCTURE'
  | 'BUSINESS_RELATIONSHIP'
  | 'SCREENING'
  | 'RISK_FACTORS'
  | 'RISK_ASSESSMENT'
  | 'CDD_MEASURES'
  | 'COMPLETION_CHECK'
  | 'DECISION'
  | 'ONGOING_MONITORING'
  | 'REVIEW'
  | 'COMPLETED'
  | 'REJECTED'
  | 'WITHDRAWN';

export type WorkflowEvent = 
  | 'START_DOSSIER'
  | 'SCOPE_CONFIRMED'
  | 'CLIENT_IDENTIFIED'
  | 'REPRESENTATION_ESTABLISHED'
  | 'UBO_STRUCTURE_COMPLETE'
  | 'BUSINESS_RELATIONSHIP_DEFINED'
  | 'SCREENING_COMPLETED'
  | 'RISK_FACTORS_ASSESSED'
  | 'RISK_PROFILE_DETERMINED'
  | 'CDD_MEASURES_DETERMINED'
  | 'MEASURES_COMPLETED'
  | 'DECISION_MADE'
  | 'MONITORING_STARTED'
  | 'REVIEW_TRIGGERED'
  | 'DOSSIER_COMPLETED'
  | 'DOSSIER_REJECTED'
  | 'DOSSIER_WITHDRAWN'
  | 'REVIEW_TRIGGERED_EVENT'
  | 'CDD_FAILURE_DETECTED'
  | 'MANDATORY_MEASURE_REQUIRED'
  | 'PEP_DETECTED'
  | 'SANCTIONS_POTENTIAL_MATCH'
  | 'SANCTIONS_CONFIRMED'
  | 'ADVERSE_MEDIA_FOUND'
  | 'CDD_FAILURE_DETECTED_EVENT'
  | 'STR_SUSPICION'
  | 'UBO_CANNOT_BE_ESTABLISHED'
  | 'REVIEW_TRIGGERED_EVENT_DRIVEN';

interface StateTransition {
  from: WorkflowState;
  event: WorkflowEvent;
  to: WorkflowState;
  guard?: (dossier: CddDossier) => boolean;
  actions?: string[];
}

const TRANSITIONS: StateTransition[] = [
  { from: 'DRAFT', event: 'START_DOSSIER', to: 'SCOPE_CHECK' },
  { from: 'SCOPE_CHECK', event: 'SCOPE_CONFIRMED', to: 'CLIENT_IDENTIFICATION' },
  { from: 'CLIENT_IDENTIFICATION', event: 'CLIENT_IDENTIFIED', to: 'REPRESENTATION' },
  { from: 'REPRESENTATION', event: 'REPRESENTATION_ESTABLISHED', to: 'UBO_STRUCTURE' },
  { from: 'UBO_STRUCTURE', event: 'UBO_STRUCTURE_COMPLETE', to: 'BUSINESS_RELATIONSHIP' },
  { from: 'BUSINESS_RELATIONSHIP', event: 'BUSINESS_RELATIONSHIP_DEFINED', to: 'SCREENING' },
  { from: 'SCREENING', event: 'SCREENING_COMPLETED', to: 'RISK_FACTORS' },
  { from: 'RISK_FACTORS', event: 'RISK_FACTORS_ASSESSED', to: 'RISK_ASSESSMENT' },
  { from: 'RISK_ASSESSMENT', event: 'RISK_PROFILE_DETERMINED', to: 'CDD_MEASURES' },
  { from: 'CDD_MEASURES', event: 'CDD_MEASURES_DETERMINED', to: 'COMPLETION_CHECK' },
  { from: 'COMPLETION_CHECK', event: 'MEASURES_COMPLETED', to: 'DECISION' },
  { from: 'DECISION', event: 'DECISION_MADE', to: 'ONGOING_MONITORING' },
  { from: 'ONGOING_MONITORING', event: 'REVIEW_TRIGGERED', to: 'REVIEW' },
  { from: 'ONGOING_MONITORING', event: 'DOSSIER_COMPLETED', to: 'COMPLETED' },
  { from: 'DECISION', event: 'DOSSIER_REJECTED', to: 'REJECTED' },
  { from: 'DECISION', event: 'DOSSIER_WITHDRAWN', to: 'WITHDRAWN' },
  { from: 'REVIEW', event: 'REVIEW_TRIGGERED_EVENT', to: 'RISK_FACTORS' },
  { from: 'REVIEW', event: 'DOSSIER_COMPLETED', to: 'COMPLETED' },
  { from: 'ONGOING_MONITORING', event: 'REVIEW_TRIGGERED_EVENT_DRIVEN', to: 'REVIEW' },
  { from: 'RISK_ASSESSMENT', event: 'PEP_DETECTED', to: 'RISK_ASSESSMENT', actions: ['add_mandatory_measure:PEP_MEASURES'] },
  { from: 'SCREENING', event: 'SANCTIONS_POTENTIAL_MATCH', to: 'SCREENING', actions: ['add_screening_finding:POTENTIAL_SANCTIONS_MATCH'] },
  { from: 'SCREENING', event: 'SANCTIONS_CONFIRMED', to: 'SCREENING', actions: ['add_mandatory_measure:SANCTIONS_COMPLIANCE'] },
  { from: 'SCREENING', event: 'ADVERSE_MEDIA_FOUND', to: 'SCREENING', actions: ['add_screening_finding:ADVERSE_MEDIA'] },
  { from: 'UBO_STRUCTURE', event: 'UBO_CANNOT_BE_ESTABLISHED', to: 'UBO_STRUCTURE', actions: ['add_cdd_failure:UBO_CANNOT_BE_ESTABLISHED'] },
  { from: 'SCREENING', event: 'CDD_FAILURE_DETECTED_EVENT', to: 'SCREENING', actions: ['add_cdd_failure'] },
  { from: 'DECISION', event: 'STR_SUSPICION', to: 'DECISION', actions: ['add_suspicion:STR_SUSPICION'] },
];

/**
 * Workflow Engine — State Machine voor WWFT/AMLR workflow
 */
export class WorkflowEngine {
  private currentState: WorkflowState = 'DRAFT';
  private dossierId: number;
  private history: Array<{ state: WorkflowState; event: WorkflowEvent; timestamp: string; actions?: string[] }> = [];
  private eventQueue: WorkflowEvent[] = [];

  constructor(dossierId: number) {
    this.dossierId = dossierId;
    this.currentState = 'DRAFT';
    this.history.push({ state: 'DRAFT', event: 'START_DOSSIER', timestamp: new Date().toISOString() });
  }

  getCurrentState(): WorkflowState {
    return this.currentState;
  }

  getHistory(): Array<{ state: WorkflowState; event: WorkflowEvent; timestamp: string; actions?: string[] }> {
    return [...this.history];
  }

  async dispatch(event: WorkflowEvent, dossierData?: CddDossier): Promise<{ success: boolean; newState: WorkflowState; actions?: string[] }> {
    this.eventQueue.push(event);
    
    while (this.eventQueue.length > 0) {
      const event = this.eventQueue.shift()!;
      const transition = TRANSITIONS.find(t => t.from === this.currentState && t.event === event);
      
      if (!transition) {
        console.warn(`Geen geldige transitie van ${this.currentState} met event ${event}`);
        return { success: false, newState: this.currentState };
      }

      if (transition.guard && dossierData && !transition.guard(dossierData)) {
        console.warn(`Guard mislukt voor transitie ${this.currentState} -> ${transition.to} met event ${event}`);
        return { success: false, newState: this.currentState };
      }

      const actions = transition.actions || [];
      for (const action of actions) {
        await this.executeAction(action, event);
      }

      const oldState = this.currentState;
      this.currentState = transition.to;
      
      this.history.push({
        state: this.currentState,
        event,
        timestamp: new Date().toISOString(),
        actions
      });

      console.log(`Workflow transition: ${oldState} --${event}--> ${this.currentState}`);
    }

    return { success: true, newState: this.currentState };
  }

  private async executeAction(action: string, event: WorkflowEvent): Promise<void> {
    console.log(`Executing action: ${action} for event ${event}`);
  }

  canTransition(event: WorkflowEvent): boolean {
    return TRANSITIONS.some(t => t.from === this.currentState && t.event === event);
  }

  getPossibleEvents(): WorkflowEvent[] {
    return TRANSITIONS
      .filter(t => t.from === this.currentState)
      .map(t => t.event);
  }

  isTerminalState(): boolean {
    return ['COMPLETED', 'REJECTED', 'WITHDRAWN'].includes(this.currentState);
  }

  isInProgress(): boolean {
    return !['DRAFT', 'COMPLETED', 'REJECTED', 'WITHDRAWN'].includes(this.currentState);
  }

  getStateDescription(): string {
    const descriptions: Record<WorkflowState, string> = {
      DRAFT: 'Concept',
      SCOPE_CHECK: 'Scope / Toepasselijkheid controleren',
      CLIENT_IDENTIFICATION: 'Cliëntidentificatie',
      REPRESENTATION: 'Vertegenwoordiging vaststellen',
      UBO_STRUCTURE: 'UBO structuur bepalen',
      BUSINESS_RELATIONSHIP: 'Doel & aard relatie vaststellen',
      SCREENING: 'Screening (PEP, sancties, adverse media)',
      RISK_FACTORS: 'Risicofactoren inventariseren',
      RISK_ASSESSMENT: 'Risicobeoordeling & profieltoekenning',
      CDD_MEASURES: 'CDD-maatregelen bepalen',
      COMPLETION_CHECK: 'Completeness check',
      DECISION: 'Besluitvorming',
      ONGOING_MONITORING: 'Voortdurende monitoring',
      REVIEW: 'Periodieke herbeoordeling',
      COMPLETED: 'Voltooid',
      REJECTED: 'Afgewezen',
      WITHDRAWN: 'Ingetrokken'
    };
    return descriptions[this.currentState] || this.currentState;
  }
}

/**
 * Review Engine — Art. 26 lid 5-6
 *
 * Kantoorbeleid (AFM): de actualisatietermijn volgt de risicoklasse —
 * hoog risico jaarlijks, normaal (midden) risico elke twee jaar, laag risico
 * elke vijf jaar. Onbepaald risico blijft op jaarlijks: zolang de risicoklasse
 * niet is vastgesteld, blijft het korte interval gelden.
 */
export class ReviewEngine {
  private static readonly RISK_PROFILE_INTERVALS = {
    HIGH: 12,
    STANDARD: 24,
    LOW: 60,
    UNDETERMINED: 12
  };

  static calculateNextReviewDate(
    riskProfile: 'LOW' | 'STANDARD' | 'HIGH' | 'UNDETERMINED',
    assessmentDate: string = new Date().toISOString().split('T')[0],
    _internalPolicy?: { maxIntervalMonths?: number; riskProfileIntervals?: Record<string, number> }
  ): string {
    const baseDate = new Date(`${assessmentDate}T00:00:00Z`);
    const months = this.RISK_PROFILE_INTERVALS[riskProfile] || 60;
    // Reken in UTC: met lokale tijd schuift de datum in zomertijd een dag terug
    // (1 maart 00:00 CET is 28 februari in UTC), waardoor de termijn korter
    // wordt dan het beleid voorschrijft.
    const reviewDate = new Date(baseDate);
    reviewDate.setUTCMonth(reviewDate.getUTCMonth() + months);
    reviewDate.setUTCDate(1);
    return reviewDate.toISOString().split('T')[0];
  }

  static shouldTriggerEventDrivenReview(
    event: string,
    _currentRiskProfile: string,
    _lastReviewDate: string
  ): boolean {
    const eventDrivenTriggers = [
      'CLIENT_DATA_CHANGED',
      'UBO_CHANGED',
      'OWNERISHIP_CHANGED',
      'BUSINESS_RELATIONSHIP_CHANGED',
      'PEP_STATUS_CHANGED',
      'SANCTIONS_STATUS_CHANGED',
      'ADVERSE_MEDIA_DETECTED',
      'NEW_SCREENING_FINDING',
      'RISK_PROFILE_CHANGED',
      'REGULATORY_CHANGE',
      'STR_REPORTED',
      'CDD_FAILURE'
    ];

    return eventDrivenTriggers.includes(event);
  }

  static getReviewPolicy(riskProfile: string) {
    return {
      maxIntervalMonths: this.RISK_PROFILE_INTERVALS[riskProfile as keyof typeof this.RISK_PROFILE_INTERVALS] || 60,
      eventDrivenTriggers: [
        'CLIENT_DATA_CHANGED',
        'UBO_CHANGED',
        'OWNERSHIP_CHANGED',
        'BUSINESS_RELATIONSHIP_CHANGED',
        'PEP_STATUS_CHANGED',
        'SANCTIONS_STATUS_CHANGED',
        'ADVERSE_MEDIA_DETECTED',
        'NEW_SCREENING_FINDING',
        'RISK_PROFILE_CHANGED',
        'REGULATORY_CHANGE',
        'STR_REPORTED',
        'CDD_FAILURE'
      ],
      legalBasis: 'AMLR Art. 26 lid 5-6 / Wwft Art. 7'
    };
  }
}

/**
 * Risk Assessment Engine — Transparante, niet-scorende risicobeoordeling
 * PEP (Art. 42) en adverse media (intern beleid) verhogen het profiel NIET
 * automatisch: die leiden tot een verplichte maatregel respectievelijk een
 * interne beoordeling, niet tot een hogere risicoklasse.
 */
export class RiskAssessmentEngine {
  private static readonly HIGH_RISK_FACTORS = ['sanctie', 'toezichthouder', 'sector', 'complex', 'offshore', 'hoogrisicoland'];
  private static readonly MEDIUM_RISK_FACTORS = ['geldintensief', 'grensoverschrijdend', 'niet-eu', 'grensoverschrijdend'];
  private static readonly LOWER_RISK_FACTORS = ['beursgenoteerd', 'overheidsinstantie', 'eenvoudige_structuur'];

  static assess(
    factors: Array<{ code: string; weight: 'hoog' | 'middel' | 'verlagend' }>,
    mandatoryMeasureTriggers: string[] = [],
    screeningFindings: ScreeningFinding[] = []
  ): {
    profile: 'LOW' | 'STANDARD' | 'HIGH' | 'UNDETERMINED';
    reasoning: string;
    factors: string[];
    mandatoryMeasureTriggers: string[];
    overrides: RiskOverride[];
    methodVersion: string;
    reasoning_: string;
  } {
    const factorCodes = factors.map(f => f.code);
    const hasHigh = factorCodes.some(code => this.HIGH_RISK_FACTORS.includes(code));
    const hasMedium = factorCodes.some(code => this.MEDIUM_RISK_FACTORS.includes(code));
    const hasLower = factorCodes.some(code => this.LOWER_RISK_FACTORS.includes(code));
    const hasMandatoryMeasureTriggers = mandatoryMeasureTriggers.length > 0 || screeningFindings.some(f => f.type === 'CONFIRMED_SANCTIONS_MATCH' || f.type === 'PEP_MATCH');

    let profile: 'LOW' | 'STANDARD' | 'HIGH' | 'UNDETERMINED';
    let reasoning: string;

    if (hasMandatoryMeasureTriggers) {
      // Mandatory measure triggers (PEP, confirmed sanctions) activeren verplichte maatregelen (enhanced CDD)
      // MAAR veranderen NIET direct het risicoprofiel — conform Art. 42 (PEP) en intern beleid (adverse media)
    }

    if (hasHigh) {
      profile = 'HIGH';
      reasoning = `Hoog-risico factor(en) aanwezig: ${factors.filter(f => this.HIGH_RISK_FACTORS.includes(f.code)).map(f => f.code).join(', ')}`;
    } else if (hasMedium && !hasLower) {
      profile = 'STANDARD';
      reasoning = `Middel-risico factor(en) aanwezig: ${factors.filter(f => this.MEDIUM_RISK_FACTORS.includes(f.code)).map(f => f.code).join(', ')}`;
    } else if (hasLower && !hasHigh && !hasMedium) {
      profile = 'LOW';
      reasoning = `Verlagende factor(en) aanwezig: ${factors.filter(f => this.LOWER_RISK_FACTORS.includes(f.code)).map(f => f.code).join(', ')}`;
    } else {
      profile = 'STANDARD';
      reasoning = 'Geen dominerende risicofactoren; normaal profiel toegepast';
    }

    const hasSufficientInfo = factorCodes.length > 0 || mandatoryMeasureTriggers.length > 0;
    if (!hasSufficientInfo) {
      return {
        profile: 'UNDETERMINED',
        reasoning: 'Onvoldoende informatie voor risicobeoordeling; aanvullende vragen vereist',
        factors: factorCodes,
        mandatoryMeasureTriggers: [],
        overrides: [],
        methodVersion: '1.0',
        reasoning_: 'Onvoldoende informatie voor risicobeoordeling'
      };
    }

    return {
      profile,
      reasoning,
      factors: factorCodes,
      mandatoryMeasureTriggers: [],
      overrides: [],
      methodVersion: '1.0',
      reasoning_: reasoning
    };
  }
} // end RiskAssessmentEngine

export const workflowEngine = new WorkflowEngine(0);
export const reviewEngine = ReviewEngine;
export const riskAssessmentEngine = RiskAssessmentEngine;
export default WorkflowEngine;

/**
 * Valideer een CDD-faalfout tegen juridische invarianten (Art. 21/57).
 * > UBO_CANNOT_BE_ESTABLISHED vereist gedocumenteerde onderzoeksstappen;
 * > een Art. 21-consequentie is NIET hetzelfde als een STR-melding.
 * Retourneert de lijst van overtredingen (leeg = geldig).
 */
export function validateCddFailure(failure: {
  type: string;
  investigationSteps: unknown[];
  consequence?: string;
}): string[] {
  const violations: string[] = [];
  if (failure.type === 'UBO_CANNOT_BE_ESTABLISHED') {
    if (!Array.isArray(failure.investigationSteps) || failure.investigationSteps.length === 0) {
      violations.push(
        'UBO_CANNOT_BE_ESTABLISHED vereist gedocumenteerde onderzoeksstappen (investigationSteps) conform Art. 57.',
      );
    }
    if (Array.isArray(failure.investigationSteps)) {
      for (const step of failure.investigationSteps) {
        if (step === null || typeof step !== 'object') {
          violations.push('Elke onderzoeksstap moet een object of array zijn met een resultaat (SUCCESS/FAILED/PARTIAL).');
          break;
        }
        const result = (step as { result?: string }).result;
        if (!['SUCCESS', 'FAILED', 'PARTIAL'].includes(result ?? '')) {
          violations.push('Onderzoeksstappen moeten een resultaat (SUCCESS/FAILED/PARTIAL) hebben.');
          break;
        }
      }
    }
  }
  if (failure.type === 'SENIOR_OFFICIAL_DESIGNATED' && failure.consequence === 'BLOCK_RELATIONSHIP') {
    violations.push(
      'SENIOR_OFFICIAL_DESIGNATED (Art. 57) beëindigt de relatie niet; het is een wettelijke uitweg na uitputting van middelen.',
    );
  }
  return violations;
}
