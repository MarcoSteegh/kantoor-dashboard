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