import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
const vitePort=Number(process.env.VITE_PORT||5173);
const devOrigins=[`http://127.0.0.1:${vitePort}`,`http://localhost:${vitePort}`];
// When the server is exposed on the network, the same pages are reached by the
// machine's LAN address, so those origins must pass the write-origin check too.
const lanAddresses=Object.values(networkInterfaces()).flat().filter(item=>item&&item.family==='IPv4'&&!item.internal).map(item=>item.address);
if(process.env.HOST&&!['127.0.0.1','localhost'].includes(process.env.HOST))for(const address of lanAddresses)devOrigins.push(`http://${address}:${vitePort}`);
const configuredOrigins=(process.env.DEV_APP_ORIGINS||'').split(',').map(value=>value.trim()).filter(Boolean);
// `.env` is read here rather than through `node --env-file-if-exists`: passing
// that flag alongside --watch-path makes the watcher fall back to watching the
// whole working directory, so SQLite's WAL files restarted the server on every
// write. Real environment variables keep precedence, like --env-file does.
const fileEnv={};
try{
  for(const line of readFileSync('.env','utf8').split(/\r?\n/)){
    const match=line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);if(!match)continue;
    let value=match[2].trim();
    if((value.startsWith('"')&&value.endsWith('"'))||(value.startsWith("'")&&value.endsWith("'")))value=value.slice(1,-1);
    fileEnv[match[1]]=value;
  }
}catch{}
const baseEnv={...fileEnv,...process.env};
const serverEnv={...baseEnv,DEV_APP_ORIGINS:[...new Set([...devOrigins,...configuredOrigins])].join(',')};
// On Windows, `node --watch` without a path watches every module the process
// loads, including node_modules. Opening a module updates its access time,
// which the watcher reports as a change, so parsing a resume (which loads
// pdfjs, jszip and friends) restarts the server mid-parse over and over.
// Restrict the watcher to the folders that hold our own code.
const processes = [spawn(process.execPath,['--watch-path=server','--watch-path=scripts','server/index.mjs'],{stdio:'inherit',env:serverEnv}),spawn(process.execPath,['node_modules/vite/bin/vite.js'],{stdio:'inherit',env:baseEnv})];
function close(){for(const child of processes) child.kill();}
process.on('SIGINT',close); process.on('SIGTERM',close);
for(const child of processes)child.on('exit',code=>{if(code){close();process.exitCode=code;}});
