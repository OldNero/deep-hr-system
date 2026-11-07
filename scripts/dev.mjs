import { spawn } from 'node:child_process';
const processes = [spawn(process.execPath,['--env-file-if-exists=.env','--watch','server/index.mjs'],{stdio:'inherit'}),spawn(process.execPath,['node_modules/vite/bin/vite.js'],{stdio:'inherit'})];
function close(){for(const child of processes) child.kill();}
process.on('SIGINT',close); process.on('SIGTERM',close);
for(const child of processes)child.on('exit',code=>{if(code){close();process.exitCode=code;}});
