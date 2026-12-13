import type { Logger } from "@graphile/logger";
import type { MiddlewareHandlers, PluginHook } from "graphile-config";
import type { PoolClient } from "pg";

import { getCronItems } from "./getCronItems.ts";
import { getTasks } from "./getTasks.ts";
import type {
  FileDetails,
  PromiseOrDirect,
  RunOnceOptions,
  SharedOptions,
  Task,
  TaskList,
  WithPgClient,
  Worker,
  WorkerEvents,
  WorkerPluginBaseContext,
  WorkerPluginContext,
  WorkerPool,
  WorkerSharedOptions,
  WorkerUtilsOptions,
} from "./interfaces.ts";
import type { CompiledSharedOptions } from "./lib.ts";
export { parseCronItem, parseCronItems, parseCrontab } from "./crontab.ts";
export * from "./interfaces.ts";
export type { LogFunctionFactory, LogLevel } from "./logger.ts";
export { consoleLogFactory, Logger } from "./logger.ts";
export { runTaskList, runTaskListOnce } from "./main.ts";
export { WorkerPreset } from "./preset.ts";
export { run, runMigrations, runOnce } from "./runner.ts";
export { addJobAdhoc, makeWorkerUtils, quickAddJob } from "./workerUtils.ts";

export { getTasks };
export { getCronItems };
export type { CompiledSharedOptions };

declare global {
  namespace GraphileWorker {
    interface Tasks {
      /* extend this through declaration merging */
    }
    interface InitEvent {
      ctx: WorkerPluginBaseContext;
    }
    interface BootstrapEvent {
      ctx: WorkerPluginContext;

      /**
       * The client used to perform the bootstrap. Replacing this is not officially
       * supported, but...
       */
      client: PoolClient;

      /**
       * The Postgres version number, e.g. 120000 for PostgreSQL 12.0
       */
      readonly postgresVersion: number;

      /**
       * Somewhere to store temporary data from plugins, only used during
       * bootstrap and migrate
       */
      readonly scratchpad: Record<string, unknown>;
    }

    interface MigrateEvent {
      ctx: WorkerPluginContext;

      /**
       * The client used to run the migration. Replacing this is not officially
       * supported, but...
       */
      client: PoolClient;

      /**
       * The Postgres version number, e.g. 120000 for PostgreSQL 12.0
       */
      readonly postgresVersion: number;

      /**
       * Somewhere to store temporary data from plugins, only used during
       * premigrate, postmigrate, prebootstrap and postbootstrap
       */
      readonly scratchpad: Record<string, unknown>;
    }

    interface PoolGracefulShutdownEvent {
      ctx: WorkerPluginContext;
      workerPool: WorkerPool;
      message: string;
    }

    interface PoolForcefulShutdownEvent {
      ctx: WorkerPluginContext;
      workerPool: WorkerPool;
      message: string;
    }

    interface PoolWorkerPrematureExitEvent {
      ctx: WorkerPluginContext;
      workerPool: WorkerPool;
      worker: Worker;
      /**
       * Use this to spin up a new Worker in place of the old one that failed.
       * Generally a Worker fails due to some underlying network or database
       * issue, and just spinning up a new one in its place may simply mask the
       * issue, so this is not recommended.
       *
       * Only the first call to this method (per event) will have any effect.
       */
      replaceWithNewWorker(): void;
    }
  }

  namespace GraphileConfig {
    interface WorkerOptions {
      /**
       * Database [connection string](https://worker.graphile.org/docs/connection-string).
       *
       * @defaultValue `process.env.DATABASE_URL`
       */
      connectionString?: string;

      /**
       * Maximum number of concurrent connections to Postgres; must be at least
       * `2`. This number can be lower than `concurrentJobs`, however a low
       * pool size may cause issues: if all your pool clients are busy then no
       * jobs can be started or released. If in doubt, we recommend setting it
       * to `10` or `concurrentJobs + 2`, whichever is larger. (Note: if your
       * task executors use this pool, then an even larger value may be needed
       * for optimum performance, depending on the shape of your logic.)
       *
       * @defaultValue `10`
       */
      maxPoolSize?: number;

      /**
       * How long an idle worker or pool waits between polls for jobs, in
       * milliseconds. New job notifications can wake it sooner.
       *
       * @defaultValue `2000`
       */
      pollInterval?: number;

      /**
       * Whether Graphile Worker should use prepared statements. Set `false` if
       * you use software (e.g. some Postgres pools) that don't support them.
       *
       * @defaultValue `true`
       */
      preparedStatements?: boolean;

      /**
       * The database schema in which Graphile Worker's tables, functions,
       * views, etc are located. Graphile Worker will create or edit things in
       * this schema as necessary.
       *
       * @defaultValue `graphile_worker`
       */
      schema?: string;

      /**
       * The path to a directory in which Graphile Worker should look for task
       * executors.
       *
       * @defaultValue `process.cwd() + "/tasks"`
       */
      taskDirectory?: string;

      /**
       * The path to a file in which Graphile Worker should look for crontab
       * schedules. See: [recurring tasks
       * (crontab)](https://worker.graphile.org/docs/cron)).
       *
       * @defaultValue `process.cwd() + "/crontab"`
       */
      crontabFile?: string;

      /**
       * Number of jobs to run concurrently on a single Graphile Worker
       * instance.
       *
       * @defaultValue `1`
       */
      concurrentJobs?: number;

      /**
       * A list of file extensions (in priority order) that Graphile Worker
       * should attempt to import as Node modules when loading task executors from
       * the file system.
       *
       * @defaultValue `[".js", ".cjs", ".mjs", ".ts", ".mts"]`
       */
      fileExtensions?: string[];

      /**
       * How long in milliseconds after a gracefulShutdown is triggered should
       * Graphile Worker wait to trigger the AbortController, which should
       * cancel supported asynchronous actions?
       *
       * @defaultValue `5_000`
       */
      gracefulShutdownAbortTimeout?: number;

      /**
       * Set to `true` to use the time as recorded by Node.js rather than
       * PostgreSQL. It's strongly recommended that you ensure the Node.js and
       * PostgreSQL times are synchronized, making this setting moot.
       *
       * @defaultValue `false`
       */
      useNodeTime?: boolean;

      /**
       * **Experimental**
       *
       * How often should Graphile Worker scan for and release jobs that have
       * been locked too long? This is the minimum interval in milliseconds.
       * Graphile Worker will choose a time between this and
       * `maxResetLockedInterval`.
       *
       * @defaultValue `480_000`
       */
      minResetLockedInterval?: number;

      /**
       * **Experimental**
       *
       * The upper bound of how long (in milliseconds) Graphile Worker will
       * wait between scans for jobs that have been locked too long (see
       * `minResetLockedInterval`).
       *
       * @defaultValue `600_000`
       */
      maxResetLockedInterval?: number;

      /**
       * **Experimental**
       *
       * The size, in milliseconds, of the time window over which Graphile
       * Worker will batch requests to retrieve the queue name of a job.
       * Increase the size of this window for greater efficiency, or reduce it
       * to improve latency.
       *
       * @defaultValue `50`
       */
      getQueueNameBatchDelay?: number;

      /**
       * A Logger instance (see [Logger](https://worker.graphile.org/docs/library/logger)).
       */
      logger?: Logger;

      /**
       * Provide your own Node.js `EventEmitter` in order to be able to receive
       * events (see
       * [`WorkerEvents`](https://worker.graphile.org/docs/worker-events)) that
       * occur during Graphile Worker's startup. (Without this, Worker will
       * provision its own `EventEmitter`, but you can't retrieve it until the
       * promise returned by the API you have called has resolved.)
       */
      events?: WorkerEvents;

      /**
       * The localQueue enables Graphile Worker to lock and pull down a batch
       * of jobs to execute at once, distributing them to individual workers on
       * demand without the worker needing a roundtrip to the database to fetch
       * the next job. This significantly reduces load on the database and can
       * massively improve throughput, but it does have tradeoffs: more jobs
       * locked[^1] so job execution latency may increase (e.g. if jobs are
       * locked in a local queue on one Worker instance whilst another Worker
       * instance sits idle), and newly added high priority jobs will not be
       * detected until the local queue is exhausted and triggers a re-fetch.
       *
       * In library mode, a worker that supplies a
       * [forbidden flags](https://worker.graphile.org/docs/forbidden-flags)
       * array fetches directly from the database, even if the array is empty.
       *
       * See the [local queue guide](https://worker.graphile.org/docs/local-queue)
       * for help choosing a batch size and measuring its effect.
       *
       * [^1]: Jobs are locked when they enter the local queue so no other
       * Worker instance can grab them, but this means even jobs that aren't
       * being worked may be locked.
       *
       * @see {@link https://worker.graphile.org/docs/performance#batching}
       */
      localQueue?: {
        /**
         * Set this to a positive integer to enable the local queue. The pool
         * fetches and locks up to this many jobs at once and hands them to
         * workers as they become available. Set it to `-1` to disable the
         * local queue. Worker logs a warning if the batch size is positive
         * and smaller than the pool's concurrency, since a single fetch
         * cannot supply all workers when the pool is idle.
         *
         * This setting can help reduce the load on your database from looking
         * for jobs, but is only really effective when there are often many jobs
         * queued and ready to go. It can increase the latency of job execution
         * because a single worker may lock jobs into its queue leaving other
         * workers idle.
         *
         * A good starting point is often `concurrentJobs + 1`, but the correct
         * setting will depend very heavily on your setup - if you have very
         * high throughput and extremely fast tasks then a much higher number
         * may make sense, whereas if you have low throughput or slower tasks
         * then a lower value or even disabling may make sense. Even setting
         * this to `2` can be impactful as it allows the next job to already be
         * available locally when a task completes.
         *
         * @see {@link https://worker.graphile.org/docs/performance#batching}
         *
         * @defaultValue `-1`
         */
        size: number;

        /**
         * How long a batch can wait in the local queue, in milliseconds.
         * When the TTL expires, the pool releases the unclaimed jobs so
         * other pools can fetch them. It waits for a worker to request
         * another job from the local queue before fetching again.
         * Defaults to 5 minutes.
         *
         * @defaultValue `300000`
         */
        ttl?: number;

        /**
         * When running at very high scale (multiple worker instances, each
         * with some level of concurrency), Worker's polling can cause
         * significant load on the database when there are too few jobs in the
         * database to keep all worker pools busy - each time a new job comes
         * in, each pool may request it, multiplying up the load. To reduce
         * this impact, when a pool receives no (or few) results to its query
         * for new jobs, we can instigate a "refetch delay" to cause the pool
         * to wait before issuing its next poll for jobs, even when new job
         * notifications come in.
         */
        refetchDelay?: {
          /**
           * How long to delay fetch requests after a fetch returns too few
           * jobs. Each pool picks a delay between 0.5 and 1.5 times
           * `durationMs` to spread requests out. Configure this value in
           * milliseconds, up to `worker.pollInterval`.
           *
           * When the delay expires, a pool with a pending fetch can proceed
           * immediately. An idle pool otherwise waits for its next scheduled
           * poll or a new job notification.
           */
          durationMs: number;

          /**
           * Set this below `localQueue.size`. A partial batch starts the delay
           * when it contains this many jobs or fewer. With the default of
           * `0`, only an empty fetch starts the delay. A full batch always
           * skips the delay, so raising the threshold above `size - 1`
           * has no effect.
           *
           * @defaultValue `0`
           */
          threshold?: number;

          /**
           * Upper bound on the random number of announced jobs required to
           * end the delay early. A single notification for a batch of jobs
           * contributes the entire announced job count.
           *
           * Each pool picks its own threshold so a burst of jobs can wake
           * pools at different times. To tune this for your deployment, start
           * with `localQueue.size` multiplied by the number of Worker
           * instances and adjust based on database load and job latency.
           *
           * Set this to `Infinity` to always wait for the full delay.
           *
           * @defaultValue `5 * localQueue.size`
           */
          maxAbortThreshold?: number;
        };
      };

      /**
       * The time in milliseconds to wait after a `completeJob` call to see if
       * there are any other completeJob calls that can be batched together. A
       * setting of `-1` disables this. This is most impactful when you have
       * high throughput (even intermittently) as it can significantly reduce
       * database load, though there are trade-offs. Even setting this to `0`
       * can be impactful, but we recommend starting with a noticeable fraction
       * of a second `250`.
       *
       * Enabling this feature increases the time for which jobs are locked
       * past completion, thus increasing the risk that a catastrophic failure
       * (e.g. worker crash or kill) may result in the jobs being executed
       * again once they expire (after 4 hours by default).
       *
       * @see {@link https://worker.graphile.org/docs/performance#batching}
       *
       * @defaultValue `-1`
       */
      completeJobBatchDelay?: number;

      /**
       * The time in milliseconds to wait after a `failJob` call to see if
       * there are any other failJob calls that can be batched together. A
       * setting of `-1` disables this. See `completeJobBatchDelay` for further
       * details.
       *
       * Enabling this feature increases the time for which jobs may be locked
       * past failure.

       * @see {@link https://worker.graphile.org/docs/performance#batching}
       *
       * @defaultValue `-1`
       */
      failJobBatchDelay?: number;
    }

    interface Preset {
      /** Options for Graphile Worker */
      worker?: WorkerOptions;
    }

    interface Plugin {
      /** Plugin hooks and middleware for Graphile Worker */
      worker?: {
        middleware?: MiddlewareHandlers<WorkerMiddleware>;

        // TODO: deprecate this, replace with middleware
        hooks?: {
          [key in keyof WorkerHooks]?: PluginHook<
            WorkerHooks[key] extends (...args: infer UArgs) => infer UResult
              ? (ctx: WorkerPluginContext, ...args: UArgs) => UResult
              : never
          >;
        };
      };
    }

    interface WorkerMiddleware {
      /**
       * Called when Graphile Worker starts up.
       */
      init<
        T extends
          | SharedOptions
          | WorkerSharedOptions
          | WorkerOptions
          | RunOnceOptions
          | WorkerUtilsOptions,
      >(
        event: GraphileWorker.InitEvent,
      ): CompiledSharedOptions<T>;

      /**
       * Called when installing the Graphile Worker DB schema (or upgrading it).
       */
      bootstrap(event: GraphileWorker.BootstrapEvent): PromiseOrDirect<void>;

      /**
       * Called when migrating the Graphile Worker DB.
       */
      migrate(event: GraphileWorker.MigrateEvent): PromiseOrDirect<void>;

      /**
       * Called when performing a graceful shutdown on a WorkerPool.
       */
      poolGracefulShutdown(
        event: GraphileWorker.PoolGracefulShutdownEvent,
      ): ReturnType<WorkerPool["gracefulShutdown"]>;

      /**
       * Called when performing a forceful shutdown on a WorkerPool.
       */
      poolForcefulShutdown(
        event: GraphileWorker.PoolForcefulShutdownEvent,
      ): ReturnType<WorkerPool["forcefulShutdown"]>;

      /**
       * Called when a Worker inside a WorkerPool exits unexpectedly;
       * allows user to choose how to handle this; for example:
       *
       * - graceful shutdown (default behavior)
       * - forceful shutdown (probably best after a delay?)
       * - boot up a replacement worker via `createNewWorker`
       */
      poolWorkerPrematureExit(
        event: GraphileWorker.PoolWorkerPrematureExitEvent,
      ): void;
    }

    interface WorkerHooks {
      /**
       * Called when Graphile Worker starts up.
       */
      init(): void;

      /**
       * Called before installing the Graphile Worker DB schema (or upgrading it).
       */
      prebootstrap(event: GraphileWorker.MigrateEvent): PromiseOrDirect<void>;

      /**
       * Called after installing the Graphile Worker DB schema (or upgrading it).
       */
      postbootstrap(event: GraphileWorker.MigrateEvent): PromiseOrDirect<void>;

      /**
       * Called before migrating the DB.
       */
      premigrate(event: GraphileWorker.MigrateEvent): PromiseOrDirect<void>;

      /**
       * Called after migrating the DB.
       */
      postmigrate(event: GraphileWorker.MigrateEvent): PromiseOrDirect<void>;

      /**
       * Called if an error occurs during migration.
       */
      migrationError(
        event: GraphileWorker.MigrateEvent & { error: Error },
      ): PromiseOrDirect<void>;

      /**
       * Used to build a given `taskIdentifier`'s handler given a list of files,
       * if possible.
       */
      loadTaskFromFiles(event: {
        /**
         * If set, you should not replace this. If unset and you can support
         * this task identifier (see `details`), you should set it.
         */
        handler?: Task;

        /**
         * The string that will identify this task (inferred from the file
         * path).
         */
        readonly taskIdentifier: string;

        /**
         * A list of the files (and associated metadata) that match this task
         * identifier.
         */
        readonly fileDetailsList: readonly FileDetails[];
      }): PromiseOrDirect<void>;

      startWorker(event: {
        readonly worker: Worker;
        flagsToSkip: null | string[];
        readonly tasks: TaskList;
        readonly withPgClient: WithPgClient;
      }): PromiseOrDirect<void>;

      stopWorker(event: {
        readonly worker: Worker;
        readonly withPgClient: WithPgClient;
      }): PromiseOrDirect<void>;
    }
  }
}
