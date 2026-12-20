// Production-style local launcher. Loads .env.local (never the development
// .env), builds the interface if needed, and starts the compiled server without
// file watching. Real environment variables take precedence over the file.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.resolve(root, process.env.DEEP_HR_ENV_FILE || '.env.local');

function readEnvFile(file) {
  const values = {};
  try {
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!match) continue;
      let value = match[2].trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      values[match[1]] = value;
    }
  } catch {
    // A missing file is reported by the caller with a clear message.
  }
  return values;
}

if (!existsSync(envFile)) {
  console.error(`Local configuration not found: ${envFile}`);
  console.error('Copy .env.local.example to .env.local, set BACKUP_PASSWORD, then run npm run start:local.');
  process.exit(1);
}

const defaults = {
  HOST: '127.0.0.1',
  PORT: '4310',
  DATABASE_PATH: 'data/hr.sqlite',
  STORAGE_PATH: 'storage',
  KEY_PATH: 'data/storage.key',
  SECURE_COOKIES: 'false',
  JOBS_DISABLED: 'false',
};
const fileEnv = readEnvFile(envFile);
const env = { ...defaults, ...fileEnv, ...process.env };
if (!fileEnv.APP_ORIGIN && !process.env.APP_ORIGIN) {
  env.APP_ORIGIN = `http://127.0.0.1:${env.PORT}`;
}

if (String(env.DATABASE_PATH || '').includes('dev-hr')) {
  console.error('Refusing to start local mode with the development database (dev-hr). Use data/hr.sqlite.');
  process.exit(1);
}
if (!env.BACKUP_PASSWORD || String(env.BACKUP_PASSWORD).length < 16) {
  console.warn('Warning: BACKUP_PASSWORD is missing or shorter than 16 characters; scheduled encrypted backups stay disabled.');
}
if (String(env.JOBS_DISABLED).toLowerCase() === 'true') {
  console.warn('Warning: JOBS_DISABLED=true; reminders, attendance sync and scheduled backups will not run.');
}

const dist = path.join(root, 'web', 'dist', 'index.html');
if (!existsSync(dist)) {
  console.log('Building the web interface...');
  const build = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], {
    cwd: root,
    env,
    stdio: 'inherit',
  });
  if (build.status !== 0) {
    console.error('Web interface build failed.');
    process.exit(build.status || 1);
  }
}

console.log(`Starting Deep HR System in local mode at ${env.APP_ORIGIN}`);
const child = spawn(process.execPath, ['server/index.mjs'], { cwd: root, env, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}
child.on('exit', (code, signal) => {
  if (signal) process.exitCode = 0;
  else process.exitCode = code ?? 0;
});
