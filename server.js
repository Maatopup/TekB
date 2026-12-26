/**
 * cPanel / Passenger entry point.
 *
 * One process serves the pre-built Next.js app. No background worker, poller or
 * second HTTP server is started here: Passenger/LiteSpeed already supervises
 * the process, and cron-driven work lives behind /api/cron/reconcile.
 *
 * First-run setup is single-flight. Passenger can start several workers at
 * once; only the worker holding data/.tekb-setup.lock runs migrate + seed, and
 * the others wait for the database to become ready. This prevents the old
 * behaviour where every worker spawned its own `tsx` child processes.
 */
const { createServer } = require('http');
const { parse } = require('url');
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const appRoot = __dirname;
// Align SQLite paths, .next and .env with the application root. Passenger is
// allowed to start the app from any working directory.
try {
  process.chdir(appRoot);
} catch {
  /* read-only cwd is fine as long as paths are absolute */
}

try {
  process.loadEnvFile?.('.env');
} catch (error) {
  if (error?.code !== 'ENOENT') console.warn('[setup] could not load .env:', error.message);
}

const next = require('next');

const dev = process.env.NODE_ENV === 'development';
// Passenger/LiteSpeed sets HOSTNAME to the machine name, so do not use it as
// a bind address. HOST is reserved for an explicit override.
const hostname = process.env.HOST || '0.0.0.0';
const rawPort = String(process.env.PORT || '3000').trim();
// Passenger normally supplies a TCP port. A Unix socket path is also accepted.
const listenTarget = /^\d+$/.test(rawPort) ? Number(rawPort) : rawPort;
const port = typeof listenTarget === 'number' ? listenTarget : 3000;
const setupLockPath = path.join(appRoot, 'data', '.tekb-setup.lock');
const SETUP_LOCK_STALE_MS = 10 * 60 * 1000;
const SETUP_WAIT_MS = 120 * 1000;

function databasePath() {
  const configured = (process.env.DATABASE_URL || 'file:./data/tekb.db').replace(/^file:/, '');
  return path.isAbsolute(configured) ? configured : path.resolve(appRoot, configured);
}

function openReadonly(file) {
  const requested = (process.env.TEKB_SQLITE_DRIVER || '').trim().toLowerCase();
  const useNode = requested === 'node' || requested === 'node:sqlite' || requested === 'builtin';
  const useBetter = requested === 'better' || requested === 'better-sqlite3' || requested === 'native';

  if (!useNode) {
    try {
      const Database = require('better-sqlite3');
      return new Database(file, { readonly: true, fileMustExist: true });
    } catch (error) {
      if (useBetter) throw error;
    }
  }

  // Node 22.5+ ships SQLite, so a cPanel host without build tools can still
  // inspect/migrate the same database file when the native module is missing.
  const { DatabaseSync } = require('node:sqlite');
  return new DatabaseSync(file, { readOnly: true });
}

function needsSetup() {
  if (process.env.AUTO_SETUP === 'false') return false;

  const file = databasePath();
  if (!fs.existsSync(file)) return true;

  let db;
  try {
    db = openReadonly(file);
    const row = db.prepare('select count(*) as count from tenants').get();
    // better-sqlite3 returns an object; node:sqlite returns an array.
    const count = Array.isArray(row) ? row[0] : row?.count;
    return Number(count ?? 0) === 0;
  } catch {
    // The file exists but the schema has not been created yet.
    return true;
  } finally {
    try {
      db?.close();
    } catch {
      /* ignore */
    }
  }
}

function appendSetupLog(text) {
  try {
    fs.appendFileSync(
      path.join(appRoot, 'setup.log'),
      `[${new Date().toISOString()}] ${text}\n`,
      'utf8',
    );
  } catch {
    /* logging must never block startup */
  }
}

function runSetupScript(script) {
  const tsx = path.join(appRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  if (!fs.existsSync(tsx)) {
    throw new Error(
      'tsx is not installed. Click "Run NPM Install" in cPanel, then Restart. ' +
        'If this is an older ZIP, upload the latest cPanel prebuilt ZIP first.',
    );
  }

  console.log(`[setup] running ${script}`);
  appendSetupLog(`running ${script}`);

  const result = spawnSync(process.execPath, [tsx, script], {
    cwd: appRoot,
    env: process.env,
    encoding: 'utf8',
    timeout: 180_000,
    maxBuffer: 10 * 1024 * 1024,
  });

  const output = `${result.stdout || ''}${result.stderr || ''}`.trim();
  if (output) {
    console.log(output);
    appendSetupLog(output);
  }
  if (result.error) throw result.error;
  if (result.signal) throw new Error(`${script} was terminated by ${result.signal}`);
  if (result.status !== 0) {
    throw new Error(`${script} failed with exit code ${result.status}`);
  }
}

function acquireSetupLock() {
  fs.mkdirSync(path.dirname(setupLockPath), { recursive: true });
  try {
    const fd = fs.openSync(setupLockPath, 'wx');
    fs.writeSync(fd, `${process.pid} ${new Date().toISOString()}\n`);
    fs.closeSync(fd);
    return true;
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error;
    try {
      const age = Date.now() - fs.statSync(setupLockPath).mtimeMs;
      let ownerAlive = true;
      try {
        const pid = Number(fs.readFileSync(setupLockPath, 'utf8').split(/\s+/)[0]);
        if (Number.isInteger(pid) && pid > 0) {
          try {
            process.kill(pid, 0);
          } catch (probeError) {
            ownerAlive = probeError?.code === 'EPERM';
          }
        }
      } catch {
        /* unreadable lock; rely on age */
      }
      if (!ownerAlive || age > SETUP_LOCK_STALE_MS) {
        fs.unlinkSync(setupLockPath);
        return acquireSetupLock();
      }
    } catch {
      /* lock disappeared between checks; retry below */
    }
    return false;
  }
}

function releaseSetupLock() {
  try {
    fs.unlinkSync(setupLockPath);
  } catch {
    /* already removed */
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function ensureDatabase() {
  if (!needsSetup()) {
    console.log('[setup] database already initialised');
    return;
  }

  const deadline = Date.now() + SETUP_WAIT_MS;
  while (Date.now() < deadline) {
    if (acquireSetupLock()) {
      try {
        // Another worker may have finished setup while we were waiting for the
        // lock. Re-check before spawning migration/seed children.
        if (!needsSetup()) {
          console.log('[setup] another worker initialised the database');
          return;
        }

        console.log('[setup] database is missing or empty — creating schema and demo tenant');
        appendSetupLog('database is missing or empty — starting first-run setup');
        runSetupScript('scripts/migrate.ts');
        runSetupScript('scripts/seed.ts');
        appendSetupLog('first-run setup complete');
        console.log('[setup] database ready');
        return;
      } finally {
        releaseSetupLock();
      }
    }

    // Another Passenger worker owns setup. Wait for its database rather than
    // starting a second migration/seed (and two more child processes).
    if (!needsSetup()) {
      console.log('[setup] database initialised by another worker');
      return;
    }
    await wait(500);
  }

  throw new Error(
    'Timed out waiting for another worker to initialise the database. Check setup.log and restart the app.',
  );
}

async function main() {
  try {
    await ensureDatabase();
  } catch (error) {
    console.error('[setup] first-run setup failed:', error);
    appendSetupLog(`first-run setup FAILED: ${error?.stack || error}`);
    process.exit(1);
  }

  if (!dev && !fs.existsSync(path.join(appRoot, '.next', 'BUILD_ID'))) {
    console.error(
      '[server] production build is missing (.next/BUILD_ID). Run "Run JS Script" → cpanel-upgrade, or upload the prebuilt ZIP.',
    );
    process.exit(1);
  }

  const app = next({ dev, hostname, port, dir: appRoot });
  const handle = app.getRequestHandler();

  try {
    await app.prepare();
  } catch (error) {
    console.error('[server] failed to start Next.js', error);
    process.exit(1);
  }

  let shuttingDown = false;
  let shutdownPromise = null;

  const server = createServer((req, res) => {
    const parsedUrl = parse(req.url || '/', true);
    handle(req, res, parsedUrl).catch((error) => {
      console.error('[server] request failed', error);
      if (!res.headersSent) res.statusCode = 500;
      res.end('Internal Server Error');
    });
  });

  server.on('error', (error) => {
    console.error('[server] HTTP server error', error);
    if (!server.listening && !shuttingDown) process.exit(1);
  });
  // LiteSpeed already applies edge timeouts; these bound slow clients so a
  // stalled connection cannot pin memory in the Passenger worker.
  server.requestTimeout = 60_000;
  server.headersTimeout = 65_000;

  const onListening = () => {
    const address =
      typeof listenTarget === 'number' ? `http://${hostname}:${listenTarget}` : `unix:${listenTarget}`;
    console.log(`[server] TekB ready on ${address}`);
  };
  if (typeof listenTarget === 'number') {
    server.listen(listenTarget, hostname, onListening);
  } else {
    server.listen(listenTarget, onListening);
  }

  const shutdown = (signal) => {
    if (shutdownPromise) return shutdownPromise;
    shuttingDown = true;
    console.log(`[server] ${signal} received, shutting down`);

    shutdownPromise = (async () => {
      const force = setTimeout(() => {
        console.warn('[server] shutdown grace period expired; closing connections');
        try {
          server.closeAllConnections?.();
        } catch {
          /* older Node */
        }
      }, 8_000);
      force.unref();

      await new Promise((resolve) => {
        server.close(() => resolve());
        try {
          server.closeIdleConnections?.();
        } catch {
          /* older Node */
        }
      });

      clearTimeout(force);
      try {
        await app.close();
      } catch (error) {
        console.warn('[server] Next.js close failed:', error?.message || error);
      }
      try {
        await globalThis.__tekbCloseDatabase?.();
      } catch (error) {
        console.warn('[server] database close failed:', error?.message || error);
      }
      console.log('[server] shutdown complete');
      process.exit(0);
    })();

    // Absolute failsafe: never leave a zombie Passenger process behind.
    const hardStop = setTimeout(() => process.exit(1), 15_000);
    hardStop.unref();
    return shutdownPromise;
  };

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('uncaughtException', (error) => {
    console.error('[server] uncaught exception', error);
    void shutdown('uncaughtException');
  });
  process.once('unhandledRejection', (reason) => {
    console.error('[server] unhandled rejection', reason);
    // A rejected promise leaves the process in an unknown state; shut down so
    // Passenger can restart one clean worker instead of keeping a leaky one.
    void shutdown('unhandledRejection');
  });

  // The flag is read by tests and by cPanel diagnostics; it is not a lock.
  globalThis.__tekbServerStarted = !shuttingDown;
}

main().catch((error) => {
  console.error('[server] fatal startup error', error);
  process.exit(1);
});
