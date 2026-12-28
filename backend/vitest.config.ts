import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    include: ['src/**/*.spec.ts', 'test/**/*.test.ts'],
    setupFiles: ['test/helpers/environment.ts'],
    testTimeout: 20_000,
    hookTimeout: 180_000,
    // each file uses up to 20 database connections
    maxWorkers: 2,
  },
});
