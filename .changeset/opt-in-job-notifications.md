---
"graphile-worker": minor
---

**MAJOR CHANGE**: Graphile Worker **no longer** issues `NOTIFY` by default; the
next job will start once the current job completes or when the next poll
interval occurs. To enable idle workers to be woken immediately a job becomes
available, use `notify: true` (SQL: `notify => true`) when adding the job.

Making `NOTIFY` opt-in should improve job queue performance and reduce stress on
the database/WAL, the trade-off being adding an average `pollInterval / 2`
(default: ~1 second) latency in picking up new jobs when the job queue is idle
and `notify: true` is not specified.

To restore the previous default, use the PostgreSQL setting
`graphile_worker.use_notify = on` on the relevant connection. Omitting `notify`
or passing `null` uses that setting. An explicit `false` overrides it.

SQL `add_job` gains a new optional argument, `notify`, positioned at the end to
maintain compatibility as much as possible. Use named arguments to specify it,
for example, `add_job('send_email', notify => true)`.

SQL `add_jobs` accepts an optional third argument, `notify`. In JavaScript, use
`addJobs(jobSpecs, { notify: true })`. The options object also accepts
`jobKeyPreserveRunAt`. Existing calls with a boolean second argument keep their
original meaning. Crontab entries support `?notify=true`. Removing a job no
longer emits a notification.

If a `LANGUAGE sql` wrapper calls `add_job` or `add_jobs` and its body starts
with an unquoted `RETURN` or `BEGIN ATOMIC`, switch to `AS $$ ... $$` before
upgrading. Ordinary `RETURN` statements inside PL/pgSQL functions are fine. See
the
[wrapper examples and upgrade procedure](https://worker.graphile.org/docs/sql-add-job#writing-wrappers-that-survive-upgrades).
If PostgreSQL reports a dependent object during the upgrade, update that object
to call a wrapper with a quoted body and retry the migration.

Reminder: Graphile Worker's public schema is meant to be treated as "read only":
call the functions but do not try to modify them! Custom grants/revocations
applied to Graphile Worker views/functions/tables may be lost on any patch
update; set permissions/etc on a wrapper in your own schema to make your
application durable to updates.
