import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: 'esm',
  platform: 'node',
  target: 'node22',
  clean: true,
  // The shared package ships TypeScript source; bundle it into the server build.
  noExternal: ['@quake/shared'],
});
