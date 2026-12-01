import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The browser only ever calls /api on this origin; Vite forwards it to our backend (C1).
const backend = process.env.API_TARGET ?? 'http://127.0.0.1:3001';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': backend },
  },
  preview: {
    proxy: { '/api': backend },
  },
});
