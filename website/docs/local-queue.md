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
const preset: GraphileConfig.Preset = {
  worker: {
    concurrentJobs: 24,
    localQueue: {
      size: 25,
    },
  },
};
```

See the [configuration reference](/docs/config#workerlocalqueue) for the local
queue options and their defaults.

## Tradeoffs

The local queue trades some latency and fairness for throughput and lower
database load:

- **More jobs are locked than are being worked on.** Jobs are locked as soon as
  they enter a local queue, so no other instance can take them, even if they
  then wait for up to `ttl`.
- **Jobs can wait while another instance is idle.** If one instance's local
  queue holds jobs while another instance has nothing to do, those jobs won't
  move until the first instance gets to them or `ttl` expires.
- **New high-priority jobs aren't seen straight away.** While the local queue
  still holds jobs it ignores "new job" notifications, so a newly added job
  (even with a higher priority) is only picked up on the next fetch.
- **Crashes leave more jobs locked.** If a worker doesn't exit gracefully (e.g.
  it crashes or is killed), every job in its local queue stays locked until the
  4 hour lock timeout expires. Graphile Worker Pro can recover these sooner.

If your tasks are slow (tens of seconds or more), your throughput is low, or you
need high priority jobs to start as soon as possible, use a small `size` or
leave the local queue disabled. `completeJobBatchDelay` and `failJobBatchDelay`
can still be used either way.

## Observing the local queue

The local queue emits [worker events](/docs/worker-events) you can use to
monitor it, for example `localQueue:setMode`, `localQueue:getJobs:complete`,
`localQueue:returnJobs` and the `localQueue:refetchDelay:*` events.
