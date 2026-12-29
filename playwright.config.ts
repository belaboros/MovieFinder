import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/acceptance',
  timeout: 30_000,
  workers: process.env.CI ? 1 : 2,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
});
