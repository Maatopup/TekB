import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

const MIGRATIONS_DIR = path.join(process.cwd(), 'drizzle');

/**
 * Applies pending SQL migrations from ./drizzle exactly once, tracked in
 * `__migrations`. Safe to call on every boot (cheap SELECT).
 */
export function runMigrationsSync(conn: DatabaseSync): void {
  conn.exec(`CREATE TABLE IF NOT EXISTS __migrations (
    id TEXT PRIMARY KEY,
    applied_at INTEGER NOT NULL
  );`);

  let files: string[] = [];
  try {
    files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith('.sql'))
      .sort();
  } catch {
    return;
  }

  const applied = new Set(
    (conn.prepare('SELECT id FROM __migrations').all() as Array<{ id: string }>).map((r) => r.id),
  );

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    const statements = sql
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      // Keep a statement that starts with an explanatory SQL comment. The old
      // filter silently dropped those, which made a migration look applied
      // while none of its UPDATE statements had run.
      .map((s) => s.replace(/^(?:--[^\n]*\n\s*)+/, '').trim())
      .filter((s) => s.length > 0);
    conn.exec('BEGIN;');
    try {
      for (const statement of statements) {
        conn.exec(statement);
      }
      conn.prepare('INSERT INTO __migrations (id, applied_at) VALUES (?, ?)').run(file, Date.now());
      conn.exec('COMMIT;');
      console.info(`[db] applied migration ${file}`);
    } catch (error) {
      conn.exec('ROLLBACK;');
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`);
    }
  }
}
