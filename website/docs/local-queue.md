---
title: "Local queue"
sidebar_position: 121
---

By default, each worker in a pool asks the database for its next job when it
becomes free. The local queue changes that: the pool fetches (and locks) a batch
of jobs up front and hands them out to its workers as they become available, so
a worker can start its next job without a roundtrip to the database.

The local queue is **disabled by default**. It's worth enabling when you have
high throughput and fairly quick tasks; see [Performance](/docs/performance) for
benchmarks and a recommended starting configuration.

## Enabling the local queue

```ts title="graphile.config.ts"
import { WorkerPreset } from "graphile-worker";

const preset: GraphileConfig.Preset = {
  extends: [WorkerPreset],
  worker: {
    concurrentJobs: 24,
    localQueue: {
      size: 25,
    },
  },
};

export default preset;
```

A good starting point is `concurrentJobs + 1`, which means the next job is
usually already waiting when a task completes. See the
[configuration reference](/docs/config#workerlocalqueue) for the local queue
options and their defaults.

## Tradeoffs

The local queue trades some latency and fairness for throughput and lower
database load:

- **More jobs are locked than are being worked on.** Jobs are locked as soon as
  they enter a local queue, so no other instance can take them, even if they
  then wait for up to `ttl`.
- **Jobs can wait while another instance is idle.** If one instance's local
  queue holds jobs while another instance has nothing to do, those jobs won't
  move until the first instance gets to them or `ttl` expires. Try a smaller
  batch if you see this happening. If task lengths vary widely, a shorter `ttl`
  can let other instances pick up the unclaimed jobs sooner.
- **New high-priority jobs aren't seen straight away.** While the local queue
  still holds jobs, the pool only sees a newly added job (even with a higher
  priority) on its next fetch.
- **Crashes leave more jobs locked.** If a worker doesn't exit gracefully (e.g.
  it crashes or is killed), jobs in its local queue stay locked until a
  [recovery sweep](/docs/error-handling#instantaneous-exit) finds their locks
  are over four hours old. Graphile Worker Pro can help recover these sooner.

If your tasks are slow (tens of seconds or more), your throughput is low, or you
need high priority jobs to start as soon as possible, use a small `size` or
leave the local queue disabled. `completeJobBatchDelay` and `failJobBatchDelay`
can still be used either way.

## Observing the local queue

The local queue emits [worker events](/docs/worker-events) you can use to
monitor it, for example `localQueue:setMode`, `localQueue:getJobs:complete`,
`localQueue:returnJobs` and the `localQueue:refetchDelay:*` events.

Try the same workload with and without the local queue. Include a burst followed
by a quiet period if that's how your jobs arrive. Compare jobs completed per
second, job-fetch queries per second, and how long ready jobs wait to start. If
batches are consistently full and fetching is still limiting throughput, try a
larger batch and check the wait for high-priority jobs again.

If several mostly idle pools keep fetching empty batches as jobs trickle in, try
a refetch delay. Check both the database load and how long the first job after a
quiet period takes to start.
