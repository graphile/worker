---
title: "Library: queueing jobs"
sidebar_position: 65
sidebar_label: "Queueing jobs"
---

You can also use the `graphile-worker` library to queue jobs using one of the
following APIs.

NOTE: although running the worker will automatically install its schema, the
same is not true for queuing jobs. You must ensure that the worker database
schema is installed before you attempt to enqueue a job; you can install the
database schema into your database with the following command:

```
yarn graphile-worker -c "postgres:///my_db" --schema-only
```

Alternatively you can use the `WorkerUtils` migrate method:

```
await workerUtils.migrate();
```

## `makeWorkerUtils()`

```ts
function makeWorkerUtils(options: WorkerUtilsOptions): Promise<WorkerUtils>;
```

Useful for adding jobs from within JavaScript in an efficient way.

Runnable example:

```js
import { makeWorkerUtils } from "graphile-worker";

async function main() {
  const workerUtils = await makeWorkerUtils({
    connectionString: "postgres:///my_db",
  });
  try {
    await workerUtils.migrate();

    await workerUtils.addJob(
      // Task identifier
      "calculate-life-meaning",

      // Payload
      { value: 42 },

      // Optionally, add further task spec details here
    );

    // await workerUtils.addJob(...);
    // await workerUtils.addJob(...);
    // await workerUtils.addJob(...);
  } finally {
    await workerUtils.release();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

We recommend building one instance of `WorkerUtils` and sharing it as a
singleton throughout your code.

## `WorkerUtilsOptions`

- exactly one of these keys must be present to determine how to connect to the
  database:
  - `connectionString`: A PostgreSQL
    [connection string](../connection-string.md) to the database containing the
    job queue, or
  - `pgPool`: A `pg.Pool` instance to use
- `schema` can be used to change the default `graphile_worker` schema to
  something else (equivalent to `--schema` on the CLI)

:::warning If you use `pgPool`, ensure it has error handlers!

If your `pgPool` doesn't have error handlers then connection issues with the
database may cause your Worker process to exit prematurely.

```ts
import { Pool } from "pg";
const pool = new Pool({
  /* ... */
});

/* highlight-start */
// No action necessary
function handleError() {}
pool.on("error", handleError);
pool.on("connect", (client) => void client.on("error", handleError));
/* highlight-end */
```

:::

## `WorkerUtils`

A `WorkerUtils` instance has the following methods:

- `addJob(name: string, payload: JSON, spec: TaskSpec)` &mdash; a method you can
  call to enqueue a job, see [addJob](./add-job.md).
- `addJobWithClient(client: PoolClient, name: string, payload: JSON, spec: TaskSpec)`
  &mdash; like `addJob`, but uses the `client` you pass instead of one from the
  pool, so the job is added within that client&apos;s transaction; see
  [Adding jobs in your own transaction](#adding-jobs-in-your-own-transaction).
- `addJobsWithClient(client: PoolClient, jobSpecs: AddJobsJobSpec[], jobKeyPreserveRunAt?: boolean)`
  &mdash; the same for [addJobs](./add-jobs.md) (experimental).
- `migrate()` &mdash; a method you can call to update the graphile-worker
  database schema; returns a promise.
- `release()` &mdash; call this to release the `WorkerUtils` instance. It&apos;s
  typically best to use `WorkerUtils` as a singleton, so you often won&apos;t
  need this, but it&apos;s useful for tests or processes where you want Node to
  exit cleanly when it&apos;s done.

### Adding jobs in your own transaction

Pass `addJobWithClient` a client that is in a transaction and the job is only
added if that transaction commits, so a job never runs for data that was rolled
back:

```ts
const client = await pool.connect();
try {
  await client.query("begin");
  const {
    rows: [comment],
  } = await client.query(
    "insert into comments (post_id, body) values ($1, $2) returning id",
    [postId, body],
  );
  await workerUtils.addJobWithClient(client, "notify_subscribers", {
    commentId: comment.id,
  });
  await client.query("commit");
} catch (e) {
  await client.query("rollback");
  throw e;
} finally {
  client.release();
}
```

The client must be connected to the database that contains the Graphile Worker
schema. This does the same as calling
[`graphile_worker.add_job()`](../sql-add-job.md) yourself in that transaction.

## `addJobAdhoc()`

:::info

This was called `quickAddJob()` in Graphile Worker up until v0.16.x, but was
renamed to `addJobAdHoc()` in v0.17.

:::

```ts
function addJobAdhoc(options: WorkerUtilsOptions, ...addJobArgs): Promise<Job>;
```

If you want to quickly add a job and you don&apos;t mind the cost of opening a
DB connection pool and then cleaning it up right away _for every job added_,
there&apos;s the `addJobAdhoc` convenience function. It takes the same options
as `makeWorkerUtils` as the first argument; the remaining arguments are for
[`addJob`](./add-job.md).

:::tip

You are recommended to use `makeWorkerUtils` instead where possible, but in
one-off scripts this convenience method may be enough.

:::

Runnable example:

```js
import { addJobAdhoc } from "graphile-worker";

async function main() {
  await addJobAdhoc(
    // makeWorkerUtils options
    { connectionString: "postgres:///my_db" },

    // Task identifier
    "calculate-life-meaning",

    // Payload
    { value: 42 },

    // Optionally, add further task spec details here
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```
