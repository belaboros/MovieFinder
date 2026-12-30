import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import sonarjs from 'eslint-plugin-sonarjs';
import globals from 'globals';
import tseslint from 'typescript-eslint';
// quality/metrics.ts reads the same file, so the gate and the report agree.
import LIMITS from './quality/limits.json' with { type: 'json' };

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
  {
    // These rules need the types, so they see mistakes that the compiler accepts.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      // What comes from a file or a service must be checked before it is used.
      '@typescript-eslint/no-unsafe-argument': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'error',
      '@typescript-eslint/no-unsafe-call': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      '@typescript-eslint/no-unsafe-return': 'error',
      // Work that nobody waits for hides its problems.
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector: "NewExpression[callee.name='URL'] MemberExpression[object.name=/^(req|request)$/][property.name='url']",
          message: 'Any program can send an unreadable address, and new URL then stops the app. Use URL.parse and handle null.',
        },
      ],
    },
  },
  {
    files: ['tests/acceptance/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.property.name='press'][arguments.0.value=/^(End|Home|PageUp|PageDown)$/]",
          message: 'Chromium drops a scrolling key that comes too early. Use scrollWith or pressAtRest from launch.ts.',
        },
      ],
    },
  },
);
