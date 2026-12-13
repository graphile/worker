---
title: "WorkerEvents"
---

We support a large number of events via an EventEmitter. You can either retrieve
the event emitter via the `events` property on the `Runner` object, or you can
create your own event emitter and pass it to Graphile Worker via the
`WorkerOptions.events` option (this is primarily useful for receiving events
during Graphile Worker's startup procedure, before the `run()` promise
resolves).

### Example: via `runner.events`

```js
runner.events.on("job:success", ({ worker, job }) => {
  console.log(`Hooray! Worker ${worker.workerId} completed job ${job.id}`);
});
```

To measure local queue batch sizes, count the jobs returned by each fetch:

```js
runner.events.on("localQueue:getJobs:complete", ({ jobs }) => {
  console.log("Jobs fetched in this batch:", jobs.length);
});
```

### Example: using `EventEmitter`

```js
/** @type {import("graphile-worker").WorkerEvents} */
const events = new EventEmitter();
events.on(...);
events.on(...);
events.on(...);

const runner = await run({ events, ... });
```

### Example: In graphile configuration

```js
/** @type {import("graphile-worker").WorkerEvents} */
const events = new EventEmitter();
events.on(...);
events.on(...);
events.on(...);

/** @type {GraphileConfig.Preset} */
const preset = {
  worker: {
    events,
    ...
  }
};

export default preset;
```

## Definitions

`WorkerEventMap` lists the events you can listen for on `runner.events`. Each
payload includes `ctx`, the worker plugin context, so a listener can use
`ctx.logger` to log through Worker or `ctx.resolvedPreset` to read its
configuration.

For `gracefulShutdown` and `forcefulShutdown`, Worker's internal signal emitter
sends `{ signal }`. Worker adds `ctx` when forwarding these events, so listeners
on `runner.events` receive `{ ctx, signal }`.

<!-- Copy the declarations from WorkerEvents through WorkerEventMap in src/interfaces.ts when updating this block. -->

```ts
export type WorkerEvents = TypedEventEmitter<WorkerEventMap>;

// The options available before we connect to the database
export interface WorkerPluginBaseContext {
  version: string;
  resolvedPreset: ResolvedWorkerPreset;
  workerSchema: string;
  escapedWorkerSchema: string;
  events: WorkerEvents;
  logger: Logger;
}
// Once we've connected to the DB, we know more
export interface WorkerPluginContext extends WorkerPluginBaseContext {
  hooks: AsyncHooks<GraphileConfig.WorkerHooks>;
  middleware: Middleware<GraphileConfig.WorkerMiddleware>;
  maxMigrationNumber: number;
  breakingMigrationNumbers: number[];
}

/**
 * These are the events that a worker instance supports.
 */
export type WorkerEventMap = {
  /**
   * When a worker pool is created
   */
  "pool:create": { ctx: WorkerPluginContext; workerPool: WorkerPool };

  /**
   * When a worker pool attempts to connect to PG ready to issue a LISTEN
   * statement
   */
  "pool:listen:connecting": {
    ctx: WorkerPluginContext;
    workerPool: WorkerPool;
    attempts: number;
  };

  /**
   * When a worker pool starts listening for jobs via PG LISTEN
   */
  "pool:listen:success": {
    ctx: WorkerPluginContext;
    workerPool: WorkerPool;
    client: PoolClient;
  };

  /**
   * When a worker pool faces an error on their PG LISTEN client
   */
  "pool:listen:error": {
    ctx: WorkerPluginContext;
    workerPool: WorkerPool;
    error: unknown;
  };

  /**
   * When a worker pool receives a notification
   */
  "pool:listen:notification": {
    ctx: WorkerPluginContext;
    workerPool: WorkerPool;
    message: Notification;
    client: PoolClient;
  };

  /**
   * When a worker pool listening client is no longer available
   */
  "pool:listen:release": {
    ctx: WorkerPluginContext;
    workerPool: WorkerPool;
    /** If you use this client, be careful to handle errors - it may be in an invalid state (errored, disconnected, etc). */
    client: PoolClient;
  };

  /**
   * When a worker pool fails to complete/fail a job
   */
  "pool:fatalError": {
    ctx: WorkerPluginContext;
    workerPool: WorkerPool;
    error: unknown;
    action: string;
  };

  /**
   * When a worker pool is released
   */
  "pool:release": {
    ctx: WorkerPluginContext;
    /** @deprecated Use workerPool for consistency */
    pool: WorkerPool;
    workerPool: WorkerPool;
  };

  /**
   * When a worker pool starts a graceful shutdown
   */
  "pool:gracefulShutdown": {
    ctx: WorkerPluginContext;
    /** @deprecated Use workerPool for consistency */
    pool: WorkerPool;
    workerPool: WorkerPool;
    message: string;
  };

  /**
   * When a worker pool graceful shutdown throws an error
   */
  "pool:gracefulShutdown:error": {
    ctx: WorkerPluginContext;
    /** @deprecated Use workerPool for consistency */
    pool: WorkerPool;
    workerPool: WorkerPool;
    error: unknown;
  };

  /**
   * When a worker pool graceful shutdown is successful, but one of the workers
   * throws an error from release()
   */
  "pool:gracefulShutdown:workerError": {
    ctx: WorkerPluginContext;
    /** @deprecated Use workerPool for consistency */
    pool: WorkerPool;
    workerPool: WorkerPool;
    error: unknown;
    job: Job | null;
  };

  /**
   * When a worker pool finishes a graceful shutdown
   */
  "pool:gracefulShutdown:complete": {
    ctx: WorkerPluginContext;
    /** @deprecated Use workerPool for consistency */
    pool: WorkerPool;
    workerPool: WorkerPool;
  };

  /**
   * When a worker pool starts a forceful shutdown
   */
  "pool:forcefulShutdown": {
    ctx: WorkerPluginContext;
    /** @deprecated Use workerPool for consistency */
    pool: WorkerPool;
    workerPool: WorkerPool;
    message: string;
  };

  /**
   * When a worker pool forceful shutdown throws an error
   */
  "pool:forcefulShutdown:error": {
    ctx: WorkerPluginContext;
    /** @deprecated Use workerPool for consistency */
    pool: WorkerPool;
    workerPool: WorkerPool;
    error: unknown;
  };

  /**
   * When a worker pool finishes a forceful shutdown
   */
  "pool:forcefulShutdown:complete": {
    ctx: WorkerPluginContext;
    /** @deprecated Use workerPool for consistency */
    pool: WorkerPool;
    workerPool: WorkerPool;
  };

  /**
   * When a local queue is created
   */
  "localQueue:init": { ctx: WorkerPluginContext; localQueue: LocalQueue };

  /**
   * When a local queue changes mode
   */
  "localQueue:setMode": {
    ctx: WorkerPluginContext;
    localQueue: LocalQueue;
    oldMode: LocalQueueMode;
    newMode: Exclude<LocalQueueMode, typeof LocalQueueModes.STARTING>;
  };

  /**
   * Too few jobs were fetched from the DB, so the local queue is going to
   * sleep.
   */
  "localQueue:refetchDelay:start": {
    ctx: WorkerPluginContext;
    localQueue: LocalQueue;
    /** The number of jobs that were fetched */
    jobCount: number;
    /** We needed this number or fewer jobs to trigger */
    threshold: number;
    /** How long we should delay for */
    delayMs: number;
    /** If we receive this number of nudges, we will abort the delay */
    abortThreshold: number;
  };

  /**
   * Too many nudges happened whilst the local queue was asleep, and it has
   * been awoken early to deal with the rush!
   */
  "localQueue:refetchDelay:abort": {
    ctx: WorkerPluginContext;
    localQueue: LocalQueue;
    /** How many nudges did we receive during the delay */
    count: number;
    /** How many nudges did we need to receive for the abort */
    abortThreshold: number;
  };

  /**
   * The refetchDelay terminated normally.
   */
  "localQueue:refetchDelay:expired": {
    ctx: WorkerPluginContext;
    localQueue: LocalQueue;
  };

  /**
   * When a local queue fetch succeeds, including when it returns no jobs
   */
  "localQueue:getJobs:complete": {
    ctx: WorkerPluginContext;
    localQueue: LocalQueue;
    jobs: Job[];
  };

  /**
   * When a local queue is about to return unclaimed jobs to the database
   */
  "localQueue:returnJobs": {
    ctx: WorkerPluginContext;
    localQueue: LocalQueue;
    jobs: Job[];
  };

  /**
   * When a worker is created
   */
  "worker:create": {
    ctx: WorkerPluginContext;
    worker: Worker;
    tasks: TaskList;
  };

  /**
   * When a worker release is requested
   */
  "worker:release": { ctx: WorkerPluginContext; worker: Worker };

  /**
   * When a worker stops (normally after a release)
   */
  "worker:stop": { ctx: WorkerPluginContext; worker: Worker; error?: unknown };

  /**
   * When a worker is about to ask the database for a job to execute
   */
  "worker:getJob:start": { ctx: WorkerPluginContext; worker: Worker };

  /**
   * When a worker encounters an error fetching its next job
   */
  "worker:getJob:error": {
    ctx: WorkerPluginContext;
    worker: Worker;
    error: unknown;
  };

  /**
   * When a worker calls get_job but there are no available jobs
   */
  "worker:getJob:empty": { ctx: WorkerPluginContext; worker: Worker };

  /**
   * When an unexpected error occurs outside of task execution itself - for
   * example when trying to update a task's status in the database after it
   * completed.
   */
  "worker:fatalError": {
    ctx: WorkerPluginContext;
    worker: Worker;
    error: unknown;
    jobError: unknown | null;
  };

  /**
   * When a job is retrieved by get_job
   */
  "job:start": { ctx: WorkerPluginContext; worker: Worker; job: Job };

  /**
   * When a job completes successfully
   */
  "job:success": { ctx: WorkerPluginContext; worker: Worker; job: Job };

  /**
   * When a job throws an error
   */
  "job:error": {
    ctx: WorkerPluginContext;
    worker: Worker;
    job: Job;
    error: unknown;
    batchJobErrors?: unknown[];
  };

  /**
   * When a job fails permanently (emitted after job:error when appropriate)
   */
  "job:failed": {
    ctx: WorkerPluginContext;
    worker: Worker;
    job: Job;
    error: unknown;
    batchJobErrors?: unknown[];
  };

  /**
   * When a job has finished executing and the result (success or failure) has
   * been written back to the database
   */
  "job:complete": {
    ctx: WorkerPluginContext;
    worker: Worker;
    job: Job;
    error: unknown;
  };

  /** **Experimental** When the cron starts working (before backfilling) */
  "cron:starting": { ctx: WorkerPluginContext; cron: Cron; start: Date };

  /** **Experimental** When the cron starts working (after backfilling completes) */
  "cron:started": { ctx: WorkerPluginContext; cron: Cron; start: Date };

  /** **Experimental** When a number of jobs need backfilling for a particular timestamp. */
  "cron:backfill": {
    ctx: WorkerPluginContext;
    cron: Cron;
    itemsToBackfill: JobAndCronIdentifierWithDetails[];
    timestamp: string;
  };

  /**
   * **Experimental** When it seems that time went backwards (e.g. the system
   * clock was adjusted) and we try again a little later.
   */
  "cron:prematureTimer": {
    ctx: WorkerPluginContext;
    cron: Cron;
    currentTimestamp: number;
    expectedTimestamp: number;
  };

  /**
   * **Experimental** When it seems that time jumped forwards (e.g. the system
   * was overloaded and couldn't fire the timer on time, or perhaps the system
   * went to sleep) and we need to catch up.
   */
  "cron:overdueTimer": {
    ctx: WorkerPluginContext;
    cron: Cron;
    currentTimestamp: number;
    expectedTimestamp: number;
  };

  /**
   * **Experimental** When 1 or more cron items match the current timestamp and
   * will be scheduled into the database. (Like cron:scheduled but before the
   * database write.)
   */
  "cron:schedule": {
    ctx: WorkerPluginContext;
    cron: Cron;
    timestamp: number;
    jobsAndIdentifiers: JobAndCronIdentifier[];
  };

  /**
   * **Experimental** When 1 or more cron items match the current timestamp and
   * were scheduled into the database. (Like cron:schedule but after the
   * database write.)
   */
  "cron:scheduled": {
    ctx: WorkerPluginContext;
    cron: Cron;
    timestamp: number;
    jobsAndIdentifiers: JobAndCronIdentifier[];
  };

  /**
   * **Experimental** When we trigger the 'resetLocked' cleanup process
   * (currently every 8-10 minutes)
   */
  "resetLocked:started": {
    ctx: WorkerPluginContext;
    /** @internal Not sure this'll stay on pool */
    workerPool: WorkerPool;
  };

  /**
   * **Experimental** When the `resetLocked` process has completed
   * successfully.
   */
  "resetLocked:success": {
    ctx: WorkerPluginContext;
    /**
     * The number of milliseconds until resetLocked runs again (or null if we
     * won't because the pool is exiting)
     */
    delay: number | null;

    /** @internal Not sure this'll stay on pool */
    workerPool: WorkerPool;
  };

  /**
   * **Experimental** When the `resetLocked` process has failed.
   */
  "resetLocked:failure": {
    ctx: WorkerPluginContext;
    error: Error;

    /**
     * The number of milliseconds until resetLocked runs again (or null if we
     * won't because the pool is exiting)
     */
    delay: number | null;

    /** @internal Not sure this'll stay on pool */
    workerPool: WorkerPool;
  };

  /**
   * When the runner is terminated by a signal
   */
  gracefulShutdown: { ctx: WorkerPluginContext; signal: Signal };

  /**
   * When the runner is terminated by a signal _again_ after 5 seconds
   */
  forcefulShutdown: { ctx: WorkerPluginContext; signal: Signal };

  /**
   * When the runner is stopped
   */
  stop: { ctx: WorkerPluginContext };
};
```
