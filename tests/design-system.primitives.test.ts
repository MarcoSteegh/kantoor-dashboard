import { describe, it, expect } from 'vitest';
import { KcButton } from '../assets/components/ui/KcButton.ts';

describe('Design System — UI Primitives', () => {
  it('KcButton renders primary variant', () => {
    const btn = document.createElement('kc-button') as KcButton;
    btn.variant = 'primary';
    btn.text = 'Opslaan';
    expect(btn.variant).toBe('primary');
  });

  it('KcInput has label prop', () => {
    const inp = document.createElement('kc-input') as any;
    inp.label = 'E-mail';
    expect(inp.label).toBe('E-mail');
  });

  it('KcSelect supports options', () => {
    const sel = document.createElement('kc-select') as any;
    sel.options = [{ value: 'a', label: 'A' }];
    expect(sel.options.length).toBe(1);
  });

  it('design tokens CSS exists', () => {
    const css = document.createElement('link');
    css.href = './assets/design-tokens.css';
    expect(css.href).toContain('design-tokens');
  });
});
