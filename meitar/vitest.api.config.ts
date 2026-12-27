import { defineConfig } from 'vitest/config';

/** API tests: a real `wrangler dev` (workerd + local D1 + Durable Objects) driven over HTTP. */
export default defineConfig({
  test: {
    include: ['tests/api/**/*.test.ts'],
    environment: 'node',
    globalSetup: ['tests/api/setup.ts'],
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
