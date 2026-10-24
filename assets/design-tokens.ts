// Design token source of truth — import this in components
export const tokens = {
  colors: {
    light: { primary: '#2563eb', secondary: '#475569', success: '#16a34a', warning: '#ca8a04', danger: '#dc2626', info: '#0891b2', gray: '#64748b', surface: '#ffffff', background: '#f8fafc', text: '#0f172a', muted: '#334155', border: '#e2e8f0', divider: '#cbd5e1' },
    dark: { primary: '#3b82f6', secondary: '#94a3b8', success: '#22c55e', warning: '#eab308', danger: '#ef4444', info: '#06b6d4', gray: '#94a3b8', surface: '#0f172a', background: '#020617', text: '#f8fafc', muted: '#cbd5e1', border: '#334155', divider: '#475569' },
  },
  spacing: { xs: '0.25rem', sm: '0.5rem', md: '1rem', lg: '1.5rem', xl: '2rem', '2xl': '4rem' },
  radius: { sm: '0.25rem', md: '0.375rem', lg: '0.5rem', xl: '0.75rem', full: '9999px' },
  typography: { font: "'Inter', ui-sans-serif, system-ui, sans-serif", mono: "'JetBrains Mono', ui-monospace, monospace", base: '1rem', lg: '1.125rem', xl: '1.25rem', '2xl': '1.5rem', '3xl': '1.875rem', '4xl': '2.25rem', heading: { font: 'inherit', weight: 700, tracking: '-0.025em', lineHeight: 1.2 } },
  shadows: { sm: '0 1px 2px 0 rgb(0 0 0 / 0.05)', md: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)', lg: '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)', xl: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)', inset: 'inset 0 2px 4px 0 rgb(0 0 0 / 0.05)' },
  transitions: { fast: '150ms ease', base: '200ms ease', slow: '300ms ease', easeInOut: 'cubic-bezier(0.4, 0, 0.2, 1)' },
  zIndex: { base: 0, sticky: 100, dropdown: 200, overlay: 300, modal: 400, popover: 500, tooltip: 600 },
  breakpoints: { sm: '640px', md: '768px', lg: '1024px', xl: '1280px', '2xl': '1536px' },
  component: { buttonHeight: '2.5rem', inputHeight: '2.5rem', borderWidth: '1px', focusRingWidth: '2px', focusRingOffset: '2px' },
};
