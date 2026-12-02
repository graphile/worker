---
"graphile-worker": minor
---

**MAJOR CHANGE**: Graphile Worker **no longer** issues `NOTIFY` by default, use
`notify: true` (SQL: `notify => true`) when adding jobs to notify the job queue
pro-actively, rather than waiting for it's next poll (`pollInterval` defaults to
2 seconds).

Making `NOTIFY` opt-in should improve job queue performance and reducing stress
on the database/WAL, the trade-off being adding an average `pollInterval/2`
latency in picking up new jobs when the job queue is idle and `notify: true` is
not specified.

To restore the previous default, set the PostgreSQL setting
`graphile_worker.use_notify = on` (but `notify: false` will still disable
notify).

SQL `add_job` and `add_jobs` now accept the new trailing `notify` argument.
JavaScript `addJobs(specs, jobKeyPreserveRunAt, notify)` accepts one flag for
the batch, and crontab entries support `?notify=true`. Reapply any custom
function grants or revocations, and update database objects that depend on the
old signatures.
