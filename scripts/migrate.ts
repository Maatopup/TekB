import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { runMigrationsSync } from '../src/db/migrate-sync';

try {
  process.loadEnvFile?.('.env');
} catch (error) {
  // .env is optional when the host already injects the environment.
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}

const url = (process.env.DATABASE_URL ?? 'file:./data/tekb.db').replace(/^file:/, '');
const file = path.isAbsolute(url) ? url : path.join(process.cwd(), url);
fs.mkdirSync(path.dirname(file), { recursive: true });
const db = new DatabaseSync(file);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
runMigrationsSync(db);
console.log('[db] ready at', file);
