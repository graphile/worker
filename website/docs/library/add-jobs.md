---
title: "addJobs()"
---

:::caution Experimental

This API may change in a semver minor release.

:::

The `addJobs` API exists in many places in graphile-worker, but all the
instances have exactly the same call signature. The API is used to efficiently
add a batch of jobs to the queue for immediate or delayed execution. With
`jobKey` it can also be used to replace existing jobs.

:::note

The `addJobs()` JavaScript method simply defers to the underlying
[`add_jobs`](../sql-add-job.md#graphile_workeradd_jobs) SQL function.

:::

`addJobs(jobSpecs, options?)` queues the supplied job specs. The optional second
argument accepts these properties:

- `jobKeyPreserveRunAt`: set to `true` to preserve `run_at` when a job with the
  same key is replaced. Defaults to `false`.
- `notify`: set to `true` to send one notification with the number of submitted
  jobs in a nonempty batch. Omit it or pass `null` to use the connection's
  `graphile_worker.use_notify` setting.

Existing calls such as `addJobs(jobSpecs, true)` are equivalent to
`addJobs(jobSpecs, { jobKeyPreserveRunAt: true })`.

Example:

```js
await addJobs(
  [
    {
      identifier: "send_email",
      payload: { to: "someone@example.com" },
    },
    { identifier: "send_email", payload: { to: "anyone@example.com" } },
    { identifier: "send_email", payload: { to: "thisone@example.com" } },
    { identifier: "send_email", payload: { to: "anotherone@example.com" } },
  ],
  { notify: true },
);
```

Definitions:

```ts
export type AddJobsFunction = (
  jobSpecs: AddJobsJobSpec[],
  options?: boolean | AddJobsOptions,
) => Promise<ReadonlyArray<Job>>;

export interface AddJobsOptions {
  jobKeyPreserveRunAt?: boolean;
  notify?: boolean | null;
}

export interface AddJobsJobSpec {
  /**
   * The name of the task that will be executed for this job.
   */
  identifier: string;

  /**
   * The payload (typically a JSON object) that will be passed to the task executor.
   */
  payload: unknown;

  /**
   * The queue to run this task under (only specify if you want jobs in this
   * queue to run serially). Avoid using high cardinality values (e.g., random
   * strings, UUIDs, timestamps) as this degrades performance and requires
   * periodic database cleanup. (Default: null)
   */
  queueName?: string;

  /**
   * A Date to schedule this task to run in the future. (Default: now)
   */
  runAt?: Date;

  /**
   * Jobs are executed in numerically ascending order of priority (jobs with a
   * numerically smaller priority are run first). (Default: 0)
   */
  priority?: number;

  /**
   * How many retries should this task get? (Default: 25)
   */
  maxAttempts?: number;

  /**
   * Unique identifier for the job, can be used to update or remove it later if
   * needed. (Default: null)
   */
  jobKey?: string;

  /**
   * Flags for the job, can be used to dynamically filter which jobs can and
   * cannot run at runtime. (Default: null)
   */
  flags?: string[];
}
```
