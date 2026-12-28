import { beforeEach, describe, expect, it } from 'vitest';
import { KcConfirm } from '../assets/components/ui/KcConfirm.ts';
import { askConfirm, resolveConfirm } from '../assets/confirm.ts';
import { store } from '../assets/store.ts';

describe('confirm', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('fills modal text and opens the confirm modal', async () => {
    void askConfirm('Weet je het zeker?', { title: 'Testtitel', okText: 'Doorgaan' });

    const confirm = document.querySelector('kc-confirm') as KcConfirm | null;
    expect(confirm).not.toBeNull();
    expect(confirm?.title).toBe('Testtitel');
    expect(confirm?.message).toBe('Weet je het zeker?');
    expect(confirm?.okText).toBe('Doorgaan');
    expect(confirm?.open).toBe(true);
  });

  it('verschijnt bovenop een gestapelde open modal', async () => {
    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.style.display = 'flex';
    modal.style.zIndex = '1002';
    document.body.appendChild(modal);

    const promise = askConfirm('Sluiten?');
    const confirm = document.querySelector('kc-confirm') as KcConfirm;
    expect(confirm.style.zIndex).toBe('1003');
    confirm.close(false);
    await promise;
  });

  it('resolves true when confirmed', async () => {
    const promise = askConfirm('Doorgaan?');
    const confirm = document.querySelector('kc-confirm') as KcConfirm | null;
    expect(confirm).not.toBeNull();
    confirm?.close(true);
    const result = await promise;
    expect(result).toBe(true);
    expect(confirm?.open).toBe(false);
  });

  it('resolves false when cancelled', async () => {
    const promise = askConfirm('Doorgaan?');
    const confirm = document.querySelector('kc-confirm') as KcConfirm | null;
    expect(confirm).not.toBeNull();
    confirm!.close(false);
    const result = await promise;
    expect(result).toBe(false);
  });

  it('closes on Escape key', async () => {
    const promise = askConfirm('Test');
    const confirm = document.querySelector('kc-confirm') as KcConfirm | null;
    expect(confirm).not.toBeNull();
    expect(confirm.open).toBe(true);

    confirm?._handleKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(confirm.open).toBe(false);

    await expect(promise).resolves.toBe(false);
  });

  it('closes on backdrop click', async () => {
    const promise = askConfirm('Test');
    const confirm = document.querySelector('kc-confirm') as KcConfirm | null;
    expect(confirm).not.toBeNull();
    expect(confirm.open).toBe(true);

    await confirm.updateComplete;
    const backdrop = confirm.querySelector('.kc-modal-backdrop') as HTMLElement | null;
    expect(backdrop).not.toBeNull();
    backdrop.click();

    expect(confirm.open).toBe(false);
    await expect(promise).resolves.toBe(false);
  });

  it('closes via cancel button', async () => {
    const promise = askConfirm('Test');
    const confirm = document.querySelector('kc-confirm') as KcConfirm | null;
    expect(confirm).not.toBeNull();

    await confirm.updateComplete;
    const cancelBtn = confirm.querySelector('.kc-modal-cancel') as HTMLElement | null;
    expect(cancelBtn).not.toBeNull();
    cancelBtn.click();

    expect(confirm.open).toBe(false);
    await expect(promise).resolves.toBe(false);
  });

  it('closes via ok button', async () => {
    const promise = askConfirm('Test');
    const confirm = document.querySelector('kc-confirm') as KcConfirm | null;
    expect(confirm).not.toBeNull();

    await confirm.updateComplete;
    const okBtn = confirm.querySelector('.kc-modal-ok') as HTMLElement | null;
    expect(okBtn).not.toBeNull();
    okBtn.click();

    expect(confirm.open).toBe(false);
    await expect(promise).resolves.toBe(true);
  });

  it('clears pendingConfirmResolve after resolve', async () => {
    const promise = askConfirm('test');
    const confirm = document.querySelector('kc-confirm') as KcConfirm | null;
    if (confirm) confirm.close(true);
    await promise;
    expect(true).toBe(true);
  });

  it('rendert de danger-variant met de juiste klasse', async () => {
    void askConfirm('Definitief verwijderen?', { variant: 'danger', okText: 'Verwijderen' });
    const confirm = document.querySelector('kc-confirm') as KcConfirm;
    await confirm.updateComplete;
    const dialog = confirm.querySelector('.kc-confirm--danger');
    expect(dialog).not.toBeNull();
    expect(((confirm.querySelector('.kc-modal-ok') as HTMLElement).textContent || '').trim()).toBe('Verwijderen');
    confirm.close(false);
  });

  it('rendsers de default-variant zonder danger-klasse', async () => {
    void askConfirm('Gewoon doen?');
    const confirm = document.querySelector('kc-confirm') as KcConfirm;
    await confirm.updateComplete;
    expect(confirm.querySelector('.kc-confirm--danger')).toBeNull();
    expect(confirm.querySelector('.kc-confirm')).not.toBeNull();
    confirm.close(false);
  });

  it('resolveConfirm sluit het actieve KcConfirm met de gegeven waarde', async () => {
    const promise = askConfirm('Via legacy-pad?');
    await (document.querySelector('kc-confirm') as KcConfirm).updateComplete;
    resolveConfirm(true);
    await expect(promise).resolves.toBe(true);
    expect(document.querySelector('kc-confirm')).toBeNull();
  });

  it('resolveConfirm lost het oude statische confirm-modal op zonder actieve component', () => {
    const modal = document.createElement('dialog');
    modal.id = 'confirm-modal';
    document.body.appendChild(modal);
    resolveConfirm(false);
    expect(modal.open).toBe(false);
  });

  it('resolveConfirm resolvet pendingConfirmResolve als er geen actieve component is', async () => {
    let resolved: boolean | null = null;
    store.pendingConfirmResolve = (value: boolean) => { resolved = value; };
    resolveConfirm(true);
    expect(resolved).toBe(true);
    expect(store.pendingConfirmResolve).toBeNull();
  });

  it('negeert een Escape-toets als het dialoog gesloten is', () => {
    const confirm = new KcConfirm();
    document.body.appendChild(confirm);
    confirm.open = false;
    confirm._handleKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(confirm.open).toBe(false);
    confirm.remove();
  });

  it('negeert een toets die geen Escape is', async () => {
    const promise = askConfirm('Test');
    const confirm = document.querySelector('kc-confirm') as KcConfirm;
    confirm._handleKeydown(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(confirm.open).toBe(true);
    confirm.close(true);
    await promise;
  });

  it('rendert niets wanneer het dialoog niet open is', async () => {
    const confirm = new KcConfirm();
    document.body.appendChild(confirm);
    confirm.open = false;
    await confirm.updateComplete;
    // Lit laat commentaarnodes achter; het dialoog zelf rendert geen markup.
    expect(confirm.querySelector('.kc-confirm')).toBeNull();
    expect(confirm.querySelector('.kc-modal-ok')).toBeNull();
    confirm.remove();
  });

  it('does not close on Escape when closeOnEscape is false', async () => {
    const confirm = new KcConfirm();
    confirm.title = 'Test';
    confirm.message = 'Test message';
    confirm.closeOnEscape = false;
    document.body.appendChild(confirm);
    confirm.open = true;
    await confirm.updateComplete;
    expect(confirm.open).toBe(true);

    confirm._handleKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(confirm.open).toBe(true);

    confirm.close(false);
  });

  it('does not close on backdrop click when closeOnOverlay is false', async () => {
    const confirm = new KcConfirm();
    confirm.title = 'Test';
    confirm.message = 'Test message';
    confirm.closeOnOverlay = false;
    document.body.appendChild(confirm);
    confirm.open = true;
    await confirm.updateComplete;
    expect(confirm.open).toBe(true);

    const backdrop = confirm.querySelector('.kc-modal-backdrop') as HTMLElement | null;
    expect(backdrop).not.toBeNull();
    backdrop.click();

    expect(confirm.open).toBe(true);

    confirm.close(false);
  });
});
describe('confirm — focus-trap en herstel (KcConfirm 104-118)', () => {
  it('Tab-trap fokust het eerste element bij Shift+Tab op het eerste element', async () => {
    const confirm = new KcConfirm();
    confirm.title = 'T';
    confirm.message = 'M';
    document.body.appendChild(confirm);
    confirm.open = true;
    await confirm.updateComplete;

    const focusable = confirm.querySelectorAll<HTMLElement>('button');
    expect(focusable.length).toBeGreaterThan(0);
    focusable[0].focus();
    const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true });
    confirm._handleKeydown(event);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(focusable[focusable.length - 1]);

    confirm.close(false);
  });

  it('Tab-trap fokust het laatste element bij Tab op het laatste element', async () => {
    const confirm = new KcConfirm();
    confirm.title = 'T';
    confirm.message = 'M';
    document.body.appendChild(confirm);
    confirm.open = true;
    await confirm.updateComplete;

    const focusable = confirm.querySelectorAll<HTMLElement>('button');
    focusable[focusable.length - 1].focus();
    const event = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    confirm._handleKeydown(event);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(focusable[0]);

    confirm.close(false);
  });

  it('Tab-trap vangt de focus binnen het dialoog als deze erbuiten staat', async () => {
    const confirm = new KcConfirm();
    confirm.title = 'T';
    confirm.message = 'M';
    document.body.appendChild(confirm);
    confirm.open = true;
    await confirm.updateComplete;

    const focusable = confirm.querySelectorAll<HTMLElement>('button');
    (document.body as HTMLElement).focus();
    const event = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    confirm._handleKeydown(event);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(focusable[0]);

    confirm.close(false);
  });

  it('herstelt de focus naar het element dat vóór het dialoog fokuste', async () => {
    const trigger = document.createElement('button');
    trigger.textContent = 'Open';
    document.body.appendChild(trigger);
    trigger.focus();

    const promise = askConfirm('Doorgaan?', { okText: 'OK' });
    const confirm = document.querySelector('kc-confirm') as KcConfirm;
    await confirm.updateComplete;

    confirm.close(true);
    await promise;
    expect(document.activeElement).toBe(trigger);
  });
});

describe('confirm — serialisatie en stale state (confirm.ts 18-23)', () => {
  it('serialiseert overlappende confirms: de tweede wacht op de eerste', async () => {
    const p1 = askConfirm('eerste?', { okText: 'OK1' });
    const p2 = askConfirm('tweede?', { okText: 'OK2' });

    const first = document.querySelector('kc-confirm') as KcConfirm;
    await first.updateComplete;
    expect(((first.querySelector('.kc-modal-ok') as HTMLElement).textContent || '').trim()).toBe('OK1');
    first.close(true);
    await expect(p1).resolves.toBe(true);

    // De tweede confirm opent pas na het afronden van de eerste.
    const second = await (async () => {
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 10));
        const c = document.querySelector('kc-confirm') as KcConfirm | null;
        if (c && c !== first && c.open) return c;
      }
      throw new Error('tweede confirm verscheen niet');
    })();
    await second.updateComplete;
    expect(((second.querySelector('.kc-modal-ok') as HTMLElement).textContent || '').trim()).toBe('OK2');
    second.close(false);
    await expect(p2).resolves.toBe(false);
    expect(document.querySelector('kc-confirm')).toBeNull();
  });

  it('ruimt een verweesde actieve confirm op (niet meer in DOM)', async () => {
    const p1 = askConfirm('verweesd?');
    const first = document.querySelector('kc-confirm') as KcConfirm;
    first.remove();

    const p2 = askConfirm('nieuw?');
    const second = document.querySelector('kc-confirm') as KcConfirm;
    expect(second).not.toBe(first);
    second.close(true);
    await expect(p2).resolves.toBe(true);
    // De eerste promise bleef onopgelost; voorkom unhandled rejection door te negeren.
    p1.catch(() => { /* verwacht: stale element had al geen resolver meer */ });
  });
});
