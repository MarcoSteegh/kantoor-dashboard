// Kleine event-delegator/router voor data-on-acties. Componenten en modules
// registreren acties; initDelegator() luistert op document.body en routeert
// clicks op [data-on] naar de bijbehorende handler.

export interface ActionContext {
  /** Het originele klik-event (handlers kunnen preventDefault() aanroepen). */
  e: MouseEvent;
  /** Het dichtstbijzijnde element met data-on. */
  el: HTMLElement;
}

export type ActionHandler = (ctx: ActionContext) => void | Promise<void>;

const actions = new Map<string, ActionHandler>();

export function registerAction(name: string, handler: ActionHandler): void {
  actions.set(name, handler);
}

export function registerActions(map: Record<string, ActionHandler>): void {
  for (const [name, handler] of Object.entries(map)) {
    actions.set(name, handler);
  }
}

export function unregisterAction(name: string): void {
  actions.delete(name);
}

export function hasAction(name: string): boolean {
  return actions.has(name);
}

export function getActionHandler(name: string): ActionHandler | undefined {
  return actions.get(name);
}

export function handleDelegatedClick(e: MouseEvent): boolean {
  if (!(e.target instanceof Element)) return false;
  const el = e.target.closest<HTMLElement>('[data-on]');
  if (!el) return false;
  const name = el.dataset.on;
  if (!name) return false;
  const handler = actions.get(name);
  if (!handler) return false;
  try {
    const result = handler({ e, el });
    if (result && typeof (result as Promise<unknown>).then === 'function') {
      void Promise.resolve(result).catch(err => {
        console.error(`[delegator] actie '${name}' mislukt:`, err);
      });
    }
  } catch (err) {
    console.error(`[delegator] actie '${name}' mislukt:`, err);
  }
  return true;
}

let bodyListenerAttached = false;

export function initDelegator(): void {
  if (bodyListenerAttached) return;
  bodyListenerAttached = true;
  document.body.addEventListener('click', handleDelegatedClick);
}

/** Test-hulp: registry en body-listener resetten zodat initDelegator opnieuw mag. */
export function resetDelegator(): void {
  bodyListenerAttached = false;
  actions.clear();
  document.body.removeEventListener('click', handleDelegatedClick);
}
