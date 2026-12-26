import Database from 'better-sqlite3';
import { drizzle, type SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';
import fs from 'node:fs';
import path from 'node:path';
import * as schema from './schema';
import { runMigrationsSync } from './migrate-sync';

export type Db = SqliteRemoteDatabase<typeof schema>;
export type Tx = Db;
type Connection = Database.Database;
type Statement = Database.Statement<unknown[], unknown[]>;

interface DbState {
  read: Connection;
  write: Connection;
  db: Db;
  ready: boolean;
  migrating: Promise<void> | null;
  close?: () => Promise<void>;
}

const globalForDb = globalThis as unknown as {
  __tekbDb?: DbState;
  __tekbCloseDatabase?: () => Promise<void>;
  // Next bundles this module into more than one server chunk. A module-local
  // promise chain would therefore give each route its own "mutex", allowing
  // two routes to open BEGIN IMMEDIATE on the same write connection. Keep the
  // chain on globalThis so every bundled copy shares one writer queue.
  __tekbWriteChain?: Promise<unknown>;
};

function resolveDatabasePath(): { file: string; memory: boolean } {
  const url = process.env.DATABASE_URL ?? 'file:./data/tekb.db';
  if (url === ':memory:' || url === 'file::memory:' || url.includes('mode=memory')) {
    return { file: ':memory:', memory: true };
  }
  const raw = url.replace(/^file:/, '');
  // Keep every Passenger worker on the same file even when Passenger starts
  // the app from a different working directory.
  const file = path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw);
  return { file, memory: false };
}

function prepareParams(params: unknown[]): unknown[] {
  return params.map((value) => {
    if (value === undefined) return null;
    if (value instanceof Date) return value.getTime();
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (typeof value === 'bigint') return Number(value);
    if (value !== null && typeof value === 'object' && !Buffer.isBuffer(value)) {
      return JSON.stringify(value);
    }
    return value;
  });
}

const statementCache = new WeakMap<Connection, Map<string, Statement>>();

function makeProxy(conn: Connection) {
  return async (
    sql: string,
    params: unknown[],
    method: 'run' | 'all' | 'values' | 'get',
  ): Promise<{ rows: unknown[] }> => {
    let cache = statementCache.get(conn);
    if (!cache) {
      cache = new Map();
      statementCache.set(conn, cache);
    }
    let stmt = cache.get(sql);
    if (!stmt) {
      // Drizzle's sqlite-proxy driver expects rows as arrays. better-sqlite3's
      // `.raw()` mode returns exactly that without an extra conversion pass.
      stmt = conn.prepare(sql) as Statement;
      // .raw() throws on statements that do not return rows (plain INSERT /
      // UPDATE / DELETE), so only enable it for reader statements.
      if (stmt.reader) stmt.raw();
      if (cache.size > 400) cache.clear();
      cache.set(sql, stmt);
    }
    const bound = prepareParams(params);

    if (method === 'run') {
      stmt.run(...(bound as never[]));
      return { rows: [] };
    }
    if (method === 'get') {
      const row = stmt.get(...(bound as never[]));
      return { rows: row ? [row] : [] };
    }
    return { rows: stmt.all(...(bound as never[])) as unknown[] };
  };
}

function openConnections() {
  const { file, memory } = resolveDatabasePath();
  if (!memory) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }
  const read = new Database(file);
  const write = memory ? read : new Database(file);
  for (const conn of new Set([read, write])) {
    // WAL + IMMEDIATE transactions serialise writers across Passenger workers.
    // The generous busy timeout makes a second worker wait instead of failing
    // a customer payment or webhook with SQLITE_BUSY.
    conn.pragma('journal_mode = WAL');
    conn.pragma('foreign_keys = ON');
    conn.pragma('busy_timeout = 15000');
    conn.pragma('synchronous = NORMAL');
    conn.pragma('wal_autocheckpoint = 1000');
    conn.pragma('journal_size_limit = 67108864');
  }
  return { read, write };
}

function init(): DbState {
  if (!globalForDb.__tekbDb) {
    const { read, write } = openConnections();
    const db = drizzle(makeProxy(read), { schema });
    const state: DbState = { read, write, db, ready: false, migrating: null };
    state.close = async () => {
      // Wait for an in-flight write to finish before closing the handle.
      await globalForDb.__tekbWriteChain?.catch(() => undefined);
      for (const conn of new Set([read, write])) {
        if (conn.open) conn.close();
      }
      if (globalForDb.__tekbDb === state) delete globalForDb.__tekbDb;
      delete globalForDb.__tekbCloseDatabase;
    };
    globalForDb.__tekbDb = state;
    globalForDb.__tekbCloseDatabase = state.close;
  }
  return globalForDb.__tekbDb;
}

function isBusy(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code ?? '';
  return code === 'SQLITE_BUSY' || code === 'SQLITE_LOCKED' || /database is locked/i.test(String(error));
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Applies pending migrations once per process. Passenger can start several
 * workers at the same time; `BEGIN IMMEDIATE` + busy_timeout makes them queue,
 * and a failed migration is retried instead of marking the schema ready.
 */
async function ensureMigrated(): Promise<void> {
  const state = init();
  if (state.ready) return;
  if (!state.migrating) {
    state.migrating = (async () => {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        try {
          runMigrationsSync(state.write);
          state.ready = true;
          return;
        } catch (error) {
          if (!isBusy(error) || attempt === 3) {
            console.error('[db] migration failed', (error as Error).message);
            throw error;
          }
          await sleep(100 * 2 ** attempt);
        }
      }
    })().finally(() => {
      state.migrating = null;
    });
  }
  return state.migrating;
}

export async function getReadConnectionAsync(): Promise<Connection> {
  await ensureMigrated();
  return init().read;
}

/** Shared read database (WAL snapshot reads, safe concurrently). */
export async function getDb(): Promise<Db> {
  await ensureMigrated();
  return init().db;
}

/** Await this once during startup so the first request does not pay the cost. */
export async function initialiseDatabase(): Promise<void> {
  await ensureMigrated();
}

/** Close both SQLite handles; called from server.js during graceful shutdown. */
export async function closeDatabase(): Promise<void> {
  const state = globalForDb.__tekbDb;
  if (state?.close) await state.close();
}

/**
 * Synchronous migration guard for the Drizzle proxy. `withTransaction` awaits
 * the async version before it starts, so this is only the lazy fallback for
 * direct `db` reads (and for scripts/tests that touch `db` first).
 * better-sqlite3 is synchronous, so a pending migration simply blocks the query
 * until the schema is ready.
 */
function ensureMigratedSync(): void {
  const state = init();
  if (state.ready) return;
  runMigrationsSync(state.write);
  state.ready = true;
}

export const db = new Proxy({} as Db, {
  get(_target, prop) {
    ensureMigratedSync();
    const state = init();
    const instance = state.db as unknown as Record<PropertyKey, unknown>;
    const value = instance[prop as string];
    return typeof value === 'function' ? value.bind(instance) : value ?? Reflect.get(instance, prop);
  },
}) as Db;

/* -------------------------------------------------------------------------- */
/* Serialised write transactions                                              */
/* -------------------------------------------------------------------------- */

function withWriteLock<T>(fn: () => Promise<T>): Promise<T> {
  const previous = globalForDb.__tekbWriteChain ?? Promise.resolve();
  const run = previous.then(fn, fn);
  globalForDb.__tekbWriteChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export interface TransactionOptions {
  /** SQLite BEGIN mode. IMMEDIATE grabs the write lock up front. */
  mode?: 'IMMEDIATE' | 'DEFERRED' | 'EXCLUSIVE';
}

/**
 * Run a write transaction on the dedicated write connection while holding an
 * in-process mutex. Every DB call inside the callback MUST use `tx`.
 *
 * Across Passenger workers the mutex is not shared, so `BEGIN IMMEDIATE` plus
 * `busy_timeout` is what prevents two workers from committing the same wallet
 * mutation. Busy errors are retried only before the callback starts, which
 * avoids replaying application side effects.
 */
export function withTransaction<T>(
  fn: (tx: Tx) => Promise<T>,
  options: TransactionOptions = {},
): Promise<T> {
  return withWriteLock(async () => {
    await ensureMigrated();
    const writeConn = init().write;
    const begin = `BEGIN ${options.mode ?? 'IMMEDIATE'};`;
    let started = false;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        writeConn.exec(begin);
        started = true;
        break;
      } catch (error) {
        if (!isBusy(error) || attempt === 3) throw error;
        await sleep(50 * 2 ** attempt);
      }
    }
    if (!started) throw new Error('Could not acquire the SQLite write lock');

    try {
      const tx = drizzle(makeProxy(writeConn), { schema });
      const result = await fn(tx);
      writeConn.exec('COMMIT;');
      return result;
    } catch (error) {
      try {
        if (writeConn.inTransaction) writeConn.exec('ROLLBACK;');
      } catch {
        /* connection already rolled back */
      }
      if (isBusy(error)) {
        console.warn('[db] write transaction hit SQLITE_BUSY after retries');
      }
      throw error;
    }
  });
}

/** Execute a single write outside an explicit transaction (auto-committed). */
export function withWrite<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return withTransaction(fn);
}

/** True for the two unique constraints used by the purchase idempotency guard. */
export function isIdempotencyConflict(error: unknown): boolean {
  const message = String((error as Error | null)?.message ?? '');
  return (
    /UNIQUE constraint failed: transactions\.tenant_id, transactions\.idempotency_key/i.test(message) ||
    /transactions_tenant_idempotency_uq/i.test(message)
  );
}

export { schema };
