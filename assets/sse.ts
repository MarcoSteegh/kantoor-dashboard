// assets/sse.ts — Server-Sent Events client voor realtime updates
import { API_BASE } from './config.ts';
import { store } from './store.ts';
import { refreshAll } from './app.ts';

let eventSource: EventSource | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectAttempts = 0;
let stopped = false;
const MAX_RECONNECT = 10;
const BASE_DELAY = 2000;

interface Notification {
  type: string;
  message: string;
  count: number;
  tasks?: { id: number; title: string; deadline?: string }[];
}

let lastNotificationHash = '';

function showNotificationBadge(notifications: Notification[]): void {
  const total = notifications.reduce((s, n) => s + n.count, 0);
  const trigger = document.getElementById('user-dropdown-trigger');
  let badge = document.getElementById('notification-badge');
  if (!badge) {
    badge = document.createElement('span');
    badge.id = 'notification-badge';
    badge.style.cssText = 'position:absolute;top:-4px;right:-4px;background:var(--color-danger,#e53e3e);color:#fff;border-radius:50%;min-width:18px;height:18px;font-size:11px;display:flex;align-items:center;justify-content:center;font-weight:600;z-index:100;pointer-events:none;padding:0 4px';
    if (trigger) {
      trigger.style.position = 'relative';
      trigger.appendChild(badge);
    }
  }
  if (trigger) trigger.classList.toggle('has-badge', total > 0);
  if (total > 0) {
    badge.textContent = String(total);
    badge.style.display = 'flex';
  } else {
    badge.style.display = 'none';
  }
}

function handleNotifications(notifications: Notification[]): void {
  const hash = JSON.stringify(notifications.map(n => n.type + n.count));
  if (hash === lastNotificationHash) return;
  lastNotificationHash = hash;

  showNotificationBadge(notifications);

  for (const n of notifications) {
    if (n.type === 'overdue') {
      window.showNotice?.(n.message, 'error');
    } else if (n.type === 'today') {
      window.showNotice?.(n.message, 'info');
    }
  }
}

export function startSSE(): void {
  if (eventSource || stopped) return;

  eventSource = new EventSource(`${API_BASE}/api/sse.php`);
  reconnectAttempts = 0;

  eventSource.addEventListener('connected', () => {
    reconnectAttempts = 0;
  });

  eventSource.addEventListener('tasks_updated', (e) => {
    try {
      const data = JSON.parse(e.data);
      console.log('[SSE] Tasks updated by:', data.triggered_by);
      refreshAll();
    } catch {
      // ignore
    }
  });

  eventSource.addEventListener('planning_updated', (e) => {
    try {
      const data = JSON.parse(e.data);
      console.log('[SSE] Planning updated by:', data.triggered_by);
      refreshAll();
    } catch {
      // ignore
    }
  });

  eventSource.addEventListener('notifications', (e) => {
    try {
      const data = JSON.parse(e.data);
      if (data.notifications) {
        handleNotifications(data.notifications);
      }
    } catch {
      // ignore
    }
  });

  eventSource.addEventListener('keepalive', () => {
    // heartbeat
  });

  eventSource.addEventListener('error', (e) => {
    // Server-side auth fout (gebruiker uitgelogd) — stop met reconnecten.
    // Gewone netwerkhiccups worden door onerror hieronder afgehandeld.
    const msg = (e as MessageEvent).data || '';
    if (msg === 'auth' || !store.currentUser) {
      stopSSE();
      stopped = true;
    }
  });

  eventSource.addEventListener('timeout', () => {
    // Timeout van de server: verbinding vrijwillig sluiten en opnieuw verbinden.
    stopSSE();
    stopped = false;
    scheduleReconnect();
  });

  eventSource.onerror = () => {
    if (!store.currentUser) {
      // Uitgelogd: niet herverbinden.
      stopSSE();
      stopped = true;
      return;
    }
    if (!eventSource || eventSource.readyState === EventSource.CLOSED) {
      stopSSE();
      return;
    }
    stopSSE();
    scheduleReconnect();
  };
}

export function stopSSE(): void {
  stopped = true;
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

export function resetSSE(): void {
  stopped = false;
  reconnectAttempts = 0;
  startSSE();
}

function scheduleReconnect(): void {
  if (reconnectAttempts >= MAX_RECONNECT) return;

  const delay = Math.min(BASE_DELAY * Math.pow(2, reconnectAttempts), 30000);
  reconnectAttempts++;

  reconnectTimer = setTimeout(() => {
    stopped = false;
    startSSE();
  }, delay);
}
