# Shared-hosting optimisation report

This report records what was actually causing excess Node.js processes, memory
growth and unreliable background work on cPanel/LiteSpeed/Passenger, what was
changed, and how the result was verified. It is deliberately about causes, not
just about reducing a worker count.

## 1. What was inspected

- `server.js`, `package.json`, `next.config.mjs`
- `src/db/index.ts`, `src/db/migrate-sync.ts`, `src/instrumentation.ts`, `scripts/migrate.ts`, `scripts/seed.ts`
- Every server-side `setInterval` / `setTimeout` call site
- `/api/cron/reconcile`, `/api/notifications/stream`, WhatsApp and provider webhooks
- `purchase.ts`, `wallet.ts`, `referrals.ts`, `payvessel.ts`, `notifications.ts`
- SQLite schema indexes and all migrations
- `CPANEL_DEPLOYMENT.md`, `FRESH_INSTALL.md`, `README.md`

## 2. Actual causes of excessive process and memory use

| # | Cause found in the original design | Effect | Resolution |
| --- | --- | --- | --- |
| 1 | First-run setup ran from application startup in every Passenger worker, spawning `tsx` migrate and seed children | Each cold start/restart could run several Node processes and duplicate schema work; workers failed with `duplicate column name` | Single-flight `data/.tekb-setup.lock` lease (PID-liveness + 10-minute stale guard), re-check inside the lock, other workers wait for the database. Children only run on the first successful setup. |
| 2 | `src/instrumentation.ts` pulled the native DB layer into every worker/bundle at boot | Every worker opened a database before serving; builds also failed because webpack tried to bundle `better-sqlite3` | Removed instrumentation. The DB opens lazily through one `globalThis` state and `server.js` owns first-run setup. |
| 3 | The app required Node.js 22.13+ through built-in `node:sqlite` | The Node 20 cPanel target could not run the app, encouraging restarts/Node-version churn | Replaced the default driver with `better-sqlite3@12.11.1` (Node 20.12+ through 26), kept the Drizzle `sqlite-proxy` API, and added the native dependency as **optional**. A small driver adapter falls back to Node 22.13+ built-in `node:sqlite` when the host cannot load/build the native binary (e.g. old glibc), so one deployment package works on both. |
| 4 | Two possible start paths (`next start` in `package.json` and the Passenger `server.js`) | A manual `npm start` plus Passenger could create two independent HTTP listeners and duplicate schedulers | `npm start` now runs `node server.js`; it is the only listener. `next()` is given the same host/port. |
| 5 | No `SIGTERM` / `SIGINT` lifecycle | SQLite handles, keep-alive sockets and timers stayed alive while Passenger started a replacement worker; overlapping workers increased memory and write contention | `server.js` now stops accepting requests, closes idle connections, force-closes after 8 s, calls `app.close()`, closes both SQLite connections, and exits 0. A 15 s failsafe prevents zombie workers. |
| 6 | The notification SSE route created `setInterval`/`setTimeout` without clearing them on disconnect | One timer per abandoned browser/SSE connection leaked for the life of the worker | Single `close()` clears both timers, a re-entrancy guard stops stacked polling, `cancel()` closes the stream, and the timers are `unref()`'d. Streams also end after 60 s so clients reconnect cleanly. |
| 7 | The write mutex was module-local, but Next bundles the DB module into more than one server chunk | Different routes could believe they were the only writer and try to open `BEGIN IMMEDIATE` on the same connection | The writer chain now lives on `globalThis`, so every bundled copy shares one queue. Cross-process writers are serialised by SQLite `BEGIN IMMEDIATE` + `busy_timeout=15000`. |
| 8 | SQLite ran without a reliable cross-worker busy timeout/WAL setup | `database is locked` failures and retries under concurrent webhooks, cron and purchases | WAL, `foreign_keys=ON`, `synchronous=NORMAL`, `busy_timeout=15000`, `wal_autocheckpoint=1000` and `journal_size_limit=64 MiB` are applied to both handles. |
| 9 | `purchase()` used a read-then-insert idempotency check, and `creditWalletTx` could race on first wallet creation | Duplicate orders could be attempted, or a customer could see a 500 after a harmless duplicate | `(tenant_id, idempotency_key)` unique index + conflict recovery returns the winner; wallet creation uses `ON CONFLICT DO NOTHING` then re-reads the row. |
| 10 | PayVessel webhook retries could create a new random reference, and concurrent deliveries could both pass the payment lookup | Duplicate wallet credits or a 500 retry loop | Missing provider references now use a stable SHA-256 of the raw body; `payments.reference` / `wallet_ledger.reference` remain unique; the loser of a concurrent delivery catches the unique conflict and returns “already processed”. |
| 11 | Notifications had no idempotency key | Provider retries and webhook redeliveries sent duplicate in-app/email/SMS/push alerts | Migration `0015` adds `notifications.dedupe_key` and a partial unique index. `notify()` inserts with `ON CONFLICT DO NOTHING` and only dispatches channels whose row was newly created. Low-stock alerts also use a stock-level key. |
| 12 | Referral commission insert was check-then-insert | Two workers settling the same transaction could collide or double-notify | Commission insert uses `ON CONFLICT DO NOTHING` with the existing unique `(transaction, referrer, kind)` index; no wallet credit happens for the losing insert. |
| 13 | Migration runner wrapped each file/statement inconsistently and concurrent workers could apply the same migration | Half-applied schema, `duplicate column name`, manual cleanup | Each migration runs in its own `BEGIN IMMEDIATE` transaction and re-checks the `__migrations` row inside that transaction. Leading SQL comments no longer cause statements to be silently dropped. |
| 14 | The cron lock was only released on success | A failed reconcile could block the cron until the 5-minute expiry | Release runs in `finally`; the expiry row remains as a crash/kill safety net. |
| 15 | Compression was handled by both Node and LiteSpeed | Double gzip work and extra buffering per worker | Next.js `compress: false`; LiteSpeed/Passenger handles compression at the edge. |

Background work was also checked for accidental per-worker schedulers. There are
no boot-time pollers: reconciliation/draining is triggered by
`/api/cron/reconcile`, email queues are drained by that route, and WhatsApp is
webhook-driven. The WhatsApp inbound message claim is atomic through the unique
`(tenant_id, message_id)` index, so provider redelivery cannot run the bot twice.

## 3. Process model after the change

- **Normal steady state:** one Node process (`node server.js`) and no child
  processes.
- **First boot with an empty database:** one setup owner runs
  `scripts/migrate.ts` then `scripts/seed.ts` as short-lived children. A second
  Passenger worker logs `another worker initialised the database` and waits; it
  does not spawn its own migrate/seed.
- **Restart:** Passenger sends `SIGTERM`; the process closes the HTTP server,
  Next.js and both SQLite handles, then exits.
- **Recurring work:** cPanel Cron calls `/api/cron/reconcile` with the
  `CRON_SECRET`; no application timer is required.

Passenger may still run more than one worker (for example during a rolling
restart). Correctness does not depend on there being exactly one worker: the
database-level locks and unique indexes make payments, commissions and
notifications idempotent. One worker is still the recommended shared-hosting
configuration because SQLite has one writer at a time.

## 4. Verification performed

- `npx tsc --noEmit` — 0 errors.
- `npm test` — **103 tests, 103 pass, 0 fail** with `better-sqlite3` and with `TEKB_SQLITE_DRIVER=node`, including:
  - migrations on a fresh in-memory database,
  - concurrent wallet credits with one ledger row,
  - notification dedupe by event + reference,
  - the migration runner is idempotent when run twice,
  - purchase idempotency-conflict recognition,
  - closing both database handles clears the global state.
- `npm run build` — production build succeeds with `better-sqlite3` present and with the native module temporarily removed (fallback build).
- `node --check server.js` — syntax OK.
- Production smoke test on `PORT=3121` with a copy of the live database (native driver), and on `PORT=3125/3126` with a fresh database using `node:sqlite`:
  - `/api/health` → 200,
  - `/login` → 200,
  - migration `0015_notification_dedupe.sql` applied,
  - one `node server.js` process, no children, 11 threads / 30 FDs at idle
    (~179 MB RSS in this sandbox),
  - `SIGTERM` logged `[server] SIGTERM received, shutting down` and
    `[server] shutdown complete`.
- Two workers started at the same time against an empty database:
  - only the lock owner applied migrations `0000`–`0015` and seeded,
  - the other logged `[setup] another worker initialised the database`,
  - both served `/api/health` with 200.

## 5. Data-safety notes

- No table, column or historical row is dropped by this work. Migration `0015`
  only adds a nullable `notifications.dedupe_key` and a partial unique index.
- `server.js` only seeds when the database file is missing/empty or has no
  tenant. It does **not** run `db:seed` on a populated production database.
- Existing `data/tekb.db`, `-wal` and `-shm` files are used in place. Back them
  up before deploying, as with any release.
- The new schema is additive; an older application version can still read the
  existing tables, but deploy the matching code and migration together.

## 6. Remaining operational limits

- SQLite is a single-host, single-writer database. This design is reliable for
  one cPanel account with a small number of Passenger workers, not for
  horizontal multi-server scaling without moving to a client/server database.
- Node.js **20.12+** is required (`process.loadEnvFile`). Node 22 LTS is
  recommended for the longest support window. The `node:sqlite` fallback needs
  Node **22.13+** (22.5+ with `--experimental-sqlite`); on Node 20 the native `better-sqlite3` module must install.
- `better-sqlite3` is native and declared optional. cPanel’s **Run NPM Install**
  can use a prebuilt Linux binary, build from source with build tools, or leave
  it uninstalled; on Node 22.13+ the app then uses `node:sqlite` automatically.
  Set `TEKB_SQLITE_DRIVER=node` to force that path for diagnostics.
- The cPanel cron entry is still required for reconciliation, stale-session
  cleanup and queued broadcast email. The app no longer starts a timer for it.
- `setup.log` records first-run setup output; inspect it if Passenger reports a
  503 immediately after an empty-database deploy.
