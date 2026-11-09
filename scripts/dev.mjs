import { spawn } from 'node:child_process';
const vitePort=Number(process.env.VITE_PORT||5173);
const devOrigins=[`http://127.0.0.1:${vitePort}`,`http://localhost:${vitePort}`];
const configuredOrigins=(process.env.DEV_APP_ORIGINS||'').split(',').map(value=>value.trim()).filter(Boolean);
const serverEnv={...process.env,DEV_APP_ORIGINS:[...new Set([...devOrigins,...configuredOrigins])].join(',')};
const processes = [spawn(process.execPath,['--env-file-if-exists=.env','--watch','server/index.mjs'],{stdio:'inherit',env:serverEnv}),spawn(process.execPath,['node_modules/vite/bin/vite.js'],{stdio:'inherit'})];
function close(){for(const child of processes) child.kill();}
process.on('SIGINT',close); process.on('SIGTERM',close);
for(const child of processes)child.on('exit',code=>{if(code){close();process.exitCode=code;}});
