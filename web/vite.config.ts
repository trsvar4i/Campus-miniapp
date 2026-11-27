import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    allowedHosts: true, // для туннелей (ngrok / cloudflared) при тесте в Telegram
    proxy: { '/api': 'http://localhost:3001' },
  },
});
