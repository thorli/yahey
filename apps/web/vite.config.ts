import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: '127.0.0.1',
    // Development: API calls go to the local server (npm run dev:server)
    proxy: { '/api': process.env.HPE_API_URL ?? 'http://127.0.0.1:8085' },
  },
});
