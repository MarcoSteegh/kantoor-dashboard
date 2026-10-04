import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    // De webroot is deze checkout, dus 'npm run deploy:local' zet gebouwde
    // bundles in assets/ (bv. index-DgN3aI64.js). Die zijn minified en zouden
    // duizenden lint- en typefouten opleveren; het 8-teken-hashpatroon van
    // Vite herkent ze (bronbestanden hebben geen hash).
    ignores: [
      'dist/',
      'coverage/',
      'node_modules/',
      'test-results/',
      'assets/**/*-????????.js',
      'assets/**/*-????????.css',
      'assets/**/*-????????.svg',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrors: 'none',
        },
      ],
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
);
