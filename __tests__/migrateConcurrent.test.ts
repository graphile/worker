import { randomBytes } from "node:crypto";

import pg from "pg";

import { migrations } from "../src/generated/sql.ts";
import { processSharedOptions } from "../src/lib.ts";
import { installSchema, migrate } from "../src/migrate.ts";
import { runMigrations } from "../src/runner.ts";
import { databaseDetails, sleep, withPgPool } from "./helpers.ts";

const MIGRATION_COUNT = Object.keys(migrations).length;

/**
 * Each test installs into its own schema, so that the installation really
 * starts from nothing (the test database is cloned from a template where the
 * default schema is already installed).
 */
function freshSchemaName() {
  return `gw_concurrent_${randomBytes(6).toString("hex")}`;
}

async function expectFullyInstalled(pool: pg.Pool, schema: string) {
  const escaped = pg.Client.prototype.escapeIdentifier(schema);
  const { rows } = await pool.query(
    `select id from ${escaped}.migrations order by id asc`,
  );
  expect(rows.map((r) => r.id)).toEqual(
    Array.from({ length: MIGRATION_COUNT }, (_, i) => i + 1),
  );
  // The functions exist and work
  await pool.query(`select ${escaped}.add_job('assert_jobs_work')`);
  const {
    rows: [{ count }],
  } = await pool.query(`select count(*)::int as count from ${escaped}.jobs`);
  expect(count).toEqual(1);
}

/**
 * Waits until `count` of the given backends are blocked waiting for a lock.
 */
async function waitForBlockedBackends(
  pool: pg.Pool,
  pids: number[],
  count: number,
) {
  const deadline = Date.now() + 5000;
  for (;;) {
    const {
      rows: [{ blocked }],
    } = await pool.query(
      `select count(*)::int as blocked
       from pg_stat_activity
       where pid = any($1::int[]) and wait_event_type = 'Lock'`,
      [pids],
    );
    if (blocked >= count) {
      return;
    }
    if (Date.now() > deadline) {
      throw new Error(`Only ${blocked}/${count} backends became blocked`);
    }
    await sleep(10);
  }
}

test("installs that lose the race against an uncommitted install still succeed", async () => {
  const schema = freshSchemaName();
  const options = processSharedOptions({ schema });
  await withPgPool(async (pool) => {
    const [winner, loser1, loser2] = await Promise.all([
      pool.connect(),
      pool.connect(),
      pool.connect(),
    ]);
    try {
      // The winner starts installing the schema, but has not committed yet.
      await winner.query("begin");
      await installSchema(options, {
        ctx: options,
        client: winner,
        postgresVersion: 0,
        scratchpad: Object.create(null),
      });

      const pids = await Promise.all(
        [loser1, loser2].map(async (c) => {
          const {
            rows: [{ pid }],
          } = await c.query("select pg_backend_pid() as pid");
          return pid as number;
        }),
      );

      // Two more workers arrive: the schema isn't visible to them yet, so they
      // both try to install it, and queue up behind the winner's uncommitted
      // changes.
      const losers = [loser1, loser2].map((client) => migrate(options, client));
      await waitForBlockedBackends(pool, pids, 2);

      // Once the winner commits, the losers get a unique violation from the
      // install, which they must treat as success and carry on.
      await winner.query("commit");
      const results = await Promise.allSettled(losers);
      expect(results.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
    } finally {
      winner.release();
      loser1.release();
      loser2.release();
    }
    await expectFullyInstalled(pool, schema);
  });
});

test.each([1, 2, 3])(
  "10 parallel runMigrations() calls against an empty schema all succeed (round %i)",
  async () => {
    const schema = freshSchemaName();
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        runMigrations({
          connectionString: databaseDetails!.TEST_CONNECTION_STRING,
          schema,
        }),
      ),
    );
    expect(
      results.filter((r) => r.status === "rejected").map((r) => r.reason),
    ).toEqual([]);
    await withPgPool(async (pool) => {
      await expectFullyInstalled(pool, schema);
    });
  },
);
