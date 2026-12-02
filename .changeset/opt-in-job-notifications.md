---
"graphile-worker": minor
---

Breaking change for 0.19: job notifications are now opt-in. Idle workers poll
every two seconds by default. If you increased `pollInterval` and rely on prompt
pickup, pass `{ notify: true }` to `addJob`, or `notify => true` to SQL
`add_job`. To restore the previous default, set
`graphile_worker.use_notify = on` on the connections that enqueue jobs. Explicit
`false` overrides that setting. Priority and worker listening behavior are
unchanged.

SQL `add_jobs` and `remove_job` also accept the trailing `notify` argument.
JavaScript `addJobs(specs, jobKeyPreserveRunAt, notify)` accepts one flag for
the batch, and crontab entries support `?notify=true`. The migration replaces
all three SQL function signatures. Reapply any custom function grants or
revocations, and update database objects that depend on the old signatures.
