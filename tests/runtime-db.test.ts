import test from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';

/**
 * Runs in its own Node test process with an in-memory database, so it never
 * touches data/tekb.db. Imports are dynamic because the env var must be set
 * before src/db resolves the database path.
 */
test('runtime database integration', async (t) => {
  process.env.DATABASE_URL = 'file::memory:';
  const { db, withTransaction, closeDatabase, isIdempotencyConflict } = await import('../src/db');
  const schema = await import('../src/db/schema');
  const { creditWalletTx } = await import('../src/lib/services/wallet');
  const { notificationDedupeKey } = await import('../src/lib/notifications');

  const TENANT = 'tnt_runtime_test';
  const USER = 'usr_runtime_test';

  await t.test('applies migrations and serialises writes', async () => {
    await withTransaction(async (tx) => {
      await tx.insert(schema.tenants).values({ id: TENANT, slug: 'runtime-test', name: 'Runtime Test' });
      await tx.insert(schema.users).values({
        id: USER,
        tenantId: TENANT,
        email: 'runtime@example.com',
        phone: '08012345678',
        passwordHash: 'not-used',
        firstName: 'Runtime',
        lastName: 'Test',
        referralCode: 'RUNTIME1',
      });
    });

    const outcome = await withTransaction((tx) =>
      creditWalletTx(tx, {
        tenantId: TENANT,
        userId: USER,
        amountKobo: 25_000,
        source: 'FUNDING',
        reference: 'FUND-RUNTIME-1',
        description: 'runtime test funding',
      }),
    );
    assert.equal(outcome.duplicate, false);
    assert.equal(outcome.balanceAfter, 25_000);
  });

  await t.test('wallet credits are idempotent by ledger reference across concurrent calls', async () => {
    const credit = () =>
      withTransaction((tx) =>
        creditWalletTx(tx, {
          tenantId: TENANT,
          userId: USER,
          amountKobo: 10_000,
          source: 'FUNDING',
          reference: 'FUND-RUNTIME-DUPLICATE',
          description: 'duplicate webhook',
        }),
      );
    const results = await Promise.all([credit(), credit(), credit()]);
    assert.equal(results.filter((entry) => !entry.duplicate).length, 1);

    const rows = await db
      .select({ id: schema.walletLedger.id })
      .from(schema.walletLedger)
      .where(eq(schema.walletLedger.reference, 'FUND-RUNTIME-DUPLICATE'));
    assert.equal(rows.length, 1);
  });

  await t.test('notification dedupe keys suppress duplicate inserts for the same reference', async () => {
    const key = notificationDedupeKey('transaction.success', { reference: 'DAT-RUNTIME-1' });
    assert.equal(key, 'transaction.success:DAT-RUNTIME-1');

    for (let i = 0; i < 2; i += 1) {
      await withTransaction(async (tx) => {
        await tx
          .insert(schema.notifications)
          .values({
            tenantId: TENANT,
            userId: USER,
            event: 'transaction.success',
            title: 'Successful',
            body: 'Runtime test',
            channel: 'IN_APP',
            status: 'SENT',
            dedupeKey: key,
          })
          .onConflictDoNothing();
      });
    }

    const rows = await db
      .select({ id: schema.notifications.id })
      .from(schema.notifications)
      .where(eq(schema.notifications.dedupeKey, key));
    assert.equal(rows.length, 1);
  });

  await t.test('purchase idempotency conflicts are recognised without hiding other errors', () => {
    assert.equal(
      isIdempotencyConflict(
        new Error('UNIQUE constraint failed: transactions.tenant_id, transactions.idempotency_key'),
      ),
      true,
    );
    assert.equal(isIdempotencyConflict(new Error('database is locked')), false);
  });

  await t.test('the migration runner is idempotent when a database is already current', async () => {
    const { runMigrationsSync } = await import('../src/db/migrate-sync');
    const { openSqlite } = await import('../src/db/sqlite');
    const conn = openSqlite(':memory:');
    try {
      runMigrationsSync(conn);
      runMigrationsSync(conn);
      const row = conn.prepare('select count(*) as count from __migrations').get() as
        | { count: number }
        | [number];
      const count = Array.isArray(row) ? Number(row[0]) : Number(row.count);
      assert.ok(count > 0);
    } finally {
      conn.close();
    }
  });

  await t.test('closing the database releases both handles and clears the global state', async () => {
    await closeDatabase();
    assert.equal((globalThis as { __tekbDb?: unknown }).__tekbDb, undefined);
  });
});
