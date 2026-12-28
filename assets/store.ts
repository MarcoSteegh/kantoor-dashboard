export interface TaskMeta {
  client: string;
  dossierNumber: string;
  dossierType: string;
  priority: string;
  progress: number;
  note: string;
}

export interface RawTask {
  id: number | string;
  title: string;
  status: string;
  deadline: string | null;
  user_id: number | string | null;
  notes: string;
  created_by?: number | string | null;
  rejected_at?: string | null;
  rejected_by?: number | string | null;
  rejection_reason?: string | null;
  original_assignee?: number | string | null;
}

export interface Task {
  id: number;
  title: string;
  status: string;
  deadline: string | null;
  userId: number | null;
  notes: string;
  meta: TaskMeta;
  user: string;
  createdBy?: number | null;
  rejectedAt?: string | null;
  rejectedBy?: number | null;
  rejectionReason?: string | null;
  originalAssignee?: number | null;
}

export interface User {
  id: number;
  name: string;
  role?: string;
  extension?: string;
  email?: string;
}

export interface Contact {
  name: string;
  email: string;
  phone: string;
  role: string;
}

export interface Client {
  id: number;
  name: string;
  client_number?: string | null;
  birthdate?: string | null;
  type?: string | null;
  relation_label?: string | null;
  email?: string | null;
  phone?: string | null;
  street?: string | null;
  house_number?: string | null;
  addition?: string | null;
  postcode?: string | null;
  city?: string | null;
  relation_manager?: string | null;
  accountant?: string | null;
  assistant_accountant?: string | null;
  legal_form?: string | null;
  btw_regime?: 'none' | 'month' | 'quarter' | 'year' | null;
  is_active?: number;
  contacts?: Contact[];
}

/**
 * Of een klant meetelt in operationele lijsten en keuzelijsten. Alleen
 * expliciet gedeactiveerde Simplicate-relaties (`is_active = 0`) vallen af;
 * historische planningitems blijven via `store.planningClients` herleidbaar.
 */
export function isClientActive(client: Pick<Client, 'is_active'> | null | undefined): boolean {
  return Boolean(client) && Number(client?.is_active ?? 1) !== 0;
}

export interface PlanningItem {
  id: number;
  client_id: number;
  user_id: number | null;
  type: string;
  year: number;
  deadline: string;
  status: string;
  notes: string;
  client_name?: string;
  typeCode?: string;
  typeLabel?: string;
  statusLabel?: string;
  month?: number;
}

/**
 * Nieuw-voor-jou-item: een taak of planningitem dat aan de ingelogde
 * gebruiker is toegewezen of voor hem is gewijzigd sinds zijn vorige
 * dashboardbezoek (api/news.php).
 */
export interface NewsItem {
  kind: 'task' | 'planning' | 'rejected_task';
  id: number;
  /** Taak: titel. Planning: typecode (label via PLANNING_TYPE_CFG). */
  title?: string;
  type?: string;
  year?: number | null;
  client_name?: string | null;
  deadline?: string | null;
  status?: string | null;
  /** Voor samenvoegen bij live verversen: nieuwste eerst. */
  updated_at?: string | null;
  /** Alleen voor rejected_task: wie heeft geweigerd */
  rejected_by_name?: string;
  /** Alleen voor rejected_task: reden */
  rejection_reason?: string;
}

export interface AuditEntry {
  created_at: string;
  user_name: string | null;
  action: string;
  entity_type: string;
  entity_id: number | null;
  summary: string;
  ip_address: string | null;
}

export interface Credential {
  id: number;
  site_name: string;
  url?: string | null;
  username: string;
  category: string;
  notes?: string | null;
  created_by?: number | null;
  created_at: string;
  updated_at: string;
  password_changed_at?: string | null;
  rotation?: {
    password_age_days: number | null;
    password_age_months: number | null;
    rotation_due: boolean;
    rotation_due_at: string | null;
  };
}

export interface Store {
  users: User[];
  tasks: Task[];
  news: NewsItem[];
  editingId: number | null;
  pendingConfirmResolve: ((value: boolean) => void) | null;
  pendingSimilarResolve: ((value: boolean) => void) | null;
  currentViewId: string;
  currentMode: string;
  csrfToken: string | null;
  currentUser: User | null;
  planningItems: PlanningItem[];
  planningClients: Client[];
  planningYear: number;
  currentAuditPage: number;
  currentAuditTotal: number;
  credentials: Credential[];
}

export const store: Store = {
  users: [],
  tasks: [],
  news: [],
  editingId: null,
  pendingConfirmResolve: null,
  pendingSimilarResolve: null,
  currentViewId: 'dashboard',
  currentMode: 'dashboard',
  csrfToken: null,
  currentUser: null,
  planningItems: [],
  planningClients: [],
  planningYear: new Date().getFullYear(),
  currentAuditPage: 1,
  currentAuditTotal: 0,
  credentials: [],
};

/** Zet planningClients en stelt componenten in staat om er reactief op te reageren. */
export function setPlanningClients(clients: Client[]): void {
  store.planningClients = clients;
  window.dispatchEvent(new CustomEvent('planning-clients-updated'));
}
