import test from 'node:test';
import assert from 'node:assert/strict';
import { splitMigrationStatements } from '../src/db/migrate-sync';

test('keeps statements that start with an explanatory SQL comment', () => {
  const statements = splitMigrationStatements(`
-- Explain the next change.
UPDATE providers SET status = 'DISABLED' WHERE adapter_key = 'mock';--> statement-breakpoint

-- Another explanation.
UPDATE provider_services SET enabled = 0;
`);
  assert.equal(statements.length, 2);
  assert.match(statements[0], /^UPDATE providers/);
  assert.match(statements[1], /^UPDATE provider_services/);
});

test('ignores a migration file that contains only comments', () => {
  assert.deepEqual(splitMigrationStatements('-- nothing to do\n'), []);
});
