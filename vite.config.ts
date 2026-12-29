import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({mode}) => ({
  base: './',
  plugins: [react(), tailwindcss(), {
    name: 'posm-optional-endpoint',
    transformIndexHtml: {
      order: 'pre',
      handler: html => html.replace('%VITE_APPS_SCRIPT_URL%', loadEnv(mode, '.', 'VITE_').VITE_APPS_SCRIPT_URL?.replaceAll('&', '&amp;').replaceAll('"', '&quot;') || ''),
    },
  }],
  server: {
    port: 3010,
    host: '0.0.0.0',
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
}));
