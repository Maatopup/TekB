import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { runMigrationsSync } from '../src/db/migrate-sync';

process.loadEnvFile?.('.env');

const url = (process.env.DATABASE_URL ?? 'file:./data/tekb.db').replace(/^file:/, '');
const file = path.isAbsolute(url) ? url : path.join(process.cwd(), url);
fs.mkdirSync(path.dirname(file), { recursive: true });
const db = new DatabaseSync(file);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
runMigrationsSync(db);
console.log('[db] ready at', file);
