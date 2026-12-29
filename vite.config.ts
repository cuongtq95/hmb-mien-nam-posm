import { defineConfig, loadEnv } from 'vite';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({mode}) => ({
  base: './',
  plugins: [react(), tailwindcss(), {
    name: 'posm-offline-shell',
    apply: 'build',
    writeBundle(options) {
      const dir=options.dir!
      const files=['index.html', ...readdirSync('public').filter(f=>/\.(png|ico|webmanifest)$/.test(f)),
        ...readdirSync(join(dir,'assets')).filter(f=>/\.(js|css|woff2|png|svg)$/.test(f)).map(f=>'assets/'+f)]
      const hash=createHash('sha256')
      for(const file of files.sort())hash.update(file).update(readFileSync(join(dir,file)))
      const source=readFileSync('shell-worker.js','utf8').replace('__SHELL_FILES__',JSON.stringify(files))
        .replace('__BUILD_ID__',hash.digest('hex').slice(0,16))
      writeFileSync(join(dir,'sw.js'),source)
    },
  }, {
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
