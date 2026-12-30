import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    setupFiles: 'tests/support/clean-up.ts',
    include: ['src/**/*.test.{ts,tsx}', 'quality/*.test.ts'],
  },
});
