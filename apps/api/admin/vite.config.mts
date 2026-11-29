import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  plugins: [react(), tailwind()],
  build: { outDir: '../console-dist', emptyOutDir: true, target: 'es2022' },
  server: { port: 5274, proxy: { '/api': 'http://127.0.0.1:3011' } },
});
