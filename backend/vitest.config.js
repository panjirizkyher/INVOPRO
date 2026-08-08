import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./tests/setup.js'],
    include: ['tests/**/*.test.js'],
    // better-sqlite3 is synchronous; parallel files would fight over the db
    fileParallelism: false,
    testTimeout: 20000,
  },
});
