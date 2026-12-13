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

## Definitions:

Details of what events we support and what data is available on the event
payload is detailed below in TypeScript syntax:

```ts
export type WorkerEvents = TypedEventEmitter<{
  /**
   * When a worker pool is created
   */
  "pool:create": { workerPool: WorkerPool };

  /**
   * When a worker pool attempts to connect to PG ready to issue a LISTEN
   * statement
   */
  "pool:listen:connecting": { workerPool: WorkerPool };

  /**
   * When a worker pool starts listening for jobs via PG LISTEN
   */
  "pool:listen:success": { workerPool: WorkerPool; client: PoolClient };

  /**
   * When a worker pool faces an error on their PG LISTEN client
   */
  "pool:listen:error": {
    workerPool: WorkerPool;
    error: any;
    client: PoolClient;
  };

  /**
   * When a worker pool is released
   */
  "pool:release": { pool: WorkerPool };

  /**
   * When a worker pool starts a graceful shutdown
   */
  "pool:gracefulShutdown": { pool: WorkerPool; message: string };

  /**
   * When a worker pool graceful shutdown throws an error
   */
  "pool:gracefulShutdown:error": { pool: WorkerPool; error: any };

  /** When a local queue is created */
  "localQueue:init": { ctx: WorkerPluginContext; localQueue: LocalQueue };

  /** When the local queue changes mode */
  "localQueue:setMode": {
    ctx: WorkerPluginContext;
    localQueue: LocalQueue;
    oldMode: LocalQueueMode;
    newMode: Exclude<LocalQueueMode, typeof LocalQueueModes.STARTING>;
  };

  /** When a fetch returns too few jobs and the pool starts a refetch delay */
  "localQueue:refetchDelay:start": {
    ctx: WorkerPluginContext;
    localQueue: LocalQueue;
    jobCount: number;
    threshold: number;
    /** The delay chosen for this fetch, in milliseconds */
    delayMs: number;
    /** The announced job count needed to end the delay early */
    abortThreshold: number;
  };

  /** When the announced job count reaches the threshold and ends the delay early */
  "localQueue:refetchDelay:abort": {
    ctx: WorkerPluginContext;
    localQueue: LocalQueue;
    count: number;
    abortThreshold: number;
  };

  /** When the refetch delay runs for its full duration */
  "localQueue:refetchDelay:expired": {
    ctx: WorkerPluginContext;
    localQueue: LocalQueue;
  };

  /** When a fetch succeeds. The jobs array is empty if no jobs were available. */
  "localQueue:getJobs:complete": {
    ctx: WorkerPluginContext;
    localQueue: LocalQueue;
    jobs: Job[];
  };

  /** When the pool is about to return unclaimed jobs after TTL expiry or shutdown */
  "localQueue:returnJobs": {
    ctx: WorkerPluginContext;
    localQueue: LocalQueue;
    jobs: Job[];
  };

  /**
   * When a worker is created
   */
  "worker:create": { worker: Worker; tasks: TaskList };

  /**
   * When a worker release is requested
   */
  "worker:release": { worker: Worker };

  /**
   * When a worker stops (normally after a release)
   */
  "worker:stop": { worker: Worker; error?: any };

  /**
   * When a worker is about to ask the database for a job to execute
   */
  "worker:getJob:start": { worker: Worker };

  /**
   * When a worker calls get_job but there are no available jobs
   */
  "worker:getJob:error": { worker: Worker; error: any };

  /**
   * When a worker calls get_job but there are no available jobs
   */
  "worker:getJob:empty": { worker: Worker };

  /**
   * When a worker faces a fatal error, for example it was unable to inform the
   * database that it had completed/failed a job.
   */
  "worker:fatalError": { worker: Worker; error: any; jobError: any | null };

  /**
   * When a job is retrieved by get_job
   */
  "job:start": { worker: Worker; job: Job };

  /**
   * When a job completes successfully
   */
  "job:success": { worker: Worker; job: Job };

  /**
   * When a job throws an error
   */
  "job:error": { worker: Worker; job: Job; error: any };

  /**
   * When a job fails permanently (emitted after job:error when appropriate)
   */
  "job:failed": { worker: Worker; job: Job; error: any };

  /**
   * When a job has finished executing and the result (success or failure) has
   * been written back to the database
   */
  "job:complete": { worker: Worker; job: Job; error: any };

  /**
   * When the runner is terminated by a signal
   */
  gracefulShutdown: { signal: Signal };

  /**
   * When the runner is stopped
   */
  stop: {};
}>;
```
