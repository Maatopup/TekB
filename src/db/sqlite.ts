import type BetterSqlite3 from 'better-sqlite3';

/**
 * Thin driver abstraction so the app can run on either:
 *
 *  - `better-sqlite3` (native, Node 20.12+; preferred), or
 *  - Node's built-in `node:sqlite` (Node 22.13+, used when the native module
 *    cannot be installed/built on a restricted cPanel host).
 *
 * Both drivers expose the small synchronous API the rest of the data layer
 * needs. Keeping this in one place means the transaction and idempotency logic
 * does not have to know which SQLite binding is active.
 */
export type SqliteDriver = 'better-sqlite3' | 'node:sqlite';

const globalForSqlite = globalThis as unknown as { __tekbSqliteFallbackWarned?: boolean };

export interface SqliteStatement {
  /** True when the statement returns rows. `node:sqlite` always uses arrays. */
  readonly reader: boolean;
  /** better-sqlite3's raw/array mode. No-op for node:sqlite. */
  raw(): void;
  run(...params: unknown[]): unknown;
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

export interface SqliteConnection {
  readonly driver: SqliteDriver;
  readonly open: boolean;
  readonly inTransaction: boolean;
  prepare(sql: string): SqliteStatement;
  exec(sql: string): void;
  pragma(statement: string): void;
  close(): void;
}

export interface OpenOptions {
  readonly?: boolean;
  fileMustExist?: boolean;
}

type BetterCtor = typeof BetterSqlite3;

/**
 * Literal requires matter here: Next's webpack build only leaves a module as a
 * runtime external when it can see the exact request string. A dynamic
 * `require(id)` was rewritten by webpack and failed for `node:sqlite`, even
 * though the Node runtime supports it.
 */
function loadBetterSqlite3(): BetterCtor | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('better-sqlite3') as BetterCtor;
  } catch {
    return null;
  }
}

function loadNodeSqlite(): { DatabaseSync?: unknown } | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('node:sqlite') as { DatabaseSync?: unknown };
  } catch {
    return null;
  }
}

function wrapBetter(Database: BetterCtor, file: string, options: OpenOptions): SqliteConnection {
  const db = new Database(file, {
    readonly: options.readonly === true,
    fileMustExist: options.fileMustExist === true,
  });
  return {
    driver: 'better-sqlite3',
    get open() {
      return db.open;
    },
    get inTransaction() {
      return db.inTransaction;
    },
    prepare(sql) {
      const stmt = db.prepare(sql);
      return {
        reader: Boolean(stmt.reader),
        raw() {
          if (stmt.reader) stmt.raw();
        },
        run: (...params: unknown[]) => stmt.run(...(params as never[])),
        get: (...params: unknown[]) => stmt.get(...(params as never[])),
        all: (...params: unknown[]) => stmt.all(...(params as never[])) as unknown[],
      };
    },
    exec(sql) {
      db.exec(sql);
    },
    pragma(statement) {
      db.pragma(statement);
    },
    close() {
      db.close();
    },
  };
}

function wrapNodeSqlite(
  Database: new (file: string, options?: Record<string, unknown>) => {
    prepare(sql: string): {
      run(...params: unknown[]): unknown;
      get(...params: unknown[]): unknown;
      all(...params: unknown[]): unknown[];
      setReturnArrays(value: boolean): void;
    };
    exec(sql: string): void;
    close(): void;
    readonly isOpen?: boolean;
  },
  file: string,
  options: OpenOptions,
): SqliteConnection {
  const db = new Database(file, { readOnly: options.readonly === true });
  let inTransaction = false;

  return {
    driver: 'node:sqlite',
    get open() {
      return db.isOpen !== false;
    },
    get inTransaction() {
      return inTransaction;
    },
    prepare(sql) {
      const stmt = db.prepare(sql);
      // Drizzle's sqlite-proxy expects array rows.
      stmt.setReturnArrays(true);
      return {
        reader: true,
        raw() {
          /* node:sqlite is already in array mode */
        },
        run: (...params: unknown[]) => stmt.run(...params),
        get: (...params: unknown[]) => stmt.get(...params),
        all: (...params: unknown[]) => stmt.all(...params) as unknown[],
      };
    },
    exec(sql) {
      db.exec(sql);
      const command = sql
        .replace(/^\s*--.*$/gm, '')
        .trim()
        .split(/\s+/, 1)[0]
        ?.toUpperCase();
      if (command === 'BEGIN') inTransaction = true;
      else if (command === 'COMMIT' || command === 'END' || command === 'ROLLBACK') inTransaction = false;
    },
    pragma(statement) {
      db.exec(`PRAGMA ${statement};`);
    },
    close() {
      db.close();
    },
  };
}

function describeRequestedDriver(): SqliteDriver | null {
  const requested = (process.env.TEKB_SQLITE_DRIVER ?? '').trim().toLowerCase();
  if (!requested) return null;
  if (requested === 'better' || requested === 'better-sqlite3' || requested === 'native') return 'better-sqlite3';
  if (requested === 'node' || requested === 'node:sqlite' || requested === 'builtin') return 'node:sqlite';
  return null;
}

/**
 * Opens the configured SQLite file. If `better-sqlite3` is unavailable (native
 * build failed / missing binary), Node 22's built-in SQLite is used so a
 * restricted cPanel account can still run and migrate the same database file.
 */
export function openSqlite(file: string, options: OpenOptions = {}): SqliteConnection {
  const requested = describeRequestedDriver();

  if (requested === 'better-sqlite3') {
    const Database = loadBetterSqlite3();
    if (!Database) throw new Error('TEKB_SQLITE_DRIVER=better-sqlite3 but the native module is not installed');
    return wrapBetter(Database, file, options);
  }

  if (requested === 'node:sqlite') {
    const module = loadNodeSqlite();
    if (!module?.DatabaseSync) {
      throw new Error('TEKB_SQLITE_DRIVER=node:sqlite requires Node.js 22.13 or newer (22.5+ needs --experimental-sqlite)');
    }
    return wrapNodeSqlite(module.DatabaseSync as never, file, options);
  }

  const Better = loadBetterSqlite3();
  if (Better) return wrapBetter(Better, file, options);

  const NodeSqlite = loadNodeSqlite();
  if (NodeSqlite?.DatabaseSync) {
    if (!globalForSqlite.__tekbSqliteFallbackWarned) {
      globalForSqlite.__tekbSqliteFallbackWarned = true;
      console.warn('[db] better-sqlite3 is unavailable; using Node.js built-in node:sqlite');
    }
    return wrapNodeSqlite(NodeSqlite.DatabaseSync as never, file, options);
  }

  throw new Error(
    'No SQLite driver is available. Install better-sqlite3 (needs a native build/prebuilt binary), or use Node.js 22.13+ (22.5+ with --experimental-sqlite) so node:sqlite can be used.',
  );
}

/** The driver selected for a connection, for diagnostics/logging. */
export function sqliteDriverName(conn: SqliteConnection): SqliteDriver {
  return conn.driver;
}
