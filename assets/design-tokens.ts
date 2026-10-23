/**
 * Design Tokens - Single Source of Truth
 * Genereert CSS custom properties voor style.css
 * Alle waarden komen uit de bestaande :root / html.dark-mode in style.css
 */

export const tokens = {
  colors: {
    // Basis kleuren
    bg: { light: '#f5f7fa', dark: '#1a202c' },
    panel: { light: '#ffffff', dark: '#2d3748' },
    mutedPanel: { light: '#edf2f7', dark: '#374151' },
    surface: { light: '#e2e8f0', dark: '#4a5568' },
    text: { light: '#2d3748', dark: '#e2e8f0' },
    textSecondary: { light: '#4a5568', dark: '#a0aec0' },
    muted: { light: '#718096', dark: '#a0aec0' },
    line: { light: '#cbd5e0', dark: '#4a5568' },

    // Header
    headerBg: { light: '#2c5282', dark: '#1e3a5f' },
    headerText: { light: '#ffffff', dark: '#e2e8f0' },

    // Accent / Primary
    accent: { light: '#2c5282', dark: '#63b3ed' },
    accentSoft: { light: '#ebf4ff', dark: '#2a4365' },
    primary: { light: '#2c5282', dark: '#63b3ed' },

    // Status kleuren
    success: { light: '#38a169', dark: '#68d391' },
    error: { light: '#e53e3e', dark: '#fc8181' },
    warning: { light: '#d69e2e', dark: '#ecc94b' },
    concept: { light: '#805ad5', dark: '#b794f4' },
    wacht: { light: '#319795', dark: '#4fd1c5' },
    dueSoon: { light: '#b7791f', dark: '#ecc94b' },
    overdue: { light: '#e53e3e', dark: '#fc8181' },
    done: { light: '#38a169', dark: '#68d391' },

    // Pills
    pillBg: { light: '#edf2f7', dark: '#4a5568' },
    pillText: { light: '#4a5568', dark: '#e2e8f0' },

    // Prioriteiten
    priorityHigh: { light: '#c53030', dark: '#fc8181' },
    priorityNormal: { light: '#2c5282', dark: '#63b3ed' },
    priorityLow: { light: '#2f855a', dark: '#68d391' },
    pillHighBg: { light: '#fff5f5', dark: '#4a2020' },
    pillNormalBg: { light: '#ebf4ff', dark: '#2a4365' },
    pillLowBg: { light: '#f0fff4', dark: '#22543d' },

    // Button small
    btnSmBg: { light: '#e2e8f0', dark: '#4a5568' },
    btnSmText: { light: '#4a5568', dark: '#e2e8f0' },

    // Type kleuren (planning)
    typeJrk: { light: '#2563eb', dark: '#2563eb' },
    typeDep: { light: '#7c3aed', dark: '#7c3aed' },
    typeIb: { light: '#059669', dark: '#059669' },
    typeVpb: { light: '#d97706', dark: '#d97706' },
    typeBtw: { light: '#dc2626', dark: '#dc2626' },
  },

  spacing: {
    xs: '0.25rem',
    sm: '0.5rem',
    md: '0.75rem',
    lg: '1rem',
    xl: '1.5rem',
    '2xl': '2rem',
  },

  radius: {
    sm: '4px',
    md: '6px',
    lg: '8px',
    full: '999px',
  },

  typography: {
    fontFamily: "'Inter', sans-serif",
    sizes: {
      sm: '0.75rem',
      base: '0.85rem',
      md: '0.9rem',
      body: '0.95rem',
      h3: '1rem',
      h1: '1.3rem',
      metric: '1.65rem',
    },
  },

  shadows: {
    sm: '0 1px 2px rgba(0,0,0,0.05)',
    md: '0 4px 6px rgba(0,0,0,0.1)',
    lg: '0 10px 15px rgba(0,0,0,0.1)',
    xl: '0 20px 25px rgba(0,0,0,0.15)',
  },

  transitions: {
    fast: '0.15s ease',
    normal: '0.2s ease',
    slow: '0.3s ease',
  },

  breakpoints: {
    sm: '640px',
    md: '768px',
    lg: '1024px',
    xl: '1280px',
  },

  zIndex: {
    dropdown: 100,
    modal: 1000,
    toast: 2000,
  },

  // Component-specifieke tokens (afgeleid van basis)
  components: {
    button: {
      padding: {
        sm: 'var(--space-xs) var(--space-sm)',
        md: 'var(--space-sm) var(--space-md)',
        lg: 'var(--space-md) var(--space-lg)',
      },
      fontSize: 'var(--font-base)',
      radius: 'var(--radius-md)',
      transition: 'var(--transition-fast)',
    },
    input: {
      padding: 'var(--space-sm) var(--space-md)',
      fontSize: 'var(--font-base)',
      radius: 'var(--radius-md)',
      borderWidth: '1px',
      transition: 'var(--transition-fast)',
    },
    modal: {
      radius: 'var(--radius-lg)',
      padding: 'var(--space-xl)',
      maxWidth: {
        sm: '440px',
        md: '600px',
        lg: '900px',
        xl: '1100px',
        full: '96vw',
      },
    },
    toast: {
      radius: 'var(--radius-md)',
      padding: 'var(--space-md) var(--space-lg)',
      maxWidth: '400px',
    },
    pill: {
      radius: 'var(--radius-full)',
      padding: {
        sm: '2px 8px',
        md: '4px 12px',
      },
      fontSize: {
        sm: 'var(--font-sm)',
        md: 'var(--font-base)',
      },
    },
    select: {
      padding: 'var(--space-sm) var(--space-md)',
      fontSize: 'var(--font-base)',
      radius: 'var(--radius-md)',
    },
  },
} as const;

// Type helpers
export type Tokens = typeof tokens;
export type ColorToken = keyof typeof tokens.colors;
export type SpacingToken = keyof typeof tokens.spacing;
export type RadiusToken = keyof typeof tokens.radius;

/**
 * Genereert CSS custom properties string uit tokens
 * Gebruikt bij build om design-tokens.css te genereren
 */
export function tokensToCssVars(prefix = '--'): string {
  const lines: string[] = [];

  function flatten(obj: Record<string, unknown>, path: string[] = []): void {
    for (const [key, value] of Object.entries(obj)) {
      const newPath = [...path, key];
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        flatten(value as Record<string, unknown>, newPath);
      } else {
        const cssVar = `${prefix}${newPath.join('-')}`;
        lines.push(`  ${cssVar}: ${value};`);
      }
    }
  }

  flatten(tokens);
  return `:root {\n${lines.join('\n')}\n}`;
}

/**
 * Genereert dark mode CSS custom properties
 */
export function tokensToDarkModeCssVars(prefix = '--'): string {
  const lines: string[] = [];

  function flattenDark(obj: Record<string, unknown>, path: string[] = []): void {
    for (const [key, value] of Object.entries(obj)) {
      const newPath = [...path, key];
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        // Check of dit een light/dark object is
        if ('light' in value && 'dark' in value) {
          const cssVar = `${prefix}${newPath.join('-')}`;
          lines.push(`  ${cssVar}: ${(value as { dark: string }).dark};`);
        } else {
          flattenDark(value as Record<string, unknown>, newPath);
        }
      }
    }
  }

  flattenDark(tokens);
  return `html.dark-mode {\n${lines.join('\n')}\n}`;
}

/**
 * Genereert complete CSS (light + dark mode)
 */
export function generateDesignTokensCss(): string {
  return `${tokensToCssVars()}\n\n${tokensToDarkModeCssVars()}`;
}