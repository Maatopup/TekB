import { DatabaseSync, type StatementSync } from 'node:sqlite';
import { drizzle, type SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';
import fs from 'node:fs';
import path from 'node:path';
import * as schema from './schema';
import { runMigrationsSync } from './migrate-sync';

export type Db = SqliteRemoteDatabase<typeof schema>;
export type Tx = Db;

const globalForDb = globalThis as unknown as {
  __tekbDb?: { read: DatabaseSync; write: DatabaseSync; db: Db; ready: boolean };
};

function resolveDatabasePath(): { file: string; memory: boolean } {
  const url = process.env.DATABASE_URL ?? 'file:./data/tekb.db';
  if (url === ':memory:' || url === 'file::memory:' || url.includes('mode=memory')) {
    return { file: ':memory:', memory: true };
  }
  const raw = url.replace(/^file:/, '');
  const file = path.isAbsolute(raw) ? raw : path.join(process.cwd(), raw);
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

const statementCache = new WeakMap<DatabaseSync, Map<string, StatementSync>>();

function makeProxy(conn: DatabaseSync) {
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
      stmt = conn.prepare(sql);
      stmt.setReturnArrays(true);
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
  const read = new DatabaseSync(file);
  const write = memory ? read : new DatabaseSync(file);
  for (const conn of new Set([read, write])) {
    conn.exec('PRAGMA journal_mode = WAL;');
    conn.exec('PRAGMA foreign_keys = ON;');
    conn.exec('PRAGMA busy_timeout = 5000;');
    conn.exec('PRAGMA synchronous = NORMAL;');
  }
  return { read, write };
}

function init() {
  if (!globalForDb.__tekbDb) {
    const { read, write } = openConnections();
    const db = drizzle(makeProxy(read), { schema });
    globalForDb.__tekbDb = { read, write, db, ready: false };
  }
  return globalForDb.__tekbDb;
}

function ensureMigrated() {
  const g = init();
  if (g.ready) return;
  // Lazy migration so a fresh checkout boots with an empty database.
  // The migration runner is sync-invoked once per process.
  try {
    runMigrationsSync(g.write);
  } catch (error) {
    console.error('[db] migration check failed', error);
  }
  g.ready = true;
}

export function getReadConnection(): DatabaseSync {
  ensureMigrated();
  return init().read;
}

export function getWriteConnection(): DatabaseSync {
  ensureMigrated();
  return init().write;
}

/** Shared read database (WAL snapshot reads, safe concurrently). */
export function getDb(): Db {
  ensureMigrated();
  return init().db;
}

export const db = new Proxy({} as Db, {
  get(_target, prop, receiver) {
    const instance = getDb() as unknown as Record<PropertyKey, unknown>;
    const value = instance[prop as string];
    return typeof value === 'function' ? value.bind(instance) : value ?? Reflect.get(instance, prop, receiver);
  },
}) as Db;

/* -------------------------------------------------------------------------- */
/* Serialised write transactions                                              */
/* -------------------------------------------------------------------------- */

let writeChain: Promise<unknown> = Promise.resolve();

function withWriteLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = writeChain.then(fn, fn);
  writeChain = run.then(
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
 * This keeps multi-step wallet operations atomic even under concurrent requests.
 */
export function withTransaction<T>(
  fn: (tx: Tx) => Promise<T>,
  options: TransactionOptions = {},
): Promise<T> {
  ensureMigrated();
  const writeConn = init().write;
  return withWriteLock(async () => {
    const tx = drizzle(makeProxy(writeConn), { schema });
    writeConn.exec(`BEGIN ${options.mode ?? 'IMMEDIATE'};`);
    try {
      const result = await fn(tx);
      writeConn.exec('COMMIT;');
      return result;
    } catch (error) {
      try {
        writeConn.exec('ROLLBACK;');
      } catch {
        /* connection already rolled back */
      }
      throw error;
    }
  });
}

/** Execute a single write outside an explicit transaction (auto-committed). */
export function withWrite<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return withTransaction(fn);
}

export { schema };
