import react from '@vitejs/plugin-react';
import { defineProject } from 'vitest/config';

// Fixed zone so time and GMT-offset formatting is deterministic (GMT+7, no DST).
process.env.TZ = 'Asia/Bangkok';

export default defineProject({
  plugins: [react()],
  test: {
    name: 'web',
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
