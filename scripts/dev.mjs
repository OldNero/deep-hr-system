import { spawn } from 'node:child_process';
import { networkInterfaces } from 'node:os';
const vitePort=Number(process.env.VITE_PORT||5173);
const devOrigins=[`http://127.0.0.1:${vitePort}`,`http://localhost:${vitePort}`];
// When the server is exposed on the network, the same pages are reached by the
// machine's LAN address, so those origins must pass the write-origin check too.
const lanAddresses=Object.values(networkInterfaces()).flat().filter(item=>item&&item.family==='IPv4'&&!item.internal).map(item=>item.address);
if(process.env.HOST&&!['127.0.0.1','localhost'].includes(process.env.HOST))for(const address of lanAddresses)devOrigins.push(`http://${address}:${vitePort}`);
const configuredOrigins=(process.env.DEV_APP_ORIGINS||'').split(',').map(value=>value.trim()).filter(Boolean);
const serverEnv={...process.env,DEV_APP_ORIGINS:[...new Set([...devOrigins,...configuredOrigins])].join(',')};
const processes = [spawn(process.execPath,['--env-file-if-exists=.env','--watch','server/index.mjs'],{stdio:'inherit',env:serverEnv}),spawn(process.execPath,['node_modules/vite/bin/vite.js'],{stdio:'inherit'})];
function close(){for(const child of processes) child.kill();}
process.on('SIGINT',close); process.on('SIGTERM',close);
for(const child of processes)child.on('exit',code=>{if(code){close();process.exitCode=code;}});
