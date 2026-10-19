/**
 * UBO Graph Engine — Implementatie van UBO-structuur conform AMLR Hoofdstuk IV (Art. 51-60)
 * Gescheiden beoordeling van eigendom (ownership) en controle (control)
 */

import { UboGap, UboDeterminationStatus } from './wwft-domain.js';
import type { WwftStoredUboStructure, WwftUboEdge, WwftUboNode } from './wwft.js';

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

  constructor(clientId: number) {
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
   * Voeg een node toe aan de UBO-graaf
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
      dataQuality: nodeData.dataQuality || 'UNVERIFIED',
      legalBasis: nodeData.legalBasis
    };

    this.structure.nodes.set(node.id, node);
    
    // Als dit de root is (de cliënt zelf)
    if (this.structure.rootNodeId === '') {
      this.structure.rootNodeId = node.id;
    }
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
      evidence: edge.evidence,
      legalBasis: edge.legalBasis
    };

    this.structure.edges.set(edgeId, edgeData);
  }

  /**
   * Bereken UBO's op basis van eigendom (≥25%) EN controle
   * AMLR Art. 51-53: UBO = natuurlijke persoon met ≥25% eigendom OF controle
   */
  calculateUBOs(): Array<{ nodeId: string; isUbo: boolean; reasons: string[] }> {
    const results: Array<{ nodeId: string; isUbo: boolean; reasons: string[] }> = [];
    
    for (const [nodeId, node] of this.structure.nodes) {
      if (node.type === 'PERSON') {
        const reasons: string[] = [];
        let isUbo = false;

        // Check ownership paths from root to this person
        const ownershipPaths = this.findOwnershipPaths(this.structure.rootNodeId, node.id);
        for (const path of ownershipPaths) {
          const totalOwnership = path.reduce((acc, edge) => acc * (edge.ownershipPct / 100), 1) * 100;
          if (totalOwnership >= 25) {
            isUbo = true;
            reasons.push(`Eigendomsbelang ${totalOwnership.toFixed(2)}% via ${path.map(e => `${e.from}->${e.to}`).join(' > ')}`);
          }
        }

        // Check control paths. Zeggenschap verzwakt net als eigendom door de
        // keten: elke schakel weegt mee. Een relatie van het type CONTRACT
        // geeft volledige zeggenschap over die schakel, ongeacht het percentage.
        const controlPaths = this.findControlPaths(this.structure.rootNodeId, node.id);
        for (const path of controlPaths) {
          const totalControl =
            path.reduce((acc, edge) => acc * this.controlFactor(edge), 1) * 100;
          if (totalControl > 50) {
            isUbo = true;
            reasons.push(
              `Zeggenschap ${totalControl.toFixed(2)}% via ${path.map(e => `${e.from}->${e.to}`).join(' > ')}`,
            );
          }
        }

        if (isUbo) {
          results.push({ nodeId, isUbo: true, reasons });
        }
      }
    }

    return results;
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

    // Check voor onvolledige keten
    for (const node of this.structure.nodes.values()) {
      if (node.type === 'ENTITY' && node.ownershipPct && node.ownershipPct > 25) {
        const outgoingEdges = Array.from(this.structure.edges.values()).filter(e => e.from === node.id);
        if (outgoingEdges.length === 0) {
          this.addGap(gaps, 'INCOMPLETE_CHAIN', `Entiteit ${node.name} heeft >25% eigendom maar geen verder opgehelderde aandeelhouders`, [node.id], 'HIGH');
        }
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
  static import(data: UboImportData): UboGraphEngine {
    const engine = new UboGraphEngine(data.clientId ?? 0);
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