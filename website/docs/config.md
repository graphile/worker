---
title: Configuration
sidebar_position: 41
---

## Preset

Graphile Worker's most common options can be configured via a "Graphile Config
preset". A preset is a JavaScript object containing keys such as `extends` (to
merge in other presets) and `plugins` (to add plugins). In the case of Graphile
Worker, a preset also contains the `worker` key which contains settings specific
to Graphile Worker.

Graphile Worker does not require a dedicated configuration file, but using one
gives a number of advantages:

- share configuration between library and CLI modes easily
- share common options between multiple differently configured instances
- use tooling such as the `graphile` command that uses the configuration file
  - `graphile config print` prints out your resolved configuration nicely
    formatted
  - `graphile config options` details the options that are available for
    configuration based on the plugins and presets you are using
- you don't have to remember all the flags each time you run the CLI

We therefore recommend that the preset be the default export of a
`graphile.config.js` (or `.ts`, `.mjs`, etc.) file.

Here's an example in JavaScript:

```js title="graphile.config.js"
import { WorkerPreset } from "graphile-worker";

export default {
  extends: [WorkerPreset],
  worker: {
    connectionString: process.env.DATABASE_URL,
    maxPoolSize: 10,
    pollInterval: 2000,
    preparedStatements: true,
    schema: "graphile_worker",
    crontabFile: "crontab",
    concurrentJobs: 1,
    fileExtensions: [".js", ".cjs", ".mjs", ".ts", ".mts"],
  },
};
```

And an equivalent configuration in TypeScript:

```ts title="graphile.config.ts"
import { WorkerPreset } from "graphile-worker";

const preset: GraphileConfig.Preset = {
  extends: [WorkerPreset],
  worker: {
    connectionString: process.env.DATABASE_URL,
    maxPoolSize: 10,
    pollInterval: 2000,
    preparedStatements: true,
    schema: "graphile_worker",
    crontabFile: "crontab",
    concurrentJobs: 1,
    fileExtensions: [".js", ".cjs", ".mjs", ".ts", ".mts"],
  },
};

export default preset;
```

## CLI mode

The CLI extends the default
[Worker Preset](https://github.com/graphile/worker/blob/main/src/preset.ts) with
the preset you provide via a config file, and then further extends it with the
configuration specified via CLI flags. Thus, CLI flags take precedence over the
config file preset, which takes precedence over the default Worker Preset.

## Library mode

Many functions exported from the Graphile Worker library accept a Graphile
Config preset, including `run()`, `runMigrations()`, `runOnce()`,
`makeWorkerUtils()`, `quickAddJob()`, and more.

### Option precedence

We are in the process of transitioning library mode configuration to be done
primarily with Graphile Config presets. For now, there is overlap between what
can be configured via the preset and via the direct properties of the options
object. If a setting is provided by both, the direct property of the options
object takes precedence over the setting from the preset. In the following
example, Graphile Worker will use the `postgres:///my_db` connection string and
will set `concurrency`/`concurrentJobs` to 2.

```ts
const runner = await runOnce({
  taskDirectory: `${__dirname}/tasks`,
  connectionString: "postgres:///my_db",
  // Note that the property names don't always line up perfectly between legacy
  // configuration and the preset options. `concurrency` was renamed to
  // `concurrentJobs`.
  concurrency: 2,
  preset: {
    worker: {
      connectionString: "ignored",
      concurrentJobs: 1,
    },
  },
});
```

### Using a configuration file

Though you can define presets inline like above, we strongly advise that you
keep your configuration in a `graphile.config.js` (or `.ts`, `.mjs`, etc) file
for the reasons explained [in Preset above](#preset).

```ts title="graphile.config.ts"
import { WorkerPreset } from "graphile-worker";

const preset: GraphileConfig.Preset = {
  extends: [WorkerPreset],
  worker: {
    taskDirectory: `${__dirname}/tasks`,
    connectionString: "postgres:///my_db",
  },
};

export default preset;
```

```ts title="index.ts"
import { run } from "graphile-worker";
import preset from "./graphile.config";

async function main() {
  const runner = await run({ preset });
  await runner.promise;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

## `worker` options

The options available are influenced by the plugins and presets you use in your
configuration (if any). To see the full list, you can use TypeScript's
autocomplete, or run `graphile config options` (assuming you have a
`graphile.config.ts` file).

Here are the options under the `worker` key as defined by
`graphile config options` when no plugins or presets are in use:

<!--BEGIN:OPTIONS-->

```ts
{
  completeJobBatchDelay?: number;
  concurrentJobs?: number;
  connectionString?: string;
  crontabFile?: string;
  events?: WorkerEvents;
  failJobBatchDelay?: number;
  fileExtensions?: string[];
  getQueueNameBatchDelay?: number;
  gracefulShutdownAbortTimeout?: number;
  localQueue?: {
    size: number;
    ttl?: number;
    refetchDelay?: {
      durationMs: number;
      threshold?: number;
      maxAbortThreshold?: number;
    };
  };
  logger?: Logger<{}>;
  maxPoolSize?: number;
  maxResetLockedInterval?: number;
  minResetLockedInterval?: number;
  pollInterval?: number;
  preparedStatements?: boolean;
  schema?: string;
  taskDirectory?: string;
  useNodeTime?: boolean;
}
```

### worker.completeJobBatchDelay

Type: `number | undefined`  
Default value: `-1`

The time in milliseconds to wait after a `completeJob` call to see if there are
any other completeJob calls that can be batched together. A setting of `-1`
disables this. This is most impactful when you have high throughput (even
intermittently) as it can significantly reduce database load, though there are
trade-offs. Even setting this to `0` can be impactful, but we recommend starting
with a noticeable fraction of a second `250`.

Enabling this feature increases the time for which jobs are locked past
completion, thus increasing the risk that a catastrophic failure (e.g. worker
crash or kill) may result in the jobs being executed again once they expire
(after 4 hours by default).

### worker.concurrentJobs

Type: `number | undefined`  
Default value: `1`

Number of jobs to run concurrently on a single Graphile Worker instance.

### worker.connectionString

Type: `string | undefined`  
Default value: `process.env.DATABASE_URL`

Database [connection string](/docs/connection-string).

### worker.crontabFile

Type: `string | undefined`  
Default value: `process.cwd() + "/crontab"`

The path to a file in which Graphile Worker should look for crontab schedules.
See: [recurring tasks (crontab)](/docs/cron)).

### worker.events

Type: `WorkerEvents | undefined`

Provide your own Node.js `EventEmitter` in order to be able to receive events
(see [`WorkerEvents`](/docs/worker-events)) that occur during Graphile Worker's
startup. (Without this, Worker will provision its own `EventEmitter`, but you
can't retrieve it until the promise returned by the API you have called has
resolved.)

### worker.failJobBatchDelay

Type: `number | undefined`  
Default value: `-1`

The time in milliseconds to wait after a `failJob` call to see if there are any
other failJob calls that can be batched together. A setting of `-1` disables
this. See `completeJobBatchDelay` for further details.

Enabling this feature increases the time for which jobs may be locked past
failure.

### worker.fileExtensions

Type: `string[] | undefined`  
Default value: `[".js", ".cjs", ".mjs", ".ts", ".mts"]`

A list of file extensions (in priority order) that Graphile Worker should
attempt to import as Node modules when loading task executors from the file
system.

### worker.getQueueNameBatchDelay

Type: `number | undefined`  
Default value: `50`

**Experimental**

The size, in milliseconds, of the time window over which Graphile Worker will
batch requests to retrieve the queue name of a job. Increase the size of this
window for greater efficiency, or reduce it to improve latency.

### worker.gracefulShutdownAbortTimeout

Type: `number | undefined`  
Default value: `5_000`

How long in milliseconds after a gracefulShutdown is triggered should Graphile
Worker wait to trigger the AbortController, which should cancel supported
asynchronous actions?

### worker.localQueue

Type:

```ts
{
  size: number;
  ttl?: number;
  refetchDelay?: {
    durationMs: number;
    threshold?: number;
    maxAbortThreshold?: number;
  };
} | undefined
```

The localQueue enables Graphile Worker to lock and pull down a batch of jobs to
execute at once, distributing them to individual workers on demand without the
worker needing a roundtrip to the database to fetch the next job. This
significantly reduces load on the database and can massively improve throughput,
but it does have tradeoffs: more jobs locked[^1] so job execution latency may
increase (e.g. if jobs are locked in a local queue on one Worker instance whilst
another Worker instance sits idle), and newly added high priority jobs will not
be detected until the local queue is exhausted and triggers a re-fetch.

[^1]:
    Jobs are locked when they enter the local queue so no other Worker instance
    can grab them, but this means even jobs that aren't being worked may be
    locked.

#### worker.localQueue.size

Type: `number`  
Default value: `-1`

To enable processing jobs in batches, set this to an integer larger than 1. This
will result in jobs being fetched by the pool rather than the worker, the pool
will fetch (and lock!) `localQueue.size` jobs up front, and each time a worker
requests a job it will be served from this list until the list is exhausted, at
which point a new set of jobs will be fetched (and locked).

This setting can help reduce the load on your database from looking for jobs,
but is only really effective when there are often many jobs queued and ready to
go. It can increase the latency of job execution because a single worker may
lock jobs into its queue leaving other workers idle.

A good starting point is often `concurrentJobs + 1`, but the correct setting
will depend very heavily on your setup - if you have very high throughput and
extremely fast tasks then a much higher number may make sense, whereas if you
have low throughput or slower tasks then a lower value or even disabling may
make sense. Even setting this to `2` can be impactful as it allows the next job
to already be available locally when a task completes.

#### worker.localQueue.ttl

Type: `number | undefined`  
Default value: `300000`

How long (in milliseconds) should jobs sit in the local queue before they are
returned to the database? Defaults to 5 minutes.

#### worker.localQueue.refetchDelay

Type:

```ts
{
  durationMs: number;
  threshold?: number;
  maxAbortThreshold?: number;
} | undefined
```

When running at very high scale (multiple worker instances, each with some level
of concurrency), Worker's polling can cause significant load on the database
when there are too few jobs in the database to keep all worker pools busy - each
time a new job comes in, each pool may request it, multiplying up the load. To
reduce this impact, when a pool receives no (or few) results to its query for
new jobs, we can instigate a "refetch delay" to cause the pool to wait before
issuing its next poll for jobs, even when new job notifications come in.

##### worker.localQueue.refetchDelay.durationMs

Type: `number`

How long in milliseconds to wait, on average, before asking for more jobs when a
previous fetch results in insufficient jobs to fill the local queue. (Causes the
local queue to (mostly) ignore "new job" notifications.)

When new jobs are coming in but the workers are mostly idle, you can expect on
average `(1000/durationMs) * INSTANCE_COUNT` "get jobs" queries per second to be
issued to your database. Increasing this decreases database load at the cost of
increased latency when there are insufficient jobs in the database to keep the
local queue full.

##### worker.localQueue.refetchDelay.threshold

Type: `number | undefined`  
Default value: `0`

How many jobs should a fetch return to trigger the refetchDelay? Must be less
than the local queue size

##### worker.localQueue.refetchDelay.maxAbortThreshold

Type: `number | undefined`  
Default value: `5 * localQueue.size`

How many new jobs can a pool that's in refetch delay be notified of before it
must abort the refetch delay and fetch anyway.

Note that because you may have many different workers in refetch delay we take a
random number up to this threshold, this means that different workers will abort
refetch delay at different times which a) helps avoid the thundering herd
problem, and b) helps to reduce the latency of executing a new job when all
workers are in refetch delay.

We don't know the best value for this, it likely will change based on a large
number of factors. If you're not sure what to set it to, we recommend you start
by taking `localQueue.size` and multiplying it by the number of Graphile Worker
instances you're running (ignoring their `concurrency` settings). Then iterate
based on the behaviors you observe. And report back to us - we'd love to hear
about what works and what doesn't!

To force the full refetch delay to always apply, set this to `Infinity` since
`Math.random() * Infinity = Infinity` (except in the case that Math.random() is
zero, but that's only got a 1 in 2^53 chance of happening so you're probably
fine, right? Don't worry, we handle this.)

### worker.logger

Type: `Logger<{}> | undefined`

A Logger instance (see [Logger](/docs/library/logger)).

### worker.maxPoolSize

Type: `number | undefined`  
Default value: `10`

Maximum number of concurrent connections to Postgres; must be at least `2`. This
number can be lower than `concurrentJobs`, however a low pool size may cause
issues: if all your pool clients are busy then no jobs can be started or
released. If in doubt, we recommend setting it to `10` or `concurrentJobs + 2`,
whichever is larger. (Note: if your task executors use this pool, then an even
larger value may be needed for optimum performance, depending on the shape of
your logic.)

### worker.maxResetLockedInterval

Type: `number | undefined`  
Default value: `600_000`

**Experimental**

The upper bound of how long (in milliseconds) Graphile Worker will wait between
scans for jobs that have been locked too long (see `minResetLockedInterval`).

### worker.minResetLockedInterval

Type: `number | undefined`  
Default value: `480_000`

**Experimental**

How often should Graphile Worker scan for and release jobs that have been locked
too long? This is the minimum interval in milliseconds. Graphile Worker will
choose a time between this and `maxResetLockedInterval`.

### worker.pollInterval

Type: `number | undefined`  
Default value: `2000`

### worker.preparedStatements

Type: `boolean | undefined`  
Default value: `true`

Whether Graphile Worker should use prepared statements. Set `false` if you use
software (e.g. some Postgres pools) that don't support them.

### worker.schema

Type: `string | undefined`  
Default value: `graphile_worker`

The database schema in which Graphile Worker's tables, functions, views, etc are
located. Graphile Worker will create or edit things in this schema as necessary.

### worker.taskDirectory

Type: `string | undefined`  
Default value: `process.cwd() + "/tasks"`

The path to a directory in which Graphile Worker should look for task executors.

### worker.useNodeTime

Type: `boolean | undefined`  
Default value: `false`

Set to `true` to use the time as recorded by Node.js rather than PostgreSQL.
It's strongly recommended that you ensure the Node.js and PostgreSQL times are
synchronized, making this setting moot.

<!--END:OPTIONS-->

## Configuration via Environment Variables

Some `worker` options in the default
[Worker Preset](https://github.com/graphile/worker/blob/main/src/preset.ts) will
use environment variables if they are set. Values in your custom preset or CLI
flags will take precedence over environment variables.

```ts
{
  connectionString: process.env.DATABASE_URL,
  schema: process.env.GRAPHILE_WORKER_SCHEMA
}
```
