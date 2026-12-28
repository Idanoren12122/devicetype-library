import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/e2e', fullyParallel: true, retries: 0, reporter: [['list']], timeout: 45_000, expect: { timeout: 7000 },
  use: { baseURL: process.env.PW_BASE ?? `http://localhost:${process.env.E2E_PORT ?? 8799}`, serviceWorkers: 'allow', locale: 'he-IL', timezoneId: 'Asia/Jerusalem' },
  projects: [{ name: 'phone', use: { ...devices['Pixel 7'] } }],
  webServer: process.env.PW_BASE ? undefined : { command: 'bash tests/e2e/server.sh', url: `http://localhost:${process.env.E2E_PORT ?? 8799}/api/health`, reuseExistingServer: true, timeout: 90_000 },
});
