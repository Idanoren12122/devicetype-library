import { defineConfig } from '@playwright/test';
/** Rebuilds the pictures of the opening page from the running app: PW_BASE=<url> npx playwright test -c scripts/shots.config.ts --trace off && python3 scripts/shots-webp.py */
export default defineConfig({ testDir: '.', testMatch: 'shots.ts', workers: 2, timeout: 60_000, reporter: 'list', outputDir: '../test-results/shots', use: { baseURL: process.env.PW_BASE, timezoneId: 'Asia/Jerusalem', deviceScaleFactor: 2, launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } } });
