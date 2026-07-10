/**
 * @typedef {Object} TaskMeta
 * @property {string} client
 * @property {string} dossierNumber
 * @property {string} dossierType
 * @property {string} priority
 * @property {number} progress
 * @property {string} note
 */

/**
 * @typedef {Object} RawTask
 * @property {number|string} id
 * @property {string} title
 * @property {string} status
 * @property {string|null} deadline
 * @property {number|string|null} user_id
 * @property {string} notes
 */

/**
 * @typedef {Object} Task
 * @property {number} id
 * @property {string} title
 * @property {string} status
 * @property {string|null} deadline
 * @property {number|null} userId
 * @property {string} notes
 * @property {TaskMeta} meta
 * @property {string} user
 */

/**
 * @typedef {Object} User
 * @property {number} id
 * @property {string} name
 * @property {string} [role]
 */

/**
 * @typedef {Object} Contact
 * @property {string} name
 * @property {string} email
 * @property {string} role
 */

/**
 * @typedef {Object} Client
 * @property {number} id
 * @property {string} name
 * @property {string|null} [client_number]
 * @property {string|null} [birthdate]
 * @property {Contact[]} [contacts]
 */

/**
 * @typedef {Object} PlanningItem
 * @property {number} id
 * @property {number} client_id
 * @property {number|null} user_id
 * @property {string} type
 * @property {number} year
 * @property {string} deadline
 * @property {string} status
 * @property {string} notes
 * @property {string} [client_name]
 * @property {string} [typeCode]
 * @property {string} [typeLabel]
 * @property {string} [statusLabel]
 * @property {number} [month]
 */

/**
 * @typedef {Object} AuditEntry
 * @property {string} created_at
 * @property {string} action
 * @property {string} entity_type
 * @property {number|null} entity_id
 * @property {string} summary
 * @property {string|null} ip_address
 */

/**
 * @typedef {Object} Store
 * @property {User[]} users
 * @property {Task[]} tasks
 * @property {number|null} editingId
 * @property {Function|null} pendingConfirmResolve
 * @property {string} currentViewId
 * @property {string} currentMode
 * @property {string|null} csrfToken
 * @property {User|null} currentUser
 * @property {PlanningItem[]} planningItems
 * @property {Client[]} planningClients
 * @property {number} planningYear
 * @property {number} currentAuditPage
 * @property {number} currentAuditTotal
 */

/** @type {Store} */
export const store = {
  users: [],
  tasks: [],
  editingId: null,
  pendingConfirmResolve: null,
  currentViewId: 'kanban',
  currentMode: 'dossiers',
  csrfToken: null,
  currentUser: null,
  planningItems: [],
  planningClients: [],
  planningYear: new Date().getFullYear(),
  currentAuditPage: 1,
  currentAuditTotal: 0,
};
