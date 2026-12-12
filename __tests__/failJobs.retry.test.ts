import type { DbJob, WorkerPool } from "../src/interfaces.ts";
import {
  getRetryOptionsForError,
  makeEnhancedWithPgClient,
  processSharedOptions,
  RETRYABLE_ERROR_CODES,
} from "../src/lib.ts";
import { batchFailJobs } from "../src/sql/failJobs.ts";
import {
  ESCAPED_GRAPHILE_WORKER_SCHEMA,
  reset,
  withPgPool,
} from "./helpers.ts";

const options = {};

test.each([
  ["57P01", undefined, "terminating connection due to administrator command"],
  ["57P03", undefined, "the database system is starting up"],
  ["ECONNREFUSED", "connect", "connect ECONNREFUSED 127.0.0.1:5432"],
  ["ECONNRESET", "connect", "read ECONNRESET"],
])(
  "errors from a Postgres restart are retryable (%s)",
  (code, syscall, message) => {
    const e = Object.assign(new Error(message), { code, syscall });
    expect(getRetryOptionsForError(e)).toBe(
      RETRYABLE_ERROR_CODES[code] ??
        RETRYABLE_ERROR_CODES[`${code}_${syscall}`],
    );
  },
);

test("a connection the server closed mid-query is retryable", () => {
  // pg raises this without a `code`
  const e = new Error("Connection terminated unexpectedly");
  expect(getRetryOptionsForError(e)).toEqual({
    minDelay: 3000,
    maxDelay: 120_000,
  });
});

test("other errors are not retryable", () => {
  expect(getRetryOptionsForError(new Error("boom"))).toBeUndefined();
  expect(
    getRetryOptionsForError(
      Object.assign(new Error("syntax error"), { code: "42601" }),
    ),
  ).toBeUndefined();
  expect(getRetryOptionsForError(undefined)).toBeUndefined();
});

test.each([
  ["without a queue", null],
  ["with a queue", "q1"],
])(
  "a replayed failJob doesn't fail the next attempt (%s)",
  (_label, queueName) =>
    withPgPool(async (pgPool) => {
      await reset(pgPool, options);
      const compiledSharedOptions = processSharedOptions(options);
      const poolId = "pool_1";
      const workerPool = { id: poolId, nudge() {} } as unknown as WorkerPool;
      const withPgClient = <T>(cb: (client: any) => Promise<T>) => cb(pgPool);

      await pgPool.query(
        `select ${ESCAPED_GRAPHILE_WORKER_SCHEMA}.add_job('job1', '{}'::json, $1::text)`,
        [queueName],
      );
      const lock = async (): Promise<DbJob> => {
        const {
          rows: [job],
        } = await pgPool.query(
          `update ${ESCAPED_GRAPHILE_WORKER_SCHEMA}._private_jobs
           set locked_by = $1, locked_at = now(), attempts = attempts + 1
           returning *`,
          [poolId],
        );
        await pgPool.query(
          `update ${ESCAPED_GRAPHILE_WORKER_SCHEMA}._private_job_queues
           set locked_by = $1, locked_at = now()`,
          [poolId],
        );
        return job;
      };
      const state = async () => {
        const {
          rows: [job],
        } = await pgPool.query(
          `select locked_by, attempts, last_error from ${ESCAPED_GRAPHILE_WORKER_SCHEMA}._private_jobs`,
        );
        return job;
      };

      // Attempt 1 fails; its failJob commits but the reply is lost, so the
      // write is retried later. Meanwhile the same pool locks attempt 2.
      const attempt1 = await lock();
      await batchFailJobs(compiledSharedOptions, withPgClient, workerPool, [
        {
          job: attempt1,
          message: "attempt 1 failed",
          replacementPayload: undefined,
        },
      ]);
      const attempt2 = await lock();
      expect(attempt2.attempts).toBe(2);

      // The replay of attempt 1's failJob must leave attempt 2 locked.
      await batchFailJobs(compiledSharedOptions, withPgClient, workerPool, [
        {
          job: attempt1,
          message: "attempt 1 failed",
          replacementPayload: undefined,
        },
      ]);
      expect(await state()).toMatchObject({ locked_by: poolId, attempts: 2 });

      // Attempt 2's own failJob still works.
      await batchFailJobs(compiledSharedOptions, withPgClient, workerPool, [
        {
          job: attempt2,
          message: "attempt 2 failed",
          replacementPayload: undefined,
        },
      ]);
      expect(await state()).toMatchObject({
        locked_by: null,
        attempts: 2,
        last_error: "attempt 2 failed",
      });
    }),
);

test.each([
  ["Connection terminated unexpectedly", undefined],
  ["connect ECONNREFUSED 127.0.0.1:5432", "ECONNREFUSED"],
  ["terminating connection due to administrator command", "57P01"],
])(
  "withRetries retries after %s",
  async (message, code) => {
    let calls = 0;
    const withPgClient = makeEnhancedWithPgClient((async (cb: any) => {
      calls++;
      if (calls === 1) {
        throw Object.assign(new Error(message), code ? { code } : {});
      }
      return cb("client");
    }) as any);
    await expect(
      withPgClient.withRetries(async (client) => `ok from ${client}`),
    ).resolves.toEqual("ok from client");
    expect(calls).toEqual(2);
  },
  10_000,
);

test("withRetries does not retry other errors", async () => {
  let calls = 0;
  const withPgClient = makeEnhancedWithPgClient((async () => {
    calls++;
    throw Object.assign(new Error("syntax error"), { code: "42601" });
  }) as any);
  await expect(withPgClient.withRetries(async () => "ok")).rejects.toThrow(
    "syntax error",
  );
  expect(calls).toEqual(1);
});
