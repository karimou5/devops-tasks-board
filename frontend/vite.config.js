import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    // En dev (npm run dev), /api est relayé vers le backend local, comme le fait nginx en conteneur.
    proxy: {
      '/api': { target: process.env.API_URL || 'http://localhost:3000', rewrite: (p) => p.replace(/^\/api/, '') },
    },
  },
});
