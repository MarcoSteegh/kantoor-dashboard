/**
 * UBO Graph Engine — Implementatie van UBO-structuur conform hoofdstuk IV
 * (Wwft art. 1 lid 1 + Uitvoeringsbesluit Wwft 2018; AMLR art. 51-60).
 * Gescheiden beoordeling van eigendom (ownership) en controle (control).
 *
 * De UBO-drempel hangt af van het toepasselijke regime: onder de Wwft is dat
 * een belang van meer dan 25%, onder de AMLR minimaal 25%.
 */

import { UboGap, UboDeterminationStatus } from './wwft-domain.js';
import type { WwftStoredUboStructure, WwftUboEdge, WwftUboNode } from './wwft.js';
import { uboLegalFormGroup, WWFT_UBO_INTEREST_RANK, WWFT_UBO_PSEUDO_ROLE, type UboLegalFormGroup } from './wwft-catalog.js';

/** Toepasselijk wettelijk regime voor de UBO-beoordeling. */
export type UboRegime = 'WWFT' | 'AMLR';

/** UBO-drempel in procenten: 'meer dan' (Wwft) of 'minimaal' (AMLR). */
export function uboOwnershipThreshold(regime: UboRegime): { pct: number; inclusive: boolean } {
  return regime === 'AMLR' ? { pct: 25, inclusive: true } : { pct: 25, inclusive: false };
}

/**
 * Bandbreedtes waarmee een belang wordt weergegeven (KvK). Het onderliggende
 * percentage blijft de bron van waarheid.
 */
export function uboInterestBand(pct: number): string {
  if (pct > 75) return '> 75% tot en met 100%';
  if (pct > 50) return '> 50% tot en met 75%';
  if (pct > 25) return '> 25% tot en met 50%';
  return 'tot en met 25%';
}

export interface UboInterestFinding {
  nodeId: string;
  interest: 'SHAREHOLDING' | 'VOTING' | 'ECONOMIC' | 'ENTITLEMENT' | 'FACTUAL';
  pct: number;
  band: string;
  pseudo: boolean;
}

/**
 * Opgeteld eigendoms-/stemrechtbelang dat in één organisatie binnenkomt. De som
 * kan niet boven 100% uitkomen; blijft die eronder, dan is een deel van het
 * belang (nog) niet aan een houder toegerekend.
 */
export interface UboOwnershipSum {
  nodeId: string;
  name: string;
  total: number;
  incomplete: boolean;
  exceeded: boolean;
  edgeLabels: string[];
}

type UboStructureState = Omit<WwftStoredUboStructure, 'nodes' | 'edges' | 'assessment'> & {
  clientId: number;
  nodes: Map<string, WwftUboNode>;
  edges: Map<string, WwftUboEdge>;
  assessment: NonNullable<WwftStoredUboStructure['assessment']> & {
    lastAssessedAt?: string;
    assessedBy?: number;
  };
};

type UboNodeInput = Pick<WwftUboNode, 'id' | 'type' | 'name'> & Partial<Omit<WwftUboNode, 'id' | 'type' | 'name'>>;
type UboImportData = WwftStoredUboStructure & { clientId?: number };

/** Canonical UBO determinatiestatus — moet exact overeenkomen met UboDeterminationStatus in wwft-domain.ts */
export type CanonicalUboDeterminationStatus = UboDeterminationStatus;

/**
 * UBO Graph Engine — Beheert UBO-structuur als graafmodel
 */
export class UboGraphEngine {
  private structure: UboStructureState;
  private readonly threshold: { pct: number; inclusive: boolean };
  private readonly group: UboLegalFormGroup | null;

  constructor(clientId: number, regime: UboRegime = 'WWFT', legalForm?: string | null) {
    this.threshold = uboOwnershipThreshold(regime);
    this.group = uboLegalFormGroup(legalForm);
    this.structure = {
      clientId,
      nodes: new Map(),
      edges: new Map(),
      rootNodeId: '',
      assessment: {
        uboIdentified: false,
        gaps: [],
        complexStructure: false,
        determinationStatus: 'NOT_INVESTIGATED',
        legalBasis: [],
        lastAssessedAt: new Date().toISOString(),
        assessedBy: 0
      }
    };
  }

  /**
   * Voeg een node toe aan de UBO-graaf. De root is de cliënt zelf en wordt
   * uitsluitend via `setRoot` (of import) gezet; een node wordt nooit
   * automatisch wortel. Zo kan een persoon niet per ongeluk wortel worden.
   */
  addNode(nodeData: UboNodeInput): void {
    const node = {
      id: nodeData.id,
      type: nodeData.type,
      name: nodeData.name,
      identifiers: nodeData.identifiers || [],
      nationality: nodeData.nationality,
      fin: nodeData.fin,
      dateOfBirth: nodeData.dateOfBirth,
      isUbo: nodeData.isUbo || false,
      ownershipPct: nodeData.ownershipPct,
      controlPct: nodeData.controlPct,
      controlType: nodeData.controlType,
      role: nodeData.role,
      dataQuality: nodeData.dataQuality || 'UNVERIFIED',
      legalBasis: nodeData.legalBasis
    };

    this.structure.nodes.set(node.id, node);
  }

  /** Zet expliciet de wortel van de structuur (de cliënt), nooit impliciet. */
  setRoot(nodeId: string): void {
    this.structure.rootNodeId = nodeId;
  }

  /**
   * Voeg een edge (relatie) toe tussen nodes
   */
  addEdge(edge: {
    from: string;
    to: string;
    ownershipPct: number;
    controlPct: number;
    controlType: 'SHARES' | 'VOTING' | 'CONTRACT' | 'OTHER' | 'INDIRECT';
    interest?: WwftUboEdge['interest'];
    evidence?: WwftUboEdge['evidence'];
    legalBasis?: string;
  }): void {
    const edgeId = `${edge.from}->${edge.to}`;
    const edgeData = {
      from: edge.from,
      to: edge.to,
      ownershipPct: edge.ownershipPct,
      controlPct: edge.controlPct,
      controlType: edge.controlType,
      interest: edge.interest,
      evidence: edge.evidence,
      legalBasis: edge.legalBasis
    };

    this.structure.edges.set(edgeId, edgeData);
  }


  /**
   * Bepaal per natuurlijk persoon het eerst geldende belang in de KvK-rangorde
   * en of dat persoon daarmee UBO is. De wortel (de cliënt) is nooit UBO van
   * zichzelf. Is er géén belang ingevuld, dan is er géén UBO op grond van
   * belang; de KvK-sluitpost (bestuurder/vennoot) wordt apart gemarkeerd.
   */
  assessInterests(): UboInterestFinding[] {
    const findings: UboInterestFinding[] = [];
    const rank = this.group ? WWFT_UBO_INTEREST_RANK[this.group] : [];

    for (const [nodeId, node] of this.structure.nodes) {
      if (node.type !== 'PERSON') continue;
      // De cliënt (wortel) kan nooit UBO van zichzelf zijn.
      if (nodeId === this.structure.rootNodeId) continue;

      const paths = this.findOwnershipPaths(this.structure.rootNodeId, nodeId);
      let best: UboInterestFinding | null = null;
      let bestRank = Number.POSITIVE_INFINITY;

      for (const path of paths) {
        // De eigen relatie van de persoon is de laatste schakel; die bepaalt het
        // belangsoort. De keten erboven verzwakt de omvang (doorrekening).
        const last = path[path.length - 1];
        if (!last) continue;
        const interest = this.edgeInterest(last);
        const rankIndex = rank.indexOf(interest);
        if (rankIndex < 0) continue;
        const pct = this.chainPct(path, interest);
        const qualifies = interest === 'FACTUAL'
          ? pct > 50
          : this.meetsThreshold(pct);
        if (!qualifies) continue;
        if (rankIndex < bestRank) {
          bestRank = rankIndex;
          best = {
            nodeId,
            interest,
            pct,
            band: uboInterestBand(pct),
            pseudo: false,
          };
        }
      }

      if (!best) {
        const uboByControl = this.controlUbo(nodeId);
        if (uboByControl) {
          findings.push(uboByControl);
        }
      } else {
        findings.push(best);
      }
    }

    return findings;
  }

  /**
   * Omvang van een belang langs een pad (%). Voor een belang dat op eigendom of
   * een aandelen-/stemrechtrelatie berust telt het eigendomspercentage per
   * schakel; voor feitelijke zeggenschap (bijv. contract) de zeggenschapsfactor.
   */
  private chainPct(path: WwftUboEdge[], interest: UboInterestFinding['interest']): number {
    return path.reduce((acc, e) => {
      const factor = interest === 'FACTUAL'
        ? this.controlFactor(e)
        : this.interestPct(e, interest) / 100;
      return acc * factor;
    }, 1) * 100;
  }

  /** Feitelijke-zeggenschap-grond (>50% langs de keten). */
  private controlUbo(nodeId: string): UboInterestFinding | null {
    const paths = this.findControlPaths(this.structure.rootNodeId, nodeId);
    for (const path of paths) {
      const totalControl = path.reduce((acc, e) => acc * this.controlFactor(e), 1) * 100;
      if (totalControl > 50) {
        return {
          nodeId,
          interest: 'FACTUAL',
          pct: totalControl,
          band: uboInterestBand(totalControl),
          pseudo: false,
        };
      }
    }
    return null;
  }

  private meetsThreshold(pct: number): boolean {
    return this.threshold.inclusive ? pct >= this.threshold.pct : pct > this.threshold.pct;
  }

  private edgeInterest(edge: WwftUboEdge): UboInterestFinding['interest'] {
    if (edge.interest) return edge.interest;
    if (edge.controlType === 'VOTING') return 'VOTING';
    if (edge.controlType === 'SHARES') return 'SHAREHOLDING';
    return 'SHAREHOLDING';
  }

  private interestPct(edge: WwftUboEdge, interest: UboInterestFinding['interest']): number {
    if (interest === 'VOTING') return edge.controlPct || edge.ownershipPct;
    return edge.ownershipPct;
  }

  private nameOf(id: string): string {
    return this.structure.nodes.get(id)?.name ?? id;
  }

  /**
   * Som per organisatie van alle inkomende eigendoms-/stemrechtbelangen. Een
   * aandeelhouderrelatie (SHAREHOLDING, VOTING, ECONOMIC, ENTITLEMENT) telt mee;
   * feitelijke zeggenschap (FACTUAL) is geen percentage van het aandelenkapitaal
   * en telt niet mee. Alleen organisaties (inclusief de cliënt als wortel) komen
   * in aanmerking; natuurlijke personen houden geen belang in zichzelf.
   */
  ownershipSums(): UboOwnershipSum[] {
    const sums: UboOwnershipSum[] = [];

    for (const node of this.structure.nodes.values()) {
      if (node.type === 'PERSON') continue;

      let total = 0;
      const edgeLabels: string[] = [];
      for (const edge of this.structure.edges.values()) {
        // Conventie: `from` is de organisatie, `to` de houder van het belang.
        if (edge.from !== node.id) continue;
        const interest = this.edgeInterest(edge);
        if (interest === 'FACTUAL') continue;
        total += this.interestPct(edge, interest);
        edgeLabels.push(`${this.nameOf(edge.to)} (${this.interestPct(edge, interest)}%)`);
      }

      if (edgeLabels.length === 0) continue;

      const rounded = Math.round(total * 100) / 100;
      sums.push({
        nodeId: node.id,
        name: node.name,
        total: rounded,
        incomplete: rounded < 100,
        exceeded: rounded > 100,
        edgeLabels,
      });
    }

    return sums;
  }

  /** Ondernemingen waarvan het opgetelde belang boven 100% uitkomt: onmogelijk. */
  ownershipSumErrors(): UboOwnershipSum[] {
    return this.ownershipSums().filter((s) => s.exceeded);
  }

  /**
   * Bereken UBO's op basis van het eerst geldende belang en, als geen belang
   * geldt, de KvK-sluitpost (pseudo-UBO). De wortel (cliënt) is nooit UBO.
   */
  calculateUBOs(): Array<{ nodeId: string; isUbo: boolean; reasons: string[]; pseudo: boolean }> {
    const results: Array<{ nodeId: string; isUbo: boolean; reasons: string[]; pseudo: boolean }> = [];
    const findings = this.assessInterests();

    for (const finding of findings) {
      const label = finding.interest === 'SHAREHOLDING'
        ? 'Aandeelhouderschap'
        : finding.interest === 'VOTING'
          ? 'Stemrecht'
          : finding.interest === 'ECONOMIC'
            ? 'Economisch belang'
            : finding.interest === 'ENTITLEMENT'
              ? 'Gerechtigd tot vermogen'
              : 'Feitelijke zeggenschap';
      results.push({
        nodeId: finding.nodeId,
        isUbo: true,
        reasons: [`${label} (${finding.band})`],
        pseudo: false,
      });
    }

    const pseudo = this.pseudoUbo();
    if (pseudo) {
      const roleLabel = pseudo.role === 'PARTNER' ? 'Vennoot, maat of lid' : 'Bestuurder';
      results.push({
        nodeId: pseudo.id,
        isUbo: true,
        reasons: [`${roleLabel} (geen belang boven de drempel vastgesteld)`],
        pseudo: true,
      });
    }

    return results;
  }

  /**
   * De KvK-sluitpost: geldt in de hele structuur géén belang boven de drempel,
   * dan zijn de bestuurders (of vennoten/maten/leden) de UBO. Alleen dan.
   */
  private pseudoUbo(): WwftUboNode | null {
    if (!this.group) return null;
    if (this.assessInterests().length > 0) return null;
    if (this.structure.nodes.size === 0) return null;

    const wanted = WWFT_UBO_PSEUDO_ROLE[this.group];
    for (const node of this.structure.nodes.values()) {
      if (node.type !== 'PERSON') continue;
      if (node.id === this.structure.rootNodeId) continue;
      if (node.role === wanted) return node;
    }
    return null;
  }

  /**
   * Zoek alle eigendomspaden van root naar target node
   */
  private findOwnershipPaths(rootId: string, targetId: string, visited: Set<string> = new Set(), path: WwftUboEdge[] = []): WwftUboEdge[][] {
    if (rootId === targetId) return [path];
    if (visited.has(rootId)) return [];
    
    visited.add(rootId);
    const paths: WwftUboEdge[][] = [];

    for (const edge of this.structure.edges.values()) {
      if (edge.from === rootId) {
        const newPath = [...path, edge];
        if (edge.to === targetId) {
          paths.push(newPath);
        } else {
          const subPaths = this.findOwnershipPaths(edge.to, targetId, new Set(visited), newPath);
          paths.push(...subPaths);
        }
      }
    }

    return paths;
  }

  /**
   * Zoek alle controle paden van root naar target node
   */
  private findControlPaths(rootId: string, targetId: string, visited: Set<string> = new Set(), path: WwftUboEdge[] = []): WwftUboEdge[][] {
    if (rootId === targetId) return [path];
    if (visited.has(rootId)) return [];
    
    visited.add(rootId);
    const paths: WwftUboEdge[][] = [];

    for (const edge of this.structure.edges.values()) {
      if (edge.from === rootId) {
        const newPath = [...path, edge];
        if (edge.to === targetId) {
          paths.push(newPath);
        } else {
          const subPaths = this.findControlPaths(edge.to, targetId, new Set(visited), newPath);
          paths.push(...subPaths);
        }
      }
    }

    return paths;
  }

  /**
   * Zeggenschapsfactor van één schakel (0..1). Een contract geeft volledige
   * zeggenschap over die schakel; anders telt het ingevulde percentage.
   */
  private controlFactor(edge: WwftUboEdge): number {
    if (edge.controlType === 'CONTRACT') return 1;
    return edge.controlPct / 100;
  }

  /**
   * Identificeer UBO-gaps in de structuur
   */
  identifyGaps(): UboGap[] {
    const gaps: UboGap[] = [];

    // Check voor ontbrekende UBO's. Er is pas sprake van ontbrekende informatie
    // als de structuur nog niet tot natuurlijke personen is opgehelderd. Zijn er
    // wél personen in kaart gebracht maar kwalificeert geen van hen als UBO, dan
    // is dat een bevinding (Art. 57), geen gap.
    const uboResults = this.calculateUBOs();
    const uboPersons = uboResults.filter(r => r.isUbo);
    const heeftNatuurlijkePersonen = Array.from(this.structure.nodes.values())
      .some(n => n.type === 'PERSON');

    if (uboPersons.length === 0 && !heeftNatuurlijkePersonen) {
      return [{
        type: 'MISSING_UBO',
        description: 'Geen UBO geïdentificeerd in de structuur',
        affectedNodeIds: [this.structure.rootNodeId],
        severity: 'HIGH'
      }];
    }

    // Check voor onvolledige keten: een entiteit met een binnenkomend belang
    // boven de drempel maar zonder enige uitgaande relatie (aandeelhouders nog
    // niet opgehelderd).
    for (const node of this.structure.nodes.values()) {
      if (node.type !== 'ENTITY') continue;
      if (node.id === this.structure.rootNodeId) continue;
      const incoming = Array.from(this.structure.edges.values()).some(
        e => e.to === node.id && this.meetsThreshold(this.interestPct(e, this.edgeInterest(e))),
      );
      if (!incoming) continue;
      const outgoingEdges = Array.from(this.structure.edges.values()).filter(e => e.from === node.id);
      if (outgoingEdges.length === 0) {
        this.addGap(gaps, 'INCOMPLETE_CHAIN', `Entiteit ${node.name} heeft een belang boven de UBO-drempel maar geen verder opgehelderde aandeelhouders`, [node.id], 'HIGH');
      }
    }

    // Check voor onverifieerde data
    for (const node of this.structure.nodes.values()) {
      if (node.dataQuality === 'UNVERIFIED') {
        this.addGap(gaps, 'UNVERIFIED', `Node ${node.name} heeft onverifieerde data`, [node.id], 'MEDIUM');
      }
    }

    return gaps;
  }

  private addGap(gaps: UboGap[], type: UboGap['type'], description: string, affectedNodeIds: string[], severity: UboGap['severity']): void {
    gaps.push({ type, description, affectedNodeIds, severity });
  }

  /**
   * Bepaal UBO determination status conform Art. 51-60, Art. 57
   * Retourneert canonical UboDeterminationStatus (uit wwft-domain.ts)
   */
  determineUboStatus(): CanonicalUboDeterminationStatus {
    const gaps = this.identifyGaps();
    const highSeverityGaps = gaps.filter(g => g.severity === 'HIGH');
    
    if (this.structure.nodes.size === 0) {
      return 'NOT_INVESTIGATED';
    }

    if (highSeverityGaps.some(g => g.type === 'MISSING_UBO' || g.type === 'INCOMPLETE_CHAIN')) {
      return 'INFORMATION_MISSING';
    }

    const uboResults = this.calculateUBOs();
    if (uboResults.length === 0) {
      return 'CANNOT_BE_ESTABLISHED';
    }

    // Check for conflicting information
    const hasConflicts = this.structure.edges.size > 0 && this.hasConflictingPaths();
    if (hasConflicts) {
      return 'CONFLICTING_INFORMATION';
    }

    // Een daadwerkelijk gevonden UBO is de normale, geslaagde uitkomst
    // (Art. 51-53). De Art. 57-statussen blijven gereserveerd voor het geval
    // dat de UBO niet kan worden vastgesteld, en worden niet automatisch
    // afgeleid door deze engine.
    return 'IDENTIFIED';
  }

  private hasConflictingPaths(): boolean {
    // Check voor tegenstrijdige eigendoms/controle paden
    // Simplified implementation
    return false;
  }

  /**
   * Export volledige structuur voor opslag
   */
  export(): WwftStoredUboStructure & { clientId: number } {
    return {
      clientId: this.structure.clientId,
      nodes: Array.from(this.structure.nodes.values()),
      edges: Array.from(this.structure.edges.values()),
      rootNodeId: this.structure.rootNodeId,
      assessment: {
        ...this.structure.assessment,
        determinationStatus: this.determineUboStatus(),
        gaps: this.identifyGaps(),
        lastAssessedAt: new Date().toISOString()
      }
    };
  }

  /**
   * Importeer structuur vanuit database
   */
  static import(data: UboImportData, regime: UboRegime = 'WWFT', legalForm?: string | null): UboGraphEngine {
    const engine = new UboGraphEngine(data.clientId ?? 0, regime, legalForm);
    engine.structure.rootNodeId = data.rootNodeId;
    engine.structure.assessment = data.assessment ?? engine.structure.assessment;
    
    for (const node of data.nodes) {
      engine.structure.nodes.set(node.id, node);
    }
    for (const edge of data.edges) {
      engine.structure.edges.set(`${edge.from}->${edge.to}`, edge);
    }
    
    return engine;
  }
}

export default UboGraphEngine;