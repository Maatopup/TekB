/**
 * cPanel / Passenger entry point.
 *
 * cPanel's Node.js Selector starts this file and provides PORT. In production
 * it expects a pre-built Next.js app (`npm run build`). Local development
 * should continue to use `npm run dev`.
 *
 * First-run convenience: if the configured SQLite database is missing or has
 * no tenants, this file applies the migrations and seeds the demo tenant before
 * starting Next.js. That makes a cPanel install possible without Terminal or
 * the "Run JS Script" button. Set AUTO_SETUP=false to disable it.
 */
const { createServer } = require('http');
const { parse } = require('url');
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const next = require('next');

try {
  process.loadEnvFile?.('.env');
} catch (error) {
  if (error?.code !== 'ENOENT') console.warn('[setup] could not load .env:', error.message);
}

const appRoot = __dirname;
const dev = process.env.NODE_ENV === 'development';
const hostname = process.env.HOSTNAME || '0.0.0.0';
const port = Number(process.env.PORT || 3000);

function databasePath() {
  const configured = (process.env.DATABASE_URL || 'file:./data/tekb.db').replace(/^file:/, '');
  return path.isAbsolute(configured) ? configured : path.join(appRoot, configured);
}

function needsSetup() {
  if (process.env.AUTO_SETUP === 'false') return false;

  const file = databasePath();
  if (!fs.existsSync(file)) return true;

  let db;
  try {
    const { DatabaseSync } = require('node:sqlite');
    db = new DatabaseSync(file, { readOnly: true });
    const row = db.prepare('select count(*) as count from tenants').get();
    return !row || Number(row.count) === 0;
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
    maxBuffer: 10 * 1024 * 1024,
  });

  const output = `${result.stdout || ''}${result.stderr || ''}`.trim();
  if (output) {
    console.log(output);
    appendSetupLog(output);
  }
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${script} failed with exit code ${result.status}`);
  }
}

function ensureDatabase() {
  if (!needsSetup()) {
    console.log('[setup] database already initialised');
    return;
  }

  console.log('[setup] database is missing or empty — creating schema and demo tenant');
  appendSetupLog('database is missing or empty — starting first-run setup');
  runSetupScript('scripts/migrate.ts');
  runSetupScript('scripts/seed.ts');
  appendSetupLog('first-run setup complete');
  console.log('[setup] database ready');
}

try {
  ensureDatabase();
} catch (error) {
  console.error('[setup] first-run setup failed:', error);
  appendSetupLog(`first-run setup FAILED: ${error?.stack || error}`);
  process.exit(1);
}

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app
  .prepare()
  .then(() => {
    const server = createServer((req, res) => {
      const parsedUrl = parse(req.url || '/', true);
      handle(req, res, parsedUrl).catch((error) => {
        console.error('[server] request failed', error);
        if (!res.headersSent) res.statusCode = 500;
        res.end('Internal Server Error');
      });
    });

    server.listen(port, hostname, () => {
      console.log(`[server] TekB ready on http://${hostname}:${port}`);
    });

    const shutdown = (signal) => {
      console.log(`[server] ${signal} received, shutting down`);
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(1), 10_000).unref();
    };
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  })
  .catch((error) => {
    console.error('[server] failed to start Next.js', error);
    process.exit(1);
  });
