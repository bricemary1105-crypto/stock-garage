import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  workers: '50%',
  timeout: 30000,
  expect: { timeout: 5000 },
  reporter: 'list',
  use: { baseURL: 'http://localhost:8123', locale: 'fr-BE', trace: 'retain-on-failure' },
  webServer: { command: 'node tests/serveur.js', url: 'http://localhost:8123', reuseExistingServer: true },
  projects: [
    { name: 'android', use: { ...devices['Pixel 7'], channel: 'msedge' } },
    { name: 'iphone', use: { ...devices['iPhone 14'] } },
  ],
});
