import { EventEmitter } from "events";
import type { PoolClient } from "pg";
import pg from "pg";

import deferred from "../src/deferred.ts";
import { run } from "../src/index.ts";
import type { WorkerSharedOptions } from "../src/interfaces.ts";
import {
  databaseDetails,
  ESCAPED_GRAPHILE_WORKER_SCHEMA,
  reset,
  sleep,
  sleepUntil,
} from "./helpers.ts";

const options: WorkerSharedOptions = {};

async function withListenTestPool<T>(
  cb: (pgPool: pg.Pool) => Promise<T>,
): Promise<T> {
  const pgPool = new pg.Pool({
    connectionString: databaseDetails!.TEST_CONNECTION_STRING,
    max: 10,
  });
  // The error handlers Worker asks for (https://err.red/wpeh)
  pgPool.on("error", () => {});
  pgPool.on("connect", (client) => {
    client.on("error", () => {});
  });
  try {
    return await cb(pgPool);
  } finally {
    await pgPool.end();
  }
}

function trackListenEvents(events: EventEmitter) {
  // `processID` is set on a pg Client once connected but isn't on the
  // PoolClient type.
  const listenClients: Array<PoolClient & { processID: number | null }> = [];
  const counts = { success: 0, error: 0, release: 0 };
  events.on("pool:listen:success", ({ client }) => {
    counts.success++;
    listenClients.push(client);
  });
  events.on("pool:listen:error", () => {
    counts.error++;
  });
  events.on("pool:listen:release", () => {
    counts.release++;
  });
  return { listenClients, counts };
}

function captureUnhandledRejections() {
  const rejections: unknown[] = [];
  const handler = (reason: unknown) => {
    rejections.push(reason);
  };
  process.on("unhandledRejection", handler);
  return {
    rejections,
    stop: () => process.removeListener("unhandledRejection", handler),
  };
}

const terminateBackend = (pgPool: pg.Pool, pid: number) =>
  pgPool.query("select pg_terminate_backend($1)", [pid]);

test("listening client reconnects after its backend is terminated", () =>
  withListenTestPool(async (pgPool) => {
    await reset(pgPool, options);
    const unhandled = captureUnhandledRejections();
    const events = new EventEmitter();
    const { listenClients, counts } = trackListenEvents(events);
    let jobsRun = 0;
    const runner = await run({
      ...options,
      pgPool,
      // Jobs can only be picked up via the LISTEN/NOTIFY nudge
      pollInterval: 60_000,
      noHandleSignals: true,
      events,
      taskList: {
        job1: () => {
          jobsRun++;
        },
      },
    });
    try {
      await sleepUntil(() => counts.success === 1);
      const firstPid = listenClients[0].processID!;

      await terminateBackend(pgPool, firstPid);

      await sleepUntil(() => counts.success === 2);
      expect(counts.error).toEqual(1);
      const secondPid = listenClients[1].processID!;
      expect(secondPid).not.toEqual(firstPid);

      // Wait for the new LISTEN to be in place, then check a NOTIFY wakes the
      // worker.
      await waitForListen(pgPool, secondPid);
      await pgPool.query(
        `select ${ESCAPED_GRAPHILE_WORKER_SCHEMA}.add_job('job1', '{}')`,
      );
      await sleepUntil(() => jobsRun === 1);
    } finally {
      await runner.stop();
      await sleep(100);
      unhandled.stop();
    }
    expect(counts.release).toEqual(2);
    expect(unhandled.rejections).toEqual([]);
  }));

test("stopping while the LISTEN is in flight releases the listening client once", () =>
  withListenTestPool(async (pgPool) => {
    await reset(pgPool, options);
    const unhandled = captureUnhandledRejections();

    // Hold the LISTEN back on this pool's connections so the stop lands while
    // it is still in flight.
    const listenHeld = deferred();
    pgPool.on("connect", (client) => {
      const connection = (client as any).connection;
      const send = connection.query;
      connection.query = function (text: string) {
        if (text.startsWith("LISTEN")) {
          listenHeld.resolve();
        } else {
          send.call(this, text);
        }
      };
    });

    const events = new EventEmitter();
    const { listenClients, counts } = trackListenEvents(events);
    const runner = await run({
      ...options,
      pgPool,
      noHandleSignals: true,
      events,
      taskList: {},
    });
    try {
      await listenHeld;
      expect(listenClients).toHaveLength(1);
      const stopping = runner.stop();
      // The in-flight LISTEN now fails, after the client was released.
      await terminateBackend(pgPool, listenClients[0].processID!);
      await stopping;
      await sleep(200);
    } finally {
      unhandled.stop();
    }
    expect(counts.release).toEqual(1);
    expect(counts.error).toEqual(0);
    expect(unhandled.rejections).toEqual([]);
  }));

async function waitForListen(pgPool: pg.Pool, pid: number) {
  for (let i = 0; i < 50; i++) {
    const { rows } = await pgPool.query(
      "select 1 from pg_stat_activity where pid = $1 and state = 'idle' and query like 'LISTEN%'",
      [pid],
    );
    if (rows.length === 1) {
      return;
    }
    await sleep(100);
  }
  throw new Error(`Backend ${pid} never finished its LISTEN`);
}
