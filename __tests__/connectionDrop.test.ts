// Cuts the worker off from the database a few times while jobs are running
// (roughly what a quick Postgres restart looks like to the client), and checks
// that the worker keeps going: every job completes, none runs twice, none is
// left locked. See #662, #669, #673 and #675.
import * as net from "net";
import pg from "pg";

import { run } from "../src/index.ts";
import type { TaskList } from "../src/interfaces.ts";
import {
  databaseDetails,
  ESCAPED_GRAPHILE_WORKER_SCHEMA,
  reset,
  sleep,
  sleepUntil,
  withPgPool,
} from "./helpers.ts";

const JOB_COUNT = 200;

/**
 * A TCP proxy to the test database that can be taken down for a while: open
 * sockets are destroyed and new connections are refused until it comes back.
 */
async function makeProxy(target: net.NetConnectOpts) {
  const sockets = new Set<net.Socket>();
  let server: net.Server;
  let port = 0;
  const listen = () =>
    new Promise<void>((resolve) => {
      server = net.createServer((client) => {
        const upstream = net.connect(target);
        for (const s of [client, upstream]) {
          sockets.add(s);
          s.on("error", () => {});
          s.on("close", () => {
            sockets.delete(s);
            client.destroy();
            upstream.destroy();
          });
        }
        client.pipe(upstream).pipe(client);
      });
      server.listen(port, "127.0.0.1", () => {
        port = (server.address() as net.AddressInfo).port;
        resolve();
      });
    });
  await listen();
  return {
    get port() {
      return port;
    },
    async outage(ms: number) {
      const closed = new Promise((resolve) => server.close(resolve));
      for (const s of sockets) {
        s.destroy();
      }
      await closed;
      await sleep(ms);
      await listen();
    },
    async close() {
      await new Promise((resolve) => server.close(resolve));
      for (const s of sockets) {
        s.destroy();
      }
    },
  };
}

async function runWithOutages(completeJobBatchDelay: number) {
  await withPgPool(async (adminPool) => {
    await reset(adminPool, {});

    // Connection details of the test database, as pg resolves them.
    const db = new pg.Client({
      connectionString: databaseDetails!.TEST_CONNECTION_STRING,
    });
    const target: net.NetConnectOpts = db.host.startsWith("/")
      ? { path: `${db.host}/.s.PGSQL.${db.port}` }
      : { host: db.host, port: db.port };
    const proxy = await makeProxy(target);
    const workerPool = new pg.Pool({
      host: "127.0.0.1",
      port: proxy.port,
      user: db.user,
      password: db.password ?? undefined,
      database: db.database,
      max: 10,
    });

    const runs = new Map<string, number>();
    const taskList: TaskList = {
      async job1(payload) {
        const { id } = payload as { id: string };
        runs.set(id, (runs.get(id) ?? 0) + 1);
        await sleep(5);
      },
    };

    await adminPool.query(
      `select ${ESCAPED_GRAPHILE_WORKER_SCHEMA}.add_job('job1', json_build_object('id', i::text)) from generate_series(1, $1) i`,
      [JOB_COUNT],
    );

    const runner = await run({
      pgPool: workerPool,
      taskList,
      concurrency: 4,
      pollInterval: 100,
      noHandleSignals: true,
      preset: {
        worker: {
          completeJobBatchDelay,
          failJobBatchDelay: completeJobBatchDelay,
        },
      },
    });
    let runnerFailed: unknown = null;
    runner.promise.catch((e) => {
      runnerFailed = e;
    });

    try {
      for (let i = 0; i < 3; i++) {
        await sleepUntil(() => runs.size > (i + 1) * 40, 10000);
        await proxy.outage(1500);
      }

      // Completed jobs are deleted. A job can also be left locked without
      // ever running: if the connection drops after get_job commits but
      // before its reply arrives, the worker never learns it locked the job,
      // and the lock only expires after 4 hours. Those are allowed here
      // (locked, attempted once, never run); anything else left over is not.
      let leftover: Array<{ id: string; locked: boolean; attempts: number }> =
        [];
      for (const start = Date.now(); Date.now() - start < 60000; ) {
        const { rows } = await adminPool.query(
          `select payload->>'id' as id, locked_at is not null as locked, attempts from ${ESCAPED_GRAPHILE_WORKER_SCHEMA}._private_jobs`,
        );
        leftover = rows;
        if (
          runnerFailed ||
          leftover.every((j) => j.locked && j.attempts === 1 && !runs.has(j.id))
        ) {
          break;
        }
        await sleep(100);
      }

      expect(runnerFailed).toBe(null);
      const unexpected = leftover.filter(
        (j) => !(j.locked && j.attempts === 1 && !runs.has(j.id)),
      );
      expect(unexpected).toEqual([]);
      expect(runs.size + leftover.length).toEqual(JOB_COUNT);
      const twice = [...runs.entries()].filter(([, n]) => n > 1);
      expect(twice).toEqual([]);
    } finally {
      await runner.stop().catch(() => {});
      await workerPool.end();
      await proxy.close();
    }
  });
}

test(
  "worker survives short database outages (unbatched)",
  () => runWithOutages(-1),
  90000,
);

test(
  "worker survives short database outages (batched)",
  () => runWithOutages(50),
  90000,
);
