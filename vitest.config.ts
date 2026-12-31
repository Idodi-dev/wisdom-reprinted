import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts'],
    // Starting a test database takes seconds, and more than ten when every test starts at once.
    hookTimeout: 30_000,
    testTimeout: 30_000,
  },
});
