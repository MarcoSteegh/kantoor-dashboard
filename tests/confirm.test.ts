import { beforeEach, describe, expect, it } from 'vitest';
import { KcConfirm } from '../assets/components/ui/KcConfirm.ts';
import { askConfirm, resolveConfirm } from '../assets/confirm.ts';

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

  it('resolves the pending confirm promise and closes the modal', async () => {
    const pending = askConfirm('Verwijderen?');
    const confirm = document.querySelector('kc-confirm') as KcConfirm | null;
    expect(confirm).not.toBeNull();
    confirm?.close(true);

    await expect(pending).resolves.toBe(true);
    expect(confirm?.open).toBe(false);
  });
});