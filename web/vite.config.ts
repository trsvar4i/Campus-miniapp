import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    // В обычной сборке приложение отдаётся с корня; в демо для GitHub Pages — из /Campus-miniapp/
    base: env.VITE_BASE || '/',
    plugins: [react()],
    server: {
      host: true,
      port: 5173,
      allowedHosts: true, // для туннелей (ngrok / cloudflared) при тесте в Telegram
      proxy: { '/api': 'http://localhost:3001' },
    },
  };
});
