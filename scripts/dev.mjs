import { spawn, spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const isWindows = process.platform === 'win32';
const npmCommand = isWindows ? 'npm.cmd' : 'npm';
const shell = isWindows;

function runChecked(command, args, label) {
  const result = spawnSync(command, args, {
    cwd: projectRoot,
    stdio: 'inherit',
    shell,
    windowsHide: true,
  });

  if (result.error) {
    throw new Error(`${label} could not start: ${result.error.message}`);
  }

  if (result.status !== 0) {
    throw new Error(`${label} failed with exit code ${result.status ?? 'unknown'}.`);
  }
}

function delay(milliseconds) {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds));
}

async function startDatabase() {
  console.log('\n[ponclet] Starting PostgreSQL with Docker Compose...');
  runChecked('docker', ['compose', 'up', '-d', 'db'], 'Docker Compose');

  console.log('[ponclet] Waiting for PostgreSQL health check...');
  const deadline = Date.now() + 45_000;

  while (Date.now() < deadline) {
    const result = spawnSync(
      'docker',
      ['compose', 'exec', '-T', 'db', 'pg_isready'],
      {
        cwd: projectRoot,
        stdio: 'ignore',
        shell,
        windowsHide: true,
      },
    );

    if (result.error) {
      throw new Error(`Could not check PostgreSQL readiness: ${result.error.message}`);
    }

    if (result.status === 0) {
      console.log('[ponclet] PostgreSQL is ready.\n');
      return;
    }

    await delay(1_000);
  }

  throw new Error('PostgreSQL did not become ready within 45 seconds.');
}

function terminateTree(child) {
  if (!child.pid || child.exitCode !== null) return;

  if (isWindows) {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    return;
  }

  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    // The process may already have exited.
  }
}

async function startApplication() {
  await startDatabase();

  const services = [
    {
      name: 'Backend',
      args: ['run', 'start:dev', '--workspace=backend'],
    },
    {
      name: 'Frontend',
      args: ['run', 'dev:frontend'],
    },
  ];

  const children = [];
  let stopping = false;

  function stopAll(exitCode, except = null) {
    if (stopping) return;
    stopping = true;

    for (const child of children) {
      if (child !== except) terminateTree(child);
    }

    setTimeout(() => process.exit(exitCode), 750).unref();
  }

  for (const service of services) {
    console.log(`[ponclet] Starting ${service.name.toLowerCase()}...`);

    const child = spawn(npmCommand, service.args, {
      cwd: projectRoot,
      stdio: 'inherit',
      shell,
      detached: !isWindows,
      windowsHide: true,
    });

    children.push(child);

    child.on('error', (error) => {
      console.error(`[ponclet] ${service.name} failed to start: ${error.message}`);
      stopAll(1, child);
    });

    child.on('exit', (code, signal) => {
      if (stopping) return;

      const exitCode = code === 0 ? 1 : (code ?? 1);
      console.error(
        `[ponclet] ${service.name} stopped${signal ? ` (${signal})` : ''}. Stopping the other service.`,
      );
      stopAll(exitCode, child);
    });
  }

  console.log('\n[ponclet] Application is running:');
  console.log('  Backend:  http://localhost:3000');
  console.log('  Frontend: http://localhost:3001');
  console.log('\n[ponclet] Press Ctrl+C to stop the application (PostgreSQL remains running).\n');

  process.on('SIGINT', () => stopAll(130));
  process.on('SIGTERM', () => stopAll(143));
}

startApplication().catch((error) => {
  console.error(`\n[ponclet] ${error instanceof Error ? error.message : String(error)}`);
  console.error('[ponclet] Check that Docker is running and that the root .env file exists.');
  process.exitCode = 1;
});
