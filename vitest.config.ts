import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/src/**/*.test.ts', 'apps/web/src/**/*.test.ts', 'relay/src/**/*.test.ts', 'omarchy/**/*.test.ts'],
    environment: 'node',
  },
});
