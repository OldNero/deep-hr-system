import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';
const environment=(globalThis as typeof globalThis&{process?:{env?:Record<string,string|undefined>}}).process?.env||{};
const apiPort=Number(environment.PORT||4310);
const vitePort=Number(environment.VITE_PORT||5173);const viteHost=environment.VITE_HOST||'127.0.0.1';
export default defineConfig({
  root: 'web',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./web/src', import.meta.url)) } },
  server: {host: viteHost, port: vitePort, strictPort: true, proxy: {'/api': `http://127.0.0.1:${apiPort}`}},
  build: {outDir: 'dist', emptyOutDir: true}
});
