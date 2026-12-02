---
title: FAQ
---

Got a question?
[Submit an issue](https://github.com/graphile/worker/issues/new?assignees=&labels=%E2%9D%94+question&projects=&template=ask_a_question.md)
and maybe it'll end up on this page!

## Is LISTEN/NOTIFY used by default, and will this pose a problem for pgBouncer?

Workers listen by default. As of v0.19, adding a job wakes idle workers on
commit only if the producer opts in. For latency-sensitive work, pass
`notify: true` to `addJob` or `notify => true` to the SQL function. Otherwise
idle workers pick up runnable jobs on their next poll (every two seconds by
default). If you increased `pollInterval` in an earlier release, review that
interval or enable notifications on your producer connections with
`graphile_worker.use_notify = on`.

Workers need a direct or session-pooled connection to receive notifications
reliably. Producers can enqueue through a transaction pool.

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
