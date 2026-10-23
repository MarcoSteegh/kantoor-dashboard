/**
 * Build script: genereert design-tokens.css uit design-tokens.ts
 * Wordt aangeroepen via npm run build:tokens
 */

import { writeFileSync } from 'fs';
import { resolve } from 'path';

const lightTokens = {
  // Basis kleuren
  'bg': '#f5f7fa',
  'panel': '#ffffff',
  'muted-panel': '#edf2f7',
  'surface': '#e2e8f0',
  'text': '#2d3748',
  'text-secondary': '#4a5568',
  'muted': '#718096',
  'line': '#cbd5e0',

  // Header
  'header-bg': '#2c5282',
  'header-text': '#ffffff',

  // Accent / Primary
  'accent': '#2c5282',
  'accent-soft': '#ebf4ff',
  'primary': '#2c5282',

  // Status kleuren
  'success': '#38a169',
  'error': '#e53e3e',
  'warning': '#d69e2e',
  'concept': '#805ad5',
  'wacht': '#319795',
  'due-soon': '#b7791f',
  'overdue': '#e53e3e',
  'done': '#38a169',

  // Pills
  'pill-bg': '#edf2f7',
  'pill-text': '#4a5568',

  // Prioriteiten
  'priority-high': '#c53030',
  'priority-normal': '#2c5282',
  'priority-low': '#2f855a',
  'pill-high-bg': '#fff5f5',
  'pill-normal-bg': '#ebf4ff',
  'pill-low-bg': '#f0fff4',

  // Button small
  'btn-sm-bg': '#e2e8f0',
  'btn-sm-text': '#4a5568',

  // Type kleuren (planning)
  'type-jrk': '#2563eb',
  'type-dep': '#7c3aed',
  'type-ib': '#059669',
  'type-vpb': '#d97706',
  'type-btw': '#dc2626',

  // Spacing
  'space-xs': '0.25rem',
  'space-sm': '0.5rem',
  'space-md': '0.75rem',
  'space-lg': '1rem',
  'space-xl': '1.5rem',
  'space-2xl': '2rem',

  // Radius
  'radius-sm': '4px',
  'radius-md': '6px',
  'radius-lg': '8px',
  'radius-full': '999px',

  // Typography
  'font-family': "'Inter', sans-serif",
  'font-sm': '0.75rem',
  'font-base': '0.85rem',
  'font-md': '0.9rem',
  'font-body': '0.95rem',
  'font-h3': '1rem',
  'font-h1': '1.3rem',
  'font-metric': '1.65rem',

  // Shadows
  'shadow-sm': '0 1px 2px rgba(0,0,0,0.05)',
  'shadow-md': '0 4px 6px rgba(0,0,0,0.1)',
  'shadow-lg': '0 10px 15px rgba(0,0,0,0.1)',
  'shadow-xl': '0 20px 25px rgba(0,0,0,0.15)',

  // Transitions
  'transition-fast': '0.15s ease',
  'transition-normal': '0.2s ease',
  'transition-slow': '0.3s ease',

  // Breakpoints
  'breakpoint-sm': '640px',
  'breakpoint-md': '768px',
  'breakpoint-lg': '1024px',
  'breakpoint-xl': '1280px',

  // ZIndex
  'zindex-dropdown': '100',
  'zindex-modal': '1000',
  'zindex-toast': '2000',

  // Component tokens (referencing base tokens via var())
  'button-padding-sm': 'var(--space-xs) var(--space-sm)',
  'button-padding-md': 'var(--space-sm) var(--space-md)',
  'button-padding-lg': 'var(--space-md) var(--space-lg)',
  'button-font-size': 'var(--font-base)',
  'button-radius': 'var(--radius-md)',
  'button-transition': 'var(--transition-fast)',

  'input-padding': 'var(--space-sm) var(--space-md)',
  'input-font-size': 'var(--font-base)',
  'input-radius': 'var(--radius-md)',
  'input-border-width': '1px',
  'input-transition': 'var(--transition-fast)',

  'modal-radius': 'var(--radius-lg)',
  'modal-padding': 'var(--space-xl)',
  'modal-max-width-sm': '440px',
  'modal-max-width-md': '600px',
  'modal-max-width-lg': '900px',
  'modal-max-width-xl': '1100px',
  'modal-max-width-full': '96vw',

  'toast-radius': 'var(--radius-md)',
  'toast-padding': 'var(--space-md) var(--space-lg)',
  'toast-max-width': '400px',

  'pill-radius': 'var(--radius-full)',
  'pill-padding-sm': '2px 8px',
  'pill-padding-md': '4px 12px',
  'pill-font-size-sm': 'var(--font-sm)',
  'pill-font-size-md': 'var(--font-base)',

  'select-padding': 'var(--space-sm) var(--space-md)',
  'select-font-size': 'var(--font-base)',
  'select-radius': 'var(--radius-md)',
};

const darkTokens = {
  // Overrides for dark mode (same variable names as light)
  'bg': '#1a202c',
  'panel': '#2d3748',
  'muted-panel': '#374151',
  'surface': '#4a5568',
  'text': '#e2e8f0',
  'text-secondary': '#a0aec0',
  'muted': '#a0aec0',
  'line': '#4a5568',
  'header-bg': '#1e3a5f',
  'header-text': '#e2e8f0',
  'accent': '#63b3ed',
  'accent-soft': '#2a4365',
  'primary': '#63b3ed',
  'success': '#68d391',
  'error': '#fc8181',
  'warning': '#ecc94b',
  'concept': '#b794f4',
  'wacht': '#4fd1c5',
  'due-soon': '#ecc94b',
  'overdue': '#fc8181',
  'done': '#68d391',
  'pill-bg': '#4a5568',
  'pill-text': '#e2e8f0',
  'priority-high': '#fc8181',
  'priority-normal': '#63b3ed',
  'priority-low': '#68d391',
  'pill-high-bg': '#4a2020',
  'pill-normal-bg': '#2a4365',
  'pill-low-bg': '#22543d',
  'btn-sm-bg': '#4a5568',
  'btn-sm-text': '#e2e8f0',
};

function tokensToCssVars(tokens, prefix = '--') {
  const lines = [];
  for (const [key, value] of Object.entries(tokens)) {
    const cssVar = `${prefix}${key}`;
    lines.push(`  ${cssVar}: ${value};`);
  }
  return lines.join('\n');
}

function generateDesignTokensCss() {
  const light = tokensToCssVars(lightTokens);
  const dark = tokensToCssVars(darkTokens);
  return `:root {\n${light}\n}\n\nhtml.dark-mode {\n${dark}\n}`;
}

const outputPath = resolve('assets/design-tokens.css');
const css = generateDesignTokensCss();
writeFileSync(outputPath, css, 'utf-8');
console.log(`✅ Design tokens gegenereerd: ${outputPath}`);