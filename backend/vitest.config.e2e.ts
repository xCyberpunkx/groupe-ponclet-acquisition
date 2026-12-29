import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // E2E specs share the same PostgreSQL fixture database.
    // Run files sequentially so temporary records cannot leak into
    // tests that assert the exact five-company assignment dataset.
    fileParallelism: false,
  },
});
