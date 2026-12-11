#!/usr/bin/env node
/**
 * One command to run the whole local stack (Postgres, Redis, backend, frontend) in Docker.
 *
 *   npm run dev:local                 start everything, wait until it is healthy, then follow logs
 *   npm run dev:local -- --no-logs    start and return once healthy
 *
 * Ctrl+C only stops following the logs; the stack keeps running.
 * Stop it with `npm run dev:local:stop`, wipe its data with `npm run dev:local:reset`.
 */
import { spawn, spawnSync } from 'node:child_process';
import { platform } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const followLogs = !process.argv.includes('--no-logs');
const BACKEND_URL = 'http://localhost:3001/health';
const FRONTEND_URL = 'http://localhost:8081';
const READY_TIMEOUT_MS = 6 * 60 * 1000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (msg) => console.log(`\x1b[36m[dev:local]\x1b[0m ${msg}`);
const fail = (msg) => {
  console.error(`\x1b[31m[dev:local] ${msg}\x1b[0m`);
  process.exit(1);
};

function run(cmd, args, opts = {}) {
  return spawnSync(cmd, args, { cwd: root, stdio: 'inherit', ...opts });
}

function dockerReady() {
  return spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0;
}

async function ensureDocker() {
  if (spawnSync('docker', ['--version'], { stdio: 'ignore' }).error) {
    fail('Docker is not installed. Install Docker Desktop: https://www.docker.com/products/docker-desktop/');
  }
  if (dockerReady()) return;

  log('Docker is not running, starting it...');
  if (platform() === 'darwin') spawnSync('open', ['-a', 'Docker']);
  else if (platform() === 'win32') spawnSync('cmd', ['/c', 'start', '', 'Docker Desktop'], { shell: true });
  else fail('Docker daemon is not running. Start it (e.g. `sudo systemctl start docker`) and retry.');

  for (let i = 0; i < 90; i++) {
    if (dockerReady()) return log('Docker is ready.');
    await sleep(2000);
  }
  fail('Docker did not start within 3 minutes. Start Docker Desktop manually and retry.');
}

async function isUp(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

function backendState() {
  const r = spawnSync('docker', ['compose', 'ps', '-a', '--format', '{{.State}}', 'backend'], {
    cwd: root,
    encoding: 'utf8',
  });
  return (r.stdout || '').trim();
}

async function waitUntilReady() {
  log('Waiting for backend (migrations + seed) and frontend...');
  const start = Date.now();
  let restarts = 0;
  let lastState = '';
  while (Date.now() - start < READY_TIMEOUT_MS) {
    if ((await isUp(BACKEND_URL)) && (await isUp(FRONTEND_URL))) return;
    const state = backendState();
    if (state === 'restarting' && lastState !== 'restarting') restarts++;
    lastState = state;
    if (restarts >= 3) break; // crash loop: no point waiting the full timeout
    await sleep(3000);
  }
  run('docker', ['compose', 'logs', '--no-color', '--tail', '80', 'backend']);
  fail('The stack did not become healthy. Backend logs are above.');
}

await ensureDocker();

log('Building and starting containers (first run can take a few minutes)...');
if (run('docker', ['compose', 'up', '--build', '-d', '--remove-orphans']).status !== 0) {
  fail('`docker compose up` failed. See the output above.');
}

await waitUntilReady();

console.log(`
\x1b[32m✔ A3 House of Friends is running\x1b[0m

  Frontend     ${FRONTEND_URL}
  Admin login  ${FRONTEND_URL}/admin/login   (admin / admin123, staff / staff123, chef / chef123)
  Backend API  http://localhost:3001/api
  Postgres     localhost:5433  (a3house / a3house / a3houseoffriends)
  Redis        localhost:6380

  Stop:  npm run dev:local:stop     Wipe data:  npm run dev:local:reset
`);

if (followLogs) {
  log('Following logs (Ctrl+C stops following; the app keeps running)...');
  const child = spawn('docker', ['compose', 'logs', '-f', '--tail', '20', 'backend', 'frontend'], {
    cwd: root,
    stdio: 'inherit',
  });
  process.on('SIGINT', () => child.kill('SIGINT'));
  child.on('exit', () => process.exit(0));
}
