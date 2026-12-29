import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import sonarjs from 'eslint-plugin-sonarjs';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Quality limits. quality/metrics.ts reads them too, so the gate and the report agree. */
export const LIMITS = { cyclomatic: 10, cognitive: 15 };

export default tseslint.config(
  { ignores: ['out/', 'dist/', 'node_modules/', 'quality/fixtures/', 'playwright-report/', 'test-results/', '.superpowers/', 'docs/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: { sonarjs, 'react-hooks': reactHooks },
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      complexity: ['error', LIMITS.cyclomatic],
      'sonarjs/cognitive-complexity': ['error', LIMITS.cognitive],
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
);
