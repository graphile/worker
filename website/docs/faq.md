---
title: FAQ
---

Got a question?
[Submit an issue](https://github.com/graphile/worker/issues/new?assignees=&labels=%E2%9D%94+question&projects=&template=ask_a_question.md)
and maybe it'll end up on this page!

## Is LISTEN/NOTIFY used by default?

As of v0.19, `NOTIFY` is **not** used by default.

Every worker `LISTEN`s for new jobs; an idle listener holds a connection and
adds very little work.

The cost that can affect enqueue throughput comes from sending notifications.
PostgreSQL queues each `NOTIFY` at commit and delivers it to sessions listening
on the channel. At high enqueue rates, concurrent producers can contend for the
notification queue, especially if every job sends a notification.

If a job is particularly latency-sensitive, `notify: true` can be passed to
`addJob`, or `notify => true` to SQL `add_job`, and then a `NOTIFY` will be
issued. Making sure that `NOTIFY` is only used where it yields a noticable
benefit to your application helps to balance the desired super-low-latency
queueing with the desire for significant job throughput.

Without `NOTIFY`, idle workers pick up runnable jobs on their next poll (every
two seconds by default).

You can enable `NOTIFY` by default by setting the PostgreSQL setting
`graphile_worker.use_notify = on` on the relevant connections.

For saturated queues, listen and poll are both irrelevant; once a worker
completes a job, it immediately looks for the next job to do automatically.

## Do I need to do anything special if I'm using pgBouncer?

Use **session pooling** for Graphile Worker, or connect it directly to
PostgreSQL. Each worker pool issues `LISTEN` automatically, even with job
notifications disabled by default (since you can opt-in on a per-job basis). The
subscription belongs to a PostgreSQL session. In transaction pooling mode,
PgBouncer releases the server connection after each transaction, so the worker
can miss notifications. Graphile Worker currently has no polling-only option to
disable the listener.

Applications that only enqueue jobs can use **transaction pooling**, including
when they request a notification. See the
[PgBouncer pooling mode feature table](https://www.pgbouncer.org/features.html#sql-feature-map-for-pooling-modes).
With transaction pooling, pass `notify` in the enqueue call to avoid relying on
a session setting.

If you'd like to sponsor improvements in Graphile Worker to accommodate
pgBouncer better, please get in touch!

## If we have jobs that are scheduled in the future/failed will workers continuously poll to run those jobs, or will the LISTEN/NOTIFY mechanism be used for that?

We use polling for this. We cannot use `LISTEN`/`NOTIFY` since there's nothing
to generate an event when the time "ticks over".

You can change the poll frequency depending on how accurate you need these to
be; it defaults to 2 seconds, but 30 or even 60 seconds is probably fine if
you're having performance issues. That said; we always request a new job when
the previous job finishes anyway, so if you're scaled enough that your worker is
always at full capacity then the poll frequency (and `LISTEN`/`NOTIFY`) are kind
of irrelevant.

## Does each concurrent worker poll the db, or does each instance poll the db and then distribute the jobs to concurrent workers?

Each concurrent worker will ask for a job as soon as the previous job finishes.
Each instance will `LISTEN` for events and when it receives one it will pick an
idle worker to ask for jobs. If there is no idle worker then it'll drop the
event knowing that when one of the workers finishes they'll ask for the next job
anyway.
