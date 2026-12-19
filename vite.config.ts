import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/clearfloor/',
  build: { sourcemap: false },
  test: {
    pool: 'forks',
    poolOptions: { forks: { maxForks: 1 } },
    maxWorkers: 1,
    fileParallelism: false,
  },
});
