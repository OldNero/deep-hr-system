import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const environment=(globalThis as typeof globalThis&{process?:{env?:Record<string,string|undefined>}}).process?.env||{};
const apiPort=Number(environment.PORT||4310);
const vitePort=Number(environment.VITE_PORT||5173);
export default defineConfig({
  root: 'web',
  plugins: [react()],
  server: {host: '127.0.0.1', port: vitePort, strictPort: true, proxy: {'/api': `http://127.0.0.1:${apiPort}`}},
  build: {outDir: 'dist', emptyOutDir: true}
});
