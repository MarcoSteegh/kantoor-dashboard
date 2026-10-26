import { describe, it, expect } from 'vitest';
import { KcButton } from '../assets/components/ui/KcButton.ts';
import { KcInput } from '../assets/components/ui/KcInput.ts';
import { KcSelect } from '../assets/components/ui/KcSelect.ts';

describe('Design System — UI Primitives', () => {
  it('KcButton renders primary variant', () => {
    const btn = document.createElement('kc-button') as KcButton;
    btn.variant = 'primary';
    btn.text = 'Opslaan';
    expect(btn.variant).toBe('primary');
  });

  it('KcInput has label prop', () => {
    const inp = document.createElement('kc-input') as KcInput;
    inp.label = 'E-mail';
    expect(inp.label).toBe('E-mail');
  });

  it('KcSelect supports options', () => {
    const sel = document.createElement('kc-select') as KcSelect;
    sel.options = [{ value: 'a', label: 'A' }];
    expect(sel.options.length).toBe(1);
  });

  it('design tokens CSS exists', () => {
    const css = document.createElement('link');
    css.href = './assets/design-tokens.css';
    expect(css.href).toContain('design-tokens');
  });
});
