/**
 * Type-aanduidingen voor de custom elements waarmee de planningspagina
 * communiceert (`byId(...).requestUpdate()` e.d.).
 */
import { PlanningItem, Client } from './store.ts';

export interface HTMLKcPlanningListElement extends HTMLElement {
  userId: number;
  statusFilter: string;
  clientId: number;
  clientType: string;
  search: string;
  requestUpdate?: () => void;
}

export interface HTMLKcPlanningOverviewElement extends HTMLElement {
  year: number;
  requestUpdate?: () => void;
}

export interface HTMLKcPlanningYearGridElement extends HTMLElement {
  userId: number;
  userName: string;
  requestUpdate?: () => void;
}

export interface HTMLKcClientsListElement extends HTMLElement {
  clients: Client[];
  search: string;
  typeFilter: string;
  sort: string;
  requestUpdate?: () => void;
}

export interface HTMLKcClientDetailElement extends HTMLElement {
  client: Client | null;
  planningItems: PlanningItem[];
  planningYear: number;
  showAllYears: boolean;
  requestUpdate?: () => void;
}
