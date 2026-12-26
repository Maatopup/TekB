import fs from 'node:fs';
import path from 'node:path';
import { runMigrationsSync } from '../src/db/migrate-sync';
import { openSqlite } from '../src/db/sqlite';

try {
  process.loadEnvFile?.('.env');
} catch (error) {
  // .env is optional when the host already injects the environment.
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}

const url = (process.env.DATABASE_URL ?? 'file:./data/tekb.db').replace(/^file:/, '');
const file = path.isAbsolute(url) ? url : path.join(process.cwd(), url);
fs.mkdirSync(path.dirname(file), { recursive: true });
const db = openSqlite(file);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 15000');
db.pragma('synchronous = NORMAL');
runMigrationsSync(db);
db.close();
console.log('[db] ready at', file);
