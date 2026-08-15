import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  registerAction,
  registerActions,
  unregisterAction,
  hasAction,
  getActionHandler,
  handleDelegatedClick,
  initDelegator,
  resetDelegator,
} from '../assets/delegator.ts';

describe('delegator', () => {
  beforeEach(() => {
    resetDelegator();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('registreert en onthult acties via de registry', () => {
    const handler = vi.fn();
    registerAction('test-a', handler);
    expect(hasAction('test-a')).toBe(true);
    expect(getActionHandler('test-a')).toBe(handler);
    expect(hasAction('onbekend')).toBe(false);
    expect(getActionHandler('onbekend')).toBeUndefined();
  });

  it('registreert een hele actie-map in een keer', () => {
    const a = vi.fn();
    const b = vi.fn();
    registerActions({ 'x': a, 'y': b });
    expect(hasAction('x')).toBe(true);
    expect(hasAction('y')).toBe(true);
  });

  it('verwijdert een actie uit de registry', () => {
    const handler = vi.fn();
    registerAction('verwijder', handler);
    unregisterAction('verwijder');
    expect(hasAction('verwijder')).toBe(false);
    expect(getActionHandler('verwijder')).toBeUndefined();
  });

  it('routeert een klik op data-on naar de handler met e en el', () => {
    const handler = vi.fn();
    registerAction('voorbeeld', handler);
    initDelegator();
    document.body.innerHTML = `
      <button data-on="voorbeeld"><span id="inner">klik</span></button>
    `;
    const el = document.querySelector<HTMLElement>('[data-on]')!;
    const inner = document.getElementById('inner')!;
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    inner.dispatchEvent(event);

    expect(handler).toHaveBeenCalledTimes(1);
    const [ctx] = handler.mock.calls[0] as [{ e: MouseEvent; el: HTMLElement }];
    expect(ctx.e).toBe(event);
    expect(ctx.el).toBe(el);
  });

  it('handelt een klik op het element zelf af', () => {
    const handler = vi.fn();
    registerAction('direct', handler);
    initDelegator();
    document.body.innerHTML = '<button data-on="direct">ok</button>';
    const btn = document.querySelector<HTMLElement>('[data-on]')!;
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('geeft false terug als er geen data-on-element is', () => {
    registerAction('niets', vi.fn());
    document.body.innerHTML = '<button id="plain">geen actie</button>';
    const btn = document.getElementById('plain')!;
    const evt = new MouseEvent('click', { bubbles: true });
    btn.dispatchEvent(evt);

    const handled = handleDelegatedClick(evt);

    expect(handled).toBe(false);
  });

  it('geeft false terug als de actie niet geregistreerd is', () => {
    document.body.innerHTML = '<button data-on="onbekend-actie">x</button>';
    const btn = document.querySelector<HTMLElement>('[data-on]')!;
    const evt = new MouseEvent('click', { bubbles: true });
    btn.dispatchEvent(evt);

    const handled = handleDelegatedClick(evt);

    expect(handled).toBe(false);
  });

  it('geeft false terug bij een niet-Element click-target', () => {
    const handled = handleDelegatedClick({ target: null } as unknown as MouseEvent);
    expect(handled).toBe(false);
  });

  it('vangt fouten in de handler op en logt ze', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const handler = vi.fn(() => { throw new Error('kapot'); });
    registerAction('crash', handler);
    document.body.innerHTML = '<button data-on="crash">x</button>';
    const btn = document.querySelector<HTMLElement>('[data-on]')!;
    const evt = new MouseEvent('click', { bubbles: true });
    btn.dispatchEvent(evt);

    const handled = handleDelegatedClick(evt);

    expect(handled).toBe(true);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('crash'), expect.any(Error));
  });

  it('vangt rejecties van async handlers op en logt ze', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const handler = vi.fn(() => Promise.reject(new Error('async kapot')));
    registerAction('async-crash', handler);
    document.body.innerHTML = '<button data-on="async-crash">x</button>';
    const btn = document.querySelector<HTMLElement>('[data-on]')!;
    const evt = new MouseEvent('click', { bubbles: true });
    btn.dispatchEvent(evt);

    const handled = handleDelegatedClick(evt);

    expect(handled).toBe(true);
    await vi.waitFor(() => {
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('async-crash'), expect.any(Error));
    });
  });

  it('hangt een body-listener op en routeert echte clicks', () => {
    const handler = vi.fn();
    registerAction('live', handler);
    document.body.innerHTML = '<button data-on="live">live</button>';
    initDelegator();

    const btn = document.querySelector<HTMLElement>('[data-on]')!;
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('initDelegator hangt de listener maar één keer op', () => {
    const handler = vi.fn();
    registerAction('live', handler);
    document.body.innerHTML = '<button data-on="live">live</button>';
    initDelegator();
    initDelegator();

    const btn = document.querySelector<HTMLElement>('[data-on]')!;
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(handler).toHaveBeenCalledTimes(1);
  });
});
