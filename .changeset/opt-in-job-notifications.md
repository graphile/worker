---
"graphile-worker": minor
---

**MAJOR CHANGE**: Graphile Worker **no longer** issues `NOTIFY` by default, use
`notify: true` (SQL: `notify => true`) when adding jobs to notify the job queue
pro-actively, rather than waiting for it's next poll (`pollInterval` defaults to
2 seconds).

Making `NOTIFY` opt-in should improve job queue performance and reducing stress
on the database/WAL, the trade-off being adding an average `pollInterval / 2`
(default: ~1 second) latency in picking up new jobs when the job queue is idle
and `notify: true` is not specified.

To restore the previous default, set the PostgreSQL setting
`graphile_worker.use_notify = on` (specifying `notify: false` will override this
global default).

SQL `add_job` gains a new optional argument, `notify`, positioned at the end to
maintain compatibility as much as possible. Use named arguments to specify it,
for example, `add_job('send_email', notify => true)` requests immediate pickup.

SQL `add_jobs` and JavaScript `addJobs` accept `notify` on individual job specs.
For positional SQL casts to `job_spec`, append a ninth field (`NULL` uses the
connection default). Crontab entries support `?notify=true`. Removing a job no
longer emits a notification.
