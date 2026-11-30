import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const apiProxyTarget = {
  target: 'http://127.0.0.1:8000',
  changeOrigin: true,
  timeout: 300000,
  proxyTimeout: 300000,
};

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/health': apiProxyTarget,
      '/ready': apiProxyTarget,
      '/databases': apiProxyTarget,
      '/generate': apiProxyTarget,
    },
  },
});
